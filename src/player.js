// ============ controllable player character ============
import * as THREE from 'three';
import { clamp, lerpAngle, damp, angleTo } from './utils.js';
import { buildCharacterMesh } from './characters.js';
import { PLAY_RADIUS } from './world.js';

export class Player {
  constructor(game, charDef) {
    this.game = game;
    this.charDef = charDef;

    const built = buildCharacterMesh(charDef);
    this.mesh = built.group;
    this.parts = built.parts;
    this.materials = built.materials;
    this.mesh.position.set(0, 0, 10);
    game.scene.add(this.mesh);

    // perk-modifiable multipliers
    this.mods = {
      damage: 1,
      fireRate: 1,
      moveSpeed: 1,
      maxHpBonus: 0,
      abilityCd: 1,
      dashCd: 1,
      scrapGain: 1,
      xpGain: 1,
      critChance: 0.05,
      lifesteal: 0,
      regen: 0,
      turretDamage: 1,
    };

    this.maxHp = charDef.stats.maxHp;
    this.hp = this.maxHp;
    this.speed = charDef.stats.speed;
    this.dead = false;

    this.aimAngle = 0;
    this.walkPhase = 0;
    this.moving = false;

    // dash
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashDir = new THREE.Vector3(0, 0, 1);
    this.DASH_TIME = 0.18;
    this.DASH_SPEED = 46;
    this.DASH_CD = 3.2;

    // timed buffs
    this.buffs = { adrenaline: 0, cloak: 0, cloakCrit: false };

    this.invulnTimer = 0.5; // brief spawn protection
    this._muzzle = new THREE.Vector3();
    this._moveDir = new THREE.Vector3();
  }

  get maxHpTotal() { return this.maxHp + this.mods.maxHpBonus; }

  heal(amount, silent = false) {
    if (this.dead) return;
    const before = this.hp;
    this.hp = Math.min(this.maxHpTotal, this.hp + amount);
    const gained = this.hp - before;
    if (gained > 0.5 && !silent) {
      this.game.effects.floatText(this.mesh.position.clone().add(new THREE.Vector3(0, 2.6, 0)), '+' + Math.round(gained), 'heal');
      this.game.effects.healBurst(this.mesh.position);
    }
    this.game.hud.refreshVitals();
  }

