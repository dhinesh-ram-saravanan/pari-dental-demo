import { describe, it, expect, beforeEach } from 'vitest';
import { seed } from '../../core/seed.js';
import { curQ } from '../front-desk/queue.js';
import { P } from '../../shared/patients.js';
import { RX, RX_RENAMED } from '../../core/constants.js';
import { addDays, today } from '../../core/format.js';
import { pendingPlan } from '../../shared/patients.js';
import { agoText, fmtMins, newDraft, nextFor, nextReasonOf, noteFor, recFromItem, rxAdd, rxClash, rxNeedsCheck, setChart, stepFor } from './draft.js';
import { dropItem, handOver, takeBack } from './visit.js';
import { planHistory, planHistoryText } from './history.js';
import { checkout, coInit } from '../front-desk/checkout.js';
import { callEntries } from '../calendar/followups.js';

describe('prescription allergy warning', () => {
  it('names the medicine that clashes, not the first one in a repeated prescription', () => {
    const c = rxClash({ allergy: 'Paracetamol' }, 'Amoxicillin 500mg, three times a day, 5 days\nParacetamol 650mg when needed for pain');
    expect(c).toMatchObject({ line: 'Paracetamol 650mg when needed for pain', allergy: 'Paracetamol' });
  });
  it('says what the record says when the allergy is written under "any other"', () => {
    expect(rxClash({ allergy: '', other: 'Penicillin reaction' }, 'Amoxicillin 500mg, three times a day, 5 days')).toMatchObject({ line: 'Amoxicillin 500mg', allergy: 'Penicillin reaction' });
  });
  it('stays quiet when nothing clashes', () => {
    expect(rxClash({ allergy: 'Penicillin' }, 'Paracetamol 650mg when needed for pain')).toBeNull();
    expect(rxClash({}, 'Amoxicillin 500mg')).toBeNull();
  });
});

describe('doctor actions name the patient for the Logs page', () => {
  let db;
  beforeEach(() => { db = seed(); });
  const logs = () => (db.logs || []).map((l) => l.text);
  const finish = (rx) => { const cur = curQ(db); return { cur, r: handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: 'Consultation', teeth: '', price: '200', when: 'done' }], close: false, rx }) }; };

  it('tooth chart: one line per change, healthy and undo included, nothing when unchanged', () => {
    const cur = curQ(db), name = P(db, cur.pid).name, before = logs().length;
    setChart(db, cur.pid, { 37: 'crown', 36: 'crown' });
    setChart(db, cur.pid, { 36: 'crown' }); // already a crown: no line
    setChart(db, cur.pid, { 36: '' });
    setChart(db, cur.pid, { 37: '' }, true);
    expect(logs().slice(before)).toEqual([`Tooth chart: 36, 37 marked crown for ${name}`, `Tooth chart: 36 marked healthy for ${name}`, `Tooth chart: 37 put back to healthy for ${name}`]);
    expect(db.charts[cur.pid][36]).toBeUndefined();
    expect(logs().at(-1)).not.toMatch(/undefined/);
  });

  it('hand over says a prescription was written, without its text; take back names the patient', () => {
    const { cur, r } = finish('Amoxicillin 500mg, three times a day, 5 days');
    const name = P(db, cur.pid).name;
    expect(r).toMatchObject({ ok: true, msg: `${name} handed over to reception, with a prescription` });
    expect(takeBack(db, cur.id)).toMatchObject({ ok: true, msg: `${name} is back in your chair` });
  });

  it('hand over without a prescription does not mention one', () => {
    const { cur, r } = finish('  ');
    expect(r.msg).toBe(`${P(db, cur.pid).name} handed over to reception`);
  });
});

describe('prescription buttons', () => {
  it('a second tap on a medicine already in the box adds nothing', () => {
    const once = rxAdd('', RX[2]);
    expect(once).toEqual({ rx: RX[2], added: RX[2] });
    expect(rxAdd(once.rx, RX[2])).toEqual({ rx: RX[2], added: '' });
    // the doctor changed the dose by hand: still the same medicine
    expect(rxAdd('ibuprofen 400mg, 1-0-1 after food, 2 days', RX[2]).added).toBe('');
  });
  it('another medicine goes on a new line; repeat-last adds only the missing ones', () => {
    expect(rxAdd(RX[0] + '\n', RX[1]).rx).toBe(RX[0] + '\n' + RX[1]);
    expect(rxAdd(RX[0], RX[0] + '\n' + RX[1])).toEqual({ rx: RX[0] + '\n' + RX[1], added: RX[1] });
  });
  it('every old default line has a new one, and new lines keep their button name', () => {
    expect(Object.values(RX_RENAMED)).toEqual(RX);
    Object.entries(RX_RENAMED).forEach(([o, n]) => expect(n.split(',')[0]).toBe(o.split(',')[0].replace(' when needed for pain', '')));
  });
});

