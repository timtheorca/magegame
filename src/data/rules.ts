/**
 * All combat rules live here as plain data so they are easy to tune.
 * The engine (src/engine) reads these tables; nothing here has logic.
 */

export const ELEMENTS = ['fire', 'ice', 'lightning', 'earth', 'water'] as const;
export type Element = (typeof ELEMENTS)[number];

export const FORMS = ['bolt', 'nova', 'curse', 'summon', 'ward'] as const;
export type FormId = (typeof FORMS)[number];

export const ELEMENT_INFO: Record<Element, { name: string; icon: string }> = {
  fire: { name: 'Fire', icon: '🔥' },
  ice: { name: 'Ice', icon: '❄️' },
  lightning: { name: 'Lightning', icon: '⚡' },
  earth: { name: 'Earth', icon: '🪨' },
  water: { name: 'Water', icon: '💧' },
};

// ---------------------------------------------------------------------------
// Marks: states left on the enemy that later spells read.
// `duration` = how many enemy turns the mark lasts through.
// ---------------------------------------------------------------------------

export type MarkKind = 'element' | 'form' | 'state';

export interface MarkDef {
  name: string;
  icon: string;
  kind: MarkKind;
  duration: number;
  description: string;
  /** Element marks: which element left it (used for combos). */
  element?: Element;
  /** Enemy takes this multiplier on direct hits while marked. */
  damageTakenMult?: number;
  /** Removed after the next direct hit. */
  consumeOnHit?: boolean;
  /** Multiplier on the enemy's own attacks. */
  enemyDamageMult?: number;
  /** Chance (0-1) that the enemy's attack misses. */
  missChance?: number;
  /** Enemy loses its next action. */
  skipTurn?: boolean;
  /** Damage dealt to the enemy at the start of each of its turns. */
  dotPerTurn?: number;
}

export const MARKS = {
  // Element marks (one per element)
  burning: { name: 'Burning', icon: '🔥', kind: 'element', element: 'fire', duration: 3, description: 'Fire residue. Reacts with water, ice or earth.' },
  chilled: { name: 'Chilled', icon: '❄️', kind: 'element', element: 'ice', duration: 3, description: 'Ice residue. Reacts with fire, water or lightning.' },
  charged: { name: 'Charged', icon: '⚡', kind: 'element', element: 'lightning', duration: 3, description: 'Static charge. Reacts with water, ice or earth.' },
  grounded: { name: 'Grounded', icon: '🪨', kind: 'element', element: 'earth', duration: 3, description: 'Dust and stone. Reacts with fire, water or lightning.' },
  soaked: { name: 'Soaked', icon: '💧', kind: 'element', element: 'water', duration: 3, description: 'Drenched. Reacts with fire, lightning, ice or earth.' },

  // Form marks
  exposed: { name: 'Exposed', icon: '🎯', kind: 'form', duration: 2, damageTakenMult: 1.2, consumeOnHit: true, description: 'Next direct hit deals +20%. (Left by Bolt.)' },
  weakened: { name: 'Weakened', icon: '🥀', kind: 'form', duration: 3, enemyDamageMult: 0.75, description: 'Enemy deals 25% less damage. (Left by Curse.)' },

  // Combo states
  blinded: { name: 'Blinded', icon: '🌫️', kind: 'state', duration: 2, missChance: 0.5, description: 'Steam! Enemy attacks miss half the time.' },
  stunned: { name: 'Stunned', icon: '💫', kind: 'state', duration: 1, skipTurn: true, description: 'Shocked! Enemy loses its next action.' },
  brittle: { name: 'Brittle', icon: '🧊', kind: 'state', duration: 2, damageTakenMult: 1.3, description: 'Frozen solid. Direct hits deal +30%.' },
  mired: { name: 'Mired', icon: '🟫', kind: 'state', duration: 2, enemyDamageMult: 0.7, description: 'Stuck in mud. Enemy deals 30% less damage.' },
  scorched: { name: 'Scorched', icon: '🌋', kind: 'state', duration: 3, dotPerTurn: 5, description: 'Magma burns for 5 damage each enemy turn.' },
  conductive: { name: 'Conductive', icon: '🔗', kind: 'state', duration: 2, damageTakenMult: 1.25, description: 'Superconducting. Direct hits deal +25%.' },
} as const satisfies Record<string, MarkDef>;

export type MarkId = keyof typeof MARKS;

export const ELEMENT_MARK: Record<Element, MarkId> = {
  fire: 'burning',
  ice: 'chilled',
  lightning: 'charged',
  earth: 'grounded',
  water: 'soaked',
};

/** At most this many marks on the enemy; the oldest drops off. */
export const MARK_CAP = 3;

// ---------------------------------------------------------------------------
// Combos: an element hitting an enemy that carries another element's mark.
// The old mark is consumed, the new one is not applied, and the result
// state (if any) is applied instead, plus flat bonus damage.
// ---------------------------------------------------------------------------

export interface ComboDef {
  elements: readonly [Element, Element];
  name: string;
  result?: MarkId;
  bonusDamage: number;
}

export const COMBOS: readonly ComboDef[] = [
  { elements: ['fire', 'water'], name: 'Steam', result: 'blinded', bonusDamage: 6 },
  { elements: ['water', 'lightning'], name: 'Shock', result: 'stunned', bonusDamage: 8 },
  { elements: ['ice', 'water'], name: 'Freeze', result: 'brittle', bonusDamage: 4 },
  { elements: ['fire', 'ice'], name: 'Thermal Shock', bonusDamage: 16 },
  { elements: ['earth', 'water'], name: 'Mud', result: 'mired', bonusDamage: 4 },
  { elements: ['earth', 'fire'], name: 'Magma', result: 'scorched', bonusDamage: 6 },
  { elements: ['ice', 'lightning'], name: 'Superconduct', result: 'conductive', bonusDamage: 6 },
  { elements: ['earth', 'lightning'], name: 'Earthing', bonusDamage: 10 },
];

