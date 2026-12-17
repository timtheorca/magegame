import { describe, expect, it } from 'vitest';
import { decayMultiplier, nextStreak, pivotMultiplier } from '../src/engine/streak';

describe('repetition decay', () => {
  it('first cast is full power, then decays per repeat down to a floor', () => {
    expect(decayMultiplier(1)).toBe(1);
    expect(decayMultiplier(2)).toBeCloseTo(0.85);
    expect(decayMultiplier(3)).toBeCloseTo(0.7);
    expect(decayMultiplier(50)).toBeCloseTo(0.4);
  });
});

describe('pivot', () => {
  it('builds a streak on the same element', () => {
    let st = nextStreak({ lastElement: null, streak: 0 }, 'fire');
    st = nextStreak(st, 'fire');
    expect(st.streak).toBe(2);
    expect(st.pivot).toBe(false);
  });

  it('switching after a long enough streak triggers a pivot', () => {
    let st = { lastElement: null, streak: 0 } as ReturnType<typeof nextStreak>;
    for (let i = 0; i < 3; i++) st = nextStreak(st, 'fire');
    const switched = nextStreak(st, 'ice');
    expect(switched.pivot).toBe(true);
    expect(switched.streak).toBe(1);
  });

  it('switching after a short streak does not pivot', () => {
    let st = nextStreak({ lastElement: null, streak: 0 }, 'fire');
    st = nextStreak(st, 'ice');
    expect(st.pivot).toBe(false);
  });

  it('pivot is one-time: the cast after it is normal', () => {
    let st = { lastElement: null, streak: 0 } as ReturnType<typeof nextStreak>;
    for (let i = 0; i < 4; i++) st = nextStreak(st, 'fire');
    st = nextStreak(st, 'ice');
    expect(st.pivot).toBe(true);
    st = nextStreak(st, 'water');
    expect(st.pivot).toBe(false);
  });

  it('pivot multiplier is a flat bonus, not stacking', () => {
    expect(pivotMultiplier(true)).toBeCloseTo(1.3);
    expect(pivotMultiplier(false)).toBe(1);
  });
});
