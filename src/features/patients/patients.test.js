import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { seed } from '../../core/seed.js';
import { payDue } from '../billing/payments.js';
import { applyImport, exportRows, importCounts, importSheet, parseSheet, xlDate } from './importExcel.js';
import { REG_HEAD, lastVisit, owingPatients, pendingRows, registerRange, registerRows, registerTable, setRemark, toCsv } from './register.js';
import { ago, caseStory, dateCell, pendingLabel, planHistoryText, recordRows, storyEntries } from '../../shared/caseSheet.js';
import { pendingPlan } from '../../shared/patients.js';
import { bal } from '../billing/balance.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });

describe('Excel import', () => {
  const sheet = () => { const wb = XLSX.read(readFileSync('reference/sample-old-patient-records.xlsx')); return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true }); };
  const parsed = () => parseSheet(sheet(), db.patients.map((p) => p.reg));
  it('reads dates in every supported form', () => {
    expect(xlDate(46001)).toBe('2025-12-10');
    expect(xlDate('11/12/2025')).toBe('2025-12-11');
    expect(xlDate('3-2-64')).toBe('1964-02-03');
    expect(xlDate('2002-7-8')).toBe('2002-07-08');
    expect(xlDate('31/02/2020')).toBe('');
    expect(xlDate('soon')).toBe('');
    expect(xlDate('')).toBe('');
  });
  it('parses the sample file: 4 to import, 2 skipped', () => {
    const rows = parsed();
    expect(importCounts(rows)).toEqual({ total: 6, ok: 4, fresh: 4, update: 0, skipped: 2, notes: 1 });
    const by = Object.fromEntries(rows.map((r) => [r.line, r]));
    expect(by[2]).toMatchObject({ reg: 5826, name: 'Ramya S', mobile: '9840012345', date: '2025-12-10', dob: '1996-05-12', sex: 'F', age: 29 });
    expect(by[3]).toMatchObject({ mobile: '9840054321', date: '2025-12-11', dob: '' });
    expect(by[4]).toMatchObject({ mobile: '', land: '04422223333', sex: 'F', dob: '1964-02-03' });
    expect(by[4].warn[0]).toMatch(/landline/);
    expect(by[5].issues).toEqual(['Name is empty']);
    expect(by[6]).toMatchObject({ mobile: '9876501234', sex: 'M' });
    expect(by[7].issues).toEqual(['Reg No. is not a number']);
  });
  it('handles +91, bad mobiles, missing Reg No. and a header row', () => {
    const rows = parseSheet([['Reg No', 'Date', 'Name'], ['7001', '', 'A B', '', '+91 98765 43210'], ['', '', 'No Reg'], [7002, '', 'C D', '', '12345', '', '', 'x']]);
    expect(rows.length).toBe(3);
    expect(rows[0].mobile).toBe('9876543210');
    expect(rows[1].issues).toEqual(['Reg No. is missing']);
    expect(rows[2].warn.length).toBe(2);
  });
  it('creates patients with a legacy visit, bumps the next Reg No., and updates on re-import', () => {
    db.nextReg = 5000;
    expect(applyImport(db, parsed())).toEqual({ fresh: 4, updated: 0 });
    const p = db.patients.find((x) => x.reg === 5828);
    expect(p).toMatchObject({ imported: true, office: '04422223333', mobile: '', verified: true });
    expect(db.visits.find((v) => v.pid === p.id)).toMatchObject({ legacy: true, total: 0, date: '2025-12-14' });
    expect(db.nextReg).toBe(Math.max(...db.patients.map((x) => x.reg)) + 1);
    expect(applyImport(db, parsed())).toEqual({ fresh: 0, updated: 4 });
  });
  it('exports the same columns with dd/mm/yyyy dates', () => {
    applyImport(db, parsed());
    const rows = exportRows(db);
    expect(Object.keys(rows[0])).toEqual(['Reg No.', 'Date', 'Name', 'Treatment', 'Mobile Number', 'Address', 'Age', 'Sex', 'Day', 'Month', 'Year', 'DOB']);
    // round trip: what the app exports, the app imports back with every date of birth intact
    const back = parseSheet([Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]);
    const p1 = db.patients.find((p) => p.reg === 6001);
    expect(back.find((r) => r.reg === 6001)).toMatchObject({ dob: p1.dob, name: p1.name, mobile: p1.mobile });
    expect(rows[0]).toMatchObject({ 'Reg No.': 5826, Date: '10/12/2025', Treatment: 'Scaling', DOB: '12/05/1996' });
    expect(rows.find((r) => r['Reg No.'] === 5827).DOB).toBe('');
  });
});

