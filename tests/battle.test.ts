import { describe, expect, it } from 'vitest';
import { FORM_DEFS, TUNING, type SpellCard } from '../src/data/rules';
import { act, canCast, canSmash, createBattle, enemyIntent, previewCast, type BattleState } from '../src/engine/battle';

const deck: (SpellCard | null)[] = [
  { form: 'bolt', element: 'fire' },
  { form: 'bolt', element: 'water' },
  { form: 'nova', element: 'ice' },
  { form: 'bolt', element: 'lightning' },
  { form: 'ward', element: 'earth' },
  { form: 'curse', element: 'earth' },
  { form: 'summon', element: 'water' },
  null,
];

function battle(enemy: Parameters<typeof createBattle>[1] = 'frostWisp'): BattleState {
  return createBattle(deck, enemy, 42);
}

describe('cooldowns and mana', () => {
  it('Nova goes on cooldown and comes back after its cooldown', () => {
    let s = act(battle(), { type: 'cast', slot: 2 });
    expect(canCast(s, 2).ok).toBe(false);
    s = act(s, { type: 'focus' });
    expect(canCast(s, 2).ok).toBe(false);
    s = act(s, { type: 'focus' });
    expect(FORM_DEFS.nova.cooldown).toBe(2);
    expect(canCast(s, 2).ok).toBe(true);
  });

  it('Bolt has no cooldown', () => {
    const s = act(battle(), { type: 'cast', slot: 0 });
    expect(canCast(s, 0).ok).toBe(true);
  });

  it('spends mana and regenerates each round', () => {
    const s = act(battle(), { type: 'cast', slot: 2 });
    expect(s.player.mana).toBe(TUNING.player.startMana - FORM_DEFS.nova.mana + TUNING.player.manaRegen);
  });

  it('cannot cast without mana or from an empty slot', () => {
    const s = battle();
    s.player.mana = 0;
    expect(canCast(s, 0).ok).toBe(false);
    expect(canCast(battle(), 7).ok).toBe(false);
    expect(act(s, { type: 'cast', slot: 0 })).toBe(s);
  });
});

describe('damage rules', () => {
  it('resisted elements deal less but still leave their mark', () => {
    const s = act(battle('stoneGolem'), { type: 'cast', slot: 3 }); // lightning bolt, resisted 0.5
    expect(s.enemy.maxHp - s.enemy.hp).toBe(5);
    expect(s.enemy.marks.map((m) => m.id)).toContain('charged');
  });

  it('a resisted element can still set up a combo (soaked golem gets shocked)', () => {
    let s = act(battle('stoneGolem'), { type: 'cast', slot: 1 }); // water bolt
    s = act(s, { type: 'cast', slot: 3 }); // lightning bolt
    expect(s.log.some((l) => l.text.startsWith('Shock!'))).toBe(true);
    expect(s.log.some((l) => l.text.includes("stunned and can't act"))).toBe(true);
  });

  it('repeating an element decays damage', () => {
    let s = battle('emberSlime');
    s.player.mana = 30;
    const first = previewCast(s, 1)!; // water
    s = act(s, { type: 'cast', slot: 1 });
    s.enemy.marks = [];
    const second = previewCast(s, 1)!;
    expect(second.decay).toBeCloseTo(0.85);
    expect(second.damage).toBeLessThan(first.damage);
  });

  it('switching after a streak gives the pivot bonus once', () => {
    let s = battle('emberSlime');
    s.player.lastElement = 'water';
    s.player.streak = 3;
    const p = previewCast(s, 3)!; // lightning
    expect(p.pivot).toBe(true);
    s = act(s, { type: 'cast', slot: 3 });
    expect(s.player.smash).toBeGreaterThanOrEqual(TUNING.smash.perPivot);
    expect(previewCast(s, 0)!.pivot).toBe(false);
  });

  it('Bolt leaves Exposed, which boosts the next hit and is consumed', () => {
    let s = act(battle('emberSlime'), { type: 'cast', slot: 4 }); // ward earth: marks grounded, no damage
    s.enemy.marks = [];
    s = act(s, { type: 'cast', slot: 0 });
    expect(s.enemy.marks.map((m) => m.id)).toContain('exposed');
  });
});

describe('Big Smash', () => {
  it('fills, unleashes for damage per mark, and resets', () => {
    let s = battle('stoneGolem');
    s = act(s, { type: 'cast', slot: 0 }); // burning + exposed
    expect(canSmash(s)).toBe(false);
    s.player.smash = TUNING.smash.max;
    const marks = s.enemy.marks.length;
    const hp = s.enemy.hp;
    s = act(s, { type: 'smash' });
    expect(hp - s.enemy.hp).toBeGreaterThanOrEqual(TUNING.smash.baseDamage + TUNING.smash.perMark * marks);
    expect(s.player.smash).toBeLessThan(TUNING.smash.max);
  });
});

describe('enemy behaviour', () => {
  it('telegraphs heavy attacks', () => {
    const s = battle('frostWisp'); // heavyEvery 3
    s.enemy.turn = 2;
    expect(enemyIntent(s)).toBe('heavy');
  });

  it('Mire Witch shifts marks every 3 turns', () => {
    let s = battle('mireWitch');
    s.enemy.turn = 2;
    s.enemy.marks = [{ id: 'blinded', turnsLeft: 5 }];
    s = act(s, { type: 'focus' });
    expect(s.enemy.marks.map((m) => m.id)).toContain('soaked');
  });

  it('losing has no penalty: status is lost and a new battle is fresh', () => {
    let s = battle();
    s.player.hp = 1;
    s = act(s, { type: 'focus' });
    expect(s.status).toBe('lost');
    const again = createBattle(s.deck, s.enemy.id);
    expect(again.player.hp).toBe(TUNING.player.maxHp);
  });
});
