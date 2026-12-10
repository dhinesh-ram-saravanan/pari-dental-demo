import { describe, it, expect, beforeEach } from 'vitest';
import { slotsFor } from '../src/core/constants.js';
import { addDays, today } from '../src/core/format.js';
import { seed } from '../src/core/seed.js';
import { bal, priceApprovals } from '../src/features/billing/balance.js';
import { payDue } from '../src/features/billing/payments.js';
import { bookAppt, cancelBooking, firstFree, markReminded, submitBooking } from '../src/features/calendar/booking.js';
import { callEntries, callLists, callsDue, entryCalled } from '../src/features/calendar/followups.js';
import { handOver, takeBack } from '../src/features/doctor/visit.js';
import { checkout, coInit } from '../src/features/front-desk/checkout.js';
import { addToQueue, backToWaiting, clearLeftOver, curQ, nextWaiting, removeFromQueue, sendIn, todayRows, tq } from '../src/features/front-desk/queue.js';
import { invQty, stockInErrors } from '../src/features/inventory/inventory.js';
import { labDue, labFor, markArrived } from '../src/features/lab/lab.js';
import { kpiNumbers } from '../src/features/overview/kpi.js';
import { parseSheet, xlDate } from '../src/features/patients/importExcel.js';
import { registerRows } from '../src/features/patients/register.js';
import { mobileDigits, savePatient, validateReg } from '../src/features/registration/validation.js';
import { repDefaults, reportVisits } from '../src/features/reports/report.js';
import { linkTarget, waUrl } from '../src/shared/contact.js';
import { frontNotices } from '../src/shared/notices.js';
import { findPatients, pendingPlan } from '../src/shared/patients.js';
import { valid } from './fixtures.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });
const t = today();

