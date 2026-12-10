import { describe, it, expect, beforeEach } from 'vitest';
import { addDays, today } from '../../core/format.js';
import { seed } from '../../core/seed.js';
import { frontNotices } from '../../shared/notices.js';
import { bal, priceApprovals } from '../billing/balance.js';
import { deletePayment, payDue } from '../billing/payments.js';
import { bookAppt } from '../calendar/booking.js';
import { handOver, takeBack } from '../doctor/visit.js';
import { checkout, coInit, reopenCheckout } from '../front-desk/checkout.js';
import { addToQueue, curQ, sendIn, tq } from '../front-desk/queue.js';
import { addLabItem, advanceLab, backLab, cancelLab, labDue, labFor, labItemErrors, labNotCollected, labOverdue, labToCall, labToSend, labStatusLine, labTrail, markArrived, markTold, missedFixing, setLabDetails, createLabOrder, impressionDefaults, labOrderErrors } from './lab.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });
const t = today();

describe('lab work: measurement → waiting for supplier → arrived → fitted', () => {
  const crown = () => db.services.find((s) => s.name === 'Teeth Replacement');
  const seePatient = (recs, extra = {}) => { const cur = curQ(db); const r = handOver(db, { pid: cur.pid, caseId: 'new', recs, close: false, ...extra }); return { cur, r }; };
  const rec = (when, price = '4000') => ({ svcId: crown().id, name: 'Teeth Replacement', teeth: '36', price, when });
  it('the sample clinic has lab work in each stage, and reception is told', () => {
    expect(db.labOrders.map((o) => o.status).sort()).toEqual(['arrived', 'new', 'picked']);
    expect(labToSend(db)).toHaveLength(1);
    expect(labOverdue(db)).toHaveLength(1);
    expect(labToCall(db)).toHaveLength(1);
    const texts = frontNotices(db).map((n) => n.text).join(' | ');
    expect(texts).toMatch(/Lab work arrived, call for fixing/);
    expect(texts).toMatch(/Lab work overdue from the supplier/);
    expect(texts).toMatch(/Call the lab to collect: Teeth Replacement/);
    expect(crown().lab).toBe(true);
  });
  it('recording "measurement taken" creates the lab item and keeps the plan open', () => {
    const { cur } = seePatient([rec('measure')]);
    const o = labFor(db, cur.pid).at(-1), v = db.visits.at(-1), c = db.cases.at(-1);
    expect(o).toMatchObject({ status: 'new', name: 'Teeth Replacement', teeth: ['36'], measuredOn: t, calledLabOn: '', pickedOn: '' });
    expect(o.expected > t).toBe(true);
    expect(v.services[0]).toMatchObject({ step: 'Measurement taken', price: 4000 });
    expect(c.status).toBe('open');
    expect(c.items[0].done).toBe(false);
    expect(db.charts[cur.pid]?.['36']).toBeUndefined(); // no crown on the chart until it is fitted
    expect(priceApprovals(db, [{ ...v.services[0], price: 1000 }], cur.pid, t)).toEqual([]); // split prices are not "changed prices"
  });
  it('every step is tracked: lab told → picked up → received back, with dates, and each can be undone', () => {
    const { cur } = seePatient([rec('measure')]);
    const o = labFor(db, cur.pid).at(-1), trail = () => labTrail(db, o).filter((s) => s[2]).map((s) => s[0]);
    expect(trail()).toEqual(['Impression']);
    expect(labToSend(db).includes(o)).toBe(true); // reception has to call the lab
    expect(advanceLab(db, o.id).msg).toMatch(/Lab told/);
    expect(o).toMatchObject({ status: 'called', calledLabOn: t });
    expect(labToSend(db).includes(o)).toBe(false);
    expect(labNotCollected(db).includes(o)).toBe(false); // told today: give them the day
    o.calledLabOn = addDays(t, -1);
    expect(labNotCollected(db).includes(o)).toBe(true);
    expect(frontNotices(db).map((n) => n.text).join('|')).toMatch(/told but has not collected: .*Teeth Replacement 36 for/);
    advanceLab(db, o.id);
    expect(o).toMatchObject({ status: 'picked', pickedOn: t, expected: labDue(t) }); // 5 lab days from the pickup
    expect(trail()).toEqual(['Impression', 'Lab told', 'Picked up']);
    advanceLab(db, o.id);
    expect(o).toMatchObject({ status: 'arrived', arrivedOn: t, calledOn: '' });
    expect(advanceLab(db, o.id).ok).toBe(false); // the next step is the doctor's fitting
    expect(backLab(db, o.id).ok).toBe(true);
    expect(o).toMatchObject({ status: 'picked', arrivedOn: '' });
    backLab(db, o.id); backLab(db, o.id);
    expect(o).toMatchObject({ status: 'new', calledLabOn: '', pickedOn: '' });
    expect(backLab(db, o.id).ok).toBe(false);
    markArrived(db, o.id); // came back before anyone pressed the earlier buttons
    expect(o).toMatchObject({ status: 'arrived', calledLabOn: t, pickedOn: t });
  });
  it('every lab message names the item as written and the patient, for the log', () => {
    const { cur } = seePatient([rec('measure')]);
    const o = labFor(db, cur.pid).at(-1), who = `Teeth Replacement 36 for ${db.patients.find((p) => p.id === cur.pid).name}`;
    expect(advanceLab(db, o.id).msg).toBe(`Lab told about ${who}. Mark it picked up when they collect it.`);
    expect(advanceLab(db, o.id).msg).toBe(`${who} picked up by the lab. Due back in 5 working days.`);
    expect(advanceLab(db, o.id).msg).toBe(`${who} is back. Tell the patient: they are on the call list.`);
    expect(markTold(db, o.id)).toEqual({ ok: true, msg: `Patient told: ${who} is back` });
    expect(o.calledOn).toBe(t);
    expect(setLabDetails(db, o.id, { lab: 'X', expected: '', cost: '' }).msg).toBe(`Lab details saved: ${who}`);
    expect(backLab(db, o.id).msg).toBe(`${who} moved back to “With the lab”`);
    expect(markTold(db, o.id).ok).toBe(false); // not back any more
    expect(cancelLab(db, o.id).msg).toBe(`Lab item cancelled: ${who}`);
    expect(cancelLab(db, 'nope').ok).toBe(false);
  });
  it('supplier details are saved, the charge is booked once as a Lab expense, arrival is recorded', () => {
    const { cur } = seePatient([rec('measure')]);
    const o = labFor(db, cur.pid).at(-1), n = db.expenses.length;
    setLabDetails(db, o.id, { lab: 'Precision Dental Lab', expected: addDays(t, 5), cost: '1800' });
    setLabDetails(db, o.id, { lab: 'Precision Dental Lab', expected: addDays(t, 6), cost: '1800' });
    expect(db.expenses.length).toBe(n + 1);
    expect(db.expenses.at(-1)).toMatchObject({ category: 'Lab', amount: 1800, vendor: 'Precision Dental Lab' });
    expect(markArrived(db, o.id).ok).toBe(true);
    expect(markArrived(db, o.id).ok).toBe(false);
    expect(labToCall(db).some((x) => x.id === o.id)).toBe(false); // still in today's queue (at checkout)
    bookAppt(db, cur.pid, addDays(t, 2), '09:00', 'Teeth Replacement 36 fixing');
    expect(labToCall(db).some((x) => x.id === o.id)).toBe(false); // booked: nothing to chase
  });
  it('a fixing date that passed without the patient is flagged as missed, with how long it has waited', () => {
    const { cur } = seePatient([rec('measure')]);
    const o = labFor(db, cur.pid).at(-1), dm = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
    expect(labStatusLine(db, o)).toBe(`Impression taken ${dm(t)} · PFM · lab not told yet`);
    advanceLab(db, o.id);
    expect(labStatusLine(db, o)).toBe(`Impression taken ${dm(t)} · PFM · lab told, waiting for pickup`);
    advanceLab(db, o.id); setLabDetails(db, o.id, { lab: 'Precision Dental Lab', expected: addDays(t, 7), cost: '' });
    expect(labStatusLine(db, o)).toBe(`Impression taken ${dm(t)} · PFM · at Precision Dental Lab · due back ${dm(addDays(t, 7))}`);
    markArrived(db, o.id);
    expect(labStatusLine(db, o)).toBe(`Back ${dm(t)} · PFM · patient not told yet`);
    o.arrivedOn = addDays(t, -18);
    const appt = { id: 'ax', pid: cur.pid, date: addDays(t, -2), time: '10:00', reason: 'Teeth Replacement 36 fixing', status: 'booked' };
    db.appointments.push({ ...appt, id: 'other', reason: 'Scaling', date: addDays(t, -1) }); // another booking does not count
    expect(missedFixing(db, o)).toBeUndefined();
    db.appointments.push(appt);
    expect(missedFixing(db, o)).toBe(appt);
    expect(labStatusLine(db, o)).toBe(`Back ${dm(o.arrivedOn)} (18 days ago) · PFM · missed fixing on ${dm(appt.date)}`);
    expect(labTrail(db, o).at(-1)).toEqual(['Missed fixing', appt.date, false]);
    appt.status = 'missed'; // reception marked it on the call list
    expect(missedFixing(db, o)).toBe(appt);
    appt.status = 'checked-in'; // they did come
    expect(missedFixing(db, o)).toBeUndefined();
    appt.status = 'booked';
    const next = bookAppt(db, cur.pid, addDays(t, 3), '11:00', 'Teeth Replacement 36 fixing'); // rebooked: no longer missed
    expect(next.ok).toBe(true);
    expect(missedFixing(db, o)).toBeUndefined();
    expect(labStatusLine(db, o)).toBe(`Back ${dm(o.arrivedOn)} (18 days ago) · PFM · fixing booked ${dm(addDays(t, 3))}`);
  });
  it('"Impression taken" keeps the key order details; defaults alone are enough; reception can change them', () => {
    const svc = db.services.find((s) => s.lab), pid = db.patients[0].id, dm = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
    const def = impressionDefaults(db, { svc, teeth: ['36', '37'] });
    expect(def).toMatchObject({ teeth: '36, 37', expected: labDue(t), urgent: false, sent: ['Impression'], shade: '' });
    expect(def.lab).toBe([...db.labOrders].reverse().find((o) => o.lab)?.lab || ''); // the last lab used
    expect(labOrderErrors(def)).toEqual({});
    expect(Object.keys(labOrderErrors({ ...def, teeth: '36 99', work: 'Gold', expected: addDays(t, -1) })).sort()).toEqual(['expected', 'teeth', 'work']);
    const plain = createLabOrder(db, { pid, svc, teeth: ['36'], caseId: null, itemId: null }); // no details: the defaults
    expect(plain).toMatchObject({ teeth: ['36'], work: def.work, sent: ['Impression'], urgent: false, expected: labDue(t), status: 'new' });
    const o = createLabOrder(db, { pid, svc, teeth: ['36'], caseId: null, itemId: null, details: { ...def, lab: ' Esthetic Dental Creations ', work: 'Zirconia', workNote: 'Premium', teeth: '36, 37', shade: 'A2', expected: addDays(t, 10), urgent: true, sent: ['Impression', 'Bite'], notes: 'Match 35' } });
    expect(o).toMatchObject({ lab: 'Esthetic Dental Creations', work: 'Zirconia', workNote: 'Premium', teeth: ['36', '37'], shade: 'A2', expected: addDays(t, 10), urgent: true, sent: ['Impression', 'Bite'], notes: 'Match 35' });
    expect(labStatusLine(db, o)).toBe(`Impression taken ${dm(t)} · Zirconia: Premium, shade A2, urgent · lab not told yet`);
    expect(impressionDefaults(db, { svc, teeth: [] })).toMatchObject({ lab: 'Esthetic Dental Creations', work: 'Zirconia' }); // next time: the last used
    advanceLab(db, o.id); advanceLab(db, o.id);
    expect(o.expected).toBe(addDays(t, 10)); // picked up: the later date the doctor set stays
    expect(setLabDetails(db, o.id, { lab: 'X', work: 'E-max', workNote: '', shade: 'B1', expected: addDays(t, 4), urgent: false, sent: [], notes: '', cost: '' }).ok).toBe(true);
    expect(o).toMatchObject({ lab: 'X', work: 'E-max', shade: 'B1', expected: addDays(t, 4), urgent: false, sent: [] });
    expect(setLabDetails(db, o.id, { work: 'Gold', cost: '' })).toMatchObject({ ok: false, msg: 'Choose the work type' });
  });
  it('fitting closes the lab item, marks the chart and finishes the plan item', () => {
    const { cur } = seePatient([rec('measure')]);
    const o = labFor(db, cur.pid).at(-1), c = db.cases.at(-1);
    markArrived(db, o.id);
    checkout(db, { ...coInit(db, cur.id), paid: '2000' });
    const owed = bal(db, cur.pid);
    addToQueue(db, cur.pid, 'Walk-in'); sendIn(db, tq(db).at(-1).id);
    handOver(db, { pid: cur.pid, caseId: c.id, recs: [{ ...rec('fit', '0'), planItemId: c.items[0].id }], close: true });
    expect(o).toMatchObject({ status: 'fitted', fittedOn: t });
    expect(c.items[0].done).toBe(true);
    expect(c.status).toBe('closed');
    expect(db.charts[cur.pid]['36']).toBe('crown');
    expect(db.visits.at(-1).services[0]).toMatchObject({ step: 'Fixed', price: 0 });
    expect(bal(db, cur.pid)).toBe(owed); // charged once, at the measurement visit
    expect(labFor(db, cur.pid)).toEqual([]);
  });
  it('a treatment can be planned for later without being charged today', () => {
    const { r, cur } = seePatient([{ svcId: '', name: 'Consultation', teeth: '', price: '200', when: 'done' }, rec('later')]);
    expect(r.ok).toBe(true);
    const v = db.visits.at(-1), c = db.cases.at(-1);
    expect(v.services.map((s) => s.name)).toEqual(['Consultation']);
    expect(c.items.map((x) => [x.name, x.done])).toEqual([['Consultation', true], ['Teeth Replacement', false]]);
    expect(labFor(db, cur.pid)).toEqual([]);
    expect(handOver(db, { pid: 'p2', caseId: 'new', recs: [rec('later')] }).ok).toBe(false);
  });
  it('the doctor can take a visit back; everything it did is undone', () => {
    const before = { cases: db.cases.length, visits: db.visits.length, lab: db.labOrders.length };
    const { cur } = seePatient([rec('measure')], { rx: 'Paracetamol', remarks: 'r' });
    const back = takeBack(db, cur.id);
    expect(back.ok).toBe(true);
    expect({ cases: db.cases.length, visits: db.visits.length, lab: db.labOrders.length }).toEqual(before);
    expect(curQ(db).id).toBe(cur.id);
    expect(back.draft).toMatchObject({ rx: 'Paracetamol', remarks: 'r', caseId: 'new' });
    expect(back.draft.recs[0]).toMatchObject({ name: 'Teeth Replacement', teeth: '36', price: '4000', when: 'measure' });
    expect(takeBack(db, cur.id).ok).toBe(false);
  });
  it('reception can reopen a saved checkout; the payment and booking are undone', () => {
    const { cur } = seePatient([{ svcId: '', name: 'Consultation', teeth: '', price: '200', when: 'done' }]);
    const start = bal(db, cur.pid);
    checkout(db, { ...coInit(db, cur.id), paid: '2000', nextMode: 'book', date: addDays(t, 12), time: '09:00', reason: 'Review' });
    const appt = db.appointments.at(-1);
    expect(reopenCheckout(db, cur.id).ok).toBe(true);
    expect(bal(db, cur.pid)).toBe(start);
    expect(appt.status).toBe('cancelled');
    expect(db.queue.find((x) => x.id === cur.id).status).toBe('checkout');
    expect(checkout(db, { ...coInit(db, cur.id), paid: '200' }).ok).toBe(true);
  });
  it('a wrong balance payment can be removed; visit payments cannot', () => {
    const owes = db.patients.find((p) => bal(db, p.id) > 500), b = bal(db, owes.id);
    payDue(db, owes.id, 500, 'Cash');
    expect(deletePayment(db, db.payments.at(-1).id).ok).toBe(true);
    expect(bal(db, owes.id)).toBe(b);
    expect(deletePayment(db, db.payments.find((x) => x.visitId).id).ok).toBe(false);
  });
  it('reception can add a lab item by hand; the doctor then sees it as ready to fit', () => {
    const ok = { pid: 'p5', svcId: crown().id, teeth: '46', measuredOn: addDays(t, -3), lab: 'Precision Dental Lab', expected: addDays(t, 4) };
    expect(Object.keys(labItemErrors(db, { pid: '', svcId: 'x', teeth: '99', measuredOn: addDays(t, 1), expected: '' })).sort()).toEqual(['measuredOn', 'pid', 'svcId', 'teeth']);
    expect(labItemErrors(db, { ...ok, expected: addDays(t, -5) }).expected).toBeTruthy();
    const visits = db.visits.length, due = bal(db, 'p5'), r = addLabItem(db, ok);
    expect(r.ok).toBe(true);
    expect(labFor(db, 'p5').at(-1)).toMatchObject({ status: 'picked', name: 'Teeth Replacement', teeth: ['46'], byHand: true });
    expect([db.visits.length, bal(db, 'p5')]).toEqual([visits, due]); // nothing is charged
    expect(addLabItem(db, ok).ok).toBe(false); // not twice
    markArrived(db, r.id);
    const cur = curQ(db); handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: 'Consultation', teeth: '', price: '200' }] });
    addToQueue(db, 'p5', 'Walk-in'); sendIn(db, tq(db).at(-1).id);
    handOver(db, { pid: 'p5', caseId: 'new', recs: [{ svcId: crown().id, name: 'Teeth Replacement', teeth: '46', price: '0', when: 'fit' }], close: true });
    expect(db.labOrders.find((o) => o.id === r.id).status).toBe('fitted');
  });
  it('cancelling a lab item removes it from the lists', () => {
    const o = db.labOrders.find((x) => x.status === 'arrived');
    cancelLab(db, o.id);
    expect(labToCall(db)).toEqual([]);
  });
});
