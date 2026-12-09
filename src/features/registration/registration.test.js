import { describe, it, expect, beforeEach } from 'vitest';
import { valid } from '../../../tests/fixtures.js';
import { MED } from '../../core/constants.js';
import { addDays, today } from '../../core/format.js';
import { seed } from '../../core/seed.js';
import { validateBooking } from '../calendar/booking.js';
import { packForm, unpackForm } from './handoff.js';
import { allocReg, checkInSelf, digits, dobFromParts, emptyP, mobileClash, mobileDigits, savePatient, validateReg } from './validation.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });
const t = today();

describe('registration validation', () => {
  const err = (patch) => validateReg({ ...valid(), ...patch });
  it('accepts a complete form', () => expect(err({})).toEqual({}));
  it('requires name, sex, age or DOB, address, mobile, complaint, consent and signature', () => {
    expect(Object.keys(validateReg(emptyP())).sort()).toEqual(['address', 'age', 'complaint', 'consent', 'mobile', 'name', 'sex', 'sig']);
  });
  it('name: letters, spaces and dots only', () => {
    expect(err({ name: 'R2D2' }).name).toBeTruthy();
    expect(err({ name: 'S. Manoharan' }).name).toBeUndefined();
  });
  it('mobile: exactly 10 digits starting 6–9', () => {
    for (const m of ['12345', '5876543210', '98765432101', '98765abcde']) expect(err({ mobile: m }).mobile).toBeTruthy();
    for (const m of ['6000000000', '9876543210']) expect(err({ mobile: m }).mobile).toBeUndefined();
  });
  it('strips non-digits as you type', () => {
    expect(digits('+91 98765-43210')).toBe('9198765432');
    expect(digits('98a76 5', 10)).toBe('98765');
    expect(digits('04422223333', 11)).toBe('04422223333');
  });
  it('mobile field drops +91 or a leading 0 and keeps 10 digits', () => {
    expect(mobileDigits('+91 98765 43210')).toBe('9876543210');
    expect(mobileDigits('09876543210')).toBe('9876543210');
    expect(mobileDigits('98765-43210 99')).toBe('9876543210');
    expect(mobileDigits('91234')).toBe('91234');
  });
  it('date of birth from day, month and year', () => {
    expect(dobFromParts('', '', '')).toEqual({ dob: '', error: '' });
    expect(dobFromParts('5', '3', '1990')).toEqual({ dob: '1990-03-05', error: '' });
    expect(dobFromParts('5', '', '1990').error).toBeTruthy();
    expect(dobFromParts('31', '2', '2000').error).toBe('That date does not exist');
    expect(err({ dobD: '31', dobM: '2', dobY: '2000' }).dob).toBeTruthy();
    expect(err({ dobD: '5', dobM: '', dobY: '', age: '' }).age).toBeUndefined(); // one clear error, not two
  });
  it('emergency contact needs a valid number and a relation', () => {
    expect(err({ emergNo: '123' }).emergNo).toBeTruthy();
    expect(err({ emergNo: '9840011223' }).emergRel).toBeTruthy();
    expect(err({ emergNo: '9840011223', emergRel: 'Wife' })).toEqual({});
  });
  it('office and doctor phones: 10–11 digits', () => {
    expect(err({ office: '123456789' }).office).toBeTruthy();
    expect(err({ office: '04422223333', physPh: '9840011223' })).toEqual({});
    expect(err({ physPh: '123456789012' }).physPh).toBeTruthy();
  });
  it('email format', () => {
    expect(err({ email: 'a@b' }).email).toBeTruthy();
    expect(err({ email: 'a@b.in' }).email).toBeUndefined();
  });
  it('DOB not in the future, age 0–120', () => {
    expect(err({ dob: addDays(t, 1) }).dob).toBeTruthy();
    expect(err({ dob: '1800-01-01' }).dob).toBeTruthy();
    expect(err({ dob: '1990-05-05', age: '' })).toEqual({});
    expect(err({ age: '121' }).age).toBeTruthy();
    expect(err({ age: '0' }).age).toBeUndefined();
    expect(err({ age: '3.5' }).age).toBeTruthy();
  });
  it('someone else filling the form must give name and relationship', () => {
    expect(Object.keys(err({ forOther: true }))).toEqual(['oName', 'oRel']);
  });
  it('an existing patient does not need to sign again', () => expect(err({ sig: false, id: 'p1' })).toEqual({}));
  it('warns when the mobile belongs to a different name', () => {
    const p = db.patients[0];
    expect(mobileClash(db, { ...valid(), mobile: p.mobile }).id).toBe(p.id);
    expect(mobileClash(db, { ...valid(), mobile: p.mobile, name: p.name })).toBeUndefined();
  });
  it('bookings in the past are blocked', () => {
    expect(validateBooking({ date: addDays(t, -1), time: '10:00' }).d).toBeTruthy();
    expect(validateBooking({ date: t, time: '00:00' }).d).toBeTruthy();
    expect(validateBooking({ date: addDays(t, 1), time: '10:00' })).toEqual({});
    expect(Object.keys(validateBooking({ date: addDays(t, 1), time: '10:00', isNew: true, newName: '', newPhone: '123' }))).toEqual(['n', 'm']);
  });
});

