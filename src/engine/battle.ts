import {
  ELEMENT_INFO,
  ENEMIES,
  FORM_DEFS,
  MARKS,
  MARK_CAP,
  TUNING,
  type ComboDef,
  type Element,
  type EnemyDef,
  type EnemyId,
  type SpellCard,
} from '../data/rules';
import {
  addMark,
  applyElement,
  consumeOnHit,
  damageTakenMult,
  dotFromMarks,
  enemyDamageMult,
  hasMark,
  missChance,
  shiftMarks,
  tickMarks,
  type ActiveMark,
} from './marks';
import { nextRandom } from './rng';
import { decayMultiplier, nextStreak, pivotMultiplier } from './streak';

export interface Dot {
  element: Element;
  perTurn: number;
  turnsLeft: number;
}

export interface Familiar {
  element: Element;
  power: number;
  turnsLeft: number;
}

export type LogKind = 'player' | 'enemy' | 'combo' | 'system';
export interface LogEntry {
  text: string;
  kind: LogKind;
}

export interface BattleState {
  status: 'player' | 'won' | 'lost';
  deck: (SpellCard | null)[];
  player: {
    hp: number;
    maxHp: number;
    mana: number;
    maxMana: number;
    shield: number;
    smash: number;
    cooldowns: number[];
    lastElement: Element | null;
    streak: number;
    familiars: Familiar[];
  };
  enemy: {
    id: EnemyId;
    hp: number;
    maxHp: number;
    marks: ActiveMark[];
    dots: Dot[];
    /** Enemy turns taken so far. */
    turn: number;
  };
  log: LogEntry[];
  rng: number;
}

export type Action = { type: 'cast'; slot: number } | { type: 'smash' } | { type: 'focus' };

export function enemyDef(s: BattleState): EnemyDef {
  return ENEMIES[s.enemy.id];
}

export function spellName(card: SpellCard): string {
  return `${ELEMENT_INFO[card.element].name} ${FORM_DEFS[card.form].name}`;
}

export function createBattle(deck: (SpellCard | null)[], enemyId: EnemyId, seed = Date.now()): BattleState {
  const def = ENEMIES[enemyId];
  return {
    status: 'player',
    deck: deck.map((c) => (c ? { ...c } : null)),
    player: {
      hp: TUNING.player.maxHp,
      maxHp: TUNING.player.maxHp,
      mana: TUNING.player.startMana,
      maxMana: TUNING.player.maxMana,
      shield: 0,
      smash: 0,
      cooldowns: deck.map(() => 0),
      lastElement: null,
      streak: 0,
      familiars: [],
    },
    enemy: { id: enemyId, hp: def.maxHp, maxHp: def.maxHp, marks: [], dots: [], turn: 0 },
    log: [{ text: `${def.name} appears! ${def.description}`, kind: 'system' }],
    rng: seed | 0,
  };
}

export function canCast(s: BattleState, slot: number): { ok: boolean; reason?: string } {
  if (s.status !== 'player') return { ok: false, reason: 'Battle over' };
  const card = s.deck[slot];
  if (!card) return { ok: false, reason: 'Empty slot' };
  const cd = s.player.cooldowns[slot];
  if (cd > 0) return { ok: false, reason: `Cooldown ${cd}` };
  if (s.player.mana < FORM_DEFS[card.form].mana) return { ok: false, reason: 'Not enough mana' };
  return { ok: true };
}

export function canSmash(s: BattleState): boolean {
  return s.status === 'player' && s.player.smash >= TUNING.smash.max;
}

/** What the next enemy action will be (shown as a telegraph). */
export function enemyIntent(s: BattleState): 'attack' | 'heavy' {
  return (s.enemy.turn + 1) % enemyDef(s).heavyEvery === 0 ? 'heavy' : 'attack';
}

// ---------------------------------------------------------------------------
// Internal helpers. They mutate the (already cloned) state.
// ---------------------------------------------------------------------------

function log(s: BattleState, text: string, kind: LogKind): void {
  s.log.push({ text, kind });
}

function rand(s: BattleState): number {
  const [v, next] = nextRandom(s.rng);
  s.rng = next;
  return v;
}

function fillSmash(s: BattleState, amount: number): void {
  s.player.smash = Math.min(TUNING.smash.max, s.player.smash + amount);
}

function damageEnemy(s: BattleState, amount: number, fill = true): void {
  const dmg = Math.max(0, Math.round(amount));
  s.enemy.hp = Math.max(0, s.enemy.hp - dmg);
  if (fill) fillSmash(s, dmg * TUNING.smash.perDamageDealt);
}