describe('audit fixes', () => {
  it('a cancelled booking puts the patient back on the call list', () => {
    const v = callLists(db).toCall.find((x) => !db.appointments.some((a) => a.pid === x.pid && a.status === 'booked'));
    bookAppt(db, v.pid, addDays(t, 20), '09:00', 'Review');
    expect(callLists(db).toCall.includes(v)).toBe(false);
    expect(cancelBooking(db, db.appointments.at(-1).id).ok).toBe(true);
    expect(callLists(db).toCall.includes(v)).toBe(true);
    expect(cancelBooking(db, db.appointments.at(-1).id).ok).toBe(false); // already cancelled
  });
  it('a new caller with a family member’s mobile becomes a new patient, not the relative', () => {
    const rel = db.patients[5], n = db.patients.length;
    const r = submitBooking(db, { pid: 'new', newName: 'Totally Different', newPhone: rel.mobile, date: addDays(t, 30), time: '09:00', reason: '' });
    expect(r.msg).toMatch(/Booked Totally Different/);
    expect(db.patients.length).toBe(n + 1);
    expect(submitBooking(db, { pid: 'new', newName: rel.name, newPhone: rel.mobile, date: addDays(t, 31), time: '09:00', reason: '' }).msg).toContain(rel.name);
    expect(db.patients.length).toBe(n + 1);
  });
  it('the same patient cannot be booked twice on one day', () => {
    expect(bookAppt(db, 'p5', addDays(t, 40), '09:00', '').ok).toBe(true);
    expect(bookAppt(db, 'p5', addDays(t, 40), '10:00', '').msg).toMatch(/already booked at 09:00/);
  });
  it('offers the first free slot', () => {
    const day = addDays(t, 50);
    expect(firstFree(db, day)).toBe('10:00'); // clinic opens at 10
    bookAppt(db, 'p5', day, '10:00', ''); bookAppt(db, 'p6', day, '10:30', '');
    expect(firstFree(db, day)).toBe('11:00');
    expect(coInit(db, tq(db).find((q) => q.status === 'checkout').id).time).toBe(firstFree(db, addDays(t, 7)));
  });
  it('a re-submitted form updates the record and goes back to "to check"', () => {
    const a = savePatient(db, valid()), again = savePatient(db, { ...valid(), allergy: 'Latex', med: ['Diabetes'] }, { verified: false });
    expect(again.id).toBe(a.id);
    expect(again).toMatchObject({ allergy: 'Latex', med: ['Diabetes'], verified: false });
  });
  it('old imported records can be edited without a mobile or complaint', () => {
    const old = { ...valid(), id: 'x', imported: true, mobile: '', complaint: '', office: '04422223333', sig: false };
    expect(validateReg(old)).toEqual({});
    expect(validateReg({ ...old, office: '' }).mobile).toBeTruthy();
    expect(validateReg({ ...valid(), sig: false, paperSig: true })).toEqual({}); // signed on paper at the desk
  });
  it('import rejects duplicate, out-of-range and mismatched Reg Nos and impossible dates', () => {
    const rows = parseSheet([[9001, '', 'A B'], [9001, '', 'C D'], ['99999999999999999999', '', 'Big'], [0, '', 'Zero'], [6003, '', 'Wrong Person'], [6003.0, '', 'Meena Krishnan']], db.patients);
    expect(rows.map((r) => r.issues.length > 0)).toEqual([false, true, true, true, true, true]);
    expect(rows[4].issues[0]).toMatch(/already belongs to Meena Krishnan/);
    expect(xlDate('05/13/2020')).toBe('');
    expect(xlDate('2024-13-45')).toBe('');
    expect(xlDate('29/02/2024')).toBe('2024-02-29');
  });
  it('a new plan with a next visit stays open; the patient in the chair can be moved back', () => {
    const cur = curQ(db);
    expect(backToWaiting(db, cur.id).ok).toBe(true);
    expect(curQ(db)).toBeUndefined();
    expect(removeFromQueue(db, cur.id).ok).toBe(true);
    expect(tq(db).some((q) => q.id === cur.id)).toBe(false);
    const next = nextWaiting(db); sendIn(db, next.id);
    handOver(db, { pid: next.pid, caseId: 'new', recs: [{ svcId: '', name: 'Root Canal Treatment', teeth: '36', price: '' }], nextIn: '7', nextReason: 'Teeth Replacement', close: false, notes: 'Access opening done.' });
    expect(db.cases.at(-1).status).toBe('open');
    expect(db.visits.at(-1).notes).toBe('Access opening done.');
  });
  it('choosing a planned treatment from the list ticks the plan instead of duplicating it', () => {
    const cur = curQ(db), c = db.cases.find((x) => x.pid === cur.pid && x.title === 'Teeth Filling – 25'), n = c.items.length;
    handOver(db, { pid: cur.pid, caseId: c.id, recs: [{ svcId: '', name: 'Teeth Filling', teeth: '25', price: '1000', planItemId: null }], close: false });
    expect(c.items.length).toBe(n);
    expect(c.items.find((x) => x.name === 'Teeth Filling').done).toBe(true);
  });
  it('milk teeth are accepted', () => {
    const cur = curQ(db);
    expect(handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: 'Pulpectomy (child)', teeth: '54, 85', price: '' }], close: true }).ok).toBe(true);
  });
  it('collecting more than the balance is refused', () => {
    const owes = db.patients.find((p) => bal(db, p.id) > 0);
    expect(payDue(db, owes.id, bal(db, owes.id) + 1, 'Cash').ok).toBe(false);
    expect(payDue(db, owes.id, 10.5, 'Cash').ok).toBe(false);
  });
  it('a second visit on the same day does not double the day’s collection', () => {
    const before = registerRows(db, t).reduce((s, r) => s + r.pay, 0);
    addToQueue(db, 'p16', 'Walk-in'); // already finished and paid today
    const rows = registerRows(db, t);
    expect(rows.reduce((s, r) => s + r.pay, 0)).toBe(before);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    expect(rows.at(-1).planned || rows.filter((r) => r.pid === 'p16').some((r) => r.planned)).toBe(true);
  });
  it('search ignores spaces, +91 and a leading 0 in mobile numbers', () => {
    const p = db.patients.find((x) => x.id === 'pnew');
    for (const q of ['98845 61200', '+919884561200', '09884561200', 'saranya', '6039']) expect(findPatients(db, q).some((x) => x.id === p.id)).toBe(true);
    expect(findPatients(db, 'x')).toEqual([]);
  });
  it('nothing in the sample clinic is dated in the future', () => {
    expect(db.visits.filter((v) => v.date > t)).toEqual([]);
    expect(db.payments.filter((x) => x.date > t)).toEqual([]);
  });
});