describe('acceptance-test fixes (doctor)', () => {
  let db, cur, name;
  const svc = (n) => db.services.find((s) => s.name === n);
  // the patient in the chair was told a year ago to get 36 filled, and never came
  const oldPlan = () => {
    const f = svc('Teeth Filling'), c = { id: 'cold', pid: cur.pid, cat: 'g', title: 'Teeth Filling – 36', status: 'open', opened: addDays(today(), -365), sittings: 1,
      items: [{ id: 'iold', name: f.name, svcId: f.id, teeth: ['36'], price: f.price, done: false, plannedOn: addDays(today(), -365) }] };
    db.cases = db.cases.filter((x) => x.pid !== cur.pid); db.cases.push(c); return c;
  };
  const rec = (n, teeth, when, extra = {}) => ({ svcId: svc(n).id, name: n, teeth, price: '', when, ...extra });
  beforeEach(() => { db = seed(); cur = curQ(db); name = P(db, cur.pid).name; });

  it('B1: an old planned item is listed, never pre-filled as done, and has no "done" note', () => {
    oldPlan();
    const d = newDraft(db, cur);
    expect(d.recs).toHaveLength(1);
    expect(d.recs[0]).toMatchObject({ svcId: '', name: '' });
    expect(d.caseId).toBe('cold'); // the plan it belongs to is still chosen, for when the doctor taps it
    expect(noteFor(db, d.recs[0])).toBe('');
    const p = pendingPlan(db, cur.pid);
    expect(p.map((x) => [x.name, x.since])).toEqual([['Teeth Filling', addDays(today(), -365)]]);
    expect(agoText(p[0].since, today())).toBe('12 months ago');
  });

  it('B1: still filled in: a planned check-up, a treatment already started (recent), and lab work that is back', () => {
    const c = oldPlan(), rct = svc('Root Canal Treatment');
    c.items.unshift({ id: 'icon', name: 'Consultation', svcId: '', teeth: [], price: 200, done: false }); // a check-up planned by an older version of the app
    expect(newDraft(db, cur).recs.map((r) => [r.name, r.when, r.price])).toEqual([['Consultation', 'done', '200']]);
    c.items.push({ id: 'irct', name: rct.name, svcId: rct.id, teeth: ['46'], price: 5000, done: false, sittings: 1 });
    c.opened = addDays(today(), -20);
    expect(newDraft(db, cur).recs.map((r) => [r.name, r.when, r.price])).toEqual([['Root Canal Treatment', 'sitting', '0']]); // next sitting, not "completed"
    c.opened = addDays(today(), -120); // started 4 months ago: not filled in, only listed
    expect(newDraft(db, cur).recs.map((r) => r.name)).toEqual(['Consultation']);
  });

  it('B2: root canal starts as sitting 1 with a sitting note; the note follows the step', () => {
    const rct = svc('Root Canal Treatment');
    expect(stepFor(db, cur.pid, rct)).toBe('sitting');
    expect(stepFor(db, cur.pid, svc('Teeth Filling'))).toBe('done');
    expect(noteFor(db, { svcId: rct.id, when: 'sitting' }, 1)).toBe('Access opening, BMP, dressing placed.');
    expect(noteFor(db, { svcId: rct.id, when: 'sitting' }, 1)).not.toMatch(/obturation/i);
    expect(noteFor(db, { svcId: rct.id, when: 'sitting' }, 2)).toBe('BMP, dressing changed.');
    expect(noteFor(db, { svcId: rct.id, when: 'done' }, 3)).toBe('Obturation done.');
    expect(noteFor(db, { svcId: rct.id, when: 'later' }, 1)).toBe('');
    // a planned RCT not yet started also comes in as sitting 1, with its full price
    const r = recFromItem(db, { id: 'x', name: rct.name, svcId: rct.id, teeth: ['46'], price: 5000 }, cur.pid);
    expect(r).toMatchObject({ when: 'sitting', price: '5000' });
  });

  it('B3: dropping a planned item keeps it with the reason, hides it, and the plan is renamed to what is done', () => {
    const c = oldPlan();
    expect(dropItem(db, 'cold', 'iold', 'Not needed — RCT instead')).toMatchObject({ ok: true, msg: `Teeth Filling 36 dropped for ${name}: Not needed — RCT instead` });
    expect(c.items[0].dropped).toEqual({ on: today(), reason: 'Not needed — RCT instead' });
    expect(pendingPlan(db, cur.pid)).toEqual([]);
    expect(c.status).toBe('open'); // patient is in the chair: this visit decides
    expect(dropItem(db, 'cold', 'iold', 'again').ok).toBe(false);
    const r = handOver(db, { pid: cur.pid, caseId: 'cold', recs: [rec('Root Canal Treatment', '46', 'sitting')], rx: '' });
    expect(r.ok).toBe(true);
    expect(c.title).toBe('Root Canal Treatment – 46');
    expect(c.items.map((x) => x.name)).toEqual(['Teeth Filling', 'Root Canal Treatment']); // history stays
    expect(c.items[1].plannedOn).toBe(today());
    takeBack(db, cur.id);
    expect(c.title).toBe('Teeth Filling – 36');
  });

  it('B3: dropping the last item of a plan when the patient is not here completes the plan', () => {
    const c = oldPlan(); cur.status = 'waiting';
    dropItem(db, 'cold', 'iold', '');
    expect(c).toMatchObject({ status: 'closed' });
    expect(c.items[0].dropped.reason).toBe('Not needed');
  });

  it("B8: today's complaint from check-in is saved on the visit", () => {
    cur.complaint = 'Pain 36 since 3 days';
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [rec('Teeth Cleaning', '', 'done')], rx: '' });
    expect(db.visits.at(-1).complaint).toBe('Pain 36 since 3 days');
  });

  it('B10: the next sitting suggested is what was planned, and becomes the booking reason', () => {
    expect(nextFor([rec('Teeth Cleaning', '', 'done'), rec('Teeth Filling', '36', 'later')], [])).toMatchObject({ name: 'Teeth Filling', teeth: '36', note: '' });
    expect(nextReasonOf(nextFor([rec('Root Canal Treatment', '46', 'sitting')], []), 'g')).toBe('Root Canal Treatment 46 (next sitting)');
    expect(nextReasonOf(nextFor([rec('Teeth Cleaning', '', 'done')], [{ name: 'Wisdom Teeth Removal', svcId: 'x', teeth: ['48'] }]), 'g')).toBe('Wisdom Teeth Removal 48');
    expect(nextReasonOf(nextFor([rec('Teeth Cleaning', '', 'done')], []), 'g')).toBe('Review');
    expect(nextReasonOf(null, 'o')).toBe('Monthly adjustment');
    expect(nextReasonOf({ name: 'Root Canal Treatment', teeth: '36, 37', note: 'Obturation' }, 'g')).toBe('Root Canal Treatment 36,37 (obturation)');
  });

  it('B13: brand names clash, every clashing line is found, and typed text is checked once', () => {
    expect(rxClash({ allergy: 'Penicillin' }, 'Augmentin 625, 1-0-1').line).toBe('Augmentin 625');
    expect(rxClash({ allergy: 'Penicillin' }, 'Mox 500 1-1-1')).not.toBeNull();
    expect(rxClash({ allergy: 'Penicillin' }, 'Clavam 625')).not.toBeNull();
    expect(rxClash({ allergy: 'NSAIDs' }, 'Combiflam\nZerodol SP\nParacetamol 650mg').lines).toEqual(['Combiflam', 'Zerodol SP']);
    expect(rxClash({ allergy: 'Brufen' }, 'Aceclofenac 100mg')).not.toBeNull();
    expect(rxClash({ allergy: 'Paracetamol' }, 'Combiflam')).not.toBeNull();
    const p = { allergy: 'Penicillin' }, rx = 'Augmentin 625, 1-0-1\nParacetamol 650mg';
    expect(rxNeedsCheck(p, { rx })).toMatchObject({ lines: ['Augmentin 625, 1-0-1'] });
    expect(rxNeedsCheck(p, { rx, rxOk: rx })).toBeNull(); // already said go ahead to this text
    expect(rxNeedsCheck(p, { rx: rx + '\nMox 250', rxOk: rx })).not.toBeNull(); // changed since
    expect(rxNeedsCheck(p, { rx: 'Paracetamol 650mg' })).toBeNull();
  });

  it('B17: long waits read in hours', () => {
    expect(fmtMins(45)).toBe('45 min');
    expect(fmtMins(605)).toBe('10 h 5 min');
  });
});

