import { describe, it, expect, beforeEach } from 'vitest';
import { seed } from '../../core/seed.js';
import { curQ } from '../front-desk/queue.js';
import { P } from '../../shared/patients.js';
import { RX, RX_RENAMED } from '../../core/constants.js';
import { rxAdd, rxClash, setChart } from './draft.js';
import { handOver, takeBack } from './visit.js';

describe('prescription allergy warning', () => {
  it('names the medicine that clashes, not the first one in a repeated prescription', () => {
    const c = rxClash({ allergy: 'Paracetamol' }, 'Amoxicillin 500mg, three times a day, 5 days\nParacetamol 650mg when needed for pain');
    expect(c).toEqual({ line: 'Paracetamol 650mg when needed for pain', allergy: 'Paracetamol' });
  });
  it('says what the record says when the allergy is written under "any other"', () => {
    expect(rxClash({ allergy: '', other: 'Penicillin reaction' }, 'Amoxicillin 500mg, three times a day, 5 days')).toEqual({ line: 'Amoxicillin 500mg', allergy: 'Penicillin reaction' });
  });
  it('stays quiet when nothing clashes', () => {
    expect(rxClash({ allergy: 'Penicillin' }, 'Paracetamol 650mg when needed for pain')).toBeNull();
    expect(rxClash({}, 'Amoxicillin 500mg')).toBeNull();
  });
});

describe('doctor actions name the patient for the Logs page', () => {
  let db;
  beforeEach(() => { db = seed(); });
  const logs = () => (db.logs || []).map((l) => l.text);
  const finish = (rx) => { const cur = curQ(db); return { cur, r: handOver(db, { pid: cur.pid, caseId: 'new', recs: [{ svcId: '', name: 'Consultation', teeth: '', price: '200', when: 'done' }], close: false, rx }) }; };

  it('tooth chart: one line per change, healthy and undo included, nothing when unchanged', () => {
    const cur = curQ(db), name = P(db, cur.pid).name, before = logs().length;
    setChart(db, cur.pid, { 37: 'crown', 36: 'crown' });
    setChart(db, cur.pid, { 36: 'crown' }); // already a crown: no line
    setChart(db, cur.pid, { 36: '' });
    setChart(db, cur.pid, { 37: '' }, true);
    expect(logs().slice(before)).toEqual([`Tooth chart: 36, 37 marked crown for ${name}`, `Tooth chart: 36 marked healthy for ${name}`, `Tooth chart: 37 put back to healthy for ${name}`]);
    expect(db.charts[cur.pid][36]).toBeUndefined();
    expect(logs().at(-1)).not.toMatch(/undefined/);
  });

  it('hand over says a prescription was written, without its text; take back names the patient', () => {
    const { cur, r } = finish('Amoxicillin 500mg, three times a day, 5 days');
    const name = P(db, cur.pid).name;
    expect(r).toMatchObject({ ok: true, msg: `${name} handed over to reception, with a prescription` });
    expect(takeBack(db, cur.id)).toMatchObject({ ok: true, msg: `${name} is back in your chair` });
  });

  it('hand over without a prescription does not mention one', () => {
    const { cur, r } = finish('  ');
    expect(r.msg).toBe(`${P(db, cur.pid).name} handed over to reception`);
  });
});

describe('prescription buttons', () => {
  it('a second tap on a medicine already in the box adds nothing', () => {
    const once = rxAdd('', RX[2]);
    expect(once).toEqual({ rx: RX[2], added: RX[2] });
    expect(rxAdd(once.rx, RX[2])).toEqual({ rx: RX[2], added: '' });
    // the doctor changed the dose by hand: still the same medicine
    expect(rxAdd('ibuprofen 400mg, 1-0-1 after food, 2 days', RX[2]).added).toBe('');
  });
  it('another medicine goes on a new line; repeat-last adds only the missing ones', () => {
    expect(rxAdd(RX[0] + '\n', RX[1]).rx).toBe(RX[0] + '\n' + RX[1]);
    expect(rxAdd(RX[0], RX[0] + '\n' + RX[1])).toEqual({ rx: RX[0] + '\n' + RX[1], added: RX[1] });
  });
  it('every old default line has a new one, and new lines keep their button name', () => {
    expect(Object.values(RX_RENAMED)).toEqual(RX);
    Object.entries(RX_RENAMED).forEach(([o, n]) => expect(n.split(',')[0]).toBe(o.split(',')[0].replace(' when needed for pain', '')));
  });
});
