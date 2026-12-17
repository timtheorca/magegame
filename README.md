# Magegame

A small turn-based mage RPG, built for fun. This is the first playable slice: a 1v1 battle against a short ladder of enemies.

## Run it

```bash
npm install
npm run dev      # open the printed localhost URL
npm test         # rules unit tests
npm run build    # type-check + production build into dist/
```

Requires Node 20+.

## How to play

- Your deck has 10 slots. Each spell is a **form** (Bolt, Nova, Curse, Summon, Ward) plus one **element rune** (fire, ice, lightning, earth, water). Edit it with **Edit deck**.
- Click a spell or press `1`-`9`/`0`. `F` = Focus (regain mana), `S` = Big Smash, `Enter` after a fight.
- Spells cost mana and most have cooldowns.
- **Marks:** elements leave marks on the enemy (max 3 shown, oldest drops). A different element hitting a marked enemy can react:
  Steam (fire+water → Blinded), Shock (water+lightning → Stunned), Freeze (ice+water → Brittle), Mud (earth+water → Mired), Magma (earth+fire → Scorched), Superconduct (ice+lightning → Conductive), Thermal Shock and Earthing (burst damage).
  Bolt leaves **Exposed**, Curse leaves **Weakened**.
- **Resistances:** a resisted element deals less damage but still leaves its mark, so it can still set up a combo.
- **Decay:** casting the same element again and again loses power (−15% per repeat, floor 40%).
- **Pivot:** switching element after a streak of 3+ gives a one-time +30% and Big Smash charge.
- **Big Smash:** the meter fills from damage dealt, damage taken, combos and pivots. When full, unleash it: big damage plus extra per mark, consuming all marks.
- Enemies telegraph heavy attacks. The Mire Witch twists your marks into others; the Stone Golem sheds marks.
- Losing costs nothing. Respawn and try again.

## Code layout

- `src/data/rules.ts`: every combat table and tuning number (marks, combos, forms, enemies, decay, pivot, smash). Tune here.
- `src/engine/`: pure game logic, no DOM. `battle.ts` (turn flow), `marks.ts`, `streak.ts` (decay and pivot), `rng.ts` (seeded, so battles are replayable).
- `src/ui/`: plain DOM rendering.
- `tests/`: Vitest unit tests for the rules.

The engine has no browser dependencies, so a desktop wrapper (Tauri or Electron) can be added later without changes.