  takeDamage(amount) {
    if (this.dead || this.invulnTimer > 0 || this.dashTimer > 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.game.audio.playerHurt();
    this.game.hud.damageFlash();
    this.game.shake(0.22);
    this.game.effects.floatText(
      this.mesh.position.clone().add(new THREE.Vector3(0, 2.8, 0)),
      '-' + Math.round(amount), 'hurt'
    );
    this.game.hud.refreshVitals();
    if (this.hp <= 0) this.die();
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.game.effects.deathBurst(this.mesh.position, 0xff6a5c);
    this.mesh.visible = false;
    this.game.onPlayerDeath();
  }

  tryDash() {
    if (this.dashCooldown > 0 || this.dashTimer > 0 || this.dead) return;
    const input = this.game.input;
    const dir = this._inputDirection(input);
    if (dir.lengthSq() < 0.01) {
      // dash toward aim if not moving
      dir.set(Math.sin(this.aimAngle), 0, Math.cos(this.aimAngle));
    }
    this.dashDir.copy(dir).normalize();
    this.dashTimer = this.DASH_TIME;
    this.dashCooldown = this.DASH_CD * this.mods.dashCd;
    this.game.audio.dash();
    this.game.effects.burst(this.mesh.position, {
      color: 0x9adfff, count: 12, speed: 4, upward: 2, life: 0.4,
    });
    this.game.hud.refreshDash();
  }

  setCloaked(on) {
    for (const m of this.materials) {
      m.transparent = on;
      m.opacity = on ? 0.25 : 1;
    }
  }

  _inputDirection(input) {
    this._moveDir.set(0, 0, 0);
    // camera looks toward -Z offset; screen-up equals world -Z
    if (input.key('KeyW') || input.key('ArrowUp')) this._moveDir.z -= 1;
    if (input.key('KeyS') || input.key('ArrowDown')) this._moveDir.z += 1;
    if (input.key('KeyA') || input.key('ArrowLeft')) this._moveDir.x -= 1;
    if (input.key('KeyD') || input.key('ArrowRight')) this._moveDir.x += 1;
    return this._moveDir;
  }

  getMuzzle() {
    this.parts.gunMount.getWorldPosition(this._muzzle);
    return this._muzzle;
  }

  getAimDir() {
    return new THREE.Vector3(Math.sin(this.aimAngle), 0, Math.cos(this.aimAngle));
  }

  update(dt) {
    if (this.dead) return;
    const input = this.game.input;

    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);

    // buffs tick down
    if (this.buffs.adrenaline > 0) this.buffs.adrenaline -= dt;
    if (this.buffs.cloak > 0) {
      this.buffs.cloak -= dt;
      if (this.buffs.cloak <= 0) {
        this.buffs.cloakCrit = false;
        this.setCloaked(false);
      }
    }

    // passive regen perk
    if (this.mods.regen > 0 && this.hp < this.maxHpTotal) {
      this.hp = Math.min(this.maxHpTotal, this.hp + this.mods.regen * dt);
      this.game.hud.refreshVitals();
    }

    // ---- movement ----
    let vx = 0, vz = 0;
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      vx = this.dashDir.x * this.DASH_SPEED;
      vz = this.dashDir.z * this.DASH_SPEED;
      // dash trail
      this.game.effects.spawnParticle(
        this.mesh.position.x, 0.8, this.mesh.position.z,
        0, 0.5, 0, 0x9adfff, 0.3, 0
      );
    } else {
      const dir = this._inputDirection(input);
      this.moving = dir.lengthSq() > 0.01;
      if (this.moving) {
        dir.normalize();
        let spd = this.speed * this.mods.moveSpeed;
        if (this.buffs.adrenaline > 0) spd *= 1.3;
        vx = dir.x * spd;
        vz = dir.z * spd;
      }
    }

    const pos = this.mesh.position;
    pos.x = clamp(pos.x + vx * dt, -PLAY_RADIUS, PLAY_RADIUS);
    pos.z = clamp(pos.z + vz * dt, -PLAY_RADIUS, PLAY_RADIUS);

    // don't stand inside the core platform
    const coreD = Math.sqrt(pos.x * pos.x + pos.z * pos.z);
    if (coreD < 5.6 && coreD > 0.001) {
      pos.x = (pos.x / coreD) * 5.6;
      pos.z = (pos.z / coreD) * 5.6;
    }
    // push out of buildings
    this.game.build.resolveCollision(pos, 0.55);

    // ---- aiming ----
    const mw = input.mouseWorld;
    if (mw) {
      const target = angleTo(pos, mw);
      this.aimAngle = lerpAngle(this.aimAngle, target, damp(22, dt));
    }
    this.mesh.rotation.y = this.aimAngle;

    // ---- walk animation ----
    if (this.moving || this.dashTimer > 0) {
      this.walkPhase += dt * (this.dashTimer > 0 ? 26 : 13) * this.mods.moveSpeed;
      const swing = Math.sin(this.walkPhase) * 0.55;
      this.parts.legL.rotation.x = swing;
      this.parts.legR.rotation.x = -swing;
      this.mesh.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.12;
      this.parts.torso.rotation.z = Math.sin(this.walkPhase) * 0.04;
    } else {
      this.parts.legL.rotation.x *= 1 - damp(14, dt);
      this.parts.legR.rotation.x *= 1 - damp(14, dt);
      this.mesh.position.y *= 1 - damp(14, dt);
      // idle breathing
      this.parts.torso.rotation.z = Math.sin(performance.now() * 0.002) * 0.015;
    }

    // ---- shooting ----
    if (input.mouseDown && !this.game.build.active && this.game.state === 'playing') {
      const muzzle = this.getMuzzle();
      const dir = mw ? new THREE.Vector3(mw.x - pos.x, 0, mw.z - pos.z).normalize() : this.getAimDir();
      this.game.weapons.tryFire(muzzle, dir);
    }
  }

  dispose() {
    this.game.scene.remove(this.mesh);
    for (const m of this.materials) m.dispose();
    this.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }
}
