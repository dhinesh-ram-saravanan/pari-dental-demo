import { describe, it, expect } from 'vitest';
import { ageOf } from './age.js';


describe('age from DOB', () => {
  const now = new Date('2026-11-27T12:00:00');
  it('counts whole years, birthday-aware', () => {
    expect(ageOf({ dob: '2000-11-27' }, now)).toBe(26);
    expect(ageOf({ dob: '2000-11-28' }, now)).toBe(25);
    expect(ageOf({ dob: '2026-01-01' }, now)).toBe(0);
  });
  it('falls back to the typed age', () => {
    expect(ageOf({ dob: '', age: 40 })).toBe(40);
    expect(ageOf({ dob: '' })).toBe('');
  });
});
