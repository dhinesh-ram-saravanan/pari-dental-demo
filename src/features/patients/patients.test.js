import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { seed } from '../../core/seed.js';
import { applyImport, exportRows, importCounts, parseSheet, xlDate } from './importExcel.js';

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