describe('corrections from the clinic', () => {
  const rct = () => db.services.find((s) => s.name === 'Root Canal Treatment');
  const visit = (pid, recs, caseId = 'new') => { addToQueue(db, pid, 'Walk-in'); sendIn(db, tq(db).find((q) => q.pid === pid && q.status === 'waiting').id); return handOver(db, { pid, caseId, recs, close: false }); };
  it('a treatment charged once runs over several sittings, numbered automatically', () => {
    const cur = curQ(db); handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: 'Consultation', teeth: '', price: '200' }] });
    visit('p5', [{ svcId: rct().id, name: 'Root Canal Treatment', teeth: '36', price: '5000', when: 'sitting' }]);
    const c = db.cases.at(-1), it = c.items[0], v1 = db.visits.at(-1);
    expect(v1.services[0]).toMatchObject({ step: 'Sitting 1', price: 5000 });
    expect([it.done, it.sittings, c.status]).toEqual([false, 1, 'open']);
    expect(db.charts.p5?.['36']).toBeUndefined();
    checkout(db, { ...coInit(db, tq(db).find((q) => q.pid === 'p5').id), paid: '5000' });
    const owed = bal(db, 'p5');
    visit('p5', [{ svcId: rct().id, name: 'Root Canal Treatment', teeth: '36', price: '0', when: 'sitting', planItemId: it.id }], c.id);
    expect(db.visits.at(-1).services[0]).toMatchObject({ step: 'Sitting 2', price: 0 });
    expect(it.price).toBe(5000); // the plan keeps the real price
    expect(priceApprovals(db, db.visits.at(-1).services, 'p5', t)).toEqual([]);
    checkout(db, { ...coInit(db, tq(db).find((q) => q.pid === 'p5' && q.status === 'checkout').id), paid: '0' });
    visit('p5', [{ svcId: rct().id, name: 'Root Canal Treatment', teeth: '36', price: '0', when: 'done', planItemId: it.id }], c.id);
    expect(db.visits.at(-1).services[0].step).toBe('Sitting 3, completed');
    expect([it.done, it.sittings, db.charts.p5['36']]).toEqual([true, 3, 'rct']);
    expect(bal(db, 'p5')).toBe(owed); // charged once
  });
  it('taking a sitting back restores the count', () => {
    const cur = curQ(db);
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: rct().id, name: 'Root Canal Treatment', teeth: '36', price: '5000', when: 'sitting' }], close: false });
    const back = takeBack(db, cur.id);
    expect(back.draft.recs[0].when).toBe('sitting');
    expect(db.cases.some((c) => c.pid === cur.pid && c.items.some((x) => x.sittings))).toBe(false);
  });
  it('the lab works Monday to Friday: 5 working days skips the weekend', () => {
    expect(labDue('2026-11-27')).toBe('2026-12-04'); // Friday → next Friday
    expect(labDue('2026-11-28')).toBe('2026-12-04'); // Saturday
    expect(labDue('2026-11-30')).toBe('2026-12-07'); // Monday → next Monday
    expect(labDue('2026-11-30', 1)).toBe('2026-12-01');
  });
  it('a measurement checkout books the fixing; an early arrival puts the patient on the call list until told', () => {
    const crown = db.services.find((s) => s.name === 'Teeth Replacement'), cur = curQ(db);
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: crown.id, name: 'Teeth Replacement', teeth: '36', price: '4000', when: 'measure' }], close: false });
    const co = coInit(db, cur.id);
    expect(co).toMatchObject({ nextMode: 'book', date: labDue(t), reason: 'Teeth Replacement 36 fixing' });
    checkout(db, { ...co, paid: '4000' });
    const o = labFor(db, cur.pid).at(-1);
    expect(o.expected).toBe(labDue(t));
    expect(callEntries(db).toCall.some((e) => e.pid === cur.pid)).toBe(false); // still with the lab
    markArrived(db, o.id);
    const e = callEntries(db).toCall.find((x) => x.pid === cur.pid);
    expect(e.apptId).toBeTruthy();
    expect(e.reason).toMatch(/has arrived, fixing is on \d\d\/\d\d: offer an earlier slot/);
    entryCalled(db, e);
    const l = callEntries(db);
    expect([...l.toCall, ...l.called].some((x) => x.pid === cur.pid)).toBe(false); // told, and already booked
    // fitted early: the slot that was held is freed
    addToQueue(db, cur.pid, 'Walk-in'); sendIn(db, tq(db).at(-1).id);
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: crown.id, name: 'Teeth Replacement', teeth: '36', price: '0', when: 'fit' }], close: true });
    expect(db.appointments.find((a) => a.id === e.apptId).status).toBe('cancelled');
  });
  it('a report can cover one visit or several', () => {
    const p = db.patients.find((x) => x.id === 'p1'), vs = reportVisits(db, 'p1');
    expect(vs.length).toBeGreaterThan(2);
    expect(vs[0].date >= vs[1].date).toBe(true);
    const one = repDefaults(db, p, [vs.at(-1).id]), two = repDefaults(db, p, [vs.at(-1).id, vs.at(-2).id]);
    expect(one.lines.map((l) => l.name).join()).toMatch(/Teeth cleaning/);
    expect(two.lines.length).toBeGreaterThan(one.lines.length);
    expect(repDefaults(db, p).lines).toEqual(repDefaults(db, p, []).lines);
  });
});

