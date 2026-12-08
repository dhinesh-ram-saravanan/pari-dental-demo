import { GONE } from '../../core/constants.js';
import { nowT, today, uid } from '../../core/format.js';
import { P, itemText, procOf } from '../../shared/patients.js';
export function addToQueue(db, pid, source, apptId) {
  const t = today(), p = P(db, pid);
  if (tq(db).some((x) => x.pid === pid && x.status !== 'done')) return { ok: false, msg: `${p.name} is already in today’s queue` };
  const token = Math.max(0, ...tq(db).map((x) => x.token)) + 1;
  const ap = apptId ? db.appointments.find((a) => a.id === apptId) : db.appointments.find((a) => a.pid === pid && a.date === t && a.status === 'booked');
  if (ap) { ap.status = 'checked-in'; source = 'Appointment'; }
  db.queue.push({ id: 'q' + uid(), date: t, token, pid, time: nowT(), source, status: 'waiting' });
  return { ok: true, token, msg: `Token ${token}: ${p.name} added to the queue` };
}

// One patient with the doctor at a time (reception, or the doctor working alone).
export function sendIn(db, qid) {
  const cur = curQ(db);
  if (cur) return { ok: false, msg: `The doctor is still with ${P(db, cur.pid).name}. Wait for the hand-over.` };
  const q = db.queue.find((x) => x.id === qid);
  if (!q || q.status !== 'waiting') return GONE;
  q.status = 'in'; q.inTime = nowT();
  return { ok: true, msg: `${P(db, q.pid).name} sent in to the doctor` };
}

// Queue entries from earlier days that never finished (patient left, or the visit was never handed over).
export function clearLeftOver(db) {
  const left = db.queue.filter((x) => x.date < today() && (x.status === 'in' || x.status === 'waiting'));
  left.forEach((x) => { x.status = 'left'; });
  return { ok: true, msg: `${left.length} unfinished visit${left.length === 1 ? '' : 's'} from earlier days cleared${left.length ? ': ' + left.map((x) => P(db, x.pid).name).join(', ') : ''}` };
}
// A waiting patient who left, or was added by mistake.
export function removeFromQueue(db, qid) {
  const q = db.queue.find((x) => x.id === qid);
  if (!q || q.status !== 'waiting') return GONE;
  db.queue = db.queue.filter((x) => x.id !== qid);
  const ap = db.appointments.find((a) => a.pid === q.pid && a.date === q.date && a.status === 'checked-in');
  if (ap) ap.status = 'booked';
  return { ok: true, msg: `${P(db, q.pid).name} removed from today’s queue` };
}
// Today's complaint, typed by whoever adds the patient to today; the doctor sees it on the consult.
export function setComplaint(db, qid, text) {
  const q = db.queue.find((x) => x.id === qid), t = text.trim();
  if (q && t === (q.complaint || '')) return { ok: false }; // left the box without changing it
  if (!q || q.status !== 'waiting') return GONE;
  if (t) q.complaint = t; else delete q.complaint;
  const n = P(db, q.pid).name;
  return { ok: true, msg: t ? `Today’s complaint for ${n}: ${t}` : `Today’s complaint cleared for ${n}` };
}
// Sent in by mistake: back to the waiting list.
export function backToWaiting(db, qid) {
  const q = db.queue.find((x) => x.id === qid);
  if (!q || q.status !== 'in') return GONE;
  q.status = 'waiting'; delete q.inTime;
  return { ok: true, msg: `${P(db, q.pid).name} moved back to waiting` };
}
export const tq = (db) => db.queue.filter((x) => x.date === today());
export const curQ = (db) => tq(db).find((x) => x.status === 'in');
// What the patient is here for: today's complaint, else the booking reason, else the next planned item, else the old complaint.
// After the doctor hands over, the row says what was done today.
const visitText = (db, x) => { const v = x.visitId && db.visits.find((y) => y.id === x.visitId); return v?.services.length ? v.services.map(itemText).join(', ') : ''; };
// Today's single list: everyone in the queue plus bookings not yet arrived.
export function todayRows(db) {
  const t = today(), rows = [];
  tq(db).forEach((x) => { const ap = db.appointments.find((a) => a.pid === x.pid && a.date === t && a.status !== 'booked' && a.status !== 'cancelled'); rows.push({ k: 'q', id: x.id, pid: x.pid, time: x.time, token: x.token, st: x.status, src: x.source, inTime: x.inTime, complaint: x.complaint, reason: visitText(db, x) || x.complaint || procOf(db, x.pid, ap?.reason) }); });
  db.appointments.filter((a) => a.date === t && a.status === 'booked').forEach((a) => rows.push({ k: 'a', id: a.id, pid: a.pid, time: a.time, st: 'notyet', src: 'Appointment', reason: procOf(db, a.pid, a.reason) }));
  const o = { in: 0, checkout: 1, waiting: 2, notyet: 3, done: 4 };
  return rows.sort((a, b) => o[a.st] - o[b.st] || a.time.localeCompare(b.time));
}
export const nextWaiting = (db) => todayRows(db).filter((r) => r.st === 'waiting').sort((a, b) => a.token - b.token)[0];
