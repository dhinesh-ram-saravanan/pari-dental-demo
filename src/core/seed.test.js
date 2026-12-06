import { describe, it, expect, beforeEach } from 'vitest';
import { tq } from '../features/front-desk/queue.js';
import { seed } from './seed.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });

describe('seed', () => {
  it('is deterministic and shaped like the clinic', () => {
    expect(JSON.stringify(seed())).toBe(JSON.stringify(seed()));
    expect(db.patients.length).toBeGreaterThanOrEqual(38);
    expect(db.patients[0].reg).toBe(6001);
    expect(db.cases.filter((c) => c.ortho).length).toBe(7);
    expect(db.staff[0].name).toBe('Dr. Narasimman');
    expect(db.approvals.filter((a) => a.status === 'pending').length).toBe(1);
    expect(db.reports.length).toBe(1);
    expect(tq(db).map((q) => q.status).sort()).toEqual(['checkout', 'checkout', 'done', 'in', 'waiting', 'waiting', 'waiting']);
  });
});
