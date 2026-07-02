// ============ menu screens: main, character select, how-to, settings,
// ============ pause, level-up draft, inventory, game over
import { el, formatNumber } from './utils.js';
import { CHARACTERS } from './characters.js';
import { ABILITY_DEFS } from './abilities.js';
import { ITEM_DEFS, SLOT_COUNT } from './inventory.js';

export class MenuManager {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('menu-root');
    this.current = null;
    this.selectedChar = CHARACTERS[0].id;
    this._invSelected = -1;
  }

  clear() {
    this.root.innerHTML = '';
    this.current = null;
    document.body.classList.remove('menu-open');
  }

  _screen(name, transparent = false) {
    this.clear();
    const s = el('div', 'screen' + (transparent ? ' transparent' : ''), this.root);
    this.current = name;
    document.body.classList.add('menu-open');
    return s;
  }

  _btn(parent, label, onClick, cls = '') {
    const b = el('button', 'menu-btn ' + cls, parent, label);
    b.addEventListener('click', () => {
      this.app.audio.init();
      this.app.audio.uiClick();
      onClick();
    });
    return b;
  }

  // ---------------- main menu ----------------
  showMain() {
    const s = this._screen('main');
    el('div', 'title-emblem', s, '💠');
    el('div', 'game-title', s, 'CORE DEFENDERS');
    el('div', 'game-subtitle', s, '3D SURVIVAL · TOWER DEFENSE · SHOOTER');

    this._btn(s, '▶ &nbsp;DEPLOY', () => this.showCharSelect(), 'primary');
    this._btn(s, 'HOW TO PLAY', () => this.showHowTo());
    this._btn(s, 'SETTINGS', () => this.showSettings('main'));

    const save = this.app.save;
    const stats = el('div', 'meta-stats', s);
    const stat = (value, label) => {
      const d = el('div', 'meta-stat', stats);
      el('div', 'ms-value', d, value);
      el('div', 'ms-label', d, label);
    };
    stat(String(save.bestWave || 0), 'BEST WAVE');
    stat(formatNumber(save.totalKills || 0), 'TOTAL KILLS');
    stat(String(save.gamesPlayed || 0), 'RUNS');
  }

  // ---------------- character select ----------------
  showCharSelect() {
    const s = this._screen('charselect');
    el('h2', 'screen-title', s, 'CHOOSE YOUR DEFENDER');
    const row = el('div', 'char-row', s);

    const cards = [];
    for (const c of CHARACTERS) {
      const card = el('div', 'char-card', row);
      el('div', 'char-portrait', card, c.portrait);
      el('div', 'char-name', card, c.name);
      const role = el('div', 'char-role', card, c.role);
      role.style.color = c.roleColor;
      el('div', 'char-desc', card, c.desc);

      const statsBox = el('div', 'char-stats', card);
      for (const [label, v] of Object.entries(c.statBars)) {
        const rowEl = el('div', 'cstat', statsBox);
        el('div', 'cs-label', rowEl, label);
        const track = el('div', 'cs-track', rowEl);
        const fill = el('div', 'cs-fill', track);
        fill.style.width = (v * 100) + '%';
        fill.style.background = c.roleColor;
      }

      const abRow = el('div', 'char-abilities', card);
      c.abilities.forEach((abId, i) => {
        const def = ABILITY_DEFS[abId];
        const abEl = el('div', 'char-ab', abRow, def.icon);
        abEl.title = `${def.name} — ${def.desc}`;
        el('div', 'ab-hint', abEl, i === 0 ? 'Q' : 'E');
      });

      card.addEventListener('click', () => {
        this.selectedChar = c.id;
        cards.forEach((cd) => cd.classList.remove('selected'));
        card.classList.add('selected');
        this.app.audio.uiClick();
      });
      if (c.id === this.selectedChar) card.classList.add('selected');
      cards.push(card);
    }

    this._btn(s, '⚔ &nbsp;START DEPLOYMENT', () => this.app.startGame(this.selectedChar), 'primary');
    this._btn(s, 'BACK', () => this.showMain());
  }

  // ---------------- how to play ----------------
  showHowTo() {
    const s = this._screen('howto');
    el('h2', 'screen-title', s, 'FIELD MANUAL');
    const grid = el('div', 'howto-grid', s);
    const rows = [
      ['WASD', 'Move'],
      ['MOUSE', 'Aim'],
      ['LMB', 'Shoot (hold for auto)'],
      ['1 – 5', 'Switch weapon (wheel too)'],
      ['SHIFT', 'Dash (brief invulnerability)'],
      ['Q / E', 'Character abilities'],
      ['B', 'Build mode (place defenses)'],
      ['R', 'Rotate building'],
      ['RMB', 'Sell building (in build mode)'],
      ['TAB / I', 'Inventory'],
      ['F / G', 'Quick-use medkit / grenade'],
      ['N', 'Start next wave early'],
      ['ESC', 'Pause'],
    ];
    for (const [key, desc] of rows) {
      const r = el('div', 'howto-row', grid);
      el('div', 'key-cap', r, key);
      el('div', '', r, desc);
    }
    el('div', 'howto-tip', s,
      '💠 Defend the CORE from endless waves. Kill enemies for scrap 🪙 and XP. ' +
      'Spend scrap on walls, turrets and traps between waves — funnel enemies into kill zones. ' +
      'Level up to unlock new weapons (SMG lv2 · Shotgun lv3 · Rail Carbine lv5 · Rockets lv7) and draft powerful perks. ' +
      'If your HP or the core hits zero, the run ends.');
    el('div', 'howto-tip', s,
      '📱 <b>Touch / iPad:</b> left half of the screen is a movement stick, right half aims ' +
      '(push further to fire — aim assist helps). Tap the on-screen buttons for dash, abilities, ' +
      'weapons, building and items. In build mode, drag on the right to position, then tap ✓ to place.');
    this._btn(s, 'BACK', () => this.showMain());
  }

  // ---------------- settings ----------------
  showSettings(from) {
    const s = this._screen('settings', from === 'pause');
    el('h2', 'screen-title', s, 'SETTINGS');
    const st = this.app.settings;

    const volRow = el('div', 'settings-row', s);
    el('span', '', volRow, 'SFX VOLUME');
    const vol = el('input', '', volRow);
    vol.type = 'range'; vol.min = '0'; vol.max = '1'; vol.step = '0.05';
    vol.value = String(st.volume);
    vol.addEventListener('input', () => {
      st.volume = parseFloat(vol.value);
      this.app.audio.setVolume(st.volume);
      this.app.audio.uiClick();
      this.app.persistSettings();
    });

    const mkToggle = (label, key, apply) => {
      const row = el('div', 'settings-row', s);
      el('span', '', row, label);
      const t = el('button', 'toggle-btn' + (st[key] ? ' on' : ''), row, st[key] ? 'ON' : 'OFF');
      t.addEventListener('click', () => {
        st[key] = !st[key];
        t.classList.toggle('on', st[key]);
        t.textContent = st[key] ? 'ON' : 'OFF';
        this.app.audio.uiClick();
        this.app.persistSettings();
        apply && apply(st[key]);
      });
    };
    mkToggle('SHADOWS', 'shadows', (on) => this.app.applyShadows(on));
    mkToggle('BLOOM GLOW', 'bloom', (on) => this.app.applyBloom(on));
    mkToggle('SCREEN SHAKE', 'shake');

    // touch controls default to auto-detection; toggling forces on/off
    const touchRow = el('div', 'settings-row', s);
    el('span', '', touchRow, 'TOUCH CONTROLS');
    const tb = el('button', 'toggle-btn' + (this.app.touchEnabled ? ' on' : ''), touchRow,
      this.app.touchEnabled ? 'ON' : 'OFF');
    tb.addEventListener('click', () => {
      st.touchControls = !this.app.touchEnabled;
      tb.classList.toggle('on', this.app.touchEnabled);
      tb.textContent = this.app.touchEnabled ? 'ON' : 'OFF';
      this.app.audio.uiClick();
      this.app.persistSettings();
      this.app.applyTouchMode();
    });
    mkToggle('AIM ASSIST (TOUCH)', 'aimAssist');

    this._btn(s, 'BACK', () => {
      if (from === 'pause') this.showPause();
      else this.showMain();
    });
  }

  // ---------------- pause ----------------
  showPause() {
    const s = this._screen('pause', true);
    el('div', 'pause-title', s, '⏸ PAUSED');
    this._btn(s, 'RESUME', () => this.app.game.resume(), 'primary');
    this._btn(s, 'SETTINGS', () => this.showSettings('pause'));
    this._btn(s, 'RESTART RUN', () => this.app.startGame(this.app.game.charDef.id));
    this._btn(s, 'QUIT TO MENU', () => this.app.quitToMenu(), 'danger');
  }

  // ---------------- level-up perk draft ----------------
  showLevelUp(choices) {
    const s = this._screen('levelup', true);
    el('div', 'levelup-title', s, '✦ LEVEL UP ✦');
    el('div', 'levelup-sub', s, `LEVEL ${this.app.game.leveling.level} — CHOOSE AN UPGRADE`);
    const row = el('div', 'perk-row', s);
    for (const perk of choices) {
      const card = el('div', 'perk-card', row);
      el('div', 'perk-icon', card, perk.icon);
      el('div', 'perk-name', card, perk.name);
      el('div', 'perk-desc', card, perk.desc);
      card.addEventListener('click', () => {
        this.app.audio.uiClick();
        this.app.game.onPerkChosen(perk);
      });
    }
  }

  // ---------------- inventory ----------------
  showInventory() {
    const game = this.app.game;
    const s = this._screen('inventory', true);
    el('h2', 'screen-title', s, '🎒 INVENTORY');
    const wrap = el('div', 'inv-wrap', s);

    const gridPanel = el('div', 'inv-panel', wrap);
    el('div', 'inv-title', gridPanel, 'ITEMS');
    const grid = el('div', 'inv-grid', gridPanel);
    el('div', 'inv-hint', gridPanel, 'click: select · double-click: use · drag: rearrange · Tab/Esc: close');

    const detail = el('div', 'inv-panel inv-detail', wrap);
    const dIcon = el('div', 'id-icon', detail, '·');
    const dName = el('div', 'id-name', detail, 'Select an item');
    const dDesc = el('div', 'id-desc', detail, 'Enemies drop supplies. Walk over them to pick them up.');
    const dUse = el('button', 'inv-use-btn', detail, 'USE');
    dUse.disabled = true;

    const renderDetail = () => {
      const slot = game.inventory.slots[this._invSelected];
      if (!slot) {
        dIcon.textContent = '·';
        dName.textContent = 'Select an item';
        dDesc.textContent = 'Enemies drop supplies. Walk over them to pick them up.';
        dUse.disabled = true;
        return;
      }
      const def = ITEM_DEFS[slot.id];
      dIcon.textContent = def.icon;
      dName.textContent = `${def.name} ×${slot.count}`;
      dDesc.textContent = def.desc;
      dUse.disabled = !def.use;
    };

    const renderGrid = () => {
      grid.innerHTML = '';
      for (let i = 0; i < SLOT_COUNT; i++) {
        const slot = game.inventory.slots[i];
        const cell = el('div', 'inv-slot' + (slot ? '' : ' empty'), grid);
        cell.dataset.idx = String(i);
        if (slot) {
          const def = ITEM_DEFS[slot.id];
          cell.textContent = def.icon;
          el('div', 'inv-count', cell, String(slot.count));
          // pointer-based drag works with both mouse and touch
          cell.addEventListener('pointerdown', (e) =>
            this._beginItemDrag(e, i, grid, renderGrid, renderDetail));
          cell.addEventListener('dblclick', () => {
            game.inventory.useSlot(i);
            renderGrid();
            renderDetail();
          });
        }
      }
    };

    dUse.addEventListener('click', () => {
      if (this._invSelected >= 0) {
        game.inventory.useSlot(this._invSelected);
        renderGrid();
        renderDetail();
      }
    });

    renderGrid();
    renderDetail();
    this._btn(s, 'CLOSE', () => game.toggleInventory());
  }

  // drag an inventory stack with any pointer type; a short press is a tap-select
  _beginItemDrag(e, from, grid, renderGrid, renderDetail) {
    e.preventDefault();
    const game = this.app.game;
    const item = game.inventory.slots[from];
    if (!item) return;
    const startX = e.clientX, startY = e.clientY;
    let ghost = null;
    let over = null;
    const move = (ev) => {
      const dx = ev.clientX - startX, dy = ev.clientY - startY;
      if (!ghost && dx * dx + dy * dy > 100) {
        ghost = el('div', 'inv-drag-ghost', document.body, ITEM_DEFS[item.id].icon);
      }
      if (ghost) {
        ghost.style.left = ev.clientX + 'px';
        ghost.style.top = ev.clientY + 'px';
        const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.inv-slot');
        for (const c of grid.children) c.classList.toggle('drag-over', c === target);
        over = target ? parseInt(target.dataset.idx, 10) : null;
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (ghost) {
        ghost.remove();
        if (over !== null && over !== from) {
          game.inventory.move(from, over);
          this._invSelected = over;
        }
      } else {
        this._invSelected = from; // no drag happened: treat as select
        this.app.audio.uiClick();
      }
      renderGrid();
      renderDetail();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  // ---------------- game over ----------------
  showGameOver(result) {
    const s = this._screen('gameover');
    el('div', 'go-title', s, result.reason === 'core' ? 'CORE DESTROYED' : 'K.I.A.');
    el('div', 'go-reason', s, result.reason === 'core'
      ? 'The crystal has fallen. The swarm consumes everything.'
      : 'Your defender has fallen on the battlefield.');

    if (result.newBest) el('div', 'go-newbest', s, '★ NEW BEST WAVE ★');

    const stats = el('div', 'go-stats meta-stats', s);
    stats.style.marginTop = '0';
    const stat = (value, label) => {
      const d = el('div', 'meta-stat', stats);
      el('div', 'ms-value', d, String(value));
      el('div', 'ms-label', d, label);
    };
    stat(result.wave, 'WAVE REACHED');
    stat(formatNumber(result.kills), 'KILLS');
    stat(result.level, 'LEVEL');
    stat(formatNumber(result.scrapEarned), 'SCRAP EARNED');
    stat(result.timeStr, 'SURVIVED');

    this._btn(s, '↻ &nbsp;RETRY', () => this.app.startGame(result.charId), 'primary');
    this._btn(s, 'MAIN MENU', () => this.showMain());
  }
}
