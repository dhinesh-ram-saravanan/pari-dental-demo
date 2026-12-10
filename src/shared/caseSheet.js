import { fmtD, sum, today } from '../core/format.js';
import { atLab, labStatusLine } from '../features/lab/lab.js';
import { caseProgress, itemText, pendingPlan } from './patients.js';
// One patient's whole story, read from the database. The case sheet screen, the pop-up card and the print all use this.

// "12 months ago", "3 days ago", "today"
export function ago(d, now = today()) {
  const n = Math.round((new Date(now + 'T00:00:00') - new Date(d + 'T00:00:00')) / 864e5);
  if (n <= 0) return 'today';
  if (n < 31) return `${n} day${n === 1 ? '' : 's'} ago`;
  const m = Math.round(n / 30.44);
  if (m < 24) return `${m} month${m === 1 ? '' : 's'} ago`;
  return `${Math.floor(m / 12)} years ago`;
}

const dayMonth = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
// How to show a pendingPlan item. Only 'todo' is red; work under way is shown calmly.
//   { tone: 'lab',      text: 'At the lab: PFM crown 36 — measured 07/12 · at Precision Dental Lab · due back 14/12' }
//   { tone: 'progress', text: 'In progress: RCT – molar 36 — sitting 1 done 8 Dec' }
//   { tone: 'todo',     text: 'Not done yet: Composite filling 36 — planned 8 Dec 2025 (12 months ago): Deep caries 36. Booked 15 Dec — did not come.' }
export function pendingLabel(db, x) {
  if (x.atLab) { const s = labStatusLine(db, x.labOrder); return { tone: 'lab', text: `${atLab(x.labOrder) ? 'At the lab' : 'Back from the lab'}: ${itemText(x)} — ${s[0].toLowerCase() + s.slice(1)}` }; }
  if (x.inProgress) return { tone: 'progress', text: `In progress: ${itemText(x)} — sitting ${x.sittings} done${x.sittingOn ? ' ' + dayMonth(x.sittingOn) : ''}` };
  return { tone: 'todo', text: `Not done yet: ${notDoneText(db, x)}` };
}

// "Composite filling 36 — planned 8 Dec 2025 (12 months ago): <that day's note>. Booked 15 Dec — did not come."
// shortcut: a booking still 'booked' on a past date counts as missed; switch to the doctor chat's history helper once it exists.
export function notDoneText(db, x) {
  const note = (db.visits || []).find((v) => v.pid === x.pid && v.date === x.since && v.notes)?.notes || '';
  const missed = (db.appointments || []).filter((a) => a.pid === x.pid && a.status === 'booked' && a.date >= x.since && a.date < today()).sort((a, b) => a.date.localeCompare(b.date));
  return `${itemText(x)} — planned ${fmtD(x.since)} (${ago(x.since)})${note ? ': ' + note.replace(/\.?\s*$/, '.') : '.'}${missed.map((a) => ` Booked ${dayMonth(a.date)} — did not come.`).join('')}`;
}

// Every visit and every payment made on its own, oldest first, with the balance after each.
// A visit reception has not checked out yet is shown as waiting: its bill is not on the balance yet.
export function storyEntries(db, pid) {
  const pays = db.payments.filter((x) => x.pid === pid);
  const visits = db.visits.filter((v) => v.pid === pid).map((v) => {
    const waiting = v.stage === 'checkout';
    return {
      id: v.id, date: v.date, waiting, complaint: v.complaint || '', notes: v.notes || '',
      advice: [v.advice, v.nextReason || v.nextVisit ? `Next visit: ${v.nextReason || 'review'}${v.nextVisit ? ' on ' + fmtD(v.nextVisit) : ''}` : ''].filter(Boolean).join(' · '),
      done: v.services.map((s) => ({ name: s.name, step: s.step || '', price: s.price, text: s.name + (s.step ? ` (${s.step.toLowerCase()})` : ''), tooth: (s.teeth || []).join(', ') })),
      rx: v.rx || '', bill: v.total || 0, charge: waiting ? 0 : v.total || 0, paid: sum(pays.filter((x) => x.visitId === v.id), (x) => x.amount),
    };
  });
  const own = pays.filter((x) => !x.visitId).map((x) => ({ id: x.id, date: x.date, payment: x.mode, done: [], complaint: '', notes: '', advice: '', rx: '', bill: 0, charge: 0, paid: x.amount }));
  let run = 0;
  return [...visits, ...own].sort((a, b) => a.date.localeCompare(b.date) || !!a.payment - !!b.payment).map((e) => ({ ...e, balance: (run += e.charge - e.paid) }));
}

