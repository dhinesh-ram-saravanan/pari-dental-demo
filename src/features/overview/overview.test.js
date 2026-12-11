import { describe, it, expect, beforeEach } from 'vitest';
import { today } from '../../core/format.js';
import { seed } from '../../core/seed.js';
import { bal } from '../billing/balance.js';
import { payDue } from '../billing/payments.js';
import { caseMix, hm, inPeriod, kpiNumbers, kpis, orthoCases, periodRange } from './kpi.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(16 * 60); }); // a 4 pm clinic: late at night the sample day squeezes its gaps, which changes chair times
const t = today();

describe('periods', () => {
  const r = (k, d, a, b) => { const p = periodRange(k, d, a, b); return [p.from, p.to, p.label]; };
  it('cover the right days, both ends included', () => {
    expect(r('today', '2026-12-10')).toEqual(['2026-12-10', '2026-12-10', 'Today']);
    expect(r('week', '2026-12-10')).toEqual(['2026-12-07', '2026-12-10', 'This week']); // Thursday → back to Monday
    expect(r('week', '2026-12-07')[0]).toBe('2026-12-07'); // a Monday starts its own week
    expect(r('week', '2026-12-13')[0]).toBe('2026-12-07'); // Sunday is the end of the week
    expect(r('month', '2026-12-10')).toEqual(['2026-12-01', '2026-12-10', 'This month']);
    expect(r('last', '2026-12-10')).toEqual(['2026-11-01', '2026-11-30', 'Last month']);
    expect(r('last', '2026-01-05').slice(0, 2)).toEqual(['2025-12-01', '2025-12-31']); // across the new year
    expect(r('last', '2024-03-31').slice(0, 2)).toEqual(['2024-02-01', '2024-02-29']); // leap February
    expect(r('year', '2026-12-10').slice(0, 2)).toEqual(['2026-01-01', '2026-12-10']);
    expect(r('custom', '2026-12-10', '2026-12-05', '2026-11-20').slice(0, 2)).toEqual(['2026-11-20', '2026-12-05']); // typed back to front
    expect(r('custom', '2026-12-10', '2026-12-05', '2026-12-05')[2]).toBe('5 Dec 2026');
    const p = periodRange('last', '2026-12-10');
    expect(['2026-10-31', '2026-11-01', '2026-11-30', '2026-12-01', ''].map((d) => inPeriod(d, p))).toEqual([false, true, true, false, false]);
  });
});

describe('ortho cases', () => {
  it('counts live now, started in the period and finished in the period', () => {
    const d = { cases: [
      { id: 'a', ortho: true, status: 'open', opened: '2026-12-02' },
      { id: 'b', ortho: true, status: 'open', opened: '2026-06-01' },
      { id: 'c', ortho: true, status: 'closed', opened: '2025-05-01' },
      { id: 'e', ortho: true, status: 'closed', opened: '2025-01-01' },
      { id: 'g', ortho: false, status: 'open', opened: '2026-12-03' },
    ], visits: [{ caseId: 'c', date: '2026-11-20' }, { caseId: 'c', date: '2026-12-04' }, { caseId: 'e', date: '2026-10-01' }] };
    const o = orthoCases(d, periodRange('month', '2026-12-10'));
    expect([o.active, o.started, o.finished].map((x) => x.map((c) => c.id))).toEqual([['a', 'b'], ['a'], ['c']]);
    expect(orthoCases(d, periodRange('last', '2026-12-10')).finished).toEqual([]); // c's last visit is in December
  });
});

