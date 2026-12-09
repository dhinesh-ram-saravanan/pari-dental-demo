import { describe, it, expect, beforeEach } from 'vitest';
import { tq } from '../features/front-desk/queue.js';
import { seed } from './seed.js';

// a fresh copy of the sample clinic for every test
let db;
beforeEach(() => { db = seed(); });

describe('seed', () => {
  it('is deterministic and shaped like the clinic', () => {
    expect(JSON.stringify(seed(600))).toBe(JSON.stringify(seed(600)));
    expect(db.patients.length).toBeGreaterThanOrEqual(38);
    expect(db.patients[0].reg).toBe(6001);
    expect(db.cases.filter((c) => c.ortho).length).toBe(7);
    expect(db.staff[0].name).toBe('Dr. Narasimman');
    expect(db.approvals.filter((a) => a.status === 'pending').length).toBe(1);
    expect(db.reports.length).toBe(1);
    expect(tq(db).map((q) => q.status).sort()).toEqual(['checkout', 'checkout', 'done', 'in', 'waiting', 'waiting', 'waiting']);
  });

  it('places today around the time the data is made, inside the same day', () => {
    const at = (now) => { const db = seed(now), mine = db.queue.filter((x) => x.date === db.seededOn); return { q: Object.fromEntries(mine.map((x) => [x.pid, x])), times: [...mine.flatMap((x) => [x.time, x.inTime, x.outTime]), ...db.appointments.filter((a) => a.date === db.seededOn).map((a) => a.time)].filter(Boolean) }; };
    const four = at(16 * 60);
    expect(four.q.p1.inTime).toBe('15:50'); // in the chair for 10 minutes
    expect(['pnew', 'p2', 'p12'].map((p) => four.q[p].time)).toEqual(['15:20', '15:35', '15:45']);
    for (const now of [0, 20, 16 * 60, 23 * 60 + 50, 23 * 60 + 59]) {
      const { times } = at(now);
      times.forEach((x) => expect(x).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/));
    }
  });
});
