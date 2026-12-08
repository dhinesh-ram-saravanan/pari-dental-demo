import { describe, it, expect, beforeEach } from 'vitest';
import { navCounts } from '../../app/navCounts.js';
import { addDays, today } from '../../core/format.js';
import { seed } from '../../core/seed.js';
import { frontNotices } from '../../shared/notices.js';
import { checkout, coInit } from '../front-desk/checkout.js';
import { tq } from '../front-desk/queue.js';
import { atLab, labToCall, markArrived } from '../lab/lab.js';
import { bookAppt, cancelBooking, markReminded, submitBooking } from './booking.js';
import { callEntries, callLists, callsDue, closeFU, dueFU, entryCalled, entryClose, markCalled, moveBack } from './followups.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });
const t = today();

describe('follow-ups', () => {
  it('to call → called → back → closed', () => {
    const { toCall, called } = callLists(db), v = toCall[0], n = toCall.length, c = called.length;
    markCalled(db, v.id);
    expect(v).toMatchObject({ fu: 'contacted', calledOn: t });
    expect([callLists(db).toCall.length, callLists(db).called.length]).toEqual([n - 1, c + 1]);
    moveBack(db, v.id);
    expect([callLists(db).toCall.length, callLists(db).called.length]).toEqual([n, c]);
    closeFU(db, v.id);
    expect(callLists(db).toCall.length).toBe(n - 1);
    expect(dueFU(db).includes(v)).toBe(false);
  });
  it('booking clears the patient from both lists', () => {
    const v = callLists(db).called[0];
    expect(bookAppt(db, v.pid, addDays(t, 20), '09:00', 'Review').ok).toBe(true);
    expect(v.fu).toBe('booked');
    const l = callLists(db);
    expect([...l.toCall, ...l.called].some((x) => x.pid === v.pid)).toBe(false);
  });
  it('double bookings are blocked', () => {
    expect(bookAppt(db, 'p5', addDays(t, 20), '09:00', '').ok).toBe(true);
    expect(bookAppt(db, 'p6', addDays(t, 20), '09:00', '').ok).toBe(false);
  });
});

