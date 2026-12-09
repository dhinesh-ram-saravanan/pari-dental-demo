import { describe, it, expect, beforeEach } from 'vitest';
import { seed } from '../../core/seed.js';
import { repDefaults, txName } from './report.js';

let db, p;
beforeEach(() => { db = seed(); p = db.patients.find((x) => x.id === 'p1'); });
const visit = (services, extra = {}) => { const v = { id: 'vx' + db.visits.length, pid: p.id, caseId: 'cx', date: '2099-01-01', services, ...extra }; db.visits.push(v); return v.id; };

describe('report wording', () => {
  it('writes treatment names the way a dentist would', () => {
    expect(['RCT – molar', 'RCT – anterior', 'Composite filling', 'Metal braces package'].map(txName)).toEqual(['Root canal treatment', 'Root canal treatment', 'Composite filling', 'Metal braces']);
  });
  it('says started while in sittings, completed when done, and uses today’s complaint', () => {
    const a = visit([{ name: 'RCT – molar', teeth: ['36'], price: 5000, step: 'Sitting 1' }], { complaint: 'Pain in lower left tooth' });
    const one = repDefaults(db, p, [a]).body;
    expect(one).toContain('Root canal treatment of 36 has been started (sitting 1).');
    expect(one).toContain('chief complaints of pain in lower left tooth.');
    expect(one).not.toMatch(/RCT|relieve/);
    const b = visit([{ name: 'RCT – molar', teeth: ['36'], price: 0, step: 'Sitting 2, completed' }, { name: 'Consultation', teeth: [], price: 200 }]);
    expect(repDefaults(db, p, [a, b]).body).toContain('Root canal treatment of 36 has been completed.');
    expect(repDefaults(db, p, [a, b]).body).toContain('pain in lower left tooth'); // the latest visit with a complaint
  });
  it('falls back to the form’s complaint', () => {
    const a = visit([{ name: 'Extraction', teeth: ['48'], price: 800 }]);
    expect(repDefaults(db, p, [a]).body).toContain(`chief complaints of ${p.complaint.toLowerCase()}.`);
    expect(repDefaults(db, p, [a]).body).toContain('Extraction of 48 has been completed.');
  });
});
