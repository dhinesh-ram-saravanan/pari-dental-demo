import { ageOf } from '../../core/age.js';
import { DOCTOR } from '../../core/constants.js';
import { addDays, mins, sum } from '../../core/format.js';
import { P, itemText, procOf } from '../../shared/patients.js';
import { bal, balOn } from '../billing/balance.js';
// One register row per visit (or planned visit) on a day.
export function registerRows(db, D) {
  const rows = [], seen = new Set();
  const mk = (pid, q, v, a) => {
    const p = P(db, pid), ap = a || db.appointments.find((x) => x.pid === pid && x.date === D && x.status !== 'cancelled');
    const inT = q?.inTime || v?.inTime || '', outT = q?.outTime || v?.outTime || '', done = v && v.services.length;
    const st = q ? q.status : v ? 'done' : 'notyet';
    return { key: D + (v?.id || q?.id || ap?.id || pid), date: D, pid, reg: p.reg, name: p.name, age: ageOf(p), sex: p.sex || '', cat: p.cat, mobile: p.mobile || '',
      proc: done ? v.services.map(itemText).join(', ') : ap?.reason || procOf(db, pid), planned: !done, appt: ap ? ap.time : '', walkin: !ap, inT, outT, dur: inT && outT ? mins(outT) - mins(inT) : null,
      remarks: v?.remarks || q?.remarks || '', remRef: v ? 'v:' + v.id : q ? 'q:' + q.id : '', pay: sum(db.payments.filter((x) => x.pid === pid && x.date === D), (x) => x.amount), bal: balOn(db, pid, D), owes: bal(db, pid), doc: v?.handled || (st === 'in' ? DOCTOR : ''), st };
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
export function registerRange(db, from, to) {
  const [a, b] = from <= to ? [from, to] : [to, from], out = [];
  for (let d = a, i = 0; d <= b && i < 370; i++, d = addDays(d, 1)) out.push(...registerRows(db, d));
  return out;
}
