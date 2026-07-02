// ============ game orchestrator: scene, camera, entities, rules ============
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { World } from './world.js';
import { EffectsManager } from './effects.js';
import { Player } from './player.js';
import { WeaponManager, updateProjectiles } from './weapons.js';
import { updateEnemies } from './enemies.js';
import { BuildManager } from './buildings.js';
import { AbilityManager } from './abilities.js';
import { Inventory, Pickup, updatePickups } from './inventory.js';
import { Leveling } from './leveling.js';
import { WaveManager } from './waves.js';
import { HUD } from './hud.js';
import { InputManager } from './input.js';
import { TouchControls } from './touch.js';
import { damp, randRange, dist2D } from './utils.js';

const CAM_OFFSET = new THREE.Vector3(0, 27.5, 15);
const CORE_MAX_HP = 1000;

export class Game {
  constructor(app, charDef) {
    this.app = app;
    this.charDef = charDef;
    this.renderer = app.renderer;

    // 'playing' | 'paused' | 'levelup' | 'inventory' | 'gameover'
    this.state = 'playing';
    this.time = 0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      52, window.innerWidth / window.innerHeight, 0.5, 420);
    this.camera.position.copy(CAM_OFFSET);
    this.camera.lookAt(0, 0, 0);

    // post-processing: render -> bloom -> output (tonemap + srgb)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.65, 0.85);
    this.bloomPass.enabled = app.settings.bloom;
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // entity arrays
    this.enemies = [];
    this.projectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.timers = [];      // { at, fn }
    this.transients = [];  // fn(dt) -> true when finished

    // resources & stats
    this.scrap = 70;
    this.coreMaxHp = CORE_MAX_HP;
    this.coreHp = CORE_MAX_HP;
    this.stats = { kills: 0, built: 0, wavesCleared: 0, scrapEarned: 0 };

    // systems (order matters: player before weapons/abilities/hud)
    this.audio = app.audio;
    this.world = new World(this.scene);
    this.effects = new EffectsManager(this.scene, this.camera);
    this.player = new Player(this, charDef);
    this.weapons = new WeaponManager(this, this.player);
    this.abilities = new AbilityManager(this, this.player);
    this.inventory = new Inventory(this);
    this.leveling = new Leveling(this);
    this.build = new BuildManager(this);
    this.waves = new WaveManager(this);
    this.hud = new HUD(this);
    this.input = new InputManager(this);
    this.touch = new TouchControls(this);
    this.input.touch = this.touch;

    // camera state
    this.camTarget = new THREE.Vector3();
    this.shakeMag = 0;

