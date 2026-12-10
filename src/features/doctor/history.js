import { today } from '../../core/format.js';
import { itemText } from '../../shared/patients.js';
// "You should have come": what was planned, when, what was found that day, and the bookings the patient did not keep.
// Used by the doctor's "Not done yet" box and by the case sheet.

const when = (d, now) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== now.slice(0, 4) ? { year: 'numeric' } : {}) });
function ago(d, now) {
  const a = new Date(d + 'T00:00:00'), b = new Date(now + 'T00:00:00'), days = Math.round((b - a) / 864e5);
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
  if (days < 1) return 'today';
  if (months < 1) return days === 1 ? 'yesterday' : `${days} days ago`;
  return months < 24 ? `${months} month${months > 1 ? 's' : ''} ago` : `${Math.floor(months / 12)} years ago`;
}

// Bookings for this patient since the item was planned, in the past, that were never kept ('booked' still, or marked missed).
export const missedSince = (db, pid, since, now = today()) => db.appointments
  .filter((a) => a.pid === pid && a.date >= since && a.date < now && (a.status === 'booked' || a.status === 'missed'))
  .map((a) => a.date).sort();

// x: an item from pendingPlan (needs pid, since; plannedNote if the doctor wrote one, else that day's visit notes are used).
// → { what: 'Root Canal Treatment 36', planned: 'planned 8 Apr (8 months ago)', note: 'Deep caries…', missed: 'Booked 15 Apr — did not come.' }
export function planHistory(db, x, now = today()) {
  const m = missedSince(db, x.pid, x.since, now);
  return {
    what: itemText(x),
    planned: `planned ${when(x.since, now)} (${ago(x.since, now)})`,
    note: x.plannedNote || db.visits.filter((v) => v.pid === x.pid && v.date === x.since).map((v) => v.notes).filter(Boolean).join(' '),
    missed: m.length ? `Booked ${m.map((d) => when(d, now)).join(', ')} — did not come.` : '',
  };
}
// One line: "Root Canal Treatment 36 — planned 8 Apr (8 months ago): Deep caries 36. Booked 15 Apr — did not come."
export function planHistoryText(db, x, now = today()) {
  const h = planHistory(db, x, now);
  return `${h.what} — ${h.planned}${h.note ? ': ' + h.note.replace(/\.?$/, '.') : '.'}${h.missed ? ' ' + h.missed : ''}`;
}
