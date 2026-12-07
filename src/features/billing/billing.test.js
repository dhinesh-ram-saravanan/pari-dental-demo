import { describe, it, expect, beforeEach } from 'vitest';
import { today } from '../../core/format.js';
import { seed } from '../../core/seed.js';
import { bal, balBefore, balOn, priceApprovals, sheetRows } from './balance.js';
import { decideApproval, deletePayment, payDue } from './payments.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });
const t = today();

describe('balance and part payments', () => {
  const mk = () => ({ visits: [{ id: 'v1', pid: 'a', date: '2026-01-01', total: 5000, services: [{ name: 'RCT', teeth: ['36'] }] }, { id: 'v2', pid: 'a', date: '2026-01-10', total: 4000, services: [{ name: 'Crown', teeth: [] }] }],
    payments: [{ id: 'x1', pid: 'a', visitId: 'v1', date: '2026-01-01', amount: 2000, mode: 'Cash' }, { id: 'x2', pid: 'a', visitId: null, date: '2026-01-05', amount: 1000, mode: 'UPI' }] });
  it('carries the unpaid part forward', () => {
    const d = mk();
    expect(bal(d, 'a')).toBe(6000);
    expect(balBefore(d, 'a', 'v2')).toBe(2000);
    expect(balOn(d, 'a', '2026-01-01')).toBe(3000);
    expect(balOn(d, 'a', '2026-01-05')).toBe(2000);
    expect(bal(d, 'nobody')).toBe(0);
  });
  it('builds the record sheet with a running balance', () => {
    const rows = sheetRows(mk(), 'a');
    expect(rows.map((r) => r.balance)).toEqual([3000, 2000, 6000]);
    expect(rows[0].text).toBe('36 RCT');
    expect(rows[1].text).toMatch(/Payment towards balance \(UPI\)/);
  });
  it('collecting a due reduces the balance and rejects zero', () => {
    const owes = db.patients.find((p) => bal(db, p.id) > 0), before = bal(db, owes.id);
    expect(payDue(db, owes.id, 0, 'Cash').ok).toBe(false);
    expect(payDue(db, owes.id, 500, 'Cash').ok).toBe(true);
    expect(bal(db, owes.id)).toBe(before - 500);
  });
});

describe('price approval trigger', () => {
  const lines = (price) => [{ name: 'Composite filling', teeth: [], price }];
  it('raises one approval when the price differs from the list', () => {
    expect(priceApprovals(db, lines(1200), 'p1', t)).toEqual([]);
    const a = priceApprovals(db, lines(1000), 'p1', t);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ name: 'Composite filling', old: 1200, price: 1000, status: 'pending' });
  });
  it('does not duplicate a pending approval or flag unknown services', () => {
    expect(priceApprovals(db, [{ name: 'Scaling & polishing', teeth: [], price: 900 }], 'p1', t)).toEqual([]); // seed already has one pending
    expect(priceApprovals(db, [...lines(1000), ...lines(900)], 'p1', t)).toHaveLength(1);
    expect(priceApprovals(db, [{ name: 'Something new', teeth: [], price: 5 }], 'p1', t)).toEqual([]);
  });
  it('approving makes it the default; keeping leaves the list price', () => {
    const [a] = db.approvals, svc = db.services.find((s) => s.id === a.svcId);
    const name = db.patients.find((p) => p.id === a.pid).name;
    expect(decideApproval(db, a.id, false).msg).toBe(`Scaling & polishing stays at ₹1,200 (${name} was charged ₹1,500)`);
    expect(svc.price).toBe(1200);
    a.status = 'pending';
    expect(decideApproval(db, a.id, true).msg).toBe(`Scaling & polishing is now ₹1,500 (as charged to ${name})`);
    expect(svc.price).toBe(1500);
  });
  it('removing a payment names the patient', () => {
    const owes = db.patients.find((p) => bal(db, p.id) > 0);
    payDue(db, owes.id, 100, 'Cash');
    expect(deletePayment(db, db.payments.at(-1).id).msg).toBe(`Payment of ₹100 (Cash) from ${owes.name} removed`);
  });
});
