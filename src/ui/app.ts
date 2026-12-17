import {
  ELEMENTS,
  ELEMENT_INFO,
  ENEMIES,
  ENEMY_ORDER,
  FORMS,
  FORM_DEFS,
  MARKS,
  STARTER_DECK,
  TUNING,
  type EnemyId,
  type SpellCard,
} from '../data/rules';
import {
  act,
  canCast,
  canSmash,
  createBattle,
  enemyDef,
  enemyIntent,
  previewCast,
  spellName,
  type Action,
  type BattleState,
} from '../engine/battle';

const SAVE_KEY = 'magegame.save.v1';

interface Save {
  deck: (SpellCard | null)[];
  enemyIndex: number;
  wins: number;
}

function loadSave(): Save {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Save;
      if (Array.isArray(s.deck) && s.deck.length === TUNING.deckSize) return s;
    }
  } catch {
    /* fall through to a fresh save */
  }
  return { deck: STARTER_DECK.map((c) => (c ? { ...c } : null)), enemyIndex: 0, wins: 0 };
}

function persist(save: Save): void {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function bar(value: number, max: number, cls: string, label: string): string {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `<div class="bar ${cls}"><div class="fill" style="width:${pct}%"></div><span>${label}</span></div>`;
}

export function mountApp(root: HTMLElement): void {
  const save = loadSave();
  let screen: 'battle' | 'deck' = 'battle';
  let state = newBattle();

  function currentEnemy(): EnemyId {
    return ENEMY_ORDER[save.enemyIndex % ENEMY_ORDER.length];
  }

  function newBattle(): BattleState {
    return createBattle(save.deck, currentEnemy());
  }

  function doAction(a: Action): void {
    state = act(state, a);
    if (state.status === 'won') {
      save.wins += 1;
      persist(save);
    }
    render();
  }

  function renderBattle(): string {
    const def = enemyDef(state);
    const p = state.player;
    const e = state.enemy;
    const intent = enemyIntent(state);

    const marks = e.marks
      .map((m) => {
        const d = MARKS[m.id];
        return `<span class="mark mark-${d.kind}" title="${esc(`${d.name}: ${d.description} (${m.turnsLeft} turn${m.turnsLeft === 1 ? '' : 's'})`)}">${d.icon}<small>${esc(d.name)} ${m.turnsLeft}</small></span>`;
      })
      .join('');

    const resist = ELEMENTS.filter((el) => (def.resist as Record<string, number>)[el] !== undefined)
      .map((el) => {
        const v = (def.resist as Record<string, number>)[el];
        return `<span class="${v < 1 ? 'resist' : 'weak'}">${ELEMENT_INFO[el].icon} ×${v}</span>`;
      })
      .join(' ');

    const dots = e.dots.map((d) => `${ELEMENT_INFO[d.element].icon}${d.perTurn}/t (${d.turnsLeft})`).join(' ');
    const familiars = p.familiars.map((f) => `${ELEMENT_INFO[f.element].icon}👻 ${f.power} (${f.turnsLeft})`).join(' ');

    const slots = state.deck
      .map((card, i) => {
        if (!card) return `<button class="spell empty" disabled>empty</button>`;
        const form = FORM_DEFS[card.form];
        const ok = canCast(state, i);
        const pv = previewCast(state, i);
        const tags: string[] = [];
        if (pv) {
          if (pv.damage > 0) tags.push(`~${pv.damage} dmg`);
          if (pv.resist < 1) tags.push('resisted');
          if (pv.resist > 1) tags.push('weak!');
          if (pv.decay < 1) tags.push(`decay ×${pv.decay.toFixed(2)}`);
          if (pv.pivot) tags.push('PIVOT');
          for (const c of pv.combos) tags.push(c.name);
        } else if (ok.reason) {
          tags.push(ok.reason);
        }
        return `<button class="spell el-${card.element}" data-slot="${i}" ${ok.ok ? '' : 'disabled'} title="${esc(form.description)}">
          <b>${ELEMENT_INFO[card.element].icon} ${form.icon} ${esc(spellName(card))}</b>
          <span class="cost">${form.mana} mana · cd ${form.cooldown}</span>
          <span class="tags">${tags.map((t) => `<i>${esc(t)}</i>`).join('')}</span>
        </button>`;
      })
      .join('');

    const log = state.log
      .slice(-14)
      .map((l) => `<li class="log-${l.kind}">${esc(l.text)}</li>`)
      .join('');

    let overlay = '';
    if (state.status === 'won') {
      overlay = `<div class="overlay"><h2>Victory!</h2><p>${esc(def.name)} defeated. Wins: ${save.wins}</p>
        <button data-cmd="next">Next enemy</button> <button data-cmd="retry">Fight again</button></div>`;
    } else if (state.status === 'lost') {
      overlay = `<div class="overlay"><h2>Knocked out</h2><p>No penalty. Dust yourself off.</p>
        <button data-cmd="retry">Respawn</button></div>`;
    }

    return `
      <header>
        <h1>Magegame</h1>
        <nav><button data-cmd="deck">Edit deck</button> <span class="muted">Wins: ${save.wins}</span></nav>
      </header>
      <section class="enemy">
        <div class="portrait">${def.icon}</div>
        <div class="info">
          <h2>${esc(def.name)}</h2>
          ${bar(e.hp, e.maxHp, 'hp', `${e.hp} / ${e.maxHp}`)}
          <div class="marks">${marks || '<span class="muted">no marks</span>'}</div>
          <div class="row"><span>Resist: ${resist || 'none'}</span>${dots ? `<span>DoT: ${dots}</span>` : ''}</div>
          <div class="intent ${intent}">Next: ${intent === 'heavy' ? `⚠ HEAVY attack (${Math.round(def.attack * TUNING.enemy.heavyMult)})` : `attack (${def.attack})`}</div>
        </div>
      </section>
      <ul class="log">${log}</ul>
      <section class="player">
        <div class="stats">
          ${bar(p.hp, p.maxHp, 'hp', `HP ${p.hp} / ${p.maxHp}${p.shield ? ` + 🛡${p.shield}` : ''}`)}
          ${bar(p.mana, p.maxMana, 'mana', `Mana ${p.mana} / ${p.maxMana}`)}
          ${bar(p.smash, TUNING.smash.max, 'smash', `Big Smash ${Math.floor(p.smash)}%`)}
          <div class="row muted">
            <span>Streak: ${p.lastElement ? `${ELEMENT_INFO[p.lastElement].icon} ×${p.streak}` : '-'}</span>
            ${familiars ? `<span>Familiars: ${familiars}</span>` : ''}
          </div>
        </div>
        <div class="deck">${slots}</div>
        <div class="actions">
          <button class="smash" data-cmd="smash" ${canSmash(state) ? '' : 'disabled'}>💥 BIG SMASH</button>
          <button data-cmd="focus" ${state.status === 'player' ? '' : 'disabled'}>🧘 Focus (+${TUNING.player.focusMana} mana)</button>
        </div>
      </section>
      ${overlay}`;
  }

  function renderDeck(): string {
    const rows = save.deck
      .map((card, i) => {
        const formOpts = ['<option value="">(empty)</option>', ...FORMS.map((f) => `<option value="${f}" ${card?.form === f ? 'selected' : ''}>${FORM_DEFS[f].icon} ${FORM_DEFS[f].name}</option>`)].join('');
        const elOpts = ELEMENTS.map((el) => `<option value="${el}" ${card?.element === el ? 'selected' : ''}>${ELEMENT_INFO[el].icon} ${ELEMENT_INFO[el].name}</option>`).join('');
        const desc = card ? FORM_DEFS[card.form].description : '';
        return `<div class="deck-row"><span>${i + 1}.</span>
          <select data-slot="${i}" data-field="form">${formOpts}</select>
          <select data-slot="${i}" data-field="element" ${card ? '' : 'disabled'}>${elOpts}</select>
          <span class="muted">${esc(desc)}</span></div>`;
      })
      .join('');

    const forms = FORMS.map((f) => {
      const d = FORM_DEFS[f];
      return `<li><b>${d.icon} ${d.name}</b>: ${esc(d.description)} ${d.mana} mana, cooldown ${d.cooldown}.</li>`;
    }).join('');

    const enemies = ENEMY_ORDER.map(
      (id, i) => `<option value="${i}" ${i === save.enemyIndex % ENEMY_ORDER.length ? 'selected' : ''}>${ENEMIES[id].icon} ${ENEMIES[id].name}</option>`,
    ).join('');

    return `
      <header><h1>Deck</h1><nav><button data-cmd="battle">Back to battle</button></nav></header>
      <p class="muted">${TUNING.deckSize} slots. Each spell is a form plus one element rune. Changes apply to your next battle.</p>
      <div class="deck-editor">${rows}</div>
      <p>Opponent: <select data-field="enemy">${enemies}</select>
        <button data-cmd="reset-deck">Reset to starter deck</button></p>
      <h3>Forms</h3><ul>${forms}</ul>`;
  }

  function render(): void {
    root.innerHTML = screen === 'battle' ? renderBattle() : renderDeck();
  }

  root.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest('button');
    if (!btn || btn.disabled) return;
    const slot = btn.dataset.slot;
    if (slot !== undefined) return doAction({ type: 'cast', slot: Number(slot) });
    switch (btn.dataset.cmd) {
      case 'smash':
        return doAction({ type: 'smash' });
      case 'focus':
        return doAction({ type: 'focus' });
      case 'next':
        save.enemyIndex = (save.enemyIndex + 1) % ENEMY_ORDER.length;
        persist(save);
        state = newBattle();
        return render();
      case 'retry':
        state = newBattle();
        return render();
      case 'deck':
        screen = 'deck';
        return render();
      case 'battle':
        screen = 'battle';
        return render();
      case 'reset-deck':
        save.deck = STARTER_DECK.map((c) => (c ? { ...c } : null));
        persist(save);
        return render();
    }
  });

  root.addEventListener('change', (ev) => {
    const sel = ev.target as HTMLSelectElement;
    if (sel.dataset.field === 'enemy') {
      save.enemyIndex = Number(sel.value);
      persist(save);
      state = newBattle();
      return render();
    }
    const i = Number(sel.dataset.slot);
    if (Number.isNaN(i)) return;
    if (sel.dataset.field === 'form') {
      save.deck[i] = sel.value ? { form: sel.value as SpellCard['form'], element: save.deck[i]?.element ?? 'fire' } : null;
    } else if (sel.dataset.field === 'element' && save.deck[i]) {
      save.deck[i] = { ...save.deck[i]!, element: sel.value as SpellCard['element'] };
    }
    persist(save);
    state = newBattle();
    render();
  });

  // Keyboard: 1-9 and 0 cast slots, S = smash, F = focus.
  window.addEventListener('keydown', (ev) => {
    if (screen !== 'battle') return;
    if (/^[0-9]$/.test(ev.key)) {
      const slot = ev.key === '0' ? 9 : Number(ev.key) - 1;
      if (canCast(state, slot).ok) doAction({ type: 'cast', slot });
    } else if (ev.key === 's' && canSmash(state)) doAction({ type: 'smash' });
    else if (ev.key === 'f' && state.status === 'player') doAction({ type: 'focus' });
    else if (ev.key === 'Enter' && state.status !== 'player') {
      if (state.status === 'won') save.enemyIndex = (save.enemyIndex + 1) % ENEMY_ORDER.length;
      persist(save);
      state = newBattle();
      render();
    }
  });

  render();
}
