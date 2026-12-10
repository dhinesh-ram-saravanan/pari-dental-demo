import { ageOf } from '../../core/age.js';
import { ALLERGY_CLASH, MARKS } from '../../core/constants.js';
import { addLog } from '../../core/logs.js';
import { addDays, today, uid } from '../../core/format.js';
import { P, SV, openCases, svByName } from '../../shared/patients.js';
import { labFor } from '../lab/lab.js';

export const blankRec = (teeth = '') => ({ key: uid(), svcId: '', name: '', teeth, price: '', planItemId: null, when: 'done' });
// Lab-made work starts as "measurement taken"; once an order exists for it, the next step is the fixing.
// Root canal work and braces take several visits, so they start as a sitting.
export const stepFor = (db, pid, s) => (s?.lab ? (labFor(db, pid).some((o) => o.svcId === s.id) ? 'fit' : 'measure') : s?.marks === 'rct' || s?.cat === 'o' ? 'sitting' : 'done');
// The usual clinical note for a treatment row at its step; n = which sitting this is.
export function noteFor(db, r, n = 1) {
  const s = SV(db, r.svcId);
  if (!s || r.when === 'later' || r.when === 'measure') return '';
  if (s.marks === 'rct') return r.when === 'sitting' ? (n > 1 ? 'BMP, dressing changed.' : 'Access opening, BMP, dressing placed.') : n > 1 ? 'Obturation done.' : s.note;
  return s.note;
}
// "Next sitting suggested", worked out until the doctor changes it: what this visit leaves to do,
// else the oldest planned item, else nothing (a review). { svcId, name, teeth, note }
export function nextFor(recs, pending) {
  const r = recs.find((x) => x.name && ['later', 'sitting', 'measure'].includes(x.when));
  if (r) return { svcId: r.svcId, name: r.name, teeth: r.teeth, note: r.when === 'sitting' ? 'Next sitting' : r.when === 'measure' ? 'Fixing' : '' };
  const x = pending[0];
  return x ? { svcId: x.svcId || 'other', name: x.name, teeth: x.teeth.join(', '), note: '' } : { svcId: '', name: '', teeth: '', note: '' };
}
// The next booking's reason for reception and the call lists: "Root Canal Treatment 36 (next sitting)", else a review.
export const nextReasonOf = (n, cat) => (n?.name ? n.name + (n.teeth ? ' ' + n.teeth.replace(/\s/g, '') : '') + (n.note ? ` (${n.note.toLowerCase()})` : '') : cat === 'o' ? 'Monthly adjustment' : 'Review');
// "12 months ago", for how long a planned item has waited.
export function agoText(date, now) {
  const a = new Date(date + 'T00:00:00'), b = new Date(now + 'T00:00:00'), days = Math.round((b - a) / 864e5);
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
  if (days < 1) return 'today';
  if (months < 1) return days === 1 ? 'yesterday' : `${days} days ago`;
  return months < 24 ? `${months} month${months > 1 ? 's' : ''} ago` : `${Math.floor(months / 12)} years ago`;
}
// Waits: "45 min", "10 h 5 min".
export const fmtMins = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
export const recFromItem = (db, x, pid) => {
  const s = SV(db, x.svcId) || svByName(db, x.name), when = stepFor(db, pid, s);
  // a treatment already started carries on as the next sitting, already paid for
  if (x.sittings) return { key: uid(), svcId: s?.id || 'other', name: x.name, teeth: x.teeth.join(', '), price: '0', planItemId: x.id, when: 'sitting' };
  return { key: uid(), svcId: s?.id || 'other', name: x.name, teeth: x.teeth.join(', '), price: when === 'fit' ? '0' : x.price ? String(x.price) : '', planItemId: x.id, when };
};

// Check-ups are not "work left to do": a planned one is simply filled in.
export const CHECKUP = /^(Consultation|IOPA X-ray|OPG|Review)$/;
export function newDraft(db, cur) {
  const oc = openCases(db, cur.pid), here = labFor(db, cur.pid).find((o) => o.status === 'arrived'), t = today();
  const open = oc.flatMap((c) => c.items.map((x) => ({ x, c }))).filter(({ x }) => !x.done && !x.dropped);
  const lastOn = (c) => db.visits.filter((v) => v.caseId === c.id).reduce((m, v) => (v.date > m ? v.date : m), c.opened || '');
  // Filled in: lab work that has come back (the fixing), a treatment already started in the last 3 months (the next sitting),
  // else a planned check-up. Never a planned treatment not yet started: that waits under "Not done yet" for the doctor to tap.
  let pre = open.filter(({ x, c }) => (here && x.id === here.itemId) || (x.sittings && lastOn(c) >= addDays(t, -90)));
  if (!pre.length) pre = open.filter(({ x, c }) => c === oc[0] && CHECKUP.test(x.name)).slice(0, 1);
  const home = pre[0]?.c || open[0]?.c || oc[0];
  return { qid: cur.id, pid: cur.pid, teeth: [], caseId: home?.id || 'new', rx: '', remarks: '', next: null, nextIn: null, close: null, milk: (ageOf(P(db, cur.pid)) ?? 99) < 13,
    recs: pre.length ? pre.filter(({ c }) => c === home).map(({ x }) => recFromItem(db, x, cur.pid)) : [blankRec()] };
}

// Prescription lines that clash with the patient's allergy (or other history). line: the first one's medicine; lines: all of them in full. null if none.
export function rxClash(p, text) {
  const allergy = [p.allergy, p.other].filter(Boolean).join(' · ');
  const lines = text.split('\n').filter((l) => ALLERGY_CLASH.some(([a, m]) => a.test(allergy) && m.test(l)));
  return lines.length ? { line: lines[0].split(',')[0].trim(), lines, allergy } : null;
}
// Typed or changed prescription text that clashes and the doctor has not yet said "go ahead" to. d.rxOk = the text last accepted.
export const rxNeedsCheck = (p, d) => (d.rx.trim() && d.rx !== d.rxOk ? rxClash(p, d.rx) : null);

// Sets tooth chart marks (m '' = healthy, no mark) and logs one line for the change, not one per tap.
// marks: { tooth: mark }. Teeth already showing that mark are left out of the log; nothing changed, nothing logged.
export function setChart(db, pid, marks, undo = false) {
  const ch = (db.charts[pid] ||= {}), by = {};
  for (const [n, m] of Object.entries(marks)) {
    if ((ch[n] || '') === m) continue;
    if (m) ch[n] = m; else delete ch[n];
    (by[m] ||= []).push(n);
  }
  const name = P(db, pid).name, parts = Object.entries(by).map(([m, t]) => `${t.sort().join(', ')} ${undo ? 'put back to' : 'marked'} ${m ? MARKS[m]?.toLowerCase() || m : 'healthy'}`);
  if (parts.length) addLog(db, 'Doctor', `Tooth chart: ${parts.join('; ')} for ${name}`, 'doctor');
}

// Adds prescription lines, skipping any medicine already in the box (same name before the first comma, any case).
export function rxAdd(rx, text) {
  const nm = (l) => l.split(',')[0].trim().toLowerCase(), have = new Set(rx.split('\n').filter((l) => l.trim()).map(nm));
  const add = text.split('\n').filter((l) => l.trim() && !have.has(nm(l)));
  return { rx: add.length ? (rx.trim() ? rx.replace(/\n*$/, '\n') : '') + add.join('\n') : rx, added: add.join('\n') };
}
