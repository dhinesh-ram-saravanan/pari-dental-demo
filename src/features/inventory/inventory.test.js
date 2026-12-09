import { describe, it, expect, beforeEach } from 'vitest';
import { addDays, today } from '../../core/format.js';
import { addLog } from '../../core/logs.js';
import { seed } from '../../core/seed.js';
import { deductForVisit, invQty, invStatus, restoreForVisit, stockIn, takeStock, validateStockIn } from './inventory.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });
const t = today();

describe('inventory', () => {
  const item = (batches, min = 2) => ({ id: 'x', name: 'X', unit: 'box', cat: 'Other', min, batches: batches.map(([qty, expiry], i) => ({ id: 'b' + i, qty, expiry })) });
  it('status: expired, out, low, expiring, ok', () => {
    expect(invStatus(item([[5, addDays(t, -1)]]))[1]).toBe('Expired');
    expect(invStatus(item([[0, '']]))[1]).toBe('Out of stock');
    expect(invStatus(item([[2, '']]))[1]).toBe('Low stock');
    expect(invStatus(item([[9, addDays(t, 30)]]))[1]).toBe('Expires soon');
    expect(invStatus(item([[9, addDays(t, 31)]]))[1]).toBe('OK');
    expect(invStatus(item([[9, '']]))[1]).toBe('OK');
    expect(invStatus(item([[0, addDays(t, -9)], [9, '']]))[1]).toBe('OK'); // an empty expired batch does not count
  });
  it('uses the earliest expiry first and warns at the alert level', () => {
    const it0 = item([[4, addDays(t, 200)], [3, addDays(t, 40)], [5, '']], 6), d = { inventory: [it0], invLog: [] };
    expect(takeStock(d, 'x', 5)).toMatchObject({ ok: true, low: false });
    expect(it0.batches.map((b) => b.qty)).toEqual([2, 0, 5]);
    expect(takeStock(d, 'x', 1)).toMatchObject({ ok: true, low: true });
    expect(takeStock(d, 'x', 99).ok).toBe(false);
    expect(takeStock(d, 'x', 0).ok).toBe(false);
    expect(invQty(it0)).toBe(6);
    expect(d.invLog.map((l) => l.qty)).toEqual([5, 1]);
  });
  it('stock in validates and books the cost as an expense', () => {
    const ok = { itemId: '', name: 'Cotton rolls', cat: 'Disposables', unit: 'pack', qty: '10', cost: '450', vendor: 'Sri', date: t, expiry: '', min: '3' };
    expect(validateStockIn(ok)).toBe('');
    for (const bad of [{ qty: '0' }, { qty: '1.5' }, { qty: '' }, { cost: '' }, { expiry: addDays(t, -1) }, { min: '' }, { name: ' ' }]) expect(validateStockIn({ ...ok, ...bad })).not.toBe('');
    const n = db.expenses.length, it1 = stockIn(db, ok);
    expect(invQty(it1)).toBe(10);
    expect(db.expenses.length).toBe(n + 1);
    expect(db.expenses.at(-1)).toMatchObject({ amount: 450, category: 'Consumables', item: 'Cotton rolls × 10' });
    expect(invStatus(it1)[1]).toBe('OK');
  });
  it('a stock change writes a log entry with what happened', () => {
    const d = { inventory: [item([[16, '']])], invLog: [], logs: [] };
    d.inventory[0].name = 'Gloves';
    const r = takeStock(d, 'x', 2);
    if (r.ok) addLog(d, 'Inventory', r.msg, 'reception'); // what run() in core/store.js does with the result
    expect(d.logs).toMatchObject([{ area: 'Inventory', role: 'reception', text: 'Stock used: 2 × Gloves (box) — 14 left' }]);
    expect(takeStock(d, 'x', 13).msg).toBe('Stock used: 13 × Gloves (box) — 1 left · Low stock: Gloves is down to 1. Time to reorder.');
  });
  describe('stock used by treatments', () => {
    const qty = (n) => invQty(db.inventory.find((i) => i.name.startsWith(n)));
    it('takes each service’s stock, logs it once per visit, and leaves services without uses alone', () => {
      const lig = qty('Lignocaine'), comp = qty('Composite resin'), logs = (db.logs || []).length;
      const used = deductForVisit(db, [{ name: 'Composite filling', teeth: ['36'] }, { name: 'Consultation', teeth: [] }], 'Lakshmi Ramesh');
      expect(used.map((u) => u.qty)).toEqual([1, 1]);
      expect([qty('Lignocaine'), qty('Composite resin')]).toEqual([lig - 1, comp - 1]);
      expect(db.invLog.at(-1).note).toBe('Used in treatment: Composite filling 36 for Lakshmi Ramesh');
      expect(db.logs.length).toBe(logs + 1);
      expect(db.logs.at(-1)).toMatchObject({ area: 'Inventory', text: 'Stock used for Lakshmi Ramesh: 1 × Lignocaine 2% with adrenaline (cartridge), 1 × Composite resin A2 syringe (syringe)' });
      expect(deductForVisit(db, [{ name: 'Consultation', teeth: [] }], 'X')).toEqual([]);
      expect(db.logs.length).toBe(logs + 1); // nothing used, nothing logged
    });
    it('never goes below zero and never blocks', () => {
      const comp = db.inventory.find((i) => i.name.startsWith('Composite resin'));
      db.services.find((s) => s.name === 'Composite filling').uses = [{ itemId: comp.id, qty: 5 }];
      expect(deductForVisit(db, [{ name: 'Composite filling', teeth: ['25'] }], 'X')).toEqual([{ itemId: comp.id, qty: 2 }]);
      expect(invQty(comp)).toBe(0);
      expect(deductForVisit(db, [{ name: 'Composite filling', teeth: ['26'] }], 'X')).toEqual([]);
      expect(invStatus(comp)[1]).toBe('Out of stock');
    });
    it('puts it all back when the visit is taken back', () => {
      const lig = qty('Lignocaine'), comp = qty('Composite resin');
      restoreForVisit(db, deductForVisit(db, [{ name: 'Composite filling', teeth: ['36'] }], 'X'));
      expect([qty('Lignocaine'), qty('Composite resin')]).toEqual([lig, comp]);
      expect(db.invLog.at(-1)).toMatchObject({ type: 'in', note: 'Put back: visit taken back' });
      restoreForVisit(db, undefined); // a visit from before this feature
      const used = deductForVisit(db, [{ name: 'Extraction', teeth: ['48'] }], 'Kala Devi');
      db.visits.push({ id: 'vk', pid: 'p1', stockUsed: used });
      restoreForVisit(db, used);
      expect(db.logs.at(-1)).toMatchObject({ area: 'Inventory', role: 'doctor', text: `Stock put back for ${db.patients[0].name} (visit taken back): 1 × Lignocaine 2% with adrenaline (cartridge)` });
    });
  });
});
