import { addDays, today, uid } from '../../core/format.js';
// Lab work: crowns, dentures, aligners and the like are made by an outside supplier.
// The app only tracks three steps: measurement taken (waiting for the supplier) → arrived → fitted.

// Every step is tracked, in the order it happens at the clinic:
//   new      measurement taken by the doctor; reception has to call the lab
//   called   the lab has been told and will send someone to collect
//   picked   the lab has collected it; due back in 5 lab working days
//   arrived  back at the clinic; the patient is told and comes for the fitting
//   fitted   done
export const LAB_STAGE = { new: 'Call the lab', called: 'Waiting for pickup', picked: 'With the lab', arrived: 'Back, to be fixed', fitted: 'Fixed', cancelled: 'Cancelled' };
export const atLab = (o) => o.status === 'new' || o.status === 'called' || o.status === 'picked'; // not back yet
// The lab collects and returns on weekdays only: n working days after `from`.
export function labDue(from, n = 5) { let d = from; while (n > 0) { d = addDays(d, 1); const wd = new Date(d + 'T00:00:00').getDay(); if (wd !== 0 && wd !== 6) n--; } return d; }
export const labOpen = (db) => db.labOrders.filter((o) => atLab(o) || o.status === 'arrived');
export const labFor = (db, pid) => labOpen(db).filter((o) => o.pid === pid);
export const labToSend = (db) => db.labOrders.filter((o) => o.status === 'new');
// told yesterday or earlier and still not collected: chase the lab
export const labNotCollected = (db) => db.labOrders.filter((o) => o.status === 'called' && o.calledLabOn < today());
export const labOverdue = (db) => db.labOrders.filter((o) => atLab(o) && o.expected && o.expected < today());
// the fitting booking for this item: same patient, and the reason names the item (e.g. "PFM crown 46 fitting")
export const isFittingFor = (a, o) => a.pid === o.pid && (a.reason || '').toLowerCase().includes(o.name.toLowerCase());
export const fittingBooked = (db, o) => db.appointments.find((a) => a.status === 'booked' && a.date >= today() && isFittingFor(a, o));
// Arrived, and reception still has to ring: either to say it has come (they may want an earlier slot)
// or because no fitting is booked. Not while the patient is already in today's queue.
export const labToCall = (db) => db.labOrders.filter((o) => o.status === 'arrived' && (!o.calledOn || !fittingBooked(db, o)) && !db.queue.some((q) => q.pid === o.pid && q.date === today() && q.status !== 'done'));
// Back at the clinic, a fixing date has passed without the patient coming (still booked, or marked missed),
// and nothing new is booked yet → that appointment (the latest one), else undefined.
export const missedFixing = (db, o) => (o.status !== 'arrived' || fittingBooked(db, o) ? undefined
  : db.appointments.filter((a) => (a.status === 'booked' || a.status === 'missed') && a.date < today() && isFittingFor(a, o)).sort((a, b) => b.date.localeCompare(a.date))[0]);
const dm = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
// whole days from d to today
export const daysSince = (d) => Math.round((new Date(today() + 'T00:00:00') - new Date(d + 'T00:00:00')) / 864e5);
const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
// One plain line for the patient's record, e.g. "Measured 07/12 · at Precision Dental Lab · due back 14/12"
export function labStatusLine(db, o) {
  const what = [workText(o), o.shade && `shade ${o.shade}`, atLab(o) && o.urgent && 'urgent'].filter(Boolean).join(', ');
  const m = `Measured ${dm(o.measuredOn)}${what ? ' · ' + what : ''}`, w = what ? ' · ' + what : '';
  if (o.status === 'new') return `${m} · lab not told yet`;
  if (o.status === 'called') return `${m} · lab told, waiting for pickup`;
  if (o.status === 'picked') return [m, o.lab ? `at ${o.lab}` : 'with the lab', o.expected && `due back ${dm(o.expected)}${o.expected < today() ? ', overdue' : ''}`].filter(Boolean).join(' · ');
  if (o.status === 'arrived') {
    const x = missedFixing(db, o), a = fittingBooked(db, o), n = daysSince(o.arrivedOn);
    return `Back ${dm(o.arrivedOn)}${n > 0 ? ` (${days(n)} ago)` : ''}${w} · ${x ? `missed fixing on ${dm(x.date)}` : a ? `fixing booked ${dm(a.date)}` : o.calledOn ? 'patient told, fixing not booked' : 'patient not told yet'}`;
  }
  return o.status === 'fitted' ? `Fixed ${dm(o.fittedOn)}${w}` : 'Cancelled';
}
// The trail shown on each item: [label, date or '', done]
export function labTrail(db, o) {
  const a = fittingBooked(db, o), x = missedFixing(db, o), back = o.status === 'arrived' || o.status === 'fitted';
  return [['Measured', o.measuredOn, true], ['Lab told', o.calledLabOn, o.status !== 'new'], ['Picked up', o.pickedOn, !['new', 'called'].includes(o.status)],
    [back ? 'Back' : 'Due back', back ? o.arrivedOn : o.expected, back], ['Patient told', o.calledOn, !!o.calledOn], x ? ['Missed fixing', x.date, false] : [a && o.status !== 'fitted' ? 'Fixing booked' : 'Fixed', o.status === 'fitted' ? o.fittedOn : a?.date || '', o.status === 'fitted']];
}
export const labText = (o) => o.name + (o.teeth?.length ? ' ' + o.teeth.join(',') : '');
// for messages and the log: "PFM crown 46 for Ashok Rajan"
const itemFor = (db, o) => `${labText(o)} for ${db.patients.find((p) => p.id === o.pid)?.name || 'a patient'}`;

