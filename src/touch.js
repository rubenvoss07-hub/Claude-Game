// ============ touch controls: virtual twin sticks + on-screen buttons ============
// Left half of the screen spawns a movement stick where the thumb lands;
// the right half spawns an aim stick that auto-fires past a deflection
// threshold (with optional aim assist). In build mode the right half instead
// drags the placement ghost, and floating place/rotate/sell/close buttons
// appear. HUD slots (weapons, abilities, dash, build bar) are tappable.
import { el } from './utils.js';

const STICK_RADIUS = 60;    // px of knob travel
const AIM_DEADZONE = 0.12;  // aim without firing below this
const FIRE_THRESHOLD = 0.4; // auto-fire past this deflection
const AIM_ASSIST_CONE = 0.38;   // radians (~22°)
const AIM_ASSIST_RANGE = 32;

export class TouchControls {
  constructor(game) {
    this.game = game;
    this.enabled = false;
    this.moveVec = { x: 0, z: 0 };
    this.aimVec = { x: 0, z: 0 };
    this.moveMag = 0;
    this.aimMag = 0;
    this.moveActive = false;
    this.aimActive = false;
    this.firing = false;
    this._buildDragId = null;
    this._nodes = []; // top-level DOM owned by this instance

    this._buildDom();

    // if detection missed (setting on 'auto'), enable on the first real touch
    this._onFirstTouch = () => {
      if (!this.enabled && this.game.app.settings.touchControls == null) this.setEnabled(true);
    };
    window.addEventListener('touchstart', this._onFirstTouch, { passive: true });

    this.setEnabled(this.game.app.touchEnabled);
  }

  _top(tag, cls, html) {
    const n = el(tag, cls, document.body, html);
    this._nodes.push(n);
    return n;
  }

