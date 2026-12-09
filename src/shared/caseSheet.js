import { fmtD, sum, today } from '../core/format.js';
import { labStatusLine } from '../features/lab/lab.js';
import { atLab } from '../features/lab/lab.js';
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

// "Composite filling 36 — advised 8 Dec 2025 (12 months ago)"
export const notDoneText = (x) => `${itemText(x)} — advised ${fmtD(x.since)} (${ago(x.since)})`;

const dayMonth = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
// How to show a pendingPlan item. Only 'todo' is red; work under way is shown calmly.
//   { tone: 'lab',      text: 'At the lab: PFM crown 36 — measured 07/12 · at Precision Dental Lab · due back 14/12' }
//   { tone: 'progress', text: 'In progress: RCT – molar 36 — sitting 1 done 8 Dec' }
//   { tone: 'todo',     text: 'Not done yet: Composite filling 36 — advised 8 Dec 2025 (12 months ago)' }
export function pendingLabel(db, x) {
  if (x.atLab) { const s = labStatusLine(db, x.labOrder); return { tone: 'lab', text: `${atLab(x.labOrder) ? 'At the lab' : 'Back from the lab'}: ${itemText(x)} — ${s[0].toLowerCase() + s.slice(1)}` }; }
  if (x.inProgress) return { tone: 'progress', text: `In progress: ${itemText(x)} — sitting ${x.sittings} done${x.sittingOn ? ' ' + dayMonth(x.sittingOn) : ''}` };
  return { tone: 'todo', text: `Not done yet: ${notDoneText(x)}` };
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
      done: v.services.map((s) => ({ text: s.name + (s.step ? ` (${s.step.toLowerCase()})` : ''), tooth: (s.teeth || []).join(', ') })),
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