describe('call and confirm: one list of everyone reception must ring', () => {
  const kinds = () => callEntries(db).toCall.map((e) => e.kind);
  it('arrived lab work is on the call list first, and counted in the badge and the notice', () => {
    const { toCall } = callEntries(db), lab = toCall[0];
    expect(lab).toMatchObject({ kind: 'lab', book: 'PFM crown 46 fixing' });
    expect(lab.reason).toMatch(/has arrived, book the fixing/);
    expect(navCounts(db)['/calendar']).toBe(callsDue(db).length);
    expect(frontNotices(db).find((n) => n.k.startsWith('fu:')).text).toMatch(/1 lab work arrived/);
    expect(new Set(toCall.map((e) => e.pid)).size).toBe(toCall.length); // one line per patient
    const out = db.labOrders.filter(atLab).map((o) => o.pid);
    expect(toCall.some((e) => out.includes(e.pid))).toBe(false); // not rung while the supplier still has it
    markArrived(db, db.labOrders.find(atLab).id);
    expect(callEntries(db).toCall.filter((e) => e.kind === 'lab')).toHaveLength(2); // rung as soon as it arrives
  });
  it('called → booked → cancelled walks the lab item through both lists and back', () => {
    const lab = callEntries(db).toCall[0];
    entryCalled(db, lab);
    expect(callEntries(db).called.some((e) => e.key === lab.key)).toBe(true);
    entryCalled(db, lab, false);
    expect(callEntries(db).toCall.some((e) => e.key === lab.key)).toBe(true);
    entryCalled(db, lab); // called, then booked, then the booking falls through
    const r = bookAppt(db, lab.pid, addDays(t, 2), '09:00', lab.book);
    expect([...callEntries(db).toCall, ...callEntries(db).called].some((e) => e.pid === lab.pid)).toBe(false);
    expect(labToCall(db)).toEqual([]);
    cancelBooking(db, r.id);
    expect(callEntries(db).toCall[0].key).toBe(lab.key);
  });
  it('a booking the patient missed puts them on the list; it can be written off', () => {
    const before = callEntries(db).toCall.length;
    db.appointments.push({ id: 'ax', pid: 'p5', date: addDays(t, -1), time: '10:00', reason: 'Review', status: 'booked' });
    const e = callEntries(db).toCall.find((x) => x.kind === 'missed');
    expect(e).toMatchObject({ pid: 'p5', id: 'ax', book: 'Review' });
    expect(e.reason).toMatch(/^Did not come on \d\d\/\d\d · Review$/);
    expect(callEntries(db).toCall.length).toBe(before + 1);
    entryClose(db, e);
    expect(db.appointments.at(-1).status).toBe('missed');
    expect(kinds().includes('missed')).toBe(false);
  });
  it('every logged action names the patient', () => {
    const e = callEntries(db).toCall.find((x) => x.kind === 'fu'), name = db.patients.find((p) => p.id === e.pid).name;
    expect(entryCalled(db, e).msg).toBe(`Called ${name}. Moved to “Called, not booked yet”`);
    expect(entryCalled(db, e, false).msg).toBe(`${name} moved back to “To call”`);
    expect(entryCalled(db, { ...e, apptId: 'a1' }).msg).toBe(`Told ${name}. The fixing stays as booked.`);
    expect(entryClose(db, e).msg).toBe(`${name} removed from the call list. No visit needed.`);
    const b = bookAppt(db, e.pid, addDays(t, 3), '09:00', 'Review');
    expect(b.msg).toMatch(new RegExp(`^Booked ${name} at 09:00 on `));
    expect(markReminded(db, b.id).msg).toMatch(new RegExp(`^WhatsApp reminder sent to ${name} for 09:00 on `));
    const m = submitBooking(db, { date: addDays(t, 3), time: '09:30', reason: 'Review' }, b.id);
    expect(m.msg).toMatch(new RegExp(`^Moved to 09:30 on .+ · ${name}$`));
    expect(cancelBooking(db, db.appointments.at(-1).id).msg).toMatch(new RegExp(`^Booking cancelled · ${name}, 09:30 on `));
  });
  it('treatment planned over two weeks ago and not done is chased, unless the patient is already coming', () => {
    const pid = 'p6', c = { id: 'cx', pid, title: 'Filling – 36', status: 'open', opened: addDays(t, -40), items: [
      { id: 'x1', name: 'Composite filling', teeth: ['36'], done: false, plannedOn: addDays(t, -30) },
      { id: 'x2', name: 'Scaling', teeth: [], done: false, plannedOn: addDays(t, -3) }, // too recent
      { id: 'x3', name: 'RCT', teeth: ['46'], done: false, dropped: { on: t, reason: 'Extracted' } }] };
    db.cases.push(c);
    db.visits.forEach((v) => { if (v.pid === pid) v.fu = 'done'; }); // no other reason to ring this patient
    db.appointments = db.appointments.filter((a) => a.pid !== pid); db.queue = db.queue.filter((q) => q.pid !== pid);
    db.labOrders = db.labOrders.filter((o) => o.pid !== pid);
    const mine = () => [...callEntries(db).toCall, ...callEntries(db).called].filter((e) => e.pid === pid);
    const e = mine()[0];
    expect(mine()).toHaveLength(1);
    expect(e).toMatchObject({ kind: 'plan', id: 'x1', book: 'Composite filling 36' });
    expect(e.reason).toMatch(/^Composite filling 36 · advised \d\d\/\d\d\/\d\d$/);
    const plans = callEntries(db).toCall.filter((x) => x.kind === 'plan');
    expect(plans.map((x) => x.due)).toEqual([...plans.map((x) => x.due)].sort()); // oldest first
    expect(callsDue(db).some((x) => x.kind === 'plan')).toBe(false); // not counted on the menu badge
    entryCalled(db, e);
    expect(callEntries(db).called.find((x) => x.pid === pid).kind).toBe('plan');
    const b = bookAppt(db, pid, addDays(t, 2), '09:00', e.book);
    expect(mine()).toEqual([]); // has a booking ahead
    cancelBooking(db, b.id);
    expect(callEntries(db).toCall.find((x) => x.pid === pid).id).toBe('x1'); // back on the list, not stuck as called
    db.queue.push({ id: 'qx', pid, date: t, status: 'waiting' });
    expect(mine()).toEqual([]); // here today
    db.queue.pop();
    expect(entryClose(db, e).ok).toBe(true);
    expect(mine()).toEqual([]);
    expect(c.items[0].done).toBe(false); // still planned on the record
  });
  it('a patient with both a follow-up and a missed booking is listed once, as missed', () => {
    const fu = callEntries(db).toCall.find((e) => e.kind === 'fu');
    db.appointments.push({ id: 'ay', pid: fu.pid, date: addDays(t, -2), time: '10:00', reason: fu.reason, status: 'booked' });
    const mine = callEntries(db).toCall.filter((e) => e.pid === fu.pid);
    expect(mine.map((e) => e.kind)).toEqual(['missed']);
  });
  it('a checkout left open on an earlier day is raised to reception', () => {
    expect(frontNotices(db).some((n) => n.k.startsWith('oldco:'))).toBe(false);
    const q = tq(db).find((x) => x.status === 'checkout'); q.date = addDays(t, -1);
    const n = frontNotices(db).find((x) => x.k.startsWith('oldco:'));
    expect(n.text).toMatch(/1 checkout not finished from an earlier day/);
    expect(checkout(db, { ...coInit(db, q.id), paid: '0' }).ok).toBe(true);
    expect(frontNotices(db).some((x) => x.k.startsWith('oldco:'))).toBe(false);
  });
});
