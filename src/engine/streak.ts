import { TUNING, type Element } from '../data/rules';

export interface StreakState {
  lastElement: Element | null;
  /** How many casts in a row used lastElement. */
  streak: number;
}

export interface StreakResult extends StreakState {
  /** True if this cast switches away from a long enough streak. */
  pivot: boolean;
}

/** Update the element streak for a new cast. */
export function nextStreak(state: StreakState, element: Element, minStreak = TUNING.pivot.minStreak): StreakResult {
  if (state.lastElement === element) {
    return { lastElement: element, streak: state.streak + 1, pivot: false };
  }
  return { lastElement: element, streak: 1, pivot: state.lastElement !== null && state.streak >= minStreak };
}

/** Power multiplier for the Nth cast in a row of one element (streak >= 1). */
export function decayMultiplier(streak: number, perRepeat = TUNING.decay.perRepeat, floor = TUNING.decay.floor): number {
  return Math.max(floor, 1 - perRepeat * Math.max(0, streak - 1));
}

export function pivotMultiplier(pivot: boolean, bonus = TUNING.pivot.bonus): number {
  return pivot ? 1 + bonus : 1;
}
