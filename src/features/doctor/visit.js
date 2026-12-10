import { DOCTOR, GONE } from '../../core/constants.js';
import { nowT, sum, today, uid } from '../../core/format.js';
import { P, SV, itemText, svByName } from '../../shared/patients.js';
import { curQ } from '../front-desk/queue.js';
import { CHECKUP } from './draft.js';
import { atLab, createLabOrder, labText } from '../lab/lab.js';
import { deductForVisit, restoreForVisit } from '../inventory/inventory.js';
const titleOf = (x) => x.name.replace(' package', '') + (x.teeth.length ? ' – ' + x.teeth.join(', ') : '');
// A plan named after an item that was dropped takes the name of what is really being done.
function retitle(c) {
  if (!c.items.some((x) => x.dropped && titleOf(x) === c.title)) return;
  const nx = c.items.find((x) => !x.dropped && !CHECKUP.test(x.name));
  if (nx) c.title = titleOf(nx);
}

// The doctor crosses a planned item off, with the reason. It is kept (marked dropped) so the history stays.
export function dropItem(db, caseId, itemId, reason) {
  const c = db.cases.find((x) => x.id === caseId), it = c?.items.find((x) => x.id === itemId);
  if (!it || it.done || it.dropped) return GONE;
  it.dropped = { on: today(), reason: reason.trim() || 'Not needed' };
  retitle(c);
  // nothing left to do: the plan is completed, unless the patient is in the chair (the visit decides then)
  if (curQ(db)?.pid !== c.pid && c.items.every((x) => x.done || x.dropped)) c.status = 'closed';
  return { ok: true, msg: `${itemText(it)} dropped for ${P(db, c.pid).name}: ${it.dropped.reason}` };
}