describe('Patient register downloads and case sheet', () => {
  const range = () => { const ds = db.visits.map((v) => v.date).sort(); return [ds[0], ds.at(-1)]; };
  it('CSV and Excel get the same rows and columns as the screen', () => {
    const rows = registerRange(db, ...range()), t = registerTable(rows);
    expect(rows.length).toBeGreaterThan(0);
    expect(t[0]).toEqual(REG_HEAD);
    expect(t.length).toBe(rows.length + 1);
    t.slice(1).forEach((r, i) => {
      expect(r.length).toBe(REG_HEAD.length);
      expect(r[0]).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
      expect(r[1]).toBe(rows[i].reg); expect(r[2]).toBe(rows[i].name);
      expect(r[12]).toBe(rows[i].pay); expect(r[13]).toBe(rows[i].bal);
      expect(r[6]).toBe(rows[i].proc + (rows[i].planned ? ' (planned)' : ''));
    });
    // the Excel file is built from this same table: check it survives SheetJS
    const back = XLSX.utils.sheet_to_json(XLSX.utils.aoa_to_sheet(t), { header: 1, defval: '' });
    expect(back[1].slice(0, 3)).toEqual(t[1].slice(0, 3));
  });
  it('CSV quotes commas, quotes and new lines, and defuses formulas', () => {
    const csv = toCsv([['Name', 'Remarks'], ['=HYPERLINK("x")', 'Paid, "cash"\nnext week'], [5826, '']]);
    expect(csv).toBe('"Name","Remarks"\r\n"\'=HYPERLINK(""x"")","Paid, ""cash""\nnext week"\r\n"5826",""');
  });
});

describe('Log messages for patient actions', () => {
  it('import says how many were added and updated', () => {
    const rows = parseSheet([['Reg No'], [7001, '', 'Anu K'], [7002, '', 'Babu R']]);
    expect(importSheet(db, rows)).toMatchObject({ ok: true, msg: 'Information sheet imported: 2 added, 0 updated' });
    expect(importSheet(db, rows).msg).toBe('Information sheet imported: 0 added, 2 updated');
  });
  it('a changed remark names the patient, and a missing visit is refused', () => {
    const v = db.visits[0], name = db.patients.find((p) => p.id === v.pid).name;
    expect(setRemark(db, 'v:' + v.id, 'Call back')).toEqual({ ok: true, msg: `Remarks changed for ${name}: “Call back”` });
    expect(v.remarks).toBe('Call back');
    expect(setRemark(db, 'v:' + v.id, '').msg).toBe(`Remarks changed for ${name}: “(cleared)”`);
    expect(setRemark(db, 'q:gone', 'x').ok).toBe(false);
  });
  it('a payment collected on the record names the patient', () => {
    const p = db.patients.find((x) => bal(db, x.id) > 0);
    expect(payDue(db, p.id, 1, 'Cash').msg).toBe(`₹1 collected from ${p.name}`);
  });
});