/** Element touches the enemy: mark or combo. Returns combo bonus damage dealt. */
function contact(s: BattleState, element: Element, info: CastInfo): number {
  const res = applyElement(s.enemy.marks, element, MARK_CAP);
  s.enemy.marks = res.marks;
  if (!res.combo) return 0;
  const bonus = res.combo.bonusDamage;
  damageEnemy(s, bonus);
  fillSmash(s, TUNING.smash.perCombo);
  info.combos.push(res.combo);
  const result = res.combo.result ? ` → ${MARKS[res.combo.result].name}` : '';
  log(s, `${res.combo.name}! +${bonus} damage${result}`, 'combo');
  return bonus;
}

function resistMult(s: BattleState, element: Element): number {
  return (enemyDef(s).resist as Partial<Record<Element, number>>)[element] ?? 1;
}

/** A direct hit. Returns total damage including combo bonus. */
function hit(s: BattleState, element: Element, power: number, extraMult: number, label: string, info: CastInfo): number {
  const mult = resistMult(s, element) * damageTakenMult(s.enemy.marks) * extraMult;
  const dmg = Math.round(power * mult);
  s.enemy.marks = consumeOnHit(s.enemy.marks);
  damageEnemy(s, dmg);
  log(s, `${label} hits for ${dmg}.`, 'player');
  return dmg + contact(s, element, info);
}

export interface CastInfo {
  damage: number;
  combos: ComboDef[];
  pivot: boolean;
  decay: number;
  resist: number;
}

/** Resolve a spell cast (no familiars, no enemy turn). */
function resolveCast(s: BattleState, slot: number): CastInfo {
  const card = s.deck[slot]!;
  const form = FORM_DEFS[card.form];
  const name = spellName(card);
  const hpBefore = s.enemy.hp;

  s.player.mana -= form.mana;
  // +1 because cooldowns tick down at the end of this same round.
  s.player.cooldowns[slot] = form.cooldown + 1;

  const st = nextStreak({ lastElement: s.player.lastElement, streak: s.player.streak }, card.element);
  s.player.lastElement = st.lastElement;
  s.player.streak = st.streak;
  const decay = decayMultiplier(st.streak);
  const mult = decay * pivotMultiplier(st.pivot);
  const info: CastInfo = { damage: 0, combos: [], pivot: st.pivot, decay, resist: resistMult(s, card.element) };

  log(s, `You cast ${name}.`, 'player');
  if (st.pivot) {
    fillSmash(s, TUNING.smash.perPivot);
    log(s, `Pivot! +${Math.round(TUNING.pivot.bonus * 100)}% for switching it up.`, 'combo');
  }

  if (form.power) hit(s, card.element, form.power, mult, name, info);

  if (form.dot) {
    contact(s, card.element, info);
    const perTurn = Math.max(1, Math.round(form.dot.perTurn * mult * info.resist));
    s.enemy.dots.push({ element: card.element, perTurn, turnsLeft: form.dot.turns });
    log(s, `${name} will deal ${perTurn} per turn for ${form.dot.turns} turns.`, 'player');
  }

  if (form.summon) {
    s.player.familiars.push({ element: card.element, power: Math.round(form.summon.power * mult), turnsLeft: form.summon.turns });
    log(s, `A ${ELEMENT_INFO[card.element].name.toLowerCase()} familiar joins you.`, 'player');
  }

  if (form.shield) {
    const shield = Math.round(form.shield * mult);
    s.player.shield += shield;
    log(s, `You gain ${shield} shield.`, 'player');
    contact(s, card.element, info);
  }

  if (form.formMark) s.enemy.marks = addMark(s.enemy.marks, form.formMark, MARK_CAP);

  info.damage = hpBefore - s.enemy.hp;
  return info;
}

function familiarsAct(s: BattleState): void {
  const info: CastInfo = { damage: 0, combos: [], pivot: false, decay: 1, resist: 1 };
  for (const f of s.player.familiars) {
    if (s.enemy.hp <= 0) break;
    hit(s, f.element, f.power, 1, `Your ${ELEMENT_INFO[f.element].name.toLowerCase()} familiar`, info);
    f.turnsLeft -= 1;
  }
  s.player.familiars = s.player.familiars.filter((f) => f.turnsLeft > 0);
}

function checkWin(s: BattleState): boolean {
  if (s.enemy.hp <= 0) {
    s.status = 'won';
    log(s, `${enemyDef(s).name} is defeated!`, 'system');
    return true;
  }
  return false;
}