describe('audit fixes, round 2', () => {
  it('the call list leaves out anyone already booked ahead or waiting today', () => {
    const { toCall, called } = callEntries(db), all = [...toCall, ...called];
    const today_ = new Set(tq(db).filter((q) => q.status !== 'done').map((q) => q.pid));
    const ahead = new Set(db.appointments.filter((a) => a.status === 'booked' && a.date >= t).map((a) => a.pid));
    expect(all.filter((e) => e.kind !== 'lab' && (today_.has(e.pid) || ahead.has(e.pid)))).toEqual([]);
    expect(kpiNumbers(db).followUpsDue).toBe(callsDue(db).length); // Overview and Calendar agree
  });
  it('only a booking for the fixing itself counts as the fixing', () => {
    const o = db.labOrders.find((x) => x.status === 'arrived');
    bookAppt(db, o.pid, addDays(t, 20), '10:00', 'Teeth Cleaning');
    expect(callEntries(db).toCall.some((e) => e.kind === 'lab' && e.id === o.id)).toBe(true); // still to be told
    bookAppt(db, o.pid, addDays(t, 21), '10:00', `${o.name} ${o.teeth.join(',')} fixing`);
    const l = callEntries(db);
    expect([...l.toCall, ...l.called].some((e) => e.id === o.id)).toBe(false);
  });
  it('a fixing visit also brings the treatment under way as its next sitting', () => {
    const crown = db.services.find((s) => s.name === 'Teeth Replacement'), rct = db.services.find((s) => s.name === 'Root Canal Treatment'), cur = curQ(db);
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [
      { svcId: '', name: 'Consultation', teeth: '', price: '200' },
      { svcId: crown.id, name: 'Teeth Replacement', teeth: '36', price: '4000', when: 'measure' },
      { svcId: rct.id, name: 'Root Canal Treatment', teeth: '46', price: '5000', when: 'sitting' }], close: false });
    const c = db.cases.at(-1);
    expect(c.title).toBe('Teeth Replacement – 36'); // named after the main treatment, not "Consultation"
    checkout(db, { ...coInit(db, cur.id), paid: '0', nextMode: 'none' });
    markArrived(db, labFor(db, cur.pid)[0].id);
    expect(todayRows(db).find((r) => r.pid === cur.pid).reason).toMatch(/Consultation, Teeth Replacement 36 \(measurement taken\), Root Canal Treatment 46 \(sitting 1\)/);
    addToQueue(db, cur.pid, 'Walk-in');
    expect(todayRows(db).find((r) => r.pid === cur.pid && r.st === 'waiting').reason).toBe('Teeth Replacement 36 fixing');
  });
  it('the tablet tells someone already checked in, and 0091 numbers are cleaned', () => {
    expect(addToQueue(db, 'p1', 'Tablet').ok).toBe(false);
    expect(mobileDigits('0091 98765 43210')).toBe('9876543210');
    expect(parseSheet([[7001, '', 'A B', '', '0091 98765 43210']])[0].mobile).toBe('9876543210');
  });
  it('time slots follow clinic hours, with Sunday mornings only', () => {
    expect(slotsFor('2026-12-07')[0]).toBe('10:00'); // Monday
    expect(slotsFor('2026-12-07')).toContain('21:00');
    expect(slotsFor('2026-12-07')).not.toContain('13:00');
    expect(slotsFor('2026-12-07')).not.toContain('16:00');
    expect(slotsFor('2026-12-07')).toContain('16:30');
    expect(slotsFor('2026-12-06').at(-1)).toBe('12:30'); // Sunday
  });
  it('a visit is not owed until reception saves the checkout', () => {
    const cur = curQ(db), before = bal(db, cur.pid), dues = kpiNumbers(db).dues;
    handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: 'Consultation', teeth: '', price: '200' }] });
    expect([bal(db, cur.pid), kpiNumbers(db).dues]).toEqual([before, dues]);
    checkout(db, { ...coInit(db, cur.id), paid: '0' });
    expect(bal(db, cur.pid)).toBe(before + 200);
  });
});

