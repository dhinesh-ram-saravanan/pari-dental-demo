import { describe, it, expect, beforeEach } from 'vitest';
import { today } from '../../core/format.js';
import { seed } from '../../core/seed.js';
import { bal } from '../billing/balance.js';
import { payDue } from '../billing/payments.js';
import { kpiNumbers, kpis } from './kpi.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });
const t = today();

describe('KPIs', () => {
  it('match the seeded day', () => {
    const k = kpiNumbers(db);
    expect(k).toMatchObject({ patientsToday: 7, seen: 3, waiting: 3, collectedToday: 800, paymentsToday: 1, avgChair: 22, timedVisits: 3, activeOrtho: 7, newPatients: 1, stockAlerts: 6 });
    expect(k.netMonth).toBe(k.collectedMonth - k.spentMonth);
    expect(kpis(db)).toHaveLength(10);
  });
  it('move with payments, expenses and stock', () => {
    const a = kpiNumbers(db), owes = db.patients.find((p) => bal(db, p.id) >= 100);
    payDue(db, owes.id, 100, 'UPI');
    db.expenses.push({ id: 'e', date: t, category: 'Other', item: 'x', amount: 40 });
    const b = kpiNumbers(db);
    expect(b.collectedToday).toBe(a.collectedToday + 100);
    expect(b.collectedMonth).toBe(a.collectedMonth + 100);
    expect(b.dues).toBe(a.dues - 100);
    expect(b.spentMonth).toBe(a.spentMonth + 40);
    expect(b.netMonth).toBe(a.netMonth + 60);
  });
});
