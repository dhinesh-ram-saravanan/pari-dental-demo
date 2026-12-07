import { GONE } from '../../core/constants.js';
import { inr, today, uid } from '../../core/format.js';
import { P, SV } from '../../shared/patients.js';
import { bal } from './balance.js';
export function payDue(db, pid, amount, mode) {
  if (!(+amount > 0) || !Number.isInteger(+amount)) return { ok: false, msg: 'Enter an amount in whole rupees' };
  if (+amount > bal(db, pid)) return { ok: false, msg: `That is more than the balance of ${inr(bal(db, pid))}` };
  db.payments.push({ id: uid(), pid, visitId: null, date: today(), amount: +amount, mode });
  return { ok: true, msg: `${inr(+amount)} collected from ${P(db, pid).name}` };
}

// A payment towards the balance that was entered wrongly.
export function deletePayment(db, id) {
  const x = db.payments.find((y) => y.id === id);
  if (!x || x.visitId) return GONE;
  db.payments = db.payments.filter((y) => y.id !== id);
  return { ok: true, msg: `Payment of ${inr(x.amount)} (${x.mode}) from ${P(db, x.pid).name} removed` };
}

export function decideApproval(db, id, approve) {
  const ap = db.approvals.find((x) => x.id === id);
  if (!ap || ap.status !== 'pending') return GONE;
  ap.status = approve ? 'approved' : 'kept';
  if (approve) SV(db, ap.svcId).price = ap.price;
  const who = P(db, ap.pid)?.name || 'a patient';
  return { ok: true, msg: approve ? `${ap.name} is now ${inr(ap.price)} (as charged to ${who})` : `${ap.name} stays at ${inr(ap.old)} (${who} was charged ${inr(ap.price)})` };
}

export const pendingAppr = (db) => db.approvals.filter((a) => a.status === 'pending');
