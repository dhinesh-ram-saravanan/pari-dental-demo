import { addDays, fmtD, inr, nowT, today } from '../core/format.js';
import { owing, totalDues } from '../features/billing/balance.js';
import { pendingAppr } from '../features/billing/payments.js';
import { callsDue } from '../features/calendar/followups.js';
import { tq } from '../features/front-desk/queue.js';
import { invAlerts, invStatus } from '../features/inventory/inventory.js';
import { labNotCollected, labOverdue, labText, labToCall, labToSend } from '../features/lab/lab.js';
import { remind, waLink } from './contact.js';
import { P } from './patients.js';
export const noteVisible = (db, k) => !db.notes.dismissed[k] && !(db.notes.snooze[k] && db.notes.snooze[k] > today());
export const s = (n) => (n === 1 ? '' : 's');
const stockText = (inv) => `Stock: ${inv.map((i) => `${i.name} (${invStatus(i)[1].toLowerCase()})`).join(', ')}`;

// Notices carry one action as { label, do, arg } (or { label, href }); the page wires `do` to a handler.
export function frontNotices(db) {
  const t = today(), N = [];
  const unv = db.patients.filter((p) => !p.verified);
  if (unv.length) N.push({ k: 'forms:' + unv.map((p) => p.id).join(','), tone: 'warn', text: `${unv.length} new patient form${s(unv.length)} to check: ${unv.map((p) => p.name).join(', ')}`, act: { label: 'Check', do: 'review', arg: unv[0].id } });
  const late = db.appointments.filter((a) => a.date === t && a.status === 'booked' && a.time < nowT());
  if (late.length) N.push({ k: `late:${t}:${late.length}`, tone: 'warn', text: `${late.length} booked patient${s(late.length)} late today: ${late.map((a) => `${P(db, a.pid).name} (${a.time})`).join(', ')}`, act: { label: 'Remind on WhatsApp', href: waLink(P(db, late[0].pid), remind(db, P(db, late[0].pid), t, late[0].reason, late[0].time)) } });
  const co = tq(db).filter((x) => x.status === 'checkout');
  if (co.length) N.push({ k: 'co:' + co.map((x) => x.id).join(','), tone: 'pay', text: `${co.length} patient${s(co.length)} waiting to pay: ${co.map((x) => P(db, x.pid).name).join(', ')}`, act: { label: 'Checkout', do: 'checkout', arg: co[0].id } });
  const dues = owing(db);
  if (dues.length) N.push({ k: 'dues:' + t, tone: 'pay', text: `Pending dues of ${inr(totalDues(db))} from ${dues.length} patients`, act: { label: 'View', do: 'dues' } });
  const calls = callsDue(db), n = (k) => calls.filter((e) => e.kind === k).length;
  const why = [n('lab') && `${n('lab')} lab work arrived`, n('missed') && `${n('missed')} missed a booking`, n('fu') && `${n('fu')} follow-up${s(n('fu'))} due`].filter(Boolean).join(', ');
  if (calls.length) N.push({ k: `fu:${t}:${calls.length}`, tone: 'info', text: `${calls.length} patient${s(calls.length)} to call: ${why}`, act: { label: 'Open calendar', do: 'go', arg: '/calendar' } });
  // a checkout left open on an earlier day would otherwise drop out of sight
  const stale = db.queue.filter((x) => x.status === 'checkout' && x.date < t && P(db, x.pid));
  if (stale.length) N.push({ k: 'oldco:' + stale.map((x) => x.id).join(','), tone: 'pay', text: `${stale.length} checkout${s(stale.length)} not finished from an earlier day: ${stale.map((x) => `${P(db, x.pid).name} (${fmtD(x.date)})`).join(', ')}`, act: { label: 'Checkout', do: 'checkout', arg: stale[0].id } });
  const tm = db.appointments.filter((a) => a.date === addDays(t, 1) && a.status === 'booked');
  const unsent = tm.filter((a) => !a.remindedOn);
  if (unsent.length) N.push({ k: `tmr:${t}:${unsent.length}`, tone: 'info', text: `${unsent.length} of ${tm.length} booked for tomorrow not reminded yet. Each booking has a Remind button.`, act: { label: 'See bookings', do: 'tomorrow' } });
  // visits from an earlier day that were never finished: someone left with the doctor, or never got seen
  const left = db.queue.filter((x) => x.date < t && (x.status === 'in' || x.status === 'waiting') && P(db, x.pid));
  if (left.length) N.push({ k: 'left:' + left.map((x) => x.id).join(','), tone: 'warn', text: `Not finished on an earlier day: ${left.map((x) => `${P(db, x.pid).name} (${x.status === 'in' ? 'was with the doctor' : 'was waiting'}, ${fmtD(x.date)})`).join(', ')}. Clear them, then add the patient to today if they are back.`, act: { label: 'Clear these', do: 'clearLeft' } });
  const ready = labToCall(db);
  if (ready.length) N.push({ k: 'labin:' + ready.map((o) => o.id).join(','), tone: 'pay', text: `Lab work arrived, call for fitting: ${ready.map((o) => `${P(db, o.pid).name} (${labText(o)})`).join(', ')}`, act: { label: 'Call list', do: 'go', arg: '/calendar' } });
  const who = (o) => `${labText(o)} for ${P(db, o.pid).name}`;
  const toSend = labToSend(db);
  if (toSend.length) N.push({ k: 'labsend:' + toSend.map((o) => o.id).join(','), tone: 'warn', text: `Call the lab to collect: ${toSend.map(who).join(', ')}`, act: { label: 'Lab work', do: 'go', arg: '/lab' } });
  const stuck = labNotCollected(db);
  if (stuck.length) N.push({ k: 'labstuck:' + stuck.map((o) => o.id).join(','), tone: 'warn', text: `The lab was told but has not collected: ${stuck.map(who).join(', ')}`, act: { label: 'Lab work', do: 'go', arg: '/lab' } });
  const overdue = labOverdue(db);
  if (overdue.length) N.push({ k: 'lablate:' + overdue.map((o) => o.id).join(','), tone: 'warn', text: `Lab work overdue from the supplier: ${overdue.map((o) => `${labText(o)} for ${P(db, o.pid).name}`).join(', ')}`, act: { label: 'Lab work', do: 'go', arg: '/lab' } });
  const inv = invAlerts(db);
  if (inv.length) N.push({ k: 'inv:' + inv.map((i) => i.id + invStatus(i)[1]).join(','), tone: 'warn', text: stockText(inv), act: { label: 'Inventory', do: 'go', arg: '/inventory' } });
  const ap = pendingAppr(db);
  if (ap.length) N.push({ k: 'appr:' + ap.map((a) => a.id).join(','), tone: 'info', text: `${ap.length} price change${s(ap.length)} waiting for the doctor’s approval`, act: null });
  return N;
}

