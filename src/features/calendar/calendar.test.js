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
