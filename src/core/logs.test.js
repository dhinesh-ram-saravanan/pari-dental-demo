import { describe, expect, it } from 'vitest';
import { addLog, areaOf, LOG_MAX } from './logs.js';
import { seed } from './seed.js';

describe('addLog', () => {
  it('stores time, who, area and text, newest last', () => {
    const db = seed();
    expect(db.logs).toEqual([]);
    addLog(db, 'Inventory', 'Stock used: 2 x gloves', 'doctor');
    addLog(db, 'Front desk', 'Payment saved');
    expect(db.logs.map((l) => [l.role, l.area, l.text])).toEqual([['doctor', 'Inventory', 'Stock used: 2 x gloves'], ['reception', 'Front desk', 'Payment saved']]);
    expect(Date.parse(db.logs[0].at)).not.toBeNaN();
  });
  it('keeps only the newest entries, and works on data saved without logs', () => {
    const db = {};
    for (let i = 0; i < LOG_MAX + 5; i++) addLog(db, 'Lab work', 'item ' + i);
    expect(db.logs.length).toBe(LOG_MAX);
    expect(db.logs[0].text).toBe('item 5');
    expect(db.logs.at(-1).text).toBe('item ' + (LOG_MAX + 4));
  });
  it('names the area from the address', () => {
    expect(areaOf('#/front-desk')).toBe('Front desk');
    expect(areaOf('#/patients/p3')).toBe('Patients');
    expect(areaOf('')).toBe('Other');
  });
});