describe('contact and housekeeping', () => {
  it('WhatsApp on a PC goes straight to the chat in WhatsApp Web, in one named tab', () => {
    expect(waUrl('98400 12345', 'Hi & bye')).toBe('https://web.whatsapp.com/send?phone=919840012345&text=Hi%20%26%20bye');
    expect(waUrl('+91 98400 12345', 'x')).toContain('phone=919840012345&');
    expect(linkTarget(waUrl('9840012345', 'x'))).toEqual({ target: 'pari-whatsapp' });
    expect(linkTarget('https://example.com')).toEqual({ target: '_blank', rel: 'noopener noreferrer' });
    expect(linkTarget('tel:+919840012345')).toEqual({});
  });
  it('unfinished visits from an earlier day are raised and can be cleared', () => {
    const y = addDays(t, -1), q = tq(db).find((x) => x.status === 'in'); q.date = y;
    expect(curQ(db)).toBeUndefined(); // does not block today's chair
    expect(frontNotices(db).find((n) => n.k.startsWith('left:')).text).toMatch(/Lakshmi Ramesh \(was with the doctor/);
    expect(clearLeftOver(db).msg).toMatch(/1 unfinished visit from earlier days cleared/);
    expect(q.status).toBe('left');
    expect(frontNotices(db).some((n) => n.k.startsWith('left:'))).toBe(false);
  });
  it('a reminder sent for tomorrow is recorded and leaves the count', () => {
    const tm = db.appointments.filter((a) => a.date === addDays(t, 1) && a.status === 'booked');
    const note = () => frontNotices(db).find((n) => n.k.startsWith('tmr:'));
    expect(note().text).toMatch(new RegExp(`^${tm.length} of ${tm.length} booked for tomorrow not reminded yet`));
    tm.forEach((a) => markReminded(db, a.id));
    expect(note()).toBeUndefined();
  });
});

describe('small rules', () => {
  it('stock-in errors are per field; a typed name counts as a signature', () => {
    expect(Object.keys(stockInErrors({ itemId: '', name: '', qty: '0', cost: '', min: '', date: addDays(t, 1), expiry: addDays(t, -1) })).sort()).toEqual(['cost', 'date', 'expiry', 'min', 'name', 'qty']);
    expect(validateReg({ ...valid(), sig: false, typedSig: 'Anbu Selvan' })).toEqual({});
    expect(savePatient(db, { ...valid(), sig: false, typedSig: 'Anbu Selvan' })).toMatchObject({ sig: true, typedSig: 'Anbu Selvan' });
  });
});

describe('the visit flow', () => {
  const finishCurrent = () => { const cur = curQ(db); handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: 'Consultation', teeth: '', price: '200' }], rx: '', nextIn: '', nextReason: '', close: null }); return cur; };
  it('only one patient can be with the doctor', () => {
    const next = nextWaiting(db);
    expect(sendIn(db, next.id).ok).toBe(false);
    finishCurrent();
    expect(sendIn(db, next.id).ok).toBe(true);
    expect(curQ(db).id).toBe(next.id);
  });
  it('a patient cannot be queued twice; an appointment is checked in', () => {
    expect(addToQueue(db, 'p1', 'Walk-in').ok).toBe(false);
    const r = addToQueue(db, 'p9', 'Walk-in');
    expect(r).toMatchObject({ ok: true, token: 8 });
    expect(tq(db).at(-1).source).toBe('Appointment');
    expect(db.appointments.find((a) => a.pid === 'p9' && a.date === t).status).toBe('checked-in');
  });
  it('hand over: blank price waits for reception, typed "Other" is not added to the price list, chart is marked', () => {
    const cur = curQ(db), n = db.services.length;
    expect(handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: '', teeth: '', price: '' }] }).ok).toBe(false);
    const r = handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: db.services.find((s) => s.name === 'Teeth Filling').id, name: 'Teeth Filling', teeth: '25', price: '' }, { svcId: 'other', name: 'Desensitising varnish', teeth: '', price: '300' }], rx: 'x', nextIn: '7', nextReason: 'Review', close: null, remarks: 'ok' });
    expect(r.ok).toBe(true);
    const q = db.queue.find((x) => x.id === cur.id), v = db.visits.find((x) => x.id === q.visitId);
    expect(q.status).toBe('checkout');
    expect(v.services.map((s) => s.price)).toEqual([null, 300]);
    expect(v).toMatchObject({ total: 300, stage: 'checkout', suggest: '7', remarks: 'ok' });
    expect(db.services.length).toBe(n); // typed each time; reception sets the amount at checkout
    expect(v.services[1]).toMatchObject({ name: 'Desensitising varnish' });
    expect(db.charts[cur.pid]['25']).toBe('filled');
    expect(curQ(db)).toBeUndefined();
  });
  it('hand over rejects teeth that do not exist and negative prices', () => {
    const cur = curQ(db), rec = (patch) => ({ pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: 'Consultation', teeth: '', price: '200', ...patch }] });
    expect(handOver(db, rec({ teeth: '19' })).ok).toBe(false);
    expect(handOver(db, rec({ teeth: 'abc' })).ok).toBe(false);
    expect(handOver(db, rec({ price: '-5' })).ok).toBe(false);
    expect(handOver(db, rec({ teeth: '18, 48' })).ok).toBe(true);
  });
  it('checkout: needs every price, takes a part payment, books the next visit', () => {
    const cur = finishCurrent(), co = coInit(db, cur.id), before = bal(db, cur.pid);
    co.lines[0].price = null;
    expect(checkout(db, { ...co, paid: '0' }).ok).toBe(false);
    co.lines[0].price = -1;
    expect(checkout(db, { ...co, paid: '0' }).ok).toBe(false);
    co.lines[0].price = 200;
    expect(checkout(db, co).ok).toBe(false); // amount not entered
    expect(checkout(db, { ...co, paid: '-10' }).ok).toBe(false);
    const r = checkout(db, { ...co, paid: '50', mode: 'Cash', nextMode: 'book', date: addDays(t, 9), time: '09:30', reason: 'Review' });
    expect(r.ok).toBe(true);
    expect(bal(db, cur.pid)).toBe(before + 200 - 50); // the ₹200 is owed only once checkout is saved
    expect(db.queue.find((x) => x.id === cur.id).status).toBe('done');
    expect(db.appointments.at(-1)).toMatchObject({ pid: cur.pid, date: addDays(t, 9), time: '09:30', status: 'booked' });
    expect(db.visits.at(-1)).toMatchObject({ fu: 'booked', stage: 'closed' });
  });
});

