// ============ in-game HUD: bars, hotbar, abilities, build bar, minimap ============
import { el, clamp, formatNumber } from './utils.js';
import { WEAPONS } from './weapons.js';
import { BUILDING_DEFS } from './buildings.js';
import { PLAY_RADIUS } from './world.js';

export class HUD {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('hud-root');
    this._bannerTimeout = null;
    this._build();
  }

  _build() {
    const r = this.root;
    r.innerHTML = '';

    // damage vignette
    this.vignette = el('div', '', r);
    this.vignette.id = 'dmg-vignette';

    // top-left resources
    const res = el('div', 'hud-corner', r);
    res.id = 'hud-resources';
    const scrapChip = el('div', 'res-chip', res);
    el('span', 'res-ico', scrapChip, '🪙');
    this.scrapEl = el('span', '', scrapChip, '0');
    this.scrapEl.id = 'scrap-count';
    const killChip = el('div', 'res-chip', res);
    el('span', 'res-ico', killChip, '💀');
    this.killEl = el('span', '', killChip, '0');
    this.killEl.id = 'kill-count';
    this.hintChip = el('div', 'hint-chip', res,
      '<b>B</b> build &nbsp;·&nbsp; <b>Tab</b> inventory &nbsp;·&nbsp; <b>N</b> next wave');
    this.quickChip = el('div', 'hint-chip', res, '');

    // top-center wave panel (tappable on touch to start the next wave early)
    const wave = el('div', 'hud-corner hud-panel', r);
    wave.id = 'hud-wave';
    wave.addEventListener('click', () => {
      if (this.game.state === 'playing' && document.body.classList.contains('touch-mode')) {
        this.game.waves.skipIntermission();
      }
    });
    this.waveTitle = el('div', '', wave, 'GET READY');
    this.waveTitle.id = 'wave-title';
    this.waveSub = el('div', '', wave, 'first wave incoming');
    this.waveSub.id = 'wave-sub';
    this.waveTimer = el('div', '', wave, '');
    this.waveTimer.id = 'wave-timer';
    const cw = el('div', 'corebar-wrap', wave);
    el('div', 'corebar-label', cw, '💠 CORE INTEGRITY');
    const coreBar = el('div', 'bar', cw);
    this.coreFill = el('div', 'fill', coreBar);
    this.coreFill.id = 'core-fill';

    // top-right minimap
    const mm = el('div', 'hud-corner hud-panel', r);
    mm.id = 'hud-minimap';
    this.minimap = el('canvas', '', mm);
    this.minimap.id = 'minimap';
    this.minimap.width = 148;
    this.minimap.height = 148;
    this.mmCtx = this.minimap.getContext('2d');

    // bottom-left vitals
    const vit = el('div', 'hud-corner hud-panel', r);
    vit.id = 'hud-vitals';
    const row = el('div', 'vitals-row', vit);
    this.levelBadge = el('div', '', row, '1');
    this.levelBadge.id = 'level-badge';
    const bars = el('div', 'vitals-bars', row);
    const hpBar = el('div', 'bar', bars);
    hpBar.id = 'hp-bar';
    this.hpFill = el('div', 'fill', hpBar);
    this.hpFill.id = 'hp-fill';
    this.hpText = el('div', 'bar-text', hpBar, '');
    const xpBar = el('div', 'bar', bars);
    xpBar.id = 'xp-bar';
    this.xpFill = el('div', 'fill', xpBar);
    this.xpFill.id = 'xp-fill';
    const charDef = this.game.charDef;
    el('div', '', vit,
      `<span id="char-name-tag">${charDef.portrait} ${charDef.name} — <span style="color:${charDef.roleColor}">${charDef.role}</span></span>`);

    // bottom-center hotbar
    const hb = el('div', 'hud-corner', r);
    hb.id = 'hud-hotbar';
    this.hotslots = WEAPONS.map((w, i) => {
      const slot = el('div', 'hotslot', hb);
      el('div', 'ws-key', slot, String(i + 1));
      el('div', 'ws-icon', slot, w.icon);
      const ammo = el('div', 'ws-ammo', slot, '');
      const lock = el('div', 'ws-lock', slot, `🔒 lv${w.unlockLevel}`);
      slot.addEventListener('click', () => {
        if (this.game.state === 'playing') this.game.weapons.select(i);
      });
      return { slot, ammo, lock };
    });

    // bottom-right abilities (tappable)
    const ab = el('div', 'hud-corner', r);
    ab.id = 'hud-abilities';
    this.dashSlot = this._makeAbilitySlot(ab, '💨', 'SHIFT', true);
    this.dashSlot.slot.addEventListener('click', () => {
      if (this.game.state === 'playing') this.game.player.tryDash();
    });
    this.abilitySlots = this.game.abilities.slots.map((s, i) => {
      const ui = this._makeAbilitySlot(ab, s.def.icon, i === 0 ? 'Q' : 'E', false);
      ui.slot.addEventListener('click', () => {
        if (this.game.state === 'playing') this.game.abilities.cast(i);
      });
      return ui;
    });

    // build bar
    const bb = el('div', '', r);
    bb.id = 'build-bar';
    this.buildSlots = BUILDING_DEFS.map((d, i) => {
      const slot = el('div', 'build-slot', bb);
      el('div', 'bs-key', slot, String(i + 1));
      el('div', 'bs-icon', slot, d.icon);
      el('div', 'bs-name', slot, d.name);
      const cost = el('div', 'bs-cost', slot, `🪙${d.cost}`);
      slot.addEventListener('click', () => {
        if (this.game.state === 'playing' && this.game.build.active) this.game.build.select(i);
      });
      return { slot, cost, def: d };
    });
    this.buildHint = el('div', '', r,
      '<b>LMB</b> place · <b>RMB</b> sell (60%) · <b>R</b> rotate · <b>B/Esc</b> exit');
    this.buildHint.id = 'build-hint';

    // wave banner
    this.banner = el('div', '', r, '');
    this.banner.id = 'wave-banner';

    this.refreshVitals();
    this.refreshHotbar();
    this.refreshResources();
    this.refreshWave();
    this.refreshInventoryBadge();
  }

  _makeAbilitySlot(parent, icon, key, small) {
    const slot = el('div', 'ability-slot' + (small ? ' small' : ''), parent, icon);
    const keyEl = el('div', 'ab-key', slot, key);
    const cd = el('div', 'ab-cd', slot);
    const cdText = el('div', 'ab-cd-text', slot, '');
    return { slot, keyEl, cd, cdText };
  }

  // ---------- refreshers ----------
  refreshVitals() {
    const p = this.game.player;
    const lv = this.game.leveling;
    const hpFrac = clamp(p.hp / p.maxHpTotal, 0, 1);
    this.hpFill.style.transform = `scaleX(${hpFrac})`;
    this.hpText.textContent = `${Math.ceil(p.hp)} / ${Math.round(p.maxHpTotal)}`;
    this.xpFill.style.transform = `scaleX(${clamp(lv.xp / lv.xpToNext, 0, 1)})`;
    this.levelBadge.textContent = lv.level;
    this.vignette.classList.toggle('lowhp', hpFrac < 0.3 && !p.dead);
  }

  refreshHotbar() {
    const wm = this.game.weapons;
    wm.state.forEach((s, i) => {
      const ui = this.hotslots[i];
      ui.slot.classList.toggle('owned', s.owned);
      ui.slot.classList.toggle('locked', !s.owned);
      ui.slot.classList.toggle('active', i === wm.index);
      ui.lock.style.display = s.owned ? 'none' : '';
      if (s.def.ammoMax === Infinity) {
        ui.ammo.textContent = '∞';
        ui.ammo.classList.remove('low');
      } else {
        ui.ammo.textContent = s.owned ? String(s.ammo) : '';
        ui.ammo.classList.toggle('low', s.ammo <= s.def.ammoMax * 0.2);
      }
    });
  }

  refreshResources() {
    this.scrapEl.textContent = formatNumber(this.game.scrap);
    this.killEl.textContent = formatNumber(this.game.stats.kills);
    this.refreshBuildBar();
  }

  flashScrap() {
    this.scrapEl.style.color = '#ff5964';
    setTimeout(() => { this.scrapEl.style.color = ''; }, 300);
  }

  refreshWave() {
    const w = this.game.waves;
    if (w.state === 'intermission') {
      this.waveTitle.textContent = w.wave === 0 ? 'GET READY' : `WAVE ${w.wave} CLEARED`;
      this.waveSub.textContent = 'build defenses — press N to start early';
    } else {
      this.waveTitle.textContent = `WAVE ${w.wave}`;
    }
  }

  refreshBuildBar() {
    const g = this.game;
    this.buildSlots.forEach((ui, i) => {
      const cost = g.build.costOf(ui.def);
      ui.cost.textContent = `🪙${cost}`;
      ui.slot.classList.toggle('active', i === g.build.selected);
      ui.slot.classList.toggle('unaffordable', g.scrap < cost);
    });
  }

  refreshDash() { /* dash cooldown handled per-frame in update() */ }

  refreshInventoryBadge() {
    const inv = this.game.inventory;
    const med = inv.count('medkit');
    const gren = inv.count('grenade');
    this.quickChip.innerHTML = `<b>F</b> 🩹×${med} &nbsp;·&nbsp; <b>G</b> 🧨×${gren}`;
    this.game.touch?.refreshCounts();
  }

  damageFlash() {
    this.vignette.style.opacity = '1';
    requestAnimationFrame(() => {
      setTimeout(() => { this.vignette.style.opacity = '0'; }, 60);
    });
  }

  showWaveBanner(title, sub) {
    this.banner.innerHTML = `${title}<span class="sub">${sub}</span>`;
    this.banner.classList.add('show');
    clearTimeout(this._bannerTimeout);
    this._bannerTimeout = setTimeout(() => this.banner.classList.remove('show'), 2600);
  }

  // ---------- per-frame ----------
  update() {
    const g = this.game;

    // wave countdown / enemies remaining
    const w = g.waves;
    if (w.state === 'intermission') {
      this.waveTimer.textContent = Math.ceil(w.timer) + 's';
    } else {
      this.waveTimer.textContent = '';
      this.waveSub.textContent = `${w.enemiesRemaining} hostiles remaining`;
    }

    // core bar
    this.coreFill.style.transform = `scaleX(${clamp(g.coreHp / g.coreMaxHp, 0, 1)})`;

    // ability cooldowns
    g.abilities.slots.forEach((s, i) => {
      const ui = this.abilitySlots[i];
      const frac = s.maxCooldown ? s.cooldown / s.maxCooldown : 0;
      ui.cd.style.transform = `scaleY(${clamp(frac, 0, 1)})`;
      ui.cdText.textContent = s.cooldown > 0 ? Math.ceil(s.cooldown) : '';
      ui.slot.classList.toggle('ready', s.cooldown <= 0);
      const buffActive = s.def.buff && g.player.buffs[s.def.buff] > 0;
      ui.slot.classList.toggle('active-buff', !!buffActive);
    });

    // dash cooldown
    const p = g.player;
    const dashFrac = p.dashCooldown / (p.DASH_CD * p.mods.dashCd);
    this.dashSlot.cd.style.transform = `scaleY(${clamp(dashFrac, 0, 1)})`;
    this.dashSlot.slot.classList.toggle('ready', p.dashCooldown <= 0);

    this.drawMinimap();
  }

  drawMinimap() {
    const g = this.game;
    const ctx = this.mmCtx;
    const S = this.minimap.width;
    const scale = S / (PLAY_RADIUS * 2 + 12);
    const cx = S / 2, cy = S / 2;
    const px = (x) => cx + x * scale;
    const py = (z) => cy + z * scale;

    ctx.clearRect(0, 0, S, S);
    // arena bounds
    ctx.strokeStyle = 'rgba(77,232,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px(-PLAY_RADIUS), py(-PLAY_RADIUS), PLAY_RADIUS * 2 * scale, PLAY_RADIUS * 2 * scale);

    // core
    ctx.fillStyle = '#4de8ff';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();

    // buildings
    ctx.fillStyle = '#ffc65c';
    for (const b of g.build.buildings) {
      ctx.fillRect(px(b.mesh.position.x) - 1.5, py(b.mesh.position.z) - 1.5, 3, 3);
    }

    // enemies
    for (const e of g.enemies) {
      ctx.fillStyle = e.type.boss ? '#ff2d55' : '#ff6b6b';
      const r = e.type.boss ? 3.5 : 2;
      ctx.beginPath();
      ctx.arc(px(e.position.x), py(e.position.z), r, 0, Math.PI * 2);
      ctx.fill();
    }

    // pickups
    ctx.fillStyle = 'rgba(255,207,92,0.7)';
    for (const pk of g.pickups) {
      if (pk.kind === 'scrap') ctx.fillRect(px(pk.mesh.position.x) - 1, py(pk.mesh.position.z) - 1, 2, 2);
    }

    // player
    if (!g.player.dead) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px(g.player.mesh.position.x), py(g.player.mesh.position.z), 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  dispose() {
    clearTimeout(this._bannerTimeout);
    this.root.innerHTML = '';
  }
}
