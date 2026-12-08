import { addDays, fmtS, today } from '../../core/format.js';
import { atLab, fittingBooked, labText, labToCall, missedFixing } from '../lab/lab.js';
import { P, itemText, pendingPlan } from '../../shared/patients.js';
// A visit carries its follow-up: fu = pending (to call) → contacted (called) → booked / done (closed).
export const openFU = (db) => db.visits.filter((v) => v.nextVisit && v.fu && v.fu !== 'done');
// "Booked" only counts while the patient still has a booking ahead. A cancelled or missed
// appointment puts them back on the call list instead of losing them.
const upcoming = (db) => new Set(db.appointments.filter((a) => a.status === 'booked' && a.date >= today()).map((a) => a.pid));
const waitingForCall = (db) => { const up = upcoming(db); return openFU(db).filter((v) => !(v.fu === 'booked' && up.has(v.pid))); };
export const dueFU = (db) => waitingForCall(db).filter((v) => v.nextVisit <= today());
// already coming: a booking from today on, or a place in today's queue
const coming = (db) => new Set([...upcoming(db), ...db.queue.filter((q) => q.date === today() && q.status !== 'done' && q.status !== 'left').map((q) => q.pid)]);

export function callLists(db) {
  const open = waitingForCall(db).filter((v) => v.nextVisit <= addDays(today(), 7));
  return {
    toCall: open.filter((v) => v.fu !== 'contacted').sort((a, b) => a.nextVisit.localeCompare(b.nextVisit)),
    called: open.filter((v) => v.fu === 'contacted').sort((a, b) => (b.calledOn || '').localeCompare(a.calledOn || '')),
  };
}
// Everyone reception has to ring, from three sources, one line per patient:
//   lab    – their crown/denture has arrived and no fixing is booked
//   missed – they had a booking on an earlier day and did not come
//   fu     – the doctor asked for a next visit and none is booked
//   plan   – treatment planned but not done for over two weeks (oldest first, so the list does not flood)
// → { toCall, called }, each entry { key, kind, id, pid, reason, due, calledOn }
export function callEntries(db) {
  const t = today(), seen = new Set(), out = [], here = coming(db);
  // arrived lab work is the one exception: the patient is told even when a fixing is booked (they may come sooner)
  const add = (e) => { if (!seen.has(e.pid) && db.patients.some((p) => p.id === e.pid) && (e.kind === 'lab' || !here.has(e.pid))) { seen.add(e.pid); out.push(e); } };
  labToCall(db).forEach((o) => {
    const a = fittingBooked(db, o), x = missedFixing(db, o); // booked at the measurement checkout: tell them it is in, they may come sooner
    // a missed fixing puts them back on "To call", even though booking it had marked them as told
    add({ key: 'lab:' + o.id, kind: 'lab', id: o.id, pid: o.pid, apptId: a?.id, reason: `${labText(o)} has arrived, ${a ? `fixing is on ${a.date.slice(8)}/${a.date.slice(5, 7)}: offer an earlier slot` : x ? `missed the fixing on ${x.date.slice(8)}/${x.date.slice(5, 7)}: book again` : 'book the fixing'}`, book: `${labText(o)} fixing`, due: o.arrivedOn || t, calledOn: x && (o.calledOn || '') < x.date ? '' : o.calledOn || '' });
  });
  db.appointments.filter((a) => a.status === 'booked' && a.date < t).sort((a, b) => b.date.localeCompare(a.date))
    .forEach((a) => add({ key: 'missed:' + a.id, kind: 'missed', id: a.id, pid: a.pid, reason: `Did not come on ${a.date.slice(8)}/${a.date.slice(5, 7)}${a.reason ? ' · ' + a.reason : ''}`, book: a.reason, due: a.date, calledOn: a.calledOn || '' }));
  // no point ringing someone whose crown is still with the supplier: they are called when it arrives
  const withLab = new Set(db.labOrders.filter(atLab).map((o) => o.pid));
  waitingForCall(db).filter((v) => v.nextVisit <= addDays(t, 7) && !withLab.has(v.pid)).sort((a, b) => a.nextVisit.localeCompare(b.nextVisit))
    .forEach((v) => add({ key: 'fu:' + v.id, kind: 'fu', id: v.id, pid: v.pid, reason: v.nextReason || 'Check-up', book: v.nextReason, due: v.nextVisit, calledOn: v.fu === 'contacted' ? v.calledOn || t : '' }));
  pendingPlan(db).filter((x) => x.since <= addDays(t, -14) && !x.noCallOn && !withLab.has(x.pid))
    .forEach((x) => add({ key: 'plan:' + x.id, kind: 'plan', id: x.id, caseId: x.caseId, pid: x.pid, reason: `${itemText(x)} · advised ${fmtS(x.since)}`, book: itemText(x), due: x.since, calledOn: x.calledOn || '' }));
  const first = { lab: 0, missed: 1, fu: 2, plan: 3 };
  return {
    toCall: out.filter((e) => !e.calledOn).sort((a, b) => first[a.kind] - first[b.kind] || a.due.localeCompare(b.due)),
    called: out.filter((e) => e.calledOn).sort((a, b) => b.calledOn.localeCompare(a.calledOn)),
  };
}
// Entries reception should act on now (not ones due later this week). Treatment still to do is not urgent, so it is left out of the count.
export const callsDue = (db) => callEntries(db).toCall.filter((e) => e.due <= today() && e.kind !== 'plan');
const target = (db, e) => (e.kind === 'plan' ? db.cases.find((c) => c.id === e.caseId)?.items || [] : e.kind === 'fu' ? db.visits : e.kind === 'lab' ? db.labOrders : db.appointments).find((x) => x.id === e.id);
export function entryCalled(db, e, on = true) {
  const x = target(db, e);
  if (!x) return { ok: false };
  if (e.kind === 'fu') Object.assign(x, on ? { fu: 'contacted', calledOn: today() } : { fu: 'pending', calledOn: null });
  else x.calledOn = on ? today() : '';
  const name = P(db, e.pid)?.name;
  return { ok: true, msg: !on ? `${name} moved back to “To call”` : e.apptId ? `Told ${name}. The fixing stays as booked.` : `Called ${name}. Moved to “Called, not booked yet”` };
}
// "No visit needed": the follow-up is closed, the missed booking is written off, or the planned treatment stops being chased
// (it stays planned on the record). Lab items are closed from Lab work.
export function entryClose(db, e) {
  const x = target(db, e);
  if (!x) return { ok: false };
  if (e.kind === 'fu') x.fu = 'done'; else if (e.kind === 'missed') x.status = 'missed'; else if (e.kind === 'plan') x.noCallOn = today();
  return { ok: true, msg: `${P(db, e.pid)?.name} removed from the call list. No visit needed.` };
}

const V = (db, id) => db.visits.find((v) => v.id === id);
export const markCalled = (db, id) => Object.assign(V(db, id), { fu: 'contacted', calledOn: today() });
export const moveBack = (db, id) => Object.assign(V(db, id), { fu: 'pending', calledOn: null });
export const closeFU = (db, id) => Object.assign(V(db, id), { fu: 'done' });
// Booking a patient clears them from both call lists.
// Planned treatment is called afresh if it is still not done after that visit.
export function markBooked(db, pid) {
  db.visits.filter((v) => v.pid === pid && v.fu && v.fu !== 'done').forEach((v) => { v.fu = 'booked'; });
  db.cases.filter((c) => c.pid === pid).forEach((c) => c.items.forEach((x) => { if (x.calledOn) x.calledOn = ''; }));
}
