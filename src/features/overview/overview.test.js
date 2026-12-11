import { describe, it, expect, beforeEach } from 'vitest';
import { today } from '../../core/format.js';
import { seed } from '../../core/seed.js';
import { bal } from '../billing/balance.js';
import { payDue } from '../billing/payments.js';
import { caseMix, inPeriod, kpiNumbers, kpis, monthlySeries, monthsBack, patientSplit, pctChange, periodRange, prevRange } from './kpi.js';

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
  it('compare with the stretch just before', () => {
    const r = (k, d, a, b) => { const p = prevRange(periodRange(k, d, a, b)); return [p.from, p.to]; };
    expect(r('today', '2026-12-10')).toEqual(['2026-12-09', '2026-12-09']);
    expect(r('week', '2026-12-10')).toEqual(['2026-11-30', '2026-12-03']);
    expect(r('month', '2026-12-10')).toEqual(['2026-11-01', '2026-11-10']); // the same days last month
    expect(r('month', '2026-03-31')).toEqual(['2026-02-01', '2026-02-28']); // kept inside February
    expect(r('last', '2026-12-10')).toEqual(['2026-10-01', '2026-10-31']);
    expect(r('year', '2026-12-10')).toEqual(['2025-01-01', '2025-12-10']);
    expect(r('custom', '2026-12-10', '2026-12-05', '2026-12-07')).toEqual(['2026-12-02', '2026-12-04']);
    expect([monthsBack('2026-01-15', 1), monthsBack('2024-03-31', 1), monthsBack('2026-12-10', 12)]).toEqual(['2025-12-15', '2024-02-29', '2025-12-10']);
    expect([pctChange(12, 10), pctChange(5, 10), pctChange(3, 0), pctChange(0, 0)]).toEqual([20, -50, null, null]);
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
    V('p6', '2026-11-08', ['Root Canal Treatment', 4000]), V('p7', '2026-11-09', ['Orthodontic Braces', 0], ['Orthodontic Braces', 0], ['Orthodontic Braces', 0], ['Orthodontic Braces', 0]), // 1–10 Nov: compared with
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
    expect(m.list.map((r) => [r.prev, r.change])).toEqual([[4, -25], [1, 100], [0, null], [0, null]]); // vs 1–10 Nov
    expect([m.patients, m.billed, m.prevTotal, m.change]).toEqual([5, 48500, 5, 60]);
  });
  it('an empty period has nothing to show', () => {
    expect(caseMix(d, periodRange('custom', '2026-12-10', '2020-01-01', '2020-01-31'))).toMatchObject({ list: [], total: 0, ortho: 0, general: 0, patients: 0, change: null });
  });
  it('works on the sample clinic', () => {
    const m = caseMix(db, periodRange('year'));
    expect(m.total).toBeGreaterThan(0);
    expect(m.list.reduce((a, r) => a + r.visits, 0)).toBe(m.total);
    expect(m.general + m.ortho).toBe(100);
  });
});

describe('treatments by month', () => {
  const svc = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ name, cat: 'g' })).concat({ name: 'Other', other: true });
  const V = (date, ...names) => ({ pid: 'p', date, services: names.map((name) => ({ name })) });
  it('gives 12 months, the top five services and the rest as Other', () => {
    const d = { services: svc, visits: [V('2026-12-01', 'A', 'A', 'B', 'C', 'D', 'E', 'F', 'Typed in'), V('2026-01-20', 'A', 'B'), V('2025-12-31', 'A'), V('2027-01-01', 'A')] };
    const m = monthlySeries(d, '2026-12-10');
    expect([m.months.length, m.months[0], m.months[11]]).toEqual([12, '2026-01', '2026-12']);
    expect(m.series.map((x) => x.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'Other']);
    expect(m.series[0].counts[0]).toBe(1); // January; December 2025 and 2027 are outside
    expect(m.series[0].counts[11]).toBe(2);
    expect(m.series[5].counts[11]).toBe(2); // F (6th) and the typed-in one
  });
  it('leaves Other out when there is none, and matches the case mix on the sample clinic', () => {
    expect(monthlySeries({ services: svc, visits: [V('2026-12-01', 'A')] }, '2026-12-10').series.map((x) => x.name)).toEqual(['A']);
    const m = monthlySeries(db), last = m.series.reduce((a, x) => a + x.counts[11], 0);
    expect(last).toBe(caseMix(db, { from: t.slice(0, 7) + '-01', to: t.slice(0, 7) + '-31' }).total);
  });
});

