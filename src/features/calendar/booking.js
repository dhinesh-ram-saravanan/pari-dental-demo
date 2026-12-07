import { GONE, slotsFor } from '../../core/constants.js';
import { fmtD, nowT, today, uid } from '../../core/format.js';
import { P } from '../../shared/patients.js';
import { isFittingFor } from '../lab/lab.js';
import { MOBILE, NAME, allocReg, emptyP } from '../registration/validation.js';
import { markBooked } from './followups.js';
// First slot nobody has on that day (and, for today, that has not passed).
export const firstFree = (db, date) => { const taken = SLOT_TAKEN(db, date); const s = slotsFor(date); return s.find((x) => !taken.has(x) && (date !== today() || x > nowT())) || s[0]; };

export function bookAppt(db, pid, date, time, reason) {
  if (db.appointments.some((a) => a.date === date && a.time === time && a.status === 'booked')) return { ok: false, msg: `${time} on ${fmtD(date)} is already booked` };
  const same = db.appointments.find((a) => a.pid === pid && a.date === date && a.status === 'booked');
  if (same) return { ok: false, msg: `${P(db, pid).name} is already booked at ${same.time} that day. Reschedule that booking instead.` };
  const id = 'a' + uid();
  db.appointments.push({ id, pid, date, time, reason, status: 'booked' });
  markBooked(db, pid);
  // booking a patient whose lab work is already in means they have been told
  db.labOrders.forEach((o) => { if (o.status === 'arrived' && isFittingFor({ pid, reason }, o)) o.calledOn = today(); });
  return { ok: true, id, msg: `Booked ${P(db, pid).name} at ${time} on ${fmtD(date)}` };
}

// Book (optionally for a brand-new patient) or move an existing booking.
export function submitBooking(db, f, reschedId) {
  if (reschedId) {
    const old = db.appointments.find((a) => a.id === reschedId);
    if (!old || old.status !== 'booked') return GONE;
    old.status = 'cancelled';
    const r = bookAppt(db, old.pid, f.date, f.time, f.reason);
    if (!r.ok) { old.status = 'booked'; return r; }
    return { ok: true, msg: `Moved to ${f.time} on ${fmtD(f.date)} · ${P(db, old.pid).name}` };
  }
  let pid = f.pid;
  if (pid === 'new') {
    if (db.appointments.some((a) => a.date === f.date && a.time === f.time && a.status === 'booked')) return { ok: false, msg: `${f.time} on ${fmtD(f.date)} is already booked` };
    // families share a mobile: only the same name on the same number is the same person
    let p = db.patients.find((x) => x.mobile === f.newPhone && x.name.toLowerCase() === f.newName.trim().toLowerCase());
    if (!p) { p = { ...emptyP(), id: 'p' + uid(), reg: allocReg(db), created: today(), name: f.newName.trim(), mobile: f.newPhone, emerg: '', sig: false, verified: false, forOther: null }; delete p.consent; db.patients.push(p); }
    pid = p.id;
  }
  return bookAppt(db, pid, f.date, f.time, f.reason);
}

// Tomorrow's booking: the WhatsApp reminder was sent.
export function markReminded(db, id) {
  const a = db.appointments.find((x) => x.id === id);
  if (!a) return { ok: false };
  a.remindedOn = today();
  return { ok: true, msg: `WhatsApp reminder sent to ${P(db, a.pid).name} for ${a.time} on ${fmtD(a.date)}` };
}

export function cancelBooking(db, id) {
  const a = db.appointments.find((x) => x.id === id);
  if (!a || a.status !== 'booked') return GONE;
  a.status = 'cancelled';
  db.labOrders.forEach((o) => { if (o.status === 'arrived' && isFittingFor(a, o)) o.calledOn = ''; }); // the fixing fell through: ring again
  return { ok: true, msg: `Booking cancelled · ${P(db, a.pid).name}, ${a.time} on ${fmtD(a.date)}` };
}

export const SLOT_TAKEN = (db, date) => new Map(db.appointments.filter((a) => a.date === date && a.status === 'booked').map((a) => [a.time, P(db, a.pid)?.name || 'Booked']));
export function validateBooking({ date, time, isNew, newName, newPhone }) {
  const E = {};
  if (!date || date < today()) E.d = 'Choose today or a later date'; else if (date === today() && time <= nowT()) E.d = 'That time has passed';
  if (isNew) { if (!NAME.test((newName || '').trim())) E.n = 'Enter the name'; if (!MOBILE.test(newPhone || '')) E.m = '10 digits, starting 6 to 9'; }
  return E;
}