    this.hud.showWaveBanner('DEFEND THE CORE', 'build defenses before the first wave hits');
  }

  // ---------------- helpers ----------------
  schedule(delay, fn) {
    this.timers.push({ at: this.time + delay, fn });
  }

  shake(amount) {
    if (!this.app.settings.shake) return;
    this.shakeMag = Math.min(0.9, this.shakeMag + amount);
  }

  addScrap(n, pos = null, raw = false) {
    const amount = raw ? n : Math.round(n * this.player.mods.scrapGain);
    this.scrap += amount;
    if (!raw) this.stats.scrapEarned += amount;
    if (pos) this.effects.floatText(pos, `+${amount} 🪙`, 'scrap');
    this.hud.refreshResources();
  }

  spendScrap(n) {
    this.scrap = Math.max(0, this.scrap - n);
    this.hud.refreshResources();
  }

  // ---------------- combat ----------------
  damageEnemy(enemy, amount, { crit = false, source = 'player' } = {}) {
    if (enemy.dead) return;
    enemy.hp -= amount;
    enemy.onDamaged();
    const numPos = enemy.position.clone();
    numPos.y = 2.2 * enemy.type.scale;
    this.effects.damageNumber(numPos, amount, crit);
    if (crit) this.audio.crit(); else this.audio.hit();

    if (source === 'player' && this.player.mods.lifesteal > 0) {
      this.player.heal(amount * this.player.mods.lifesteal, true);
    }
    if (enemy.hp <= 0) this.killEnemy(enemy);
  }

  killEnemy(enemy) {
    if (enemy.dead) return;
    const pos = enemy.position.clone();
    const type = enemy.type;
    enemy.die();
    this.effects.deathBurst(pos, type.color);
    this.audio.enemyDie();
    this.stats.kills++;
    this.hud.refreshResources();

    // XP orbs
    const orbs = type.boss ? 6 : 1 + Math.floor(Math.random() * 2);
    const xpEach = Math.max(1, Math.round(type.xp / orbs));
    for (let i = 0; i < orbs; i++) {
      const off = new THREE.Vector3(randRange(-1.2, 1.2), 0, randRange(-1.2, 1.2));
      this.pickups.push(new Pickup(this, pos.clone().add(off), 'xp', xpEach));
    }
    // scrap
    this.pickups.push(new Pickup(this, pos, 'scrap', type.scrap));

    // item drops
    const roll = Math.random();
    let item = null;
    if (type.boss) {
      this.pickups.push(new Pickup(this, pos.clone().add(new THREE.Vector3(1.5, 0, 0)), 'battery', 1));
      item = 'corefrag';
    } else if (type.id === 'brute') {
      if (roll < 0.12) item = 'battery';
      else if (roll < 0.3) item = 'ammobox';
      else if (roll < 0.42) item = 'medkit';
    } else {
      if (roll < 0.045) item = 'medkit';
      else if (roll < 0.115) item = 'ammobox';
      else if (roll < 0.17) item = 'grenade';
      else if (roll < 0.185) item = 'corefrag';
    }
    if (item) {
      const off = new THREE.Vector3(randRange(-1, 1), 0, randRange(-1, 1));
      this.pickups.push(new Pickup(this, pos.clone().add(off), item, 1));
    }

    if (type.boss) {
      this.effects.explosion(pos, 5, type.color);
      this.shake(0.5);
    }
  }

  explode(pos, radius, damage, { source = 'player', crit = false } = {}) {
    this.effects.explosion(pos, radius);
    this.audio.explosion();
    this.shake(0.3);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = dist2D(pos, e.position);
      if (d < radius + e.radius) {
        const falloff = 1 - 0.55 * Math.max(0, (d - e.radius) / radius);
        this.damageEnemy(e, damage * falloff, { crit, source });
      }
    }
  }

  damageCore(amount) {
    if (this.state === 'gameover') return;
    this.coreHp = Math.max(0, this.coreHp - amount);
    this.world.setCoreHealth(this.coreHp / this.coreMaxHp);
    this.audio.coreHit();
    if (this.coreHp <= 0) {
      this.effects.explosion(new THREE.Vector3(0, 3, 0), 8, 0x4de8ff);
      this.world.crystal.visible = false;
      this.gameOver('core');
    }
  }

  healCore(amount) {
    this.coreHp = Math.min(this.coreMaxHp, this.coreHp + amount);
    this.world.setCoreHealth(this.coreHp / this.coreMaxHp);
  }

  onPlayerDeath() {
    this.gameOver('player');
  }

  gameOver(reason) {
    if (this.state === 'gameover') return;
    this.state = 'gameover';
    this.build.exit();
    this.audio.gameOver();
    const minutes = Math.floor(this.time / 60);
    const seconds = Math.floor(this.time % 60);
    const result = {
      reason,
      wave: this.waves.wave,
      kills: this.stats.kills,
      level: this.leveling.level,
      scrapEarned: this.stats.scrapEarned,
      timeStr: `${minutes}:${String(seconds).padStart(2, '0')}`,
      charId: this.charDef.id,
    };
    // linger a moment so the death explosion reads
    this.schedule(1.6, () => this.app.endGame(result));
  }

  // ---------------- level-up flow ----------------
  queuePerkChoice() {
    if (this.state !== 'playing') return; // handled when current choice resolves
    this.build.exit();
    this.state = 'levelup';
    this.app.menu.showLevelUp(this.leveling.rollChoices());
  }

  onPerkChosen(perk) {
    this.leveling.takePerk(perk);
    if (this.leveling.pendingLevels > 0) {
      this.app.menu.showLevelUp(this.leveling.rollChoices());
    } else {
      this.app.menu.clear();
      this.state = 'playing';
    }
  }

  // ---------------- pause / inventory ----------------
  pause() {
    if (this.state !== 'playing') return;
    this.build.exit();
    this.state = 'paused';
    this.app.menu.showPause();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.app.menu.clear();
  }

  toggleInventory() {
    if (this.state === 'playing') {
      this.build.exit();
      this.state = 'inventory';
      this.app.menu.showInventory();
    } else if (this.state === 'inventory') {
      this.state = 'playing';
      this.app.menu.clear();
      this.hud.refreshInventoryBadge();
    }
  }

  // ---------------- input events ----------------
  onKeyDown(code) {
    switch (this.state) {
      case 'playing':
        if (code === 'Escape') {
          if (this.build.active) this.build.exit();
          else this.pause();
        } else if (code === 'KeyB') this.build.toggle();
        else if (code === 'KeyP') this.pause();
        else if (/^Digit[1-9]$/.test(code)) {
          const n = parseInt(code.slice(5), 10) - 1;
          if (this.build.active) this.build.select(n);
          else this.weapons.select(n);
        } else if (code === 'KeyQ') this.abilities.cast(0);
        else if (code === 'KeyE') this.abilities.cast(1);
        else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') this.player.tryDash();
        else if (code === 'KeyR') { if (this.build.active) this.build.rotate(); }
        else if (code === 'KeyF') this.inventory.quickUse('medkit');
        else if (code === 'KeyG') this.inventory.quickUse('grenade');
        else if (code === 'Tab' || code === 'KeyI') this.toggleInventory();
        else if (code === 'KeyN') this.waves.skipIntermission();
        break;
      case 'paused':
        if (code === 'Escape' || code === 'KeyP') this.resume();
        break;
      case 'inventory':
        if (code === 'Escape' || code === 'Tab' || code === 'KeyI') this.toggleInventory();
        break;
    }
  }

  onMouseDown(button) {
    if (this.state !== 'playing') return;
    if (this.build.active) {
      if (button === 0) this.build.tryPlace();
      else if (button === 2) {
        if (!this.build.trySell()) this.build.exit();
      }
    }
  }

  onWheel(dir) {
    if (this.state === 'playing' && !this.build.active) this.weapons.cycle(dir);
  }

  // ---------------- per-frame ----------------
  frame(dt) {
    if (this.state === 'playing') {
      this.update(dt);
    } else if (this.state === 'gameover') {
      // let death effects play out
      this.time += dt;
      this._tickTimers();
      this.effects.update(dt);
      this.world.update(dt, this.time, this.player.mesh.position);
      this._updateCamera(dt);
    }
    this.composer.render();
  }

  update(dt) {
    this.time += dt;
    this.input.updateMouseWorld(this.camera);
    this.touch.update(dt);

    this.waves.update(dt);
    this.player.update(dt);
    this.weapons.update(dt);
    this.abilities.update(dt);
    this.build.update(dt);
    updateEnemies(this, dt);
    updateProjectiles(this, dt);
    updatePickups(this, dt);
    this._tickTimers();

    // transient animations (beams etc.)
    for (let i = this.transients.length - 1; i >= 0; i--) {
      if (this.transients[i](dt)) this.transients.splice(i, 1);
    }

    this.world.update(dt, this.time, this.player.mesh.position);
    this.effects.update(dt);
    this._updateCamera(dt);
    this.hud.update();
  }

  _tickTimers() {
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.time >= this.timers[i].at) {
        const t = this.timers.splice(i, 1)[0];
        t.fn();
      }
    }
  }

  _updateCamera(dt) {
    const p = this.player.mesh.position;
    // lean slightly toward the cursor (or aim stick on touch)
    let leanX, leanZ;
    if (this.touch.enabled) {
      leanX = this.touch.aimActive ? this.touch.aimVec.x * 5 : 0;
      leanZ = this.touch.aimActive ? this.touch.aimVec.z * 5 : 0;
    } else {
      leanX = ((this.input.mouseX / window.innerWidth) - 0.5) * 6;
      leanZ = ((this.input.mouseY / window.innerHeight) - 0.5) * 6;
    }
    const k = damp(5, dt);
    this.camTarget.x += (p.x + leanX - this.camTarget.x) * k;
    this.camTarget.y += (p.y - this.camTarget.y) * k;
    this.camTarget.z += (p.z + leanZ - this.camTarget.z) * k;

    this.shakeMag = Math.max(0, this.shakeMag - dt * 2.2);
    const sx = (Math.random() - 0.5) * this.shakeMag;
    const sy = (Math.random() - 0.5) * this.shakeMag;
    const sz = (Math.random() - 0.5) * this.shakeMag;

    this.camera.position.set(
      this.camTarget.x + CAM_OFFSET.x + sx,
      CAM_OFFSET.y + sy,
      this.camTarget.z + CAM_OFFSET.z + sz);
    this.camera.lookAt(this.camTarget.x + sx * 2, 0, this.camTarget.z + sz * 2);
  }

  onResize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer.setSize(w, h);
  }

  dispose() {
    this.input.dispose();
    this.touch.dispose();
    this.hud.dispose();
    for (const e of this.enemies) { e.die(); e.dispose(); }
    for (const p of this.projectiles) p.dispose();
    for (const p of this.enemyProjectiles) p.dispose();
    for (const p of this.pickups) p.dispose();
    this.enemies = [];
    this.projectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.build.dispose();
    this.player.dispose();
    this.weapons.dispose();
    this.effects.dispose();
    this.world.dispose();
    this.composer.dispose();
    document.body.classList.remove('build-mode');
  }
}