describe('patient split', () => {
  it('splits seen patients into General and Ortho, and whether they are under treatment', () => {
    const d = {
      services: [{ name: 'Filling', cat: 'g' }, { name: 'Orthodontic Braces', cat: 'o' }],
      cases: [{ id: 'c1', pid: 'o1', ortho: true, status: 'open', items: [] }, { id: 'c2', pid: 'o2', ortho: true, status: 'closed', items: [] },
        { id: 'c3', pid: 'g1', ortho: false, status: 'open', opened: '2026-12-01', items: [{ id: 'i', name: 'Filling', teeth: [], done: false, sittings: 0 }] },
        { id: 'c4', pid: 'g2', ortho: false, status: 'open', opened: '2026-12-01', items: [{ id: 'j', name: 'Filling', teeth: [], done: true }] }],
      visits: [{ pid: 'o1', caseId: 'c1', date: '2026-12-02', services: [] }, { pid: 'o2', date: '2026-12-03', services: [{ name: 'Orthodontic Braces' }] },
        { pid: 'g1', caseId: 'c3', date: '2026-12-04', services: [{ name: 'Filling' }] }, { pid: 'g2', caseId: 'c4', date: '2026-12-05', services: [{ name: 'Filling' }] }, { pid: 'g3', date: '2026-11-05', services: [] }],
      patients: [{ id: 'g2', created: '2026-12-05' }, { id: 'x', created: '2026-12-06', imported: true }], labOrders: [],
    };
    const p = patientSplit(d, periodRange('month', '2026-12-10'));
    expect(p).toEqual({ seen: ['o1', 'o2', 'g1', 'g2'], ortho: { now: ['o1'], not: ['o2'] }, general: { now: ['g1'], not: ['g2'] }, newp: ['g2'] });
  });
});

describe('cards', () => {
  it('four cards, the period in their labels', () => {
    const K = kpis(db, periodRange('last'));
    expect(K.map((x) => x.k)).toEqual(['col', 'exp', 'dues', 'pat']);
    expect(K.map((x) => x.l)).toEqual(['Collected · Last month', 'Spent · Last month', 'Pending dues', 'Patients · Last month']);
    const n = kpiNumbers(db, periodRange('today'));
    expect(n).toMatchObject({ collected: 2500, payments: 1, newPatients: 1 });
    expect(n.general + n.ortho).toBe(n.seen);
    expect(kpis(db, periodRange('today'))[3].s).toEqual([`General ${n.general} · Ortho ${n.ortho}`, '1 new']);
  });
  it('move with payments and expenses, and follow the period', () => {
    const a = kpiNumbers(db), owes = db.patients.find((p) => bal(db, p.id) >= 100);
    payDue(db, owes.id, 100, 'UPI');
    db.expenses.push({ id: 'e', date: t, category: 'Other', item: 'x', amount: 40 });
    const b = kpiNumbers(db);
    expect([b.collected - a.collected, a.dues - b.dues, b.spent - a.spent, b.net - a.net]).toEqual([100, 100, 40, 60]);
    expect(kpiNumbers(db, periodRange('today')).collected).toBe(2600);
    expect(kpiNumbers(db, periodRange('year')).collected).toBeGreaterThanOrEqual(b.collected);
  });
});
