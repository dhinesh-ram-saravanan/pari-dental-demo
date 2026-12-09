import { ageOf } from '../../core/age.js';
import { DOCTOR } from '../../core/constants.js';
import { dmy, mins, sum } from '../../core/format.js';
import { P, itemText, pendingPlan, procOf } from '../../shared/patients.js';
import { bal, balOn } from '../billing/balance.js';
// One register row per visit (or planned visit) on a day.
export function registerRows(db, D) {
  const rows = [], seen = new Set();
  const mk = (pid, q, v, a) => {
    const p = P(db, pid), ap = a || db.appointments.find((x) => x.pid === pid && x.date === D && x.status !== 'cancelled');
    const inT = q?.inTime || v?.inTime || '', outT = q?.outTime || v?.outTime || '', done = v && v.services.length;
    // a booked reason or an open plan item is "planned"; the patient's complaint is not
    const st = q ? q.status : v ? 'done' : 'notyet', why = ap?.reason || procOf(db, pid);
    return { key: D + (v?.id || q?.id || ap?.id || pid), date: D, pid, reg: p.reg, name: p.name, age: ageOf(p), sex: p.sex || '', cat: p.cat, mobile: p.mobile || '',
      proc: done ? v.services.map(itemText).join(', ') : why, planned: !done && why !== (p.complaint || 'Consultation'), appt: ap ? ap.time : '', walkin: !ap, inT, outT, dur: inT && outT ? mins(outT) - mins(inT) : null,
      remarks: v?.remarks || q?.remarks || '', remRef: v ? 'v:' + v.id : q ? 'q:' + q.id : '', pay: sum(db.payments.filter((x) => x.pid === pid && x.date === D), (x) => x.amount), bal: balOn(db, pid, D), owes: bal(db, pid), doc: v?.handled || (st === 'in' ? DOCTOR : ''), st, last: lastVisit(db, pid) };
  };
  db.queue.filter((q) => q.date === D).forEach((q) => {
    // older seeded entries have no visitId: fall back to that day's visit, but only once and only for a finished entry
    const v = q.visitId ? db.visits.find((x) => x.id === q.visitId) : q.status === 'done' || q.status === 'checkout' ? db.visits.find((x) => x.pid === q.pid && x.date === D && !seen.has(x.id)) : undefined;
    if (v) seen.add(v.id); rows.push(mk(q.pid, q, v));
  });
  db.visits.filter((v) => v.date === D && !seen.has(v.id)).forEach((v) => rows.push(mk(v.pid, null, v)));
  db.appointments.filter((a) => a.date === D && a.status === 'booked' && !rows.some((r) => r.pid === a.pid)).forEach((a) => rows.push(mk(a.pid, null, null, a)));
  // a patient seen twice in a day: the day's payment is shown once, and keys stay unique
  const paid = new Set();
  rows.forEach((r, i) => { if (paid.has(r.pid)) r.pay = 0; paid.add(r.pid); r.key += ':' + i; });
  return rows;
}
// Any range, however long: only the days that have a visit, queue entry or appointment are read.
export function registerRange(db, from, to) {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return [...new Set([...db.queue, ...db.visits, ...db.appointments].map((x) => x.date))].filter((d) => d >= a && d <= b).sort().flatMap((d) => registerRows(db, d));
}

// The patient's latest visit date ('' if never seen).
export const lastVisit = (db, pid) => db.visits.reduce((m, v) => (v.pid === pid && v.date > m ? v.date : m), '');
// "Owes money": one line per patient (their latest visit in the range), with what they owe now.
export const owingPatients = (rows) => [...new Map([...rows].sort((a, b) => a.date.localeCompare(b.date)).filter((r) => r.owes > 0).map((r) => [r.pid, { ...r, bal: r.owes }])).values()];
// "Treatment still to do": every item advised and not done yet (work at the lab is left out), with the patient and their last visit.
export const pendingRows = (db) => pendingPlan(db).filter((x) => !x.atLab).map((x) => ({ ...x, key: x.caseId + x.id, p: P(db, x.pid), last: lastVisit(db, x.pid) }));

// A remark typed into the register, saved on the visit (v:id) or the queue entry (q:id).
export function setRemark(db, ref, text) {
  const [k, id] = ref.split(':'), x = (k === 'v' ? db.visits : db.queue).find((y) => y.id === id);
  if (!x) return { ok: false, msg: 'That visit is no longer here' };
  x.remarks = text;
  return { ok: true, msg: `Remarks changed for ${P(db, x.pid).name}: “${text || '(cleared)'}”` };
}

// The register as a plain table (header row first), the same for CSV, Excel and print.
export const REG_HEAD = ['Date', 'ID No.', 'Patient name', 'Age', 'Sex', 'Category', 'Treatment procedure', 'Appointment', 'In', 'Out', 'Duration (min)', 'Remarks', 'Payment', 'Balance', 'Consulted by', 'Mobile no.', 'Last visit'];
export const registerTable = (rows) => [REG_HEAD, ...rows.map((r) => [dmy(r.date), r.reg, r.name, r.age ?? '', r.sex, r.cat === 'o' ? 'Ortho' : 'General', r.proc + (r.planned ? ' (planned)' : ''),
  r.walkin ? 'Walk-in' : r.appt, r.inT, r.outT, r.dur ?? '', r.remarks, r.pay, r.bal, r.doc, r.mobile, r.last ? dmy(r.last) : ''])];

// Quotes every cell; a leading = + - @ is defused so a spreadsheet never runs a name as a formula.
const cell = (v) => { const s = String(v ?? ''); return '"' + (/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };
export const toCsv = (table) => table.map((r) => r.map(cell).join(',')).join('\r\n');