export function doctorNotices(db) {
  const N = [];
  pendingAppr(db).forEach((a) => N.push({ k: 'appr:' + a.id, tone: 'warn', text: `Reception charged ${inr(a.price)} for ${a.name} (${P(db, a.pid)?.name || 'patient'}, ${fmtD(a.date)}; list ${inr(a.old)}). Make it the default?`, act: { label: 'Approve', do: 'approve', arg: a.id }, act2: { label: 'Keep ' + inr(a.old), do: 'keep', arg: a.id }, nodismiss: true }));
  const inv = invAlerts(db);
  if (inv.length) N.push({ k: 'dinv:' + inv.map((i) => i.id + invStatus(i)[1]).join(','), tone: 'warn', text: stockText(inv), act: { label: 'Inventory', do: 'go', arg: '/inventory' } });
  const od = db.cases.filter((c) => c.status === 'open' && c.ortho).filter((c) => { const last = db.visits.filter((v) => v.caseId === c.id).map((v) => v.date).sort().pop(); return last && last < addDays(today(), -40); });
  if (od.length) N.push({ k: 'orth:' + today(), tone: 'info', text: `${od.length} ortho patient${s(od.length)} not seen for over 40 days: ${od.map((c) => P(db, c.pid).name).join(', ')}`, act: null });
  const ready = labToCall(db);
  if (ready.length) N.push({ k: 'dlab:' + ready.map((o) => o.id).join(','), tone: 'info', text: `Lab work arrived, reception is calling for fitting: ${ready.map((o) => `${labText(o)} for ${P(db, o.pid).name}`).join(', ')}`, act: { label: 'Lab work', do: 'go', arg: '/lab' } });
  const dues = owing(db);
  if (dues.length) N.push({ k: 'ddues:' + today(), tone: 'pay', text: `${inr(totalDues(db))} pending from ${dues.length} patients`, act: { label: 'See who', do: 'kpi', arg: 'dues' } });
  return N;
}