// Doctor finishes the visit. d = { pid, caseId, recs:[{svcId,name,teeth,price,planItemId,when,note}], notes, remarks, rx,
//   next:{svcId,name,teeth,note} (next sitting suggested), nextIn, nextReason, close }
// when: 'done' (default) · 'sitting' (done in part today, more sittings to come) · 'later' (planned, not done today)
//       · 'measure' (lab work: measurement taken) · 'fit' (lab work fitted)
export function handOver(db, d) {
  const q = curQ(db), recs = d.recs.filter((r) => r.name.trim());
  if (!q) return { ok: false, msg: 'No patient is in the chair' };
  if (!recs.some((r) => r.when !== 'later')) return { ok: false, msg: 'Choose at least one treatment done today' };
  const next = d.next?.name?.trim() ? { ...d.next, teeth: d.next.teeth || '' } : null;
  for (const r of [...recs, ...(next ? [next] : [])]) {
    const bad = r.teeth.split(/[ ,]+/).filter(Boolean).find((n) => !/^([1-4][1-8]|[5-8][1-5])$/.test(n)); // adult and milk teeth
    if (bad) return { ok: false, msg: `“${bad}” is not a tooth number. Use 11–48, or 51–85 for milk teeth.` };
    if (r.price && !(+r.price >= 0)) return { ok: false, msg: `Check the price for ${r.name}` };
  }
  const p0 = P(db, d.pid);
  let c = db.cases.find((x) => x.id === d.caseId);
  // everything needed to take the visit back if the doctor handed over by mistake
  const undo = { items: [], created: [], lab: [], fitted: [], sat: [], newCase: !c, caseStatus: c?.status, title: c?.title };
  // a typed "Other" never names the plan: the main pad service does, else the tooth
  if (!c) { const f = recs.find((r) => SV(db, r.svcId) && !CHECKUP.test(r.name.trim())) || recs.find((r) => !CHECKUP.test(r.name.trim())) || recs[0], typed = !SV(db, f.svcId) && f.teeth; c = { id: 'c' + uid(), pid: p0.id, cat: SV(db, f.svcId)?.cat || p0.cat, title: typed ? 'Tooth ' + f.teeth : f.name.replace(' package', '') + (f.teeth ? ' – ' + f.teeth : ''), status: 'open', opened: today(), sittings: 1, items: [], ortho: SV(db, f.svcId)?.cat === 'o' }; db.cases.push(c); }
  const ch = (db.charts[d.pid] = db.charts[d.pid] || {}), done = [];
  recs.forEach((r) => {
    // a typed "Other" treatment is not added to the price list: reception sets its amount at checkout
    const s = (r.svcId && r.svcId !== 'other' ? SV(db, r.svcId) : svByName(db, r.name.trim())) || { id: '', name: r.name.trim(), price: null, marks: '' };
    const teeth = r.teeth.split(/[ ,]+/).filter(Boolean), price = r.price === '' || r.price == null ? null : +r.price, note = (r.note || '').trim();
    // a planned item picked from the dropdown (not the "Still planned" link) still ticks the plan
    let it = (r.planItemId && c.items.find((x) => x.id === r.planItemId)) || c.items.find((x) => !x.done && !x.dropped && x.name === s.name && (!teeth.length || !x.teeth.length || x.teeth.join() === teeth.join()));
    if (!it) { it = { id: uid(), name: s.name, svcId: s.id, teeth, price: price ?? s.price, done: false, plannedOn: today() }; c.items.push(it); undo.created.push(it.id); }
    Object.assign(it, { name: s.name, svcId: s.id, teeth });
    if (price !== null && r.when !== 'fit' && !it.sittings) it.price = price; // later sittings and the fixing are ₹0 lines; the plan keeps the real price
    if (r.when === 'later') { it.plannedNote = note || d.notes || ''; return; } // stays on the plan for another day, with what was found
    if (r.when === 'measure') { // the supplier makes it; fixing is a later visit
      undo.lab.push(createLabOrder(db, { pid: d.pid, svc: s, teeth, caseId: c.id, itemId: it.id, details: r.lab }).id);
      done.push({ name: s.name, teeth, price, note, step: 'Measurement taken' }); // shown as "Impression taken"; checkout and reports read this word
      return;
    }
    // A treatment charged once can take several visits: each one is recorded as "Sitting n".
    const n = (it.sittings || 0) + 1;
    if (r.when === 'sitting') {
      it.sittings = n; undo.sat.push(it.id);
      done.push({ name: s.name, teeth, price, note, step: `Sitting ${n}` });
      return;
    }
    if (it.sittings) { it.sittings = n; undo.sat.push(it.id); }
    if (!it.done) undo.items.push(it.id);
    Object.assign(it, { done: true, doneDate: today() });
    if (s.marks) teeth.forEach((n) => { ch[n] = s.marks; });
    if (r.when === 'fit') {
      const o = db.labOrders.filter((x) => x.pid === d.pid && x.svcId === s.id && (x.status === 'arrived' || atLab(x))).sort((a, b) => (a.status === 'arrived' ? -1 : 1) - (b.status === 'arrived' ? -1 : 1))[0];
      if (o) {
        undo.fitted.push([o.id, o.status]); Object.assign(o, { status: 'fitted', fittedOn: today() });
        // fitted on an earlier day than booked: the fixing slot that was held is freed
        db.appointments.forEach((a) => { if (a.pid === d.pid && a.status === 'booked' && a.date > today() && [labText(o) + " fixing", labText(o) + " fitting"].includes(a.reason)) a.status = 'cancelled'; });
      }
      done.push({ name: s.name, teeth, price, note, step: 'Fixed' });
      return;
    }
    done.push({ name: s.name, teeth, price, note, ...(it.sittings ? { step: `Sitting ${n}, completed` } : {}) });
  });
  // The next sitting suggested becomes (or updates) a plan item, carrying that day's findings for "you should have come".
  if (next) {
    const s = (next.svcId && next.svcId !== 'other' ? SV(db, next.svcId) : svByName(db, next.name.trim())) || { id: '', name: next.name.trim(), price: null };
    const teeth = next.teeth.split(/[ ,]+/).filter(Boolean), plannedNote = [d.notes, next.note].map((x) => (x || '').trim()).filter(Boolean).join(' · ');
    let it = c.items.find((x) => !x.done && !x.dropped && x.name === s.name && x.teeth.join() === teeth.join());
    if (!it) { it = { id: uid(), name: s.name, svcId: s.id, teeth, price: s.price, done: false, plannedOn: today() }; c.items.push(it); undo.created.push(it.id); }
    it.plannedNote = plannedNote;
  }
  retitle(c);
  if (d.close == null ? c.items.every((x) => x.done || x.dropped) : d.close) c.status = 'closed';
  db.visits.filter((y) => y.pid === d.pid && y.fu && y.fu !== 'done').forEach((y) => { y.fu = 'done'; });
  q.outTime = nowT();
  const vis = { id: 'v' + uid(), pid: d.pid, caseId: c.id, date: today(), services: done, next, complaint: q.complaint || '', notes: d.notes || '', rx: d.rx || '', total: sum(done, (x) => x.price || 0), handled: DOCTOR, nextVisit: null, nextReason: next || d.nextIn ? d.nextReason || '' : '', suggest: d.nextIn, fu: null, stage: 'checkout', inTime: q.inTime, outTime: q.outTime, remarks: d.remarks || q.remarks || '', undo };
  vis.stockUsed = deductForVisit(db, done, p0.name);
  db.visits.push(vis);
  q.status = 'checkout'; q.visitId = vis.id;
  const ap = db.appointments.find((x) => x.pid === d.pid && x.date === today() && x.status === 'checked-in');
  if (ap) ap.status = 'visited';
  return { ok: true, msg: `${p0.name} handed over to reception${vis.rx.trim() ? ', with a prescription' : ''}` };
}