describe('Case sheet: the visit timeline', () => {
  it('lists every visit oldest first with notes, Rx, tooth and money; the last balance is what the patient owes', () => {
    const v = db.visits.find((x) => x.rx && x.services.some((y) => y.teeth?.length) && x.stage !== 'checkout') || db.visits.find((x) => x.services.some((y) => y.teeth?.length));
    const es = storyEntries(db, v.pid), e = es.find((x) => x.id === v.id);
    expect(es.map((x) => x.date)).toEqual([...es.map((x) => x.date)].sort());
    expect(e).toMatchObject({ notes: v.notes, rx: v.rx || '', waiting: false });
    expect(e.done.find((d) => d.tooth).tooth).toBe(v.services.find((y) => y.teeth?.length).teeth.join(', '));
    expect(es.at(-1).balance).toBe(bal(db, v.pid));
  });
  it('shows today\'s visit before checkout, marked waiting, without putting its bill on the balance', () => {
    const p = db.patients[2], before = bal(db, p.id);
    db.visits.push({ id: 'vw', pid: p.id, caseId: null, date: '2099-01-01', services: [{ name: 'Scaling', teeth: [], price: 800 }], notes: 'Calculus ++', rx: 'Chlorhexidine mouthwash', total: 800, stage: 'checkout', complaint: 'Bleeding gums', nextReason: 'Review' });
    const e = storyEntries(db, p.id).at(-1);
    expect(e).toMatchObject({ id: 'vw', waiting: true, bill: 800, charge: 0, complaint: 'Bleeding gums', notes: 'Calculus ++', rx: 'Chlorhexidine mouthwash', balance: before });
    expect(e.advice).toBe('Next visit: Review');
  });
  it('puts a payment made on its own in the timeline', () => {
    const p = db.patients.find((x) => bal(db, x.id) > 0), before = bal(db, p.id);
    payDue(db, p.id, 100, 'Cash');
    const e = storyEntries(db, p.id).find((x) => x.payment);
    expect(e).toMatchObject({ payment: 'Cash', paid: 100 });
    expect(storyEntries(db, p.id).at(-1).balance).toBe(before - 100);
  });
  it('plans show done, not done (with the date advised) and dropped (with the reason); not-done items lead', () => {
    const c = db.cases.find((x) => !x.ortho && x.items.length >= 2);
    c.status = 'open';
    Object.assign(c.items[0], { name: 'Teeth Filling', done: false, plannedOn: '2025-12-08' });
    Object.assign(c.items[1], { done: false, dropped: { on: '2026-01-05', reason: 'RCT instead' } });
    const st = caseStory(db, c.pid), plan = st.plans.find((x) => x.id === c.id);
    expect(plan.items[0]).toMatchObject({ state: 'todo', on: '2025-12-08' });
    expect(plan.items[1]).toMatchObject({ state: 'dropped', on: '2026-01-05', reason: 'RCT instead' });
    expect(st.pending.some((x) => x.id === c.items[0].id)).toBe(true);
    expect(st.pending.some((x) => x.id === c.items[1].id)).toBe(false);
  });
  it('says how long ago', () => {
    expect(ago('2025-12-08', '2026-12-08')).toBe('12 months ago');
    expect(ago('2026-12-05', '2026-12-08')).toBe('3 days ago');
    expect(ago('2026-12-08', '2026-12-08')).toBe('today');
    expect(ago('2024-06-01', '2026-12-08')).toBe('2 years ago');
  });
});

describe('Patient register filters', () => {
  it('reads any range, not only one year', () => {
    const ds = db.visits.map((v) => v.date).sort();
    db.visits.push({ ...db.visits[0], id: 'vold', date: '2020-03-04' });
    const all = registerRange(db, '2020-01-01', ds.at(-1));
    expect(all.some((r) => r.date === '2020-03-04')).toBe(true);
    expect(all.length).toBe(registerRange(db, ds[0], ds.at(-1)).length + 1);
  });
  it('"Owes money" gives one line per patient with what they owe now', () => {
    const ds = db.visits.map((v) => v.date).sort(), rows = registerRange(db, ds[0], ds.at(-1)), o = owingPatients(rows);
    expect(new Set(o.map((r) => r.pid)).size).toBe(o.length);
    o.forEach((r) => { expect(r.bal).toBe(bal(db, r.pid)); expect(r.bal).toBeGreaterThan(0); });
    expect(o.length).toBe(new Set(rows.filter((r) => r.owes > 0).map((r) => r.pid)).size);
  });
  it('"Treatment still to do" lists each pending item with patient, tooth, date advised and last visit', () => {
    const c = db.cases.find((x) => !x.ortho && x.items.length);
    c.status = 'open'; Object.assign(c.items[0], { name: 'Teeth Filling', done: false, plannedOn: '2025-12-08', teeth: ['36'] });
    const t = pendingRows(db).find((x) => x.id === c.items[0].id);
    expect(t).toMatchObject({ since: '2025-12-08', teeth: ['36'], pid: c.pid, last: lastVisit(db, c.pid) });
    expect(t.p.id).toBe(c.pid);
    const since = pendingRows(db).map((x) => x.since);
    expect(since).toEqual([...since].sort());
  });
  it('a complaint is not marked as planned', () => {
    const p = db.patients[0], D = '2099-02-02';
    db.cases = db.cases.filter((c) => c.pid !== p.id); db.labOrders = db.labOrders.filter((o) => o.pid !== p.id);
    db.appointments.push({ id: 'ax', pid: p.id, date: D, time: '10:00', reason: '', status: 'booked' });
    expect(registerRows(db, D).find((r) => r.pid === p.id)).toMatchObject({ proc: p.complaint, planned: false });
    db.appointments.at(-1).reason = 'Teeth Filling 36';
    expect(registerRows(db, D).find((r) => r.pid === p.id)).toMatchObject({ proc: 'Teeth Filling 36', planned: true });
  });
  it('the demo data registers every patient on or before their first visit', () => {
    db.patients.forEach((p) => db.visits.filter((v) => v.pid === p.id).forEach((v) => expect(p.created <= v.date).toBe(true)));
  });
});