describe('treatment record like the paper case sheet (phase 2)', () => {
  let db, cur;
  const svc = (n) => db.services.find((s) => s.name === n);
  const line = (n, teeth, when, note = '') => ({ svcId: svc(n).id, name: n, teeth, price: String(svc(n).price), when, note });
  beforeEach(() => { db = seed(); cur = curQ(db); db.cases = db.cases.filter((x) => x.pid !== cur.pid); db.labOrders = db.labOrders.filter((o) => o.pid !== cur.pid); });

  it('each line keeps its own note on the visit; the next sitting becomes a plan item with that day\'s findings', () => {
    const r = handOver(db, { pid: cur.pid, caseId: 'new', recs: [line('Root Canal Treatment', '36', 'sitting', 'Access opening, BMP, dressing placed.')], notes: 'Deep caries 36, pulp exposed.',
      next: { svcId: svc('Root Canal Treatment').id, name: 'Root Canal Treatment', teeth: '36', note: 'Obturation' }, nextIn: '7', nextReason: 'Root Canal Treatment 36 (obturation)', rx: '' });
    expect(r.ok).toBe(true);
    const v = db.visits.at(-1), c = db.cases.find((x) => x.id === v.caseId);
    expect(v.services[0]).toMatchObject({ name: 'Root Canal Treatment', teeth: ['36'], step: 'Sitting 1', note: 'Access opening, BMP, dressing placed.' });
    expect(v).toMatchObject({ nextReason: 'Root Canal Treatment 36 (obturation)', suggest: '7' });
    expect(c.items).toHaveLength(1); // the sitting under way is the same item: no second RCT 36
    expect(c.items[0].plannedNote).toBe('Deep caries 36, pulp exposed. · Obturation');
    expect(c.status).toBe('open');
  });

  it('a different next treatment is added to the plan; "Plan for later" keeps the day\'s note', () => {
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [line('Teeth Cleaning', '', 'done'), line('Teeth Filling', '46', 'later', 'Class II caries 46')], notes: 'Calculus ++',
      next: { svcId: svc('Wisdom Teeth Removal').id, name: 'Wisdom Teeth Removal', teeth: '48', note: '' }, rx: '' });
    const c = db.cases.at(-1);
    expect(c.items.map((x) => [x.name, x.teeth.join(), x.done, x.plannedNote || ''])).toEqual([
      ['Teeth Cleaning', '', true, ''], ['Teeth Filling', '46', false, 'Class II caries 46'], ['Wisdom Teeth Removal', '48', false, 'Calculus ++']]);
    expect(pendingPlan(db, cur.pid).every((x) => x.plannedOn === today())).toBe(true);
  });

  it('a wrong tooth on the next sitting is refused', () => {
    expect(handOver(db, { pid: cur.pid, caseId: 'new', recs: [line('Teeth Cleaning', '', 'done')], next: { svcId: '', name: 'Teeth Filling', teeth: '99', note: '' }, rx: '' }))
      .toMatchObject({ ok: false, msg: '“99” is not a tooth number. Use 11–48, or 51–85 for milk teeth.' });
  });

  it('history: planned when, the findings, and bookings not kept', () => {
    const t = today(), planned = addDays(t, -240), booked = addDays(t, -233);
    const x = { pid: cur.pid, name: 'Root Canal Treatment', teeth: ['36'], since: planned, plannedNote: 'Deep caries 36' };
    db.appointments = db.appointments.filter((a) => a.pid !== cur.pid); // the sample day has its own missed booking for her
    db.visits = db.visits.filter((v) => v.pid !== cur.pid);
    db.appointments.push({ id: 'm1', pid: cur.pid, date: booked, time: '10:00', reason: 'RCT', status: 'booked' });
    db.appointments.push({ id: 'm2', pid: cur.pid, date: addDays(t, -250), time: '10:00', reason: 'old', status: 'booked' }); // before it was planned
    db.appointments.push({ id: 'm3', pid: cur.pid, date: addDays(t, -100), time: '10:00', reason: 'kept', status: 'visited' });
    const h = planHistory(db, x, t), day = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== t.slice(0, 4) ? { year: 'numeric' } : {}) });
    expect(h).toEqual({ what: 'Root Canal Treatment 36', planned: `planned ${day(planned)} (7 months ago)`, note: 'Deep caries 36', missed: `Booked ${day(booked)} — did not come.` });
    expect(planHistoryText(db, x, t)).toBe(`Root Canal Treatment 36 — planned ${day(planned)} (7 months ago): Deep caries 36. Booked ${day(booked)} — did not come.`);
    expect(planHistoryText(db, { ...x, plannedNote: '' }, addDays(planned, 1))).toBe(`Root Canal Treatment 36 — planned ${day(planned)} (yesterday).`);
    // older plans have no note of their own: that day's visit notes are used
    db.visits.push({ id: 'vh', pid: cur.pid, date: planned, notes: 'Caries on 36, RCT advised.', services: [] });
    expect(planHistory(db, { ...x, plannedNote: '' }, t).note).toBe('Caries on 36, RCT advised.');
  });
});