// Every plan with every item: done (with date), not done yet (advised when), or dropped (with the reason),
// plus where lab work stands. Lab items made by hand (not from a plan) are listed on their own.
export function storyPlans(db, pid) {
  const labs = (db.labOrders || []).filter((o) => o.pid === pid && o.status !== 'cancelled'), pend = new Map(pendingPlan(db, pid).map((x) => [x.id, x]));
  const plans = db.cases.filter((c) => c.pid === pid).map((c) => ({
    id: c.id, title: c.title, open: c.status === 'open', ortho: !!c.ortho, line: caseProgress(c),
    items: c.ortho ? [] : c.items.map((x) => {
      const lab = labs.find((o) => o.itemId === x.id);
      // `on` follows the state: an item taken back to the chair can still carry an old doneDate
      return { id: x.id, text: itemText(x), state: x.dropped ? 'dropped' : x.done ? 'done' : 'todo', on: x.dropped ? x.dropped.on : x.done ? x.doneDate : x.plannedOn || c.opened, reason: x.dropped?.reason || '', lab: lab ? labStatusLine(db, lab) : '', label: pend.has(x.id) ? pendingLabel(db, pend.get(x.id)) : null };
    }),
  }));
  return { plans, labs: labs.filter((o) => !plans.some((c) => c.items.some((x) => x.id === o.itemId))).map((o) => ({ id: o.id, text: itemText(o), line: labStatusLine(db, o) })) };
}

export const caseStory = (db, pid) => ({ pending: pendingPlan(db, pid).map((x) => ({ ...x, label: pendingLabel(db, x) })), entries: storyEntries(db, pid), ...storyPlans(db, pid) });

// The step as the paper record writes it.
const stepWord = (step) => (!step ? 'Done' : step === 'Measurement taken' ? 'Impression taken' : step === 'Fitted' ? 'Fixed' : step);

// The back of the paper case sheet, oldest first: one line per treatment (Date | Tooth | Treatment done | Step |
// Notes / advice | Amount | Paid | Balance). A visit's notes sit on its first line, its payment and balance on its last.
// Items planned for later and items dropped get a line on the day it happened; a payment made on its own gets a line too.
export function recordRows(db, pid) {
  const rows = [];
  storyEntries(db, pid).forEach((e) => {
    const notes = [e.complaint && 'Complaint: ' + e.complaint, e.notes, e.advice, e.rx && 'Rx: ' + e.rx.replace(/\n/g, '; ')].filter(Boolean).join(' · ');
    const lines = e.payment ? [{ treatment: `Payment towards balance (${e.payment})`, step: '', tooth: '', amount: null }]
      : e.done.length ? e.done.map((d) => ({ treatment: d.name, step: stepWord(d.step), tooth: d.tooth, amount: d.price ?? null }))
        : [{ treatment: 'Visit', step: '', tooth: '', amount: null }];
    lines.forEach((l, i) => rows.push({ key: e.id + ':' + i, date: e.date, visitId: e.payment ? null : e.id, waiting: !!e.waiting, ...l, notes: i === 0 ? notes : '', paid: i === lines.length - 1 ? e.paid : null, balance: i === lines.length - 1 ? e.balance : null }));
  });
  const seenThatDay = (pid2, date, x) => (db.visits || []).some((v) => v.pid === pid2 && v.date === date && v.services.some((s) => s.name === x.name && (s.teeth || []).join() === x.teeth.join()));
  db.cases.filter((c) => c.pid === pid && !c.ortho).forEach((c) => c.items.forEach((x) => {
    const on = x.plannedOn || c.opened, tooth = x.teeth.join(', ');
    if (!seenThatDay(pid, on, x)) rows.push({ key: x.id + ':plan', date: on, treatment: x.name, step: 'Planned', tooth, amount: null, notes: '', paid: null, balance: null, planned: true });
    if (x.dropped) rows.push({ key: x.id + ':drop', date: x.dropped.on, treatment: x.name, step: 'Dropped', tooth, amount: null, notes: x.dropped.reason || '', paid: null, balance: null, dropped: true });
  }));
  // stable sort: on the same day the visit's own lines come first
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}