// ---------------------------------------------------------------------------
// Spell forms (unlocked by the playstyle tree in the full game).
// A spell = one form + one element rune.
// ---------------------------------------------------------------------------

export interface FormDef {
  name: string;
  icon: string;
  mana: number;
  /** Turns the spell is unavailable after casting (0 = every turn). */
  cooldown: number;
  description: string;
  /** Direct hit power. */
  power?: number;
  /** Mark left on the enemy by this form (independent of element). */
  formMark?: MarkId;
  /** Damage over time: per enemy turn, for N enemy turns. */
  dot?: { perTurn: number; turns: number };
  /** Familiar that hits after each of your turns. */
  summon?: { power: number; turns: number };
  /** Shield that absorbs incoming damage. */
  shield?: number;
}

export const FORM_DEFS: Record<FormId, FormDef> = {
  bolt: { name: 'Bolt', icon: '➶', mana: 3, cooldown: 0, power: 10, formMark: 'exposed', description: 'Quick hit. Leaves Exposed.' },
  nova: { name: 'Nova', icon: '✺', mana: 8, cooldown: 2, power: 22, description: 'Heavy blast.' },
  curse: { name: 'Curse', icon: '☠', mana: 5, cooldown: 3, dot: { perTurn: 5, turns: 3 }, formMark: 'weakened', description: 'Damage over time. Leaves Weakened.' },
  summon: { name: 'Summon', icon: '👻', mana: 9, cooldown: 5, summon: { power: 6, turns: 3 }, description: 'A familiar hits after each of your turns, marking the enemy.' },
  ward: { name: 'Ward', icon: '🛡', mana: 4, cooldown: 3, shield: 15, description: 'Shield yourself and mark the enemy.' },
};

// ---------------------------------------------------------------------------
// Tuning knobs.
// ---------------------------------------------------------------------------

export const TUNING = {
  player: { maxHp: 100, maxMana: 30, startMana: 20, manaRegen: 5, focusMana: 8 },
  deckSize: 10,
  /** Casting the same element repeatedly loses power. */
  decay: { perRepeat: 0.15, floor: 0.4 },
  /** Switching element after a streak gives a one-time bonus. */
  pivot: { minStreak: 3, bonus: 0.3 },
  smash: {
    max: 100,
    perDamageDealt: 0.5,
    perDamageTaken: 0.4,
    perCombo: 15,
    perPivot: 10,
    perFocus: 5,
    baseDamage: 30,
    perMark: 12,
  },
  enemy: { heavyMult: 1.8 },
};

// ---------------------------------------------------------------------------
// Enemies.
// ---------------------------------------------------------------------------

export interface EnemyDef {
  name: string;
  icon: string;
  maxHp: number;
  attack: number;
  /** Every Nth enemy turn is a heavy attack (telegraphed). */
  heavyEvery: number;
  /** Damage multiplier per element (missing = 1). <1 resists, >1 weak. */
  resist: Partial<Record<Element, number>>;
  /** Every Nth turn, shift one mark into another (a wrench). */
  shiftEvery?: number;
  shiftTable?: Partial<Record<MarkId, MarkId>>;
  /** Every Nth turn, shrug off the oldest mark. */
  cleanseEvery?: number;
  description: string;
}

export const ENEMIES = {
  emberSlime: {
    name: 'Ember Slime', icon: '🟠', maxHp: 70, attack: 7, heavyEvery: 4,
    resist: { fire: 0.5, water: 1.5 },
    description: 'A warm blob. Hates water.',
  },
  frostWisp: {
    name: 'Frost Wisp', icon: '👻', maxHp: 85, attack: 8, heavyEvery: 3,
    resist: { ice: 0.5, fire: 1.5, lightning: 1.25 },
    description: 'Cold and flighty. Melts under fire.',
  },
  stoneGolem: {
    name: 'Stone Golem', icon: '🗿', maxHp: 130, attack: 10, heavyEvery: 3,
    resist: { earth: 0.25, lightning: 0.5, water: 1.5, ice: 1.25 },
    cleanseEvery: 4,
    description: 'Shrugs off lightning, but a soaked golem still gets shocked. Sheds a mark every 4 turns.',
  },
  mireWitch: {
    name: 'Mire Witch', icon: '🧙', maxHp: 120, attack: 9, heavyEvery: 4,
    resist: { water: 0.5, earth: 0.75 },
    shiftEvery: 3,
    shiftTable: { blinded: 'soaked', brittle: 'chilled', weakened: 'soaked', mired: 'grounded', conductive: 'charged', scorched: 'burning' },
    description: 'Twists your marks into something else every 3 turns.',
  },
} as const satisfies Record<string, EnemyDef>;

export type EnemyId = keyof typeof ENEMIES;
export const ENEMY_ORDER: EnemyId[] = ['emberSlime', 'frostWisp', 'stoneGolem', 'mireWitch'];

export interface SpellCard {
  form: FormId;
  element: Element;
}

export const STARTER_DECK: (SpellCard | null)[] = [
  { form: 'bolt', element: 'fire' },
  { form: 'bolt', element: 'water' },
  { form: 'bolt', element: 'lightning' },
  { form: 'nova', element: 'ice' },
  { form: 'nova', element: 'fire' },
  { form: 'curse', element: 'earth' },
  { form: 'summon', element: 'water' },
  { form: 'ward', element: 'ice' },
  null,
  null,
];