describe('what the clinic sees most', () => {
  const svc = [{ name: 'Root Canal Treatment', cat: 'g' }, { name: 'Orthodontic Braces', cat: 'o' }, { name: 'Teeth Cleaning', cat: 'g' }, { name: 'Other', cat: 'g', other: true }, { name: 'Bite splint', cat: 'g', byDoctor: true }];
  const V = (pid, date, ...lines) => ({ pid, date, services: lines.map(([name, price]) => ({ name, price })) });
  const d = { services: svc, visits: [
    V('p1', '2026-12-01', ['Orthodontic Braces', 40000]), V('p1', '2026-12-05', ['Orthodontic Braces', 0]), V('p2', '2026-12-06', ['Orthodontic Braces', 0]),
    V('p3', '2026-12-02', ['Root Canal Treatment', 4000]), V('p3', '2026-12-09', ['Root Canal Treatment', 0], ['Teeth Cleaning', 1000]),
    V('p4', '2026-12-03', ['Bite splint', 1500]), V('p5', '2026-12-04', ['Gum surgery (old name)', 2000]),
    V('p6', '2026-11-30', ['Root Canal Treatment', 4000]), // last month: left out
  ] };
  it('counts patients, visits, shares and money, most first', () => {
    const m = caseMix(d, periodRange('month', '2026-12-10'));
    expect(m.total).toBe(8);
    expect(m.list.map((r) => [r.name, r.patients, r.visits, r.share, r.billed])).toEqual([
      ['Orthodontic Braces', 2, 3, 38, 40000],
      ['Root Canal Treatment', 1, 2, 25, 4000], // a tie on visits: more billed first
      ['Other', 2, 2, 25, 3500], // a treatment typed in, and one no longer on the pad
      ['Teeth Cleaning', 1, 1, 13, 1000],
    ]);
    expect([m.general, m.ortho]).toEqual([62, 38]);
  });
  it('an empty period has nothing to show', () => {
    expect(caseMix(d, periodRange('custom', '2026-12-10', '2020-01-01', '2020-01-31'))).toEqual({ list: [], total: 0, ortho: 0, general: 0 });
  });
  it('works on the sample clinic', () => {
    const m = caseMix(db, periodRange('year'));
    expect(m.total).toBeGreaterThan(0);
    expect(m.list.reduce((a, r) => a + r.visits, 0)).toBe(m.total);
    expect(m.general + m.ortho).toBe(100);
  });
});

describe('cards', () => {
  it('match the seeded day: seven cards, the period in their labels', () => {
    const k = kpiNumbers(db);
    expect(k).toMatchObject({ patientsToday: 7, seen: 3, waiting: 3, collectedToday: 2500, paymentsToday: 1, avgChair: 22, timedVisits: 3, activeOrtho: 7, newPatients: 1, stockAlerts: 6 });
    expect(k.net).toBe(k.collected - k.spent);
    const K = kpis(db, periodRange('last'));
    expect(K.map((x) => x.k)).toEqual(['today', 'col', 'exp', 'dues', 'newp', 'ortho', 'stock']);
    expect(K.find((x) => x.k === 'col').l).toBe('Collected · Last month');
    expect(K.find((x) => x.k === 'today').v).toBe(kpis(db, periodRange('year')).find((x) => x.k === 'today').v); // today ignores the period
  });
  it('move with payments and expenses, and follow the period', () => {
    const a = kpiNumbers(db), owes = db.patients.find((p) => bal(db, p.id) >= 100);
    payDue(db, owes.id, 100, 'UPI');
    db.expenses.push({ id: 'e', date: t, category: 'Other', item: 'x', amount: 40 });
    const b = kpiNumbers(db);
    expect([b.collectedToday - a.collectedToday, b.collected - a.collected, a.dues - b.dues, b.spent - a.spent, b.net - a.net]).toEqual([100, 100, 100, 40, 60]);
    expect(kpiNumbers(db, periodRange('today')).collected).toBe(b.collectedToday);
    expect(kpiNumbers(db, periodRange('year')).collected).toBeGreaterThanOrEqual(b.collected);
  });
  it('chair time leaves out stays over 3 hours and reads in hours past 60 min', () => {
    const a = kpiNumbers(db);
    db.visits.push({ id: 'long', pid: db.patients[0].id, date: t, inTime: '08:00', outTime: '18:12', services: [] });
    expect(kpiNumbers(db)).toMatchObject({ avgChair: a.avgChair, timedVisits: a.timedVisits, longStays: 1 });
    expect(kpis(db).find((x) => x.k === 'today').s.join()).toContain('1 over 3 h left out');
    expect([hm(45), hm(60), hm(61), hm(136), hm(605)]).toEqual(['45 min', '60 min', '1 h 1 min', '2 h 16 min', '10 h 5 min']);
  });
});