function enemyTurn(s: BattleState): void {
  const def = enemyDef(s);
  s.enemy.turn += 1;
  const turn = s.enemy.turn;

  // Damage over time.
  let dot = dotFromMarks(s.enemy.marks);
  for (const d of s.enemy.dots) {
    dot += d.perTurn;
    d.turnsLeft -= 1;
  }
  s.enemy.dots = s.enemy.dots.filter((d) => d.turnsLeft > 0);
  if (dot > 0) {
    damageEnemy(s, dot);
    log(s, `Lingering magic deals ${dot}.`, 'player');
    if (checkWin(s)) return;
  }

  // Action.
  if (hasMark(s.enemy.marks, 'stunned')) {
    log(s, `${def.name} is stunned and can't act.`, 'enemy');
  } else {
    const heavy = turn % def.heavyEvery === 0;
    const raw = def.attack * (heavy ? TUNING.enemy.heavyMult : 1) * enemyDamageMult(s.enemy.marks);
    const miss = missChance(s.enemy.marks);
    if (miss > 0 && rand(s) < miss) {
      log(s, `${def.name} ${heavy ? 'unleashes a heavy attack' : 'attacks'} but misses through the steam!`, 'enemy');
    } else {
      let dmg = Math.round(raw);
      const absorbed = Math.min(s.player.shield, dmg);
      s.player.shield -= absorbed;
      dmg -= absorbed;
      s.player.hp = Math.max(0, s.player.hp - dmg);
      fillSmash(s, dmg * TUNING.smash.perDamageTaken);
      const shieldText = absorbed > 0 ? ` (${absorbed} absorbed)` : '';
      log(s, `${def.name} ${heavy ? 'unleashes a HEAVY attack' : 'attacks'} for ${dmg}${shieldText}.`, 'enemy');
    }
  }

  // Wrenches.
  if (def.shiftEvery && def.shiftTable && turn % def.shiftEvery === 0) {
    const res = shiftMarks(s.enemy.marks, def.shiftTable);
    if (res.shifted) {
      s.enemy.marks = res.marks;
      log(s, `${def.name} twists ${MARKS[res.shifted[0]].name} into ${MARKS[res.shifted[1]].name}!`, 'enemy');
    }
  }
  if (def.cleanseEvery && turn % def.cleanseEvery === 0 && s.enemy.marks.length > 0) {
    const gone = s.enemy.marks[0];
    s.enemy.marks = s.enemy.marks.slice(1);
    log(s, `${def.name} shrugs off ${MARKS[gone.id].name}.`, 'enemy');
  }

  s.enemy.marks = tickMarks(s.enemy.marks);

  if (s.player.hp <= 0) {
    s.status = 'lost';
    log(s, 'You are knocked out. No harm done: respawn and try again.', 'system');
  }
}

function endRound(s: BattleState): void {
  if (s.status !== 'player') return;
  enemyTurn(s);
  if (s.status !== 'player') return;
  s.player.cooldowns = s.player.cooldowns.map((c) => Math.max(0, c - 1));
  s.player.mana = Math.min(s.player.maxMana, s.player.mana + TUNING.player.manaRegen);
}

function clone(s: BattleState): BattleState {
  return structuredClone(s);
}

/** Apply a player action and run the rest of the round. Returns a new state. */
export function act(state: BattleState, action: Action): BattleState {
  const s = clone(state);
  if (s.status !== 'player') return s;

  if (action.type === 'cast') {
    if (!canCast(s, action.slot).ok) return state;
    resolveCast(s, action.slot);
  } else if (action.type === 'smash') {
    if (!canSmash(s)) return state;
    const marks = s.enemy.marks.length;
    const dmg = TUNING.smash.baseDamage + TUNING.smash.perMark * marks;
    s.enemy.marks = [];
    s.player.smash = 0;
    damageEnemy(s, dmg, false);
    log(s, `BIG SMASH! ${marks} mark${marks === 1 ? '' : 's'} detonate for ${dmg}!`, 'combo');
  } else {
    s.player.mana = Math.min(s.player.maxMana, s.player.mana + TUNING.player.focusMana);
    fillSmash(s, TUNING.smash.perFocus);
    log(s, `You focus and recover ${TUNING.player.focusMana} mana.`, 'player');
  }

  if (checkWin(s)) return s;
  familiarsAct(s);
  if (checkWin(s)) return s;
  endRound(s);
  return s;
}

/** Predict what casting a slot would do right now (for UI hints). */
export function previewCast(state: BattleState, slot: number): CastInfo | null {
  if (!canCast(state, slot).ok) return null;
  const s = clone(state);
  s.log = [];
  return resolveCast(s, slot);
}
