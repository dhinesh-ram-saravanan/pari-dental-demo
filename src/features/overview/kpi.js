import { addDays, fmtD, inr, mins, sum, today } from '../../core/format.js';
import { bal, owing } from '../billing/balance.js';
import { callsDue } from '../calendar/followups.js';
import { invAlerts } from '../inventory/inventory.js';
// 136 → "2 h 16 min"; an hour or less stays in minutes.
export const hm = (m) => (m > 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
export const LONG_STAY = 180; // minutes; a patient left "in chair" this long was not handed over, so the average skips it
export const chairMins = (v) => mins(v.outTime) - mins(v.inTime);
const s = (k) => (k === 1 ? '' : 's');

export const PERIODS = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['last', 'Last month'], ['year', 'This year'], ['custom', 'From – to']];
// The dates a period covers, both ends included: { from, to, label }. A week starts on Monday.
export function periodRange(key, t = today(), from = '', to = '') {
  const first = t.slice(0, 7) + '-01';
  switch (key) {
    case 'today': return { from: t, to: t, label: 'Today' };
    case 'week': return { from: addDays(t, -((new Date(t + 'T00:00:00').getDay() + 6) % 7)), to: t, label: 'This week' };
    case 'last': { const end = addDays(first, -1); return { from: end.slice(0, 7) + '-01', to: end, label: 'Last month' }; }
    case 'year': return { from: t.slice(0, 4) + '-01-01', to: t, label: 'This year' };
    case 'custom': {
      let [a, b] = [from || t, to || t];
      if (a > b) [a, b] = [b, a];
      return { from: a, to: b, label: a === b ? fmtD(a) : `${fmtD(a)} – ${fmtD(b)}` };
    }
    default: return { from: first, to: t, label: 'This month' };
  }
}
export const inPeriod = (d, P) => !!d && d >= P.from && d <= P.to;

// Ortho cases: under treatment now, started in the period, finished in the period (on the case's last visit).
export function orthoCases(db, P) {
  const o = db.cases.filter((c) => c.ortho), last = (c) => db.visits.reduce((m, v) => (v.caseId === c.id && v.date > m ? v.date : m), '');
  return { active: o.filter((c) => c.status === 'open'), started: o.filter((c) => inPeriod(c.opened, P)), finished: o.filter((c) => c.status === 'closed' && inPeriod(last(c), P)) };
}

// What the clinic treats in the period, by the pad's services; a typed-in treatment or one no longer
// on the pad counts as Other. Each line done in a visit is one visit (a sitting counts as a visit).
export function caseMix(db, P) {
  const rows = new Map();
  let total = 0, ortho = 0;
  db.visits.filter((v) => inPeriod(v.date, P)).forEach((v) => v.services.forEach((x) => {
    const sv = db.services.find((y) => y.name === x.name), name = sv && !sv.other && !sv.byDoctor ? sv.name : 'Other';
    if (!rows.has(name)) rows.set(name, { name, pids: new Set(), visits: 0, billed: 0 });
    const r = rows.get(name);
    r.pids.add(v.pid); r.visits += 1; r.billed += +x.price || 0;
    total += 1; if (sv?.cat === 'o') ortho += 1;
  }));
  const pct = (k) => (total ? Math.round((k * 100) / total) : 0);
  const list = [...rows.values()].map((r) => ({ name: r.name, pids: [...r.pids], patients: r.pids.size, visits: r.visits, billed: r.billed, share: pct(r.visits) }))
    .sort((a, b) => b.visits - a.visits || b.billed - a.billed || a.name.localeCompare(b.name));
  return { list, total, ortho: pct(ortho), general: total ? 100 - pct(ortho) : 0 };
}

// Raw numbers behind the doctor's overview cards. "Today" figures ignore the period.
export function kpiNumbers(db, P = periodRange('month')) {
  const t = today(), q = db.queue.filter((x) => x.date === t);
  const payT = db.payments.filter((x) => x.date === t), pay = db.payments.filter((x) => inPeriod(x.date, P));
  const all = db.visits.filter((v) => v.date === t && v.inTime && v.outTime), timed = all.filter((v) => chairMins(v) <= LONG_STAY);
  const ex = db.expenses.filter((e) => inPeriod(e.date, P)), dues = owing(db), o = orthoCases(db, P);
  const collected = sum(pay, (x) => x.amount), spent = sum(ex, (e) => e.amount);
  return {
    patientsToday: q.length, seen: q.filter((x) => x.status === 'done' || x.status === 'checkout').length, waiting: q.filter((x) => x.status === 'waiting').length, inChair: q.filter((x) => x.status === 'in').length,
    collectedToday: sum(payT, (x) => x.amount), paymentsToday: payT.length,
    collected, payments: pay.length, spent, net: collected - spent, expenses: ex.length,
    dues: sum(dues, (p) => bal(db, p.id)), owingPatients: dues.length,
    avgChair: timed.length ? Math.round(sum(timed, chairMins) / timed.length) : 0, timedVisits: timed.length, longStays: all.length - timed.length,
    activeOrtho: o.active.length, orthoStarted: o.started.length, orthoFinished: o.finished.length,
    followUpsDue: callsDue(db).length, // the same people the Calendar badge counts
    newPatients: db.patients.filter((p) => inPeriod(p.created, P) && !p.imported).length,
    stockAlerts: invAlerts(db).length,
  };
}

// The cards: k, label, big value, small lines under it.
export function kpis(db, P = periodRange('month')) {
  const n = kpiNumbers(db, P), L = P.label;
  return [
    { k: 'today', l: 'Today · collected', v: inr(n.collectedToday), s: [`${n.seen} patient${s(n.seen)} seen`, `${n.followUpsDue} follow-up${s(n.followUpsDue)} due`, `Chair time ${n.avgChair ? hm(n.avgChair) : '–'} on average` + (n.longStays ? ` (${n.longStays} over 3 h left out)` : '')] },
    { k: 'col', l: `Collected · ${L}`, v: inr(n.collected), s: [`net ${inr(n.net)} after expenses`] },
    { k: 'exp', l: `Spent · ${L}`, v: inr(n.spent), s: [`${n.expenses} expense${s(n.expenses)}`] },
    { k: 'dues', l: 'Pending dues', v: inr(n.dues), s: [`${n.owingPatients} patient${s(n.owingPatients)}`], tone: 'pay' },
    { k: 'newp', l: `New patients · ${L}`, v: n.newPatients, s: ['registered here'] },
    { k: 'ortho', l: 'Ortho cases', v: n.activeOrtho, s: ['under treatment now', `${n.orthoStarted} started · ${n.orthoFinished} finished · ${L}`] },
    { k: 'stock', l: 'Stock alerts', v: n.stockAlerts, s: ['low, expiring or expired'], tone: n.stockAlerts ? 'warn' : '' },
  ];
}
