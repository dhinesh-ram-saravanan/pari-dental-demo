import { DOCTOR, GONE } from '../../core/constants.js';
import { addDays, inr, sum, today, uid } from '../../core/format.js';
import { P } from '../../shared/patients.js';
import { bal, priceApprovals } from '../billing/balance.js';
import { bookAppt, firstFree, validateBooking } from '../calendar/booking.js';
import { labDue, labText } from '../lab/lab.js';
export function coInit(db, qid) {
  const x = db.queue.find((y) => y.id === qid), v = db.visits.find((y) => y.id === x.visitId);
  // Lab work: the fixing is booked now, allowing the lab its 5 working days (Monday to Friday).
  const lab = db.labOrders.find((o) => o.pid === x.pid && o.status === 'new' && o.measuredOn === v.date && v.services.some((s) => s.step === 'Measurement taken' && s.name === o.name));
  const date = lab ? labDue(today()) : addDays(today(), +(v.suggest || 7));
  return { qid, lines: v.services.map((s) => ({ ...s })), paid: '', mode: db.clinic.lastMode || 'UPI', handled: DOCTOR, nextMode: v.suggest || lab ? 'book' : 'none', date, time: firstFree(db, date), reason: lab ? `${labText(lab)} fixing` : v.nextReason || '' };
}

export function checkout(db, co) {
  const x = db.queue.find((y) => y.id === co.qid), v = x && db.visits.find((y) => y.id === x.visitId);
  if (!v || x.status !== 'checkout') return GONE;
  const p = P(db, x.pid), paid = +co.paid || 0;
  if (!Number.isInteger(paid) || co.lines.some((l) => l.price !== null && !Number.isInteger(l.price))) return { ok: false, msg: 'Use whole rupees, without paise' };
  if (co.lines.some((l) => l.price === null)) return { ok: false, msg: 'Enter the price for every treatment' };
  if (co.lines.some((l) => !(l.price >= 0))) return { ok: false, msg: 'A price cannot be less than 0' };
  if (co.paid !== '' && !(paid >= 0)) return { ok: false, msg: 'The amount received cannot be less than 0' };
  if (co.paid === '') return { ok: false, msg: 'Enter the amount received (0 if nothing today)' };
  if (co.nextMode !== 'none' && (!co.date || co.date < today())) return { ok: false, msg: 'Choose today or a later date for the next visit' };
  if (co.nextMode === 'book' && validateBooking({ date: co.date, time: co.time }).d) return { ok: false, msg: 'That time has already passed. Choose a later slot.' };
  if (co.nextMode === 'book') { const r = bookAppt(db, p.id, co.date, co.time, co.reason); if (!r.ok) return r; v.bookedAppt = r.id; }
  priceApprovals(db, co.lines, p.id, today()).forEach((a) => db.approvals.push({ id: uid(), ...a }));
  Object.assign(v, { services: co.lines, total: sum(co.lines, (l) => l.price), handled: co.handled, stage: 'closed' });
  if (paid > 0) db.payments.push({ id: uid(), pid: p.id, visitId: v.id, date: today(), amount: paid, mode: co.mode });
  if (co.nextMode === 'none') Object.assign(v, { nextVisit: null, fu: null });
  else Object.assign(v, { nextVisit: co.date, nextReason: co.reason, fu: co.nextMode === 'book' ? 'booked' : 'pending' });
  x.status = 'done';
  db.clinic.lastMode = co.mode;
  const b = bal(db, p.id);
  return { ok: true, msg: `Checkout: ${p.name} paid ${paid ? `${inr(paid)} (${co.mode})` : 'nothing today'}, ${b < 0 ? 'advance ' + inr(-b) : 'balance ' + inr(b)}` };
}

// Reception saved a checkout with a mistake: open it again. The payment and the booking made at that checkout are undone.
export function reopenCheckout(db, qid) {
  const q = db.queue.find((x) => x.id === qid), v = q && db.visits.find((y) => y.id === q.visitId);
  if (!v || q.status !== 'done' || q.date !== today()) return GONE;
  db.payments = db.payments.filter((x) => x.visitId !== v.id);
  const ap = v.bookedAppt && db.appointments.find((a) => a.id === v.bookedAppt);
  if (ap?.status === 'booked') ap.status = 'cancelled';
  Object.assign(v, { stage: 'checkout', nextVisit: null, fu: null }); delete v.bookedAppt;
  q.status = 'checkout';
  return { ok: true, msg: `Checkout reopened for ${P(db, q.pid).name}. Enter the payment again.` };
}
