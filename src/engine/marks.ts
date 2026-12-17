import { COMBOS, ELEMENT_MARK, MARKS, type ComboDef, type Element, type MarkId } from '../data/rules';

export interface ActiveMark {
  id: MarkId;
  turnsLeft: number;
}

/** Add (or refresh) a mark. Newest goes last; the oldest drops beyond `cap`. */
export function addMark(marks: ActiveMark[], id: MarkId, cap: number): ActiveMark[] {
  const next = marks.filter((m) => m.id !== id);
  next.push({ id, turnsLeft: MARKS[id].duration });
  while (next.length > cap) next.shift();
  return next;
}

export function hasMark(marks: ActiveMark[], id: MarkId): boolean {
  return marks.some((m) => m.id === id);
}

export function findCombo(a: Element, b: Element): ComboDef | null {
  if (a === b) return null;
  return COMBOS.find((c) => (c.elements[0] === a && c.elements[1] === b) || (c.elements[0] === b && c.elements[1] === a)) ?? null;
}

export interface ElementContact {
  marks: ActiveMark[];
  combo: ComboDef | null;
  consumed: MarkId | null;
}

/**
 * An element touches the enemy. If the enemy carries another element's mark
 * that reacts with it (oldest first), both are consumed and the combo's
 * result state is applied. Otherwise the element leaves its own mark.
 */
export function applyElement(marks: ActiveMark[], element: Element, cap: number): ElementContact {
  for (const m of marks) {
    const def = MARKS[m.id] as { element?: Element };
    if (!def.element) continue;
    const combo = findCombo(def.element, element);
    if (!combo) continue;
    let next = marks.filter((x) => x !== m);
    if (combo.result) next = addMark(next, combo.result, cap);
    return { marks: next, combo, consumed: m.id };
  }
  return { marks: addMark(marks, ELEMENT_MARK[element], cap), combo: null, consumed: null };
}

/** Product of damage-taken multipliers from all marks. */
export function damageTakenMult(marks: ActiveMark[]): number {
  return marks.reduce((acc, m) => acc * ((MARKS[m.id] as { damageTakenMult?: number }).damageTakenMult ?? 1), 1);
}

/** Product of enemy outgoing-damage multipliers. */
export function enemyDamageMult(marks: ActiveMark[]): number {
  return marks.reduce((acc, m) => acc * ((MARKS[m.id] as { enemyDamageMult?: number }).enemyDamageMult ?? 1), 1);
}

/** Highest miss chance among marks. */
export function missChance(marks: ActiveMark[]): number {
  return marks.reduce((acc, m) => Math.max(acc, (MARKS[m.id] as { missChance?: number }).missChance ?? 0), 0);
}

export function dotFromMarks(marks: ActiveMark[]): number {
  return marks.reduce((acc, m) => acc + ((MARKS[m.id] as { dotPerTurn?: number }).dotPerTurn ?? 0), 0);
}

/** Remove marks that are used up by a direct hit. */
export function consumeOnHit(marks: ActiveMark[]): ActiveMark[] {
  return marks.filter((m) => !(MARKS[m.id] as { consumeOnHit?: boolean }).consumeOnHit);
}

/** End of an enemy turn: count down and drop expired marks. */
export function tickMarks(marks: ActiveMark[]): ActiveMark[] {
  return marks.map((m) => ({ ...m, turnsLeft: m.turnsLeft - 1 })).filter((m) => m.turnsLeft > 0);
}

/** Enemy shifts the oldest shiftable mark into another one (keeps its slot). */
export function shiftMarks(
  marks: ActiveMark[],
  table: Partial<Record<MarkId, MarkId>>,
): { marks: ActiveMark[]; shifted: [MarkId, MarkId] | null } {
  const idx = marks.findIndex((m) => table[m.id] !== undefined);
  if (idx < 0) return { marks, shifted: null };
  const from = marks[idx].id;
  const to = table[from]!;
  const next = marks.filter((m, i) => i === idx || m.id !== to);
  const j = next.findIndex((m) => m.id === from);
  next[j] = { id: to, turnsLeft: MARKS[to].duration };
  return { marks: next, shifted: [from, to] };
}
