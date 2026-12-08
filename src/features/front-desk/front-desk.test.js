import { describe, it, expect, beforeEach } from 'vitest';
import { seed } from '../../core/seed.js';
import { P } from '../../shared/patients.js';
import { bal } from '../billing/balance.js';
import { checkout, coInit } from './checkout.js';
import { addToQueue, setComplaint, todayRows, tq } from './queue.js';

let db;
beforeEach(() => { db = seed(); });

describe('log messages', () => {
  it('checkout names the patient, the amount, how it was paid and the balance', () => {
    const q = tq(db).find((x) => x.status === 'checkout'), name = P(db, q.pid).name;
    const r = checkout(db, { ...coInit(db, q.id), paid: '500', mode: 'UPI', nextMode: 'none' });
    expect(r.msg).toMatch(new RegExp(`^Checkout: ${name} paid ₹500 \\(UPI\\), (balance|advance) ₹`));
    expect(r.msg).toContain(bal(db, q.pid) < 0 ? 'advance' : 'balance');
  });
  it('a checkout with nothing paid says so', () => {
    const q = tq(db).find((x) => x.status === 'checkout');
    expect(checkout(db, { ...coInit(db, q.id), paid: '0', nextMode: 'none' }).msg).toMatch(/paid nothing today, /);
  });
});

describe('today’s complaint', () => {
  it('is saved on the queue entry and shown as the reason on the front desk', () => {
    const p = db.patients.find((x) => !tq(db).some((q) => q.pid === x.id));
    addToQueue(db, p.id, 'Walk-in');
    const q = tq(db).find((x) => x.pid === p.id);
    expect(setComplaint(db, q.id, '  Pain in lower left tooth ').msg).toBe(`Today’s complaint for ${p.name}: Pain in lower left tooth`);
    expect(q.complaint).toBe('Pain in lower left tooth');
    expect(todayRows(db).find((r) => r.id === q.id).reason).toBe('Pain in lower left tooth');
    expect(setComplaint(db, q.id, 'Pain in lower left tooth').ok).toBe(false); // unchanged: nothing logged
    expect(setComplaint(db, q.id, '').ok).toBe(true);
    expect('complaint' in q).toBe(false);
  });
});