describe('treatment still to do', () => {
  it('lists open, not-done, not-dropped items with the date planned, oldest first', () => {
    const db = { cases: [
      { id: 'a', pid: 'p1', status: 'open', opened: '2025-12-08', title: 'Filling – 36', items: [{ id: 'x1', name: 'Teeth Filling', teeth: ['36'], done: false }, { id: 'x2', name: 'Consultation', teeth: [], done: true }] },
      { id: 'b', pid: 'p1', status: 'open', opened: '2026-11-01', title: 'RCT – 46', items: [{ id: 'y1', name: 'Root Canal Treatment', teeth: ['46'], done: false, plannedOn: '2026-11-02' }, { id: 'y2', name: 'Teeth Replacement', teeth: ['46'], done: false, dropped: { on: '2026-11-05', reason: 'not needed' } }] },
      { id: 'c', pid: 'p2', status: 'closed', opened: '2025-01-01', title: 'x', items: [{ id: 'z', name: 'Scaling', teeth: [], done: false }] },
      { id: 'd', pid: 'p3', status: 'open', ortho: true, opened: '2025-01-01', title: 'Braces', items: [{ id: 'o', name: 'Monthly adjustment', teeth: [], done: false }] },
    ] };
    expect(pendingPlan(db).map((x) => [x.id, x.since])).toEqual([['x1', '2025-12-08'], ['y1', '2026-11-02']]);
    expect(pendingPlan(db, 'p2')).toEqual([]);
    db.cases[0].items.push({ id: 'r', name: 'Review', teeth: [], done: false }); // a check-up is not work left to do
    expect(pendingPlan(db, 'p1').map((x) => x.id)).toEqual(['x1', 'y1']);
  });
});

describe('stock used by treatments', () => {
  let db;
  beforeEach(() => { db = seed(); });
  it('hand-over takes the stock, sittings and fixings too; take-back puts it back', () => {
    const lig = () => invQty(db.inventory.find((i) => i.name.startsWith('Lignocaine'))), before = lig(), cur = curQ(db);
    const c = db.cases.find((x) => x.pid === cur.pid && x.status === 'open');
    expect(handOver(db, { pid: cur.pid, caseId: c.id, recs: [{ svcId: '', name: 'Teeth Filling', teeth: '25', price: '1000', when: 'done' }, { svcId: '', name: 'Root Canal Treatment', teeth: '26', price: '', when: 'sitting' }], close: false }).ok).toBe(true);
    const v = db.visits.at(-1);
    expect(v.stockUsed.length).toBe(3); // filling: lignocaine + composite; root canal sitting: lignocaine
    expect(lig()).toBe(before - 2);
    expect(takeBack(db, cur.id).ok).toBe(true);
    expect(lig()).toBe(before);
  });
});