  _btn(parent, html, onTap) {
    const b = el('div', 'touch-btn', parent, html);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.game.app.audio.init();
      onTap();
    });
    return b;
  }

  _buildDom() {
    // full-half touch zones (below the HUD in z-order, so HUD buttons win)
    this.zoneL = this._top('div', 'tz');
    this.zoneL.id = 'tz-left';
    this.zoneR = this._top('div', 'tz');
    this.zoneR.id = 'tz-right';

    // stick visuals
    this.stickL = this._top('div', 'stick-base stick-move');
    this.knobL = el('div', 'stick-knob', this.stickL);
    this.stickR = this._top('div', 'stick-base stick-aim');
    this.knobR = el('div', 'stick-knob', this.stickR);

    // pause (top, next to the minimap)
    const pauseWrap = this._top('div', 'touch-ui');
    pauseWrap.id = 'touch-pause-wrap';
    this._btn(pauseWrap, '⏸', () => this.game.pause());

    // utility column: build, inventory, quick-use med/grenade
    const col = this._top('div', 'touch-ui');
    col.id = 'touch-utility';
    this._btn(col, '🔨', () => this.game.build.toggle());
    this._btn(col, '🎒', () => this.game.toggleInventory());
    const med = this._btn(col, '🩹', () => this.game.inventory.quickUse('medkit'));
    this.medCount = el('div', 'tb-count', med, '0');
    const gren = this._btn(col, '🧨', () => this.game.inventory.quickUse('grenade'));
    this.grenCount = el('div', 'tb-count', gren, '0');

    // build-mode action bar
    const ba = this._top('div', 'touch-ui');
    ba.id = 'touch-build-actions';
    this._btn(ba, '✓', () => this.game.build.tryPlace());
    this._btn(ba, '⟳', () => this.game.build.rotate());
    this._btn(ba, '💰', () => this.game.build.trySell());
    this._btn(ba, '✕', () => this.game.build.exit());

    this._bindZone(this.zoneL, 'move');
    this._bindZone(this.zoneR, 'aim');
    this.refreshCounts();
  }

  _bindZone(zone, kind) {
    const state = { id: null, ox: 0, oy: 0 };
    if (kind === 'move') this._moveState = state;
    else this._aimState = state;

    zone.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.game.state !== 'playing') return;
      e.preventDefault();
      this.game.app.audio.init();

      // in build mode the right half drags the placement ghost instead
      if (kind === 'aim' && this.game.build.active) {
        this._buildDragId = e.pointerId;
        this._setNdc(e.clientX, e.clientY);
        zone.setPointerCapture(e.pointerId);
        return;
      }
      if (state.id !== null) return;
      state.id = e.pointerId;
      state.ox = e.clientX;
      state.oy = e.clientY;
      zone.setPointerCapture(e.pointerId);
      const stick = kind === 'move' ? this.stickL : this.stickR;
      stick.style.left = e.clientX + 'px';
      stick.style.top = e.clientY + 'px';
      stick.classList.add('active');
      this._setStick(kind, 0, 0);
      if (kind === 'move') this.moveActive = true;
      else this.aimActive = true;
    });

    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId === this._buildDragId) {
        this._setNdc(e.clientX, e.clientY);
        return;
      }
      if (e.pointerId !== state.id) return;
      let dx = e.clientX - state.ox;
      let dy = e.clientY - state.oy;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        dx *= STICK_RADIUS / len;
        dy *= STICK_RADIUS / len;
      }
      const knob = kind === 'move' ? this.knobL : this.knobR;
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      // screen right -> world +x, screen down -> world +z (camera is axis-aligned)
      this._setStick(kind, dx / STICK_RADIUS, dy / STICK_RADIUS);
    });

    const end = (e) => {
      if (e.pointerId === this._buildDragId) {
        this._buildDragId = null;
        return;
      }
      if (e.pointerId !== state.id) return;
      this._resetStick(kind);
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  _setStick(kind, x, z) {
    const v = kind === 'move' ? this.moveVec : this.aimVec;
    v.x = x;
    v.z = z;
    const m = Math.min(1, Math.hypot(x, z));
    if (kind === 'move') this.moveMag = m;
    else this.aimMag = m;
  }

  _resetStick(kind) {
    const state = kind === 'move' ? this._moveState : this._aimState;
    state.id = null;
    const stick = kind === 'move' ? this.stickL : this.stickR;
    const knob = kind === 'move' ? this.knobL : this.knobR;
    stick.classList.remove('active');
    knob.style.transform = 'translate(-50%, -50%)';
    this._setStick(kind, 0, 0);
    if (kind === 'move') this.moveActive = false;
    else {
      this.aimActive = false;
      this.firing = false;
    }
  }

  _setNdc(cx, cy) {
    this.game.input.ndc.set(
      (cx / window.innerWidth) * 2 - 1,
      -(cy / window.innerHeight) * 2 + 1);
  }

  // called every frame after input.updateMouseWorld, before player.update
  update() {
    if (!this.enabled) return;
    const g = this.game;
    if (g.state !== 'playing' || g.build.active) {
      this.firing = false;
      return;
    }
    const p = g.player.mesh.position;
    if (this.aimActive && this.aimMag > AIM_DEADZONE) {
      const inv = 1 / this.aimMag;
      const dx = this.aimVec.x * inv;
      const dz = this.aimVec.z * inv;
      let tx = p.x + dx * 16;
      let tz = p.z + dz * 16;
      const target = this._aimAssist(dx, dz);
      if (target) {
        tx = target.position.x;
        tz = target.position.z;
      }
      g.input.mouseWorld.set(tx, 0, tz);
      this.firing = this.aimMag > FIRE_THRESHOLD;
    } else {
      this.firing = false;
      // face the direction of travel when not aiming
      if (this.moveActive && this.moveMag > 0.15) {
        const inv = 1 / this.moveMag;
        g.input.mouseWorld.set(
          p.x + this.moveVec.x * inv * 14, 0, p.z + this.moveVec.z * inv * 14);
      }
    }
  }

  // snap aim to the best enemy inside a narrow cone
  _aimAssist(dx, dz) {
    const g = this.game;
    if (!g.app.settings.aimAssist) return null;
    const p = g.player.mesh.position;
    const aimA = Math.atan2(dx, dz);
    let best = null;
    let bestScore = Infinity;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const ex = e.position.x - p.x;
      const ez = e.position.z - p.z;
      const d = Math.hypot(ex, ez);
      if (d > AIM_ASSIST_RANGE || d < 1.2) continue;
      let da = Math.atan2(ex, ez) - aimA;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > AIM_ASSIST_CONE) continue;
      const score = Math.abs(da) + d * 0.01; // prefer angular alignment, then distance
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  refreshCounts() {
    const inv = this.game.inventory;
    this.medCount.textContent = String(inv.count('medkit'));
    this.grenCount.textContent = String(inv.count('grenade'));
  }

  setEnabled(on) {
    this.enabled = on;
    document.body.classList.toggle('touch-mode', on);
    if (!on) {
      this._resetStick('move');
      this._resetStick('aim');
      this._buildDragId = null;
    }
  }

  dispose() {
    window.removeEventListener('touchstart', this._onFirstTouch);
    for (const n of this._nodes) n.remove();
    this._nodes = [];
    document.body.classList.remove('touch-mode');
  }
}
