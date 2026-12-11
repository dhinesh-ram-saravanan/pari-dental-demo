import { addDays, fmtD, inr, sum, today } from '../../core/format.js';
import { bal, owing } from '../billing/balance.js';
import { callsDue } from '../calendar/followups.js';
import { pendingPlan } from '../../shared/patients.js';
const s = (k) => (k === 1 ? '' : 's');

export const PERIODS = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['last', 'Last month'], ['year', 'This year'], ['custom', 'From – to']];
// The dates a period covers, both ends included: { from, to, label }. A week starts on Monday.
export function periodRange(key, t = today(), from = '', to = '') {
  const first = t.slice(0, 7) + '-01';
  switch (key) {
    case 'today': return { key, from: t, to: t, label: 'Today' };
    case 'week': return { key, from: addDays(t, -((new Date(t + 'T00:00:00').getDay() + 6) % 7)), to: t, label: 'This week' };
    case 'last': { const end = addDays(first, -1); return { key, from: end.slice(0, 7) + '-01', to: end, label: 'Last month' }; }
    case 'year': return { key, from: t.slice(0, 4) + '-01-01', to: t, label: 'This year' };
    case 'custom': {
      let [a, b] = [from || t, to || t];
      if (a > b) [a, b] = [b, a];
      return { key, from: a, to: b, label: rangeLabel(a, b) };
    }
    default: return { key: 'month', from: first, to: t, label: 'This month' };
  }
}
const rangeLabel = (a, b) => (a === b ? fmtD(a) : `${fmtD(a)} – ${fmtD(b)}`);
// The same date n months earlier, kept inside that month (31 Mar → 28/29 Feb).
export function monthsBack(d, n) {
  const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 - n, Y = y + Math.floor(m / 12), M = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(Y, M + 1, 0)).getUTCDate(), day = Math.min(+d.slice(8, 10), last);
  return `${Y}-${String(M + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
// The period to compare with: the same stretch just before (this month so far → the same days last month).
export function prevRange(P) {
  const days = Math.round((new Date(P.to) - new Date(P.from)) / 864e5), back = (n) => [monthsBack(P.from, n), monthsBack(P.to, n)];
  const [a, b] = P.key === 'month' ? back(1) : P.key === 'year' ? back(12) : P.key === 'last' ? [monthsBack(P.from, 1), addDays(P.from, -1)] : P.key === 'week' ? [addDays(P.from, -7), addDays(P.to, -7)] : [addDays(P.from, -days - 1), addDays(P.from, -1)];
  return { key: 'prev', from: a, to: b, label: rangeLabel(a, b) };
}
// % change from prev to cur; null when there is nothing to compare with.
export const pctChange = (cur, prev) => (prev ? Math.round(((cur - prev) * 100) / prev) : null);
export const inPeriod = (d, P) => !!d && d >= P.from && d <= P.to;

// What the clinic treats in the period, by the pad's services; a typed-in treatment or one no longer
// on the pad counts as Other. Each line done in a visit is one visit (a sitting counts as a visit).
export const mixName = (db, x) => { const sv = db.services.find((y) => y.name === x.name); return sv && !sv.other && !sv.byDoctor ? sv.name : 'Other'; };
const visitsBy = (db, P) => { const m = new Map(); db.visits.filter((v) => inPeriod(v.date, P)).forEach((v) => v.services.forEach((x) => { const n = mixName(db, x); m.set(n, (m.get(n) || 0) + 1); })); return m; };
export function caseMix(db, P) {
  const rows = new Map(), before = visitsBy(db, prevRange(P));
  let total = 0, ortho = 0;
  db.visits.filter((v) => inPeriod(v.date, P)).forEach((v) => v.services.forEach((x) => {
    const sv = db.services.find((y) => y.name === x.name), name = mixName(db, x);
    if (!rows.has(name)) rows.set(name, { name, pids: new Set(), visits: 0, billed: 0 });
    const r = rows.get(name);
    r.pids.add(v.pid); r.visits += 1; r.billed += +x.price || 0;
    total += 1; if (sv?.cat === 'o') ortho += 1;
  }));
  const pct = (k) => (total ? Math.round((k * 100) / total) : 0);
  const list = [...rows.values()].map((r) => ({ name: r.name, pids: [...r.pids], patients: r.pids.size, visits: r.visits, billed: r.billed, share: pct(r.visits), prev: before.get(r.name) || 0, change: pctChange(r.visits, before.get(r.name) || 0) }))
    .sort((a, b) => b.visits - a.visits || b.billed - a.billed || a.name.localeCompare(b.name));
  const prevTotal = sum([...before.values()], (n) => n), patients = new Set(list.flatMap((r) => r.pids)).size;
  return { list, total, patients, billed: sum(list, (r) => r.billed), prevTotal, change: pctChange(total, prevTotal), ortho: pct(ortho), general: total ? 100 - pct(ortho) : 0 };
}

// Visits per pad service per month, for the last n months up to t: the top 5 services, the rest as Other.
// → { months: ['2026-01', …], series: [{ name, counts }] } (Other last, only if it has any)
export function monthlySeries(db, t = today(), n = 12) {
  const months = Array.from({ length: n }, (_, i) => monthsBack(t, n - 1 - i).slice(0, 7)), at = new Map(months.map((m, i) => [m, i]));
  const by = new Map(), add = (k, i) => { if (!by.has(k)) by.set(k, Array(n).fill(0)); by.get(k)[i] += 1; };
  db.visits.forEach((v) => { const i = at.get(v.date.slice(0, 7)); if (i !== undefined) v.services.forEach((x) => add(mixName(db, x), i)); });
  const tot = (c) => sum(c, (k) => k), named = [...by].filter(([k]) => k !== 'Other').sort((a, b) => tot(b[1]) - tot(a[1]) || a[0].localeCompare(b[0]));
  const other = Array(n).fill(0);
  [...named.slice(5), ...by.has('Other') ? [['Other', by.get('Other')]] : []].forEach(([, c]) => c.forEach((k, i) => { other[i] += k; }));
  return { months, series: [...named.slice(0, 5).map(([name, counts]) => ({ name, counts })), ...(tot(other) ? [{ name: 'Other', counts: other }] : [])] };
}

// Patients seen in the period, split General / Ortho, and whether each is still under treatment.
// Ortho: has an open braces case. General: has planned work not done yet (pendingPlan, in-progress sittings included).
export function patientSplit(db, P) {
  const vs = db.visits.filter((v) => inPeriod(v.date, P)), seen = [...new Set(vs.map((v) => v.pid))];
  const orthoCase = new Set(db.cases.filter((c) => c.ortho).map((c) => c.id)), openOrtho = new Set(db.cases.filter((c) => c.ortho && c.status === 'open').map((c) => c.pid));
  const isOrtho = new Set(vs.filter((v) => orthoCase.has(v.caseId) || v.services.some((x) => db.services.find((y) => y.name === x.name)?.cat === 'o')).map((v) => v.pid));
  const planned = new Set(pendingPlan(db).map((x) => x.pid)), o = seen.filter((p) => isOrtho.has(p)), g = seen.filter((p) => !isOrtho.has(p));
  return {
    seen,
    ortho: { now: o.filter((p) => openOrtho.has(p)), not: o.filter((p) => !openOrtho.has(p)) },
    general: { now: g.filter((p) => planned.has(p)), not: g.filter((p) => !planned.has(p)) },
    newp: db.patients.filter((p) => inPeriod(p.created, P) && !p.imported).map((p) => p.id),
  };
}

// Raw numbers behind the doctor's overview cards, for the period.
export function kpiNumbers(db, P = periodRange('month')) {
  const pay = db.payments.filter((x) => inPeriod(x.date, P)), ex = db.expenses.filter((e) => inPeriod(e.date, P)), dues = owing(db), sp = patientSplit(db, P);
  const collected = sum(pay, (x) => x.amount), spent = sum(ex, (e) => e.amount);
  return {
    collected, payments: pay.length, spent, net: collected - spent, expenses: ex.length,
    dues: sum(dues, (p) => bal(db, p.id)), owingPatients: dues.length,
    seen: sp.seen.length, ortho: sp.ortho.now.length + sp.ortho.not.length, general: sp.general.now.length + sp.general.not.length, newPatients: sp.newp.length,
    followUpsDue: callsDue(db).length, // the same people the Calendar badge counts; shown in the bell
  };
}

// The cards: k, label, big value, small lines under it.
export function kpis(db, P = periodRange('month')) {
  const n = kpiNumbers(db, P), L = P.label;
  return [
    { k: 'col', l: `Collected · ${L}`, v: inr(n.collected), s: [`net ${inr(n.net)} after expenses`] },
    { k: 'exp', l: `Spent · ${L}`, v: inr(n.spent), s: [`${n.expenses} expense${s(n.expenses)}`] },
    { k: 'dues', l: 'Pending dues', v: inr(n.dues), s: [`${n.owingPatients} patient${s(n.owingPatients)}`], tone: 'pay' },
    { k: 'pat', l: `Patients · ${L}`, v: n.seen, s: [`General ${n.general} · Ortho ${n.ortho}`, `${n.newPatients} new`] },
  ];
}