describe('Pending treatment: to do, in progress, at the lab', () => {
  const setup = () => {
    const p = db.patients[4];
    db.cases = db.cases.filter((c) => c.pid !== p.id); db.labOrders = db.labOrders.filter((o) => o.pid !== p.id);
    const it = (id, name, teeth, extra = {}) => ({ id, name, svcId: '', teeth, price: 1000, done: false, plannedOn: '2025-12-08', ...extra });
    db.cases.push({ id: 'cx', pid: p.id, cat: 'g', title: 'Root Canal Treatment – 36', status: 'open', opened: '2025-12-08', items: [
      it('i1', 'Teeth Filling', ['25']), it('i2', 'Root Canal Treatment', ['36'], { sittings: 1 }), it('i3', 'Teeth Replacement', ['46'])] });
    db.visits.push({ id: 'vs', pid: p.id, caseId: 'cx', date: '2026-12-08', services: [{ name: 'Root Canal Treatment', teeth: ['36'], price: 5000, step: 'Sitting 1' }], notes: '', rx: '', total: 5000, stage: 'closed' });
    db.labOrders.push({ id: 'lx', pid: p.id, svcId: '', name: 'Teeth Replacement', teeth: ['46'], caseId: 'cx', itemId: 'i3', measuredOn: '2026-12-07', status: 'picked', lab: 'Precision Dental Lab', expected: '2026-12-14' });
    return p;
  };
  it('pendingPlan marks sittings started and work at the lab', () => {
    const by = Object.fromEntries(pendingPlan(db, setup().id).map((x) => [x.id, x]));
    expect(by.i1).toMatchObject({ inProgress: false, atLab: false });
    expect(by.i2).toMatchObject({ inProgress: true, sittingOn: '2026-12-08', atLab: false });
    expect(by.i3).toMatchObject({ atLab: true });
    expect(by.i3.labOrder.id).toBe('lx');
  });
  it('pendingLabel: only "to do" is red; in progress and at the lab read calmly', () => {
    const by = Object.fromEntries(pendingPlan(db, setup().id).map((x) => [x.id, pendingLabel(db, x)]));
    expect(by.i1.tone).toBe('todo');
    expect(by.i1.text).toMatch(/^Not done yet: Teeth Filling 25 — planned 8 Dec 2025 \(/);
    expect(by.i2).toEqual({ tone: 'progress', text: 'In progress: Root Canal Treatment 36 — sitting 1 done 8 Dec' });
    expect(by.i3.tone).toBe('lab');
    expect(by.i3.text).toMatch(/^At the lab: Teeth Replacement 46 — impression taken 07\/12 · at Precision Dental Lab · due back 14\/12/);
  });
  it('the register\'s "Treatment still to do" leaves out work at the lab, and the case sheet uses the labels', () => {
    const p = setup(), ids = pendingRows(db).filter((x) => x.pid === p.id).map((x) => x.id);
    expect(ids).toEqual(['i1', 'i2']);
    const st = caseStory(db, p.id);
    expect(st.pending.map((x) => x.label.tone)).toEqual(['todo', 'progress', 'lab']);
    expect(st.plans[0].items.map((x) => x.label.tone)).toEqual(['todo', 'progress', 'lab']);
  });
  it('the plan title is shown once: its line is only the progress', () => {
    const p = setup(), st = caseStory(db, p.id);
    expect(st.plans[0]).toMatchObject({ title: 'Root Canal Treatment – 36', line: '0 of 3 done' });
    const o = db.cases.find((c) => c.ortho);
    expect(caseStory(db, o.pid).plans.find((c) => c.id === o.id).line).toMatch(/^month \d+$/);
  });
});

describe('Case sheet: the paper treatment record', () => {
  const setup = () => {
    const p = db.patients[5];
    db.cases = db.cases.filter((c) => c.pid !== p.id); db.visits = db.visits.filter((v) => v.pid !== p.id);
    db.payments = db.payments.filter((x) => x.pid !== p.id); db.appointments = db.appointments.filter((a) => a.pid !== p.id); db.labOrders = db.labOrders.filter((o) => o.pid !== p.id);
    db.cases.push({ id: 'cr', pid: p.id, cat: 'g', title: 'RCT', status: 'open', opened: '2026-04-08', items: [
      { id: 'a', name: 'Consultation', teeth: [], price: 200, done: true, doneDate: '2026-04-08', plannedOn: '2026-04-08' },
      { id: 'b', name: 'Root Canal Treatment', teeth: ['36'], price: 5000, done: false, plannedOn: '2026-04-08', sittings: 1 },
      { id: 'c', name: 'Teeth Filling', teeth: ['37'], price: 1000, done: false, plannedOn: '2026-04-08', dropped: { on: '2026-05-02', reason: 'Crown instead' } }] });
    db.visits.push({ id: 'v1', pid: p.id, caseId: 'cr', date: '2026-04-08', services: [{ name: 'Consultation', teeth: [], price: 200 }], notes: 'Deep caries 36', rx: 'Amoxicillin 500\nParacetamol 650', total: 200, stage: 'closed', nextReason: 'RCT 36' });
    db.visits.push({ id: 'v2', pid: p.id, caseId: 'cr', date: '2026-05-02', services: [{ name: 'Root Canal Treatment', teeth: ['36'], price: 5000, step: 'Sitting 1' }, { name: 'Crown', teeth: ['37'], price: 6000, step: 'Measurement taken' }], notes: 'Access opening', rx: '', total: 11000, stage: 'closed' });
    db.payments.push({ id: 'pa', pid: p.id, visitId: 'v1', date: '2026-04-08', amount: 200, mode: 'Cash' }, { id: 'pb', pid: p.id, visitId: 'v2', date: '2026-05-02', amount: 6000, mode: 'UPI' }, { id: 'pc', pid: p.id, visitId: null, date: '2026-05-20', amount: 1000, mode: 'Cash' });
    return p;
  };
  it('one line per treatment, oldest first, with the step the paper uses; notes on the first line, money on the last', () => {
    const rows = recordRows(db, setup().id);
    expect(rows.map((r) => [r.date, r.tooth, r.treatment, r.step])).toEqual([
      ['2026-04-08', '', 'Consultation', 'Done'],
      ['2026-04-08', '36', 'Root Canal Treatment', 'Planned'],
      ['2026-04-08', '37', 'Teeth Filling', 'Planned'],
      ['2026-05-02', '36', 'Root Canal Treatment', 'Sitting 1'],
      ['2026-05-02', '37', 'Crown', 'Impression taken'],
      ['2026-05-02', '37', 'Teeth Filling', 'Dropped'],
      ['2026-05-20', '', 'Payment towards balance (Cash)', ''],
    ]);
    expect(rows[0].notes).toBe('Deep caries 36 · Next visit: RCT 36 · Rx: Amoxicillin 500; Paracetamol 650');
    expect(rows[3]).toMatchObject({ notes: 'Access opening', amount: 5000, paid: null, balance: null });
    expect(rows[4]).toMatchObject({ notes: '', amount: 6000, paid: 6000, balance: 5000 });
    expect(rows[5]).toMatchObject({ dropped: true, notes: 'Crown instead' });
    expect(rows[6]).toMatchObject({ paid: 1000, balance: 4000 });
    // the Date cell: the day once, and the planned date on planned lines
    expect(rows.map((r, i) => dateCell(rows, i))).toEqual(['08/04/26', 'planned 08/04', 'planned 08/04', '02/05/26', '', '', '20/05/26']);
  });
  it('"Not done yet" says when it was planned, that day\'s note, and a booking the patient missed', () => {
    const p = setup();
    db.cases.at(-1).items[1].sittings = 0; // not started
    db.appointments.push({ id: 'am', pid: p.id, date: '2026-04-15', time: '10:00', reason: 'RCT 36', status: 'booked' });
    const x = pendingPlan(db, p.id).find((y) => y.id === 'b');
    expect(planHistoryText(db, x, '2026-12-10')).toBe('Root Canal Treatment 36 — planned 8 Apr (8 months ago): Deep caries 36. Booked 15 Apr — did not come.');
    db.appointments.at(-1).status = 'visited';
    expect(planHistoryText(db, x, '2026-12-10')).not.toMatch(/did not come/);
    db.appointments.at(-1).status = 'missed';
    expect(planHistoryText(db, x, '2027-01-10')).toBe('Root Canal Treatment 36 — planned 8 Apr 2026 (9 months ago): Deep caries 36. Booked 15 Apr 2026 — did not come.');
  });
});
