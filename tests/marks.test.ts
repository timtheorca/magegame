import { describe, expect, it } from 'vitest';
import { addMark, applyElement, consumeOnHit, damageTakenMult, findCombo, shiftMarks, tickMarks } from '../src/engine/marks';

describe('marks', () => {
  it('adds an element mark when nothing reacts', () => {
    const res = applyElement([], 'fire', 3);
    expect(res.combo).toBeNull();
    expect(res.marks.map((m) => m.id)).toEqual(['burning']);
  });

  it('fire + water makes Steam and leaves Blinded', () => {
    const marks = applyElement([], 'fire', 3).marks;
    const res = applyElement(marks, 'water', 3);
    expect(res.combo?.name).toBe('Steam');
    expect(res.consumed).toBe('burning');
    expect(res.marks.map((m) => m.id)).toEqual(['blinded']);
  });

  it('water + lightning makes Shock and stuns', () => {
    const res = applyElement(applyElement([], 'water', 3).marks, 'lightning', 3);
    expect(res.combo?.name).toBe('Shock');
    expect(res.marks.map((m) => m.id)).toEqual(['stunned']);
  });

  it('combos are symmetric and same element never combos', () => {
    expect(findCombo('water', 'fire')?.name).toBe('Steam');
    expect(findCombo('fire', 'water')?.name).toBe('Steam');
    expect(findCombo('fire', 'fire')).toBeNull();
  });

  it('same element refreshes its mark instead of stacking', () => {
    let marks = applyElement([], 'fire', 3).marks;
    marks = tickMarks(marks);
    marks = applyElement(marks, 'fire', 3).marks;
    expect(marks).toEqual([{ id: 'burning', turnsLeft: 3 }]);
  });

  it('caps marks and drops the oldest', () => {
    let marks = addMark([], 'exposed', 3);
    marks = addMark(marks, 'weakened', 3);
    marks = addMark(marks, 'burning', 3);
    marks = addMark(marks, 'blinded', 3);
    expect(marks.map((m) => m.id)).toEqual(['weakened', 'burning', 'blinded']);
  });

  it('reacts with the oldest reactive mark first', () => {
    let marks = addMark([], 'burning', 3);
    marks = addMark(marks, 'charged', 3);
    const res = applyElement(marks, 'water', 3);
    expect(res.combo?.name).toBe('Steam');
    expect(res.marks.map((m) => m.id)).toEqual(['charged', 'blinded']);
  });

  it('exposed boosts damage and is consumed by a hit', () => {
    const marks = addMark([], 'exposed', 3);
    expect(damageTakenMult(marks)).toBeCloseTo(1.2);
    expect(consumeOnHit(marks)).toEqual([]);
  });

  it('marks expire after their duration', () => {
    let marks = addMark([], 'stunned', 3); // duration 1
    marks = tickMarks(marks);
    expect(marks).toEqual([]);
  });

  it('enemy shift converts a mark in place', () => {
    let marks = addMark([], 'blinded', 3);
    marks = addMark(marks, 'exposed', 3);
    const res = shiftMarks(marks, { blinded: 'soaked' });
    expect(res.shifted).toEqual(['blinded', 'soaked']);
    expect(res.marks.map((m) => m.id)).toEqual(['soaked', 'exposed']);
  });
});