// The doctor handed over by mistake: the visit comes back to the chair, as long as reception has not finished it.
export function takeBack(db, qid) {
  const q = db.queue.find((x) => x.id === qid), v = q && db.visits.find((y) => y.id === q.visitId);
  if (!v || q.status !== 'checkout') return GONE;
  if (curQ(db)) return { ok: false, msg: `${P(db, curQ(db).pid).name} is in the chair now. Finish that visit first.` };
  const c = db.cases.find((x) => x.id === v.caseId), u = v.undo || { items: [], created: [], lab: [], fitted: [] };
  if (c) {
    c.items.forEach((x) => { if (u.items.includes(x.id)) { x.done = false; delete x.doneDate; } if ((u.sat || []).includes(x.id)) x.sittings -= 1; });
    if (u.newCase) db.cases = db.cases.filter((x) => x.id !== c.id); else Object.assign(c, { status: u.caseStatus || 'open', title: u.title || c.title });
  }
  db.labOrders = db.labOrders.filter((o) => !u.lab.includes(o.id));
  u.fitted.forEach(([id, st]) => { const o = db.labOrders.find((x) => x.id === id); if (o) Object.assign(o, { status: st, fittedOn: '' }); });
  restoreForVisit(db, v.stockUsed);
  db.visits = db.visits.filter((y) => y.id !== v.id);
  Object.assign(q, { status: 'in' }); delete q.visitId; delete q.outTime;
  const ap = db.appointments.find((x) => x.pid === q.pid && x.date === today() && x.status === 'visited');
  if (ap) ap.status = 'checked-in';
  // the doctor's form is filled in again with what was recorded
  const draft = { qid, pid: q.pid, teeth: [], caseId: u.newCase ? 'new' : v.caseId, rx: v.rx || '', remarks: v.remarks || '', next: v.next || null, nextIn: v.suggest || '', close: null,
    recs: v.services.map((s) => ({ key: uid(), svcId: svByName(db, s.name)?.id || 'other', name: s.name, teeth: (s.teeth || []).join(', '), price: s.price == null ? '' : String(s.price), planItemId: null, note: s.note || '', noteTouched: true,
      when: (s.step === 'Fixed' || s.step === 'Fitted') ? 'fit' : ['Measurement taken', 'Impression taken'].includes(s.step) ? 'measure' : /^Sitting \d+$/.test(s.step || '') ? 'sitting' : 'done' })) };
  return { ok: true, draft, msg: `${P(db, q.pid).name} is back in your chair` };
}
