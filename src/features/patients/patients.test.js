import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { seed } from '../../core/seed.js';
import { payDue } from '../billing/payments.js';
import { applyImport, exportRows, importCounts, importSheet, parseSheet, xlDate } from './importExcel.js';
import { REG_HEAD, caseRows, registerRange, registerTable, setRemark, toCsv } from './register.js';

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
  it('case sheet back lists each visit with its teeth, and the balance runs', () => {
    const v = db.visits.find((x) => x.services.some((s) => s.teeth?.length) && x.stage !== 'checkout');
    const rows = caseRows(db, v.pid), r = rows.find((x) => x.id === v.id);
    expect(r.tooth).toBe([...new Set(v.services.flatMap((s) => s.teeth || []))].join(', '));
    expect(r.done).toContain(v.services[0].name);
    expect(r.done).not.toMatch(/^\d/);
    expect(rows.at(-1).balance).toBe(rows.reduce((a, x) => a + x.charge - x.paid, 0));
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
    const p = db.patients.find((x) => caseRows(db, x.id).at(-1)?.balance > 0);
    expect(payDue(db, p.id, 1, 'Cash').msg).toBe(`₹1 collected from ${p.name}`);
  });
});