describe('next sitting reaches reception (R1, R7)', () => {
  let db, cur;
  const svc = (n) => db.services.find((s) => s.name === n);
  beforeEach(() => { db = seed(); cur = curQ(db); db.cases = db.cases.filter((x) => x.pid !== cur.pid); db.labOrders = db.labOrders.filter((o) => o.pid !== cur.pid); db.appointments = db.appointments.filter((a) => a.pid !== cur.pid); });
  const hand = (nextIn) => {
    const next = { svcId: svc('Root Canal Treatment').id, name: 'Root Canal Treatment', teeth: '36', note: 'Next sitting' };
    expect(handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: next.svcId, name: next.name, teeth: '36', price: '4000', when: 'sitting', note: 'BMP' }], notes: 'BMP',
      next, nextIn, nextReason: nextReasonOf(next, 'g'), rx: '' }).ok).toBe(true);
    return db.queue.find((q) => q.visitId === db.visits.at(-1).id);
  };
  it('with "when" left at None, checkout still gets the reason; Book now and the call list use it', () => {
    const q = hand(''), v = db.visits.find((x) => x.id === q.visitId);
    expect(v.nextReason).toBe('Root Canal Treatment 36 (next sitting)');
    const co = coInit(db, q.id);
    expect(co).toMatchObject({ nextMode: 'none', reason: 'Root Canal Treatment 36 (next sitting)' });
    // reception chooses Remind later: the call list shows the doctor's reason, not "Check-up"
    expect(checkout(db, { ...co, paid: '0', nextMode: 'remind', date: today() }).ok).toBe(true);
    const { toCall, called } = callEntries(db);
    expect([...toCall, ...called].find((e) => e.id === v.id)).toMatchObject({ kind: 'fu', reason: 'Root Canal Treatment 36 (next sitting)' });
  });
  it('with a timing, checkout books on that day with the reason', () => {
    const q = hand('30'), co = coInit(db, q.id);
    expect(co).toMatchObject({ nextMode: 'book', date: addDays(today(), 30), reason: 'Root Canal Treatment 36 (next sitting)' });
    expect(checkout(db, { ...co, paid: '0' }).ok).toBe(true);
    expect(db.appointments.at(-1)).toMatchObject({ pid: cur.pid, date: addDays(today(), 30) });
  });
  it('a typed "Other" line never names the plan', () => {
    const rct = svc('Root Canal Treatment');
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: 'other', name: 'Pulp vitality test', teeth: '46', price: '', when: 'done' }, { svcId: rct.id, name: rct.name, teeth: '46', price: '4000', when: 'sitting' }], notes: '', rx: '' });
    expect(db.cases.find((c) => c.id === db.visits.at(-1).caseId).title).toBe('Root Canal Treatment – 46');
    db = seed(); cur = curQ(db); db.cases = db.cases.filter((x) => x.pid !== cur.pid);
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: 'other', name: 'Pulp vitality test', teeth: '46', price: '', when: 'done' }], notes: '', rx: '' });
    expect(db.cases.find((c) => c.id === db.visits.at(-1).caseId).title).toBe('Tooth 46');
  });
});
