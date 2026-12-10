import { describe, it, expect, beforeEach } from 'vitest';
import { today } from '../../core/format.js';
import { seed } from '../../core/seed.js';
import { bal } from '../billing/balance.js';
import { payDue } from '../billing/payments.js';
import { hm, kpiNumbers, kpis } from './kpi.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(16 * 60); }); // a 4 pm clinic: late at night the sample day squeezes its gaps, which changes chair times
const t = today();

describe('KPIs', () => {
  it('match the seeded day', () => {
    const k = kpiNumbers(db);
    expect(k).toMatchObject({ patientsToday: 7, seen: 3, waiting: 3, collectedToday: 2500, paymentsToday: 1, avgChair: 22, timedVisits: 3, activeOrtho: 7, newPatients: 1, stockAlerts: 6 });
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
  it('chair time leaves out stays over 3 hours and reads in hours past 60 min', () => {
    const a = kpiNumbers(db);
    db.visits.push({ id: 'long', pid: db.patients[0].id, date: t, inTime: '08:00', outTime: '18:12', services: [] });
    expect(kpiNumbers(db)).toMatchObject({ avgChair: a.avgChair, timedVisits: a.timedVisits, longStays: 1 });
    expect(kpis(db).find((x) => x.k === 'chair').s).toContain('1 over 3 h left out');
    expect([hm(45), hm(60), hm(61), hm(136), hm(605)]).toEqual(['45 min', '60 min', '1 h 1 min', '2 h 16 min', '10 h 5 min']);
  });
});