// The key details of the lab's paper order form (the clinic still fills the form itself).
export const WORK_TYPES = ['PFM', 'E-max', 'Zirconia', 'Implant', 'Others'];
export const SENT_WITH = ['Impression', 'Opposing', 'Bite', 'Photos'];
export const labNames = (db) => [...new Set(db.labOrders.map((o) => o.lab).filter(Boolean))];
const toothList = (t) => (Array.isArray(t) ? t : (t || '').split(/[ ,]+/).filter(Boolean));
// What "Impression taken" starts with: the last lab used, the work type used last for this treatment, 5 lab working days.
export function impressionDefaults(db, { svc, teeth }) {
  const prev = [...db.labOrders].reverse(), last = prev.find((o) => o.svcId === svc?.id && o.lab) || prev.find((o) => o.lab);
  const work = prev.find((o) => o.svcId === svc?.id && o.work)?.work || (/implant/i.test(svc?.name || '') ? 'Implant' : 'PFM');
  return { lab: last?.lab || '', work, workNote: '', teeth: toothList(teeth).join(', '), shade: '', expected: labDue(today()), urgent: false, sent: ['Impression'], notes: '' };
}
// → { field: message }; `from` is the day the impression was taken
export function labOrderErrors(f, from = today()) {
  const E = {}, bad = f.teeth != null && toothList(f.teeth).find((n) => !/^([1-4][1-8]|[5-8][1-5])$/.test(n));
  if (bad) E.teeth = `“${bad}” is not a tooth number`;
  if (f.work != null && !WORK_TYPES.includes(f.work)) E.work = 'Choose the work type';
  if (f.expected && f.expected < from) E.expected = 'Cannot be before the impression';
  return E;
}
const DETAILS = ['lab', 'work', 'workNote', 'shade', 'expected', 'urgent', 'sent', 'notes'];
const clean = (f) => Object.fromEntries(DETAILS.filter((k) => k in f).map((k) => [k, k === 'urgent' ? !!f[k] : k === 'sent' ? [...(f[k] || [])] : (f[k] || '').trim()]));
// "PFM: Economic", "Others: Cast partial denture"
export const workText = (o) => [o.work, o.workNote].filter(Boolean).join(': ');

