import { ageOf } from '../../core/age.js';
import { ALLERGY_CLASH, MARKS } from '../../core/constants.js';
import { addLog } from '../../core/logs.js';
import { uid } from '../../core/format.js';
import { P, SV, openCases, svByName } from '../../shared/patients.js';
import { labFor } from '../lab/lab.js';

export const blankRec = (teeth = '') => ({ key: uid(), svcId: '', name: '', teeth, price: '', planItemId: null, when: 'done' });
// Lab-made work starts as "measurement taken"; once an order exists for it, the next step is the fixing.
export const stepFor = (db, pid, s) => (!s?.lab ? 'done' : labFor(db, pid).some((o) => o.svcId === s.id) ? 'fit' : 'measure');
export const recFromItem = (db, x, pid) => {
  const s = SV(db, x.svcId) || svByName(db, x.name), when = stepFor(db, pid, s);
  // a treatment already started carries on as the next sitting, already paid for
  if (x.sittings) return { key: uid(), svcId: s?.id || 'other', name: x.name, teeth: x.teeth.join(', '), price: '0', planItemId: x.id, when: 'sitting' };
  return { key: uid(), svcId: s?.id || 'other', name: x.name, teeth: x.teeth.join(', '), price: when === 'fit' ? '0' : x.price ? String(x.price) : '', planItemId: x.id, when };
};

export function newDraft(db, cur) {
  const oc = openCases(db, cur.pid), here = labFor(db, cur.pid).find((o) => o.status === 'arrived');
  // what this visit is for: lab work that has arrived, else a treatment already started (next sitting), else the next planned item
  const all = oc.flatMap((c) => c.items), nx = (here && all.find((x) => x.id === here.itemId && !x.done)) || all.find((x) => !x.done && x.sittings) || oc[0]?.items.find((x) => !x.done);
  return { qid: cur.id, pid: cur.pid, teeth: [], caseId: oc[0]?.id || 'new', rx: '', remarks: '', notes: '', notesTouched: false, nextIn: '', nextReason: '', reasonTouched: false, close: null, milk: (ageOf(P(db, cur.pid)) ?? 99) < 13, ...(nx ? { caseId: oc.find((c) => c.items.includes(nx)).id } : {}), recs: nx ? [nx, ...(oc.find((c) => c.items.includes(nx))?.items.filter((x) => x !== nx && !x.done && x.sittings) || [])].map((x) => recFromItem(db, x, cur.pid)) : [blankRec()] };
}

// The prescription line that clashes with the patient's allergy (or other history), with what the record says; null if none.
export function rxClash(p, text) {
  const allergy = [p.allergy, p.other].filter(Boolean).join(' · ');
  for (const [a, m] of ALLERGY_CLASH) {
    const line = a.test(allergy) && text.split('\n').find((l) => m.test(l));
    if (line) return { line: line.split(',')[0].trim(), allergy };
  }
  return null;
}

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
