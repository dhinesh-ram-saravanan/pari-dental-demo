import { describe, it, expect, beforeEach } from 'vitest';
import { seed } from '../../core/seed.js';
import { repDefaults, txName, txPhrase } from './report.js';

let db, p;
beforeEach(() => { db = seed(); p = db.patients.find((x) => x.id === 'p1'); });
const visit = (services, extra = {}) => { const v = { id: 'vx' + db.visits.length, pid: p.id, caseId: 'cx', date: '2099-01-01', services, ...extra }; db.visits.push(v); return v.id; };

describe('report wording', () => {
  it('writes treatment names the way a dentist would', () => {
    expect(['RCT – molar', 'RCT – anterior', 'Composite filling', 'Metal braces package'].map(txName)).toEqual(['Root canal treatment', 'Root canal treatment', 'Composite filling', 'Metal braces']); // names saved by older versions
    expect(['Root Canal Treatment', 'Teeth Filling', 'Orthodontic Braces'].map(txName)).toEqual(['Root Canal Treatment', 'Teeth Filling', 'Orthodontic Braces']); // the pad's names are already plain
  });
  it('says started while in sittings, completed when done, and uses today’s complaint', () => {
    const a = visit([{ name: 'Root Canal Treatment', teeth: ['36'], price: 5000, step: 'Sitting 1' }], { complaint: 'Pain in lower left tooth' });
    const one = repDefaults(db, p, [a]).body;
    expect(one).toContain('Root canal treatment of 36 has been started (sitting 1).');
    expect(one).toContain('chief complaints of pain in lower left tooth.');
    expect(one).not.toMatch(/RCT|relieve/);
    const b = visit([{ name: 'Root Canal Treatment', teeth: ['36'], price: 0, step: 'Sitting 2, completed' }, { name: 'Consultation', teeth: [], price: 200 }]);
    expect(repDefaults(db, p, [a, b]).body).toContain('Root canal treatment of 36 has been completed.');
    expect(repDefaults(db, p, [a, b]).body).toContain('pain in lower left tooth'); // the latest visit with a complaint
  });
  it('falls back to the form’s complaint', () => {
    const a = visit([{ name: 'Wisdom Teeth Removal', teeth: ['48'], price: 800 }]);
    expect(repDefaults(db, p, [a]).body).toContain(`chief complaints of ${p.complaint.toLowerCase()}.`);
    expect(repDefaults(db, p, [a]).body).toContain('Removal of wisdom tooth 48 has been completed.');
  });
  it('reads naturally for the pad’s services, and the impression goes to the lab', () => {
    expect([['Wisdom Teeth Removal', ['18']], ['Wisdom Teeth Removal', ['38', '48']], ['Root Canal Treatment', ['36']], ['Teeth Filling', ['25']], ['Teeth Cleaning', []], ['Teeth Replacement', ['46']], ['Gum Treatment', []], ['Orthodontic Braces', []]].map(([n, t]) => txPhrase(n, t)))
      .toEqual(['Removal of wisdom tooth 18', 'Removal of wisdom teeth 38, 48', 'Root canal treatment of 36', 'Filling of 25', 'Teeth cleaning', 'Replacement of 46', 'Gum treatment', 'Orthodontic treatment with braces']);
    const a = visit([{ name: 'Teeth Replacement', teeth: ['46'], price: 5000, step: 'Measurement taken' }]);
    const r = repDefaults(db, p, [a]);
    expect(r.body).toContain('Impression taken for replacement of 46 (sent to the lab).');
    expect(r.lines).toEqual([{ name: 'Replacement of 46', amount: 5000 }]);
  });
  it('never takes the diagnosis from a tooth the report does not treat', () => {
    db.charts[p.id] = { 44: 'decay', 25: 'decay' };
    expect(repDefaults(db, p, [visit([{ name: 'Wisdom Teeth Removal', teeth: ['18'], price: 2500 }])]).body).toContain('diagnosed with [diagnosis] which');
    expect(repDefaults(db, p, [visit([{ name: 'Teeth Filling', teeth: ['25'], price: 1000 }])]).body).toContain('diagnosed with dental caries in tooth no. 25 which');
  });
  it('the sample report agrees with the visit it covers', () => {
    const r = db.reports[0], q = db.patients.find((x) => x.id === r.pid);
    expect(q.name).toBe('Fathima Begum');
    expect(r.body).toContain('non-restorable upper right wisdom tooth (18)');
    expect(r.body).toContain('Removal of wisdom tooth 18 has been completed.');
    expect(r.body).not.toMatch(/44|\[/);
  });
});