// details: what ImpressionForm saves; any left out take the defaults above
export function createLabOrder(db, { pid, svc, teeth, caseId, itemId, details = {} }) {
  const f = { ...impressionDefaults(db, { svc, teeth }), ...details };
  const o = { id: 'l' + uid(), pid, svcId: svc.id, name: svc.name, teeth: toothList(f.teeth), caseId, itemId, measuredOn: today(), status: 'new', calledLabOn: '', pickedOn: '', ...clean(f), cost: '', arrivedOn: '', fittedOn: '' };
  db.labOrders.push(o);
  return o;
}
// Reception adds an item by hand, e.g. a measurement taken before the app was in use.
// Nothing is charged here; billing stays with the visit and checkout. → { field: message }
export function labItemErrors(db, f) {
  const E = {};
  if (!db.patients.some((p) => p.id === f.pid)) E.pid = 'Choose the patient';
  if (!db.services.some((s) => s.id === f.svcId)) E.svcId = 'Choose what is being made';
  const bad = (f.teeth || '').split(/[ ,]+/).filter(Boolean).find((n) => !/^([1-4][1-8]|[5-8][1-5])$/.test(n));
  if (bad) E.teeth = `“${bad}” is not a tooth number`;
  if (!f.measuredOn || f.measuredOn > today()) E.measuredOn = 'Use today or an earlier date';
  if (f.expected && f.measuredOn && f.expected < f.measuredOn) E.expected = 'Cannot be before the measurement';
  if (!E.pid && !E.svcId && labOpen(db).some((o) => o.pid === f.pid && o.svcId === f.svcId && o.teeth.join() === (f.teeth || '').split(/[ ,]+/).filter(Boolean).join())) E.svcId = 'This is already on the list for this patient';
  return E;
}
export function addLabItem(db, f) {
  if (Object.keys(labItemErrors(db, f)).length) return { ok: false, msg: 'Please check the highlighted fields' };
  const s = db.services.find((x) => x.id === f.svcId);
  const o = { id: 'l' + uid(), pid: f.pid, svcId: s.id, name: s.name, teeth: (f.teeth || '').split(/[ ,]+/).filter(Boolean), caseId: null, itemId: null, measuredOn: f.measuredOn, status: 'picked', calledLabOn: f.measuredOn, pickedOn: f.measuredOn, lab: (f.lab || '').trim(), expected: f.expected || '', cost: '', arrivedOn: '', fittedOn: '', byHand: true };
  db.labOrders.push(o);
  return { ok: true, id: o.id, msg: `${labText(o)} added for ${db.patients.find((p) => p.id === f.pid).name}` };
}
const find = (db, id) => db.labOrders.find((o) => o.id === id);
// Order details (lab, work type, shade, due date, urgent…) and what the supplier charges (booked once as a Lab expense).
export function setLabDetails(db, id, f) {
  const o = find(db, id), { cost } = f;
  if (!o) return { ok: false, msg: 'That lab item was changed on another screen' };
  const E = labOrderErrors({ ...f, teeth: undefined }, o.measuredOn);
  if (Object.keys(E).length) return { ok: false, msg: Object.values(E)[0] };
  Object.assign(o, clean(f));
  if (cost !== '' && cost != null && +cost > 0 && !o.expenseId) {
    o.expenseId = uid(); o.cost = +cost;
    db.expenses.push({ id: o.expenseId, date: today(), category: 'Lab', item: `${labText(o)} · lab work`, amount: +cost, vendor: o.lab });
  }
  return { ok: true, msg: `Lab details saved: ${itemFor(db, o)}` };
}
const GONE = { ok: false, msg: 'That lab item was changed on another screen' };
// One step forward: lab told → picked up → back at the clinic.
export function advanceLab(db, id) {
  const o = find(db, id), t = today();
  if (!o || !atLab(o)) return GONE;
  if (o.status === 'new') { Object.assign(o, { status: 'called', calledLabOn: t }); return { ok: true, msg: `Lab told about ${itemFor(db, o)}. Mark it picked up when they collect it.` }; }
  if (o.status === 'called') { Object.assign(o, { status: 'picked', pickedOn: t, expected: [o.expected || '', labDue(t)].sort().at(-1) }); /* a later date the doctor set stays */ return { ok: true, msg: `${itemFor(db, o)} picked up by the lab. Due back in 5 working days.` }; }
  return markArrived(db, id);
}
// Back at the clinic (from any earlier step, filling in the dates that were skipped).
export function markArrived(db, id) {
  const o = find(db, id), t = today();
  if (!o || !atLab(o)) return GONE;
  Object.assign(o, { status: 'arrived', calledLabOn: o.calledLabOn || t, pickedOn: o.pickedOn || t, arrivedOn: t, calledOn: '' });
  return { ok: true, msg: `${itemFor(db, o)} is back. Tell the patient: they are on the call list.` };
}
// One step back, for a button pressed by mistake.
export function backLab(db, id) {
  const o = find(db, id);
  if (!o) return GONE;
  if (o.status === 'arrived') Object.assign(o, { status: 'picked', arrivedOn: '', calledOn: '' });
  else if (o.status === 'picked') Object.assign(o, { status: 'called', pickedOn: '' });
  else if (o.status === 'called') Object.assign(o, { status: 'new', calledLabOn: '' });
  else return GONE;
  return { ok: true, msg: `${itemFor(db, o)} moved back to “${LAB_STAGE[o.status]}”` };
}
export function cancelLab(db, id) {
  const o = find(db, id);
  if (!o) return GONE;
  o.status = 'cancelled';
  return { ok: true, msg: `Lab item cancelled: ${itemFor(db, o)}` };
}
// Reception has told the patient it is back.
export function markTold(db, id) {
  const o = find(db, id);
  if (!o || o.status !== 'arrived') return GONE;
  o.calledOn = today();
  return { ok: true, msg: `Patient told: ${itemFor(db, o)} is back` };
}