describe('Reg. No. allocation', () => {
  it('starts at 6001 and increases', () => {
    const d = { nextReg: 6001, patients: [] };
    expect([allocReg(d), allocReg(d), allocReg(d)]).toEqual([6001, 6002, 6003]);
  });
  it('gives each new patient the next number and reuses an exact duplicate', () => {
    const next = db.nextReg, a = savePatient(db, valid()), b = savePatient(db, { ...valid(), name: 'Bala K', mobile: '9876500000' });
    expect([a.reg, b.reg, db.nextReg]).toEqual([next, next + 1, next + 2]);
    expect(savePatient(db, valid()).id).toBe(a.id);
    expect(db.nextReg).toBe(next + 2);
  });
  it('tablet and QR forms start unverified; pregnancy flags only for women', () => {
    const p = savePatient(db, { ...valid(), preg: true }, { verified: false });
    expect(p.verified).toBe(false);
    expect(p.preg).toBe(false);
  });
});

describe('form sent from the patient’s own phone', () => {
  it('survives the round trip through a link', () => {
    const r = { ...valid(), name: 'Anbu Selvan', med: ['Diabetes'], allergy: 'Penicillin', address: '12, காந்தி தெரு, Selaiyur', preg: false };
    const { form, error } = unpackForm(packForm(r), MED);
    expect(error).toBeUndefined();
    expect(form).toMatchObject({ name: 'Anbu Selvan', mobile: '9876543210', med: ['Diabetes'], allergy: 'Penicillin', address: '12, காந்தி தெரு, Selaiyur', consent: true, paperSig: true });
    expect(packForm(r)).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it('rejects damaged, incomplete or made-up links', () => {
    expect(unpackForm('not-a-form', MED).error).toMatch(/damaged/);
    expect(unpackForm(packForm({ ...valid(), mobile: '123' }), MED).error).toMatch(/incomplete/);
    const odd = unpackForm(packForm({ ...valid(), med: ['Diabetes', '<script>'], extra: 'x' }), MED).form;
    expect(odd.med).toEqual(['Diabetes']);
    expect(odd.extra).toBeUndefined();
    expect(unpackForm(packForm({ ...valid(), sig: false, typedSig: '' }), MED).error).toMatch(/sign/);
  });
});

describe('self check-in log', () => {
  it('logs the name only, once per check-in', () => {
    const p = savePatient(db, { ...valid(), name: 'Priya S', mobile: '9811111111' }, { verified: false });
    expect(checkInSelf(db, p.id, false, true).ok).toBe(true);
    const last = db.logs.at(-1);
    expect(last).toMatchObject({ area: 'Patient form', role: 'patient', text: 'New patient registered from the tablet: Priya S' });
    expect(checkInSelf(db, p.id, true, false).ok).toBe(false); // already in the queue: nothing new logged
    expect(db.logs.at(-1)).toBe(last);
    db.queue = db.queue.filter((q) => q.pid !== p.id);
    checkInSelf(db, p.id, true, false);
    expect(db.logs.at(-1).text).toBe('Self check-in from the QR form: Priya S');
  });
});

describe('final acceptance fixes', () => {
  it('a typed-name signature travels as signed (N18)', () => {
    const code = packForm({ ...valid(), sig: false, sigData: null, typedSig: 'Anbu Selvan' });
    expect(JSON.parse(atob(code.replace(/-/g, '+').replace(/_/g, '/'))).signed).toBe(true);
    expect(unpackForm(code, MED).form).toMatchObject({ paperSig: true, typedSig: 'Anbu Selvan' });
  });
  it('a returning patient’s optional complaint is saved on today’s queue entry (N13)', () => {
    const p = savePatient(db, { ...valid(), name: 'Ravi K', mobile: '9822222222' });
    checkInSelf(db, p.id, false, false, '  Loose filling  ');
    expect(db.queue.at(-1)).toMatchObject({ pid: p.id, complaint: 'Loose filling' });
    const q = savePatient(db, { ...valid(), name: 'Mala K', mobile: '9833333333' });
    checkInSelf(db, q.id, false, false, '');
    expect(db.queue.at(-1).complaint).toBeUndefined();
  });
});
