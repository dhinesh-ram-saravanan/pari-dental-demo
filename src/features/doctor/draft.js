import { ageOf } from '../../core/age.js';
import { uid } from '../../core/format.js';
import { P, SV, openCases, svByName } from '../../shared/patients.js';
import { labFor } from '../lab/lab.js';

export const blankRec = (teeth = '') => ({ key: uid(), svcId: '', name: '', teeth, price: '', planItemId: null, when: 'done' });
// Lab-made work starts as "measurement taken"; once an order exists for it, the next step is the fitting.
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
