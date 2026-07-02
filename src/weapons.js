// ============ weapon definitions, firing, projectile simulation ============
import * as THREE from 'three';
import { randRange, dist2DSq } from './utils.js';
import { buildWeaponMesh } from './characters.js';

export const WEAPONS = [
  {
    id: 'pistol', name: 'Pulse Pistol', icon: '🔫',
    damage: 14, fireRate: 3.6, projSpeed: 46, spread: 0.03, pellets: 1,
    ammoMax: Infinity, unlockLevel: 1, color: 0x4de8ff,
    desc: 'Reliable sidearm with infinite ammo.',
  },
  {
    id: 'smg', name: 'Ripper SMG', icon: '💥',
    damage: 8, fireRate: 11, projSpeed: 52, spread: 0.085, pellets: 1,
    ammoMax: 260, unlockLevel: 2, color: 0xffe14d,
    desc: 'Shreds crowds with a hail of bolts.',
  },
  {
    id: 'shotgun', name: 'Scattergun', icon: '🎇',
    damage: 10, fireRate: 1.25, projSpeed: 40, spread: 0.24, pellets: 7,
    ammoMax: 56, unlockLevel: 3, color: 0xff9d5c,
    desc: 'Devastating up close. 7-pellet blast.',
  },
  {
    id: 'rifle', name: 'Rail Carbine', icon: '⚡',
    damage: 60, fireRate: 1.7, projSpeed: 95, spread: 0.005, pellets: 1,
    ammoMax: 64, unlockLevel: 5, color: 0xb98cff, pierce: 3,
    desc: 'High-velocity slugs pierce up to 3 targets.',
  },
  {
    id: 'rocket', name: 'Havoc Launcher', icon: '🚀',
    damage: 95, fireRate: 0.85, projSpeed: 30, spread: 0.02, pellets: 1,
    ammoMax: 22, unlockLevel: 7, color: 0xff5964, aoe: 4.2,
    desc: 'Rockets detonate in a large blast radius.',
  },
];

export function weaponById(id) {
  return WEAPONS.find((w) => w.id === id);
}

const projGeoCache = new Map();
function projectileGeometry(weapon) {
  if (!projGeoCache.has(weapon.id)) {
    let geo;
    if (weapon.id === 'rocket') geo = new THREE.ConeGeometry(0.18, 0.7, 6);
    else if (weapon.id === 'rifle') geo = new THREE.CylinderGeometry(0.06, 0.06, 1.5, 6);
    else geo = new THREE.SphereGeometry(0.13, 6, 6);
    projGeoCache.set(weapon.id, geo);
  }
  return projGeoCache.get(weapon.id);
}

export class Projectile {
  constructor(game, weapon, origin, dir, damageMul, { source = 'player', crit = false } = {}) {
    this.game = game;
    this.weapon = weapon;
    this.dir = dir.clone().normalize();
    this.speed = weapon.projSpeed;
    this.damage = weapon.damage * damageMul;
    this.crit = crit;
    if (crit) this.damage *= 2;
    this.pierce = weapon.pierce || 0;
    this.aoe = weapon.aoe || 0;
    this.source = source;
    this.life = 2.2;
    this.dead = false;
    this.hitSet = new Set();

    const mat = new THREE.MeshStandardMaterial({
      color: weapon.color, emissive: weapon.color, emissiveIntensity: 2.6,
      roughness: 0.3,
    });
    this.mesh = new THREE.Mesh(projectileGeometry(weapon), mat);
    this.mat = mat;
    this.mesh.position.copy(origin);
    // orient elongated projectiles along their travel direction
    if (weapon.id === 'rifle' || weapon.id === 'rocket') {
      this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.dir);
    }
    game.scene.add(this.mesh);
  }

  update(dt) {
    this.mesh.position.addScaledVector(this.dir, this.speed * dt);
    this.life -= dt;
    if (this.life <= 0) {
      if (this.aoe) this.detonate();
      this.dead = true;
      return;
    }

    // out of bounds
    const p = this.mesh.position;
    if (Math.abs(p.x) > 95 || Math.abs(p.z) > 95) {
      if (this.aoe) this.detonate();
      this.dead = true;
      return;
    }

    // rocket exhaust trail
    if (this.weapon.id === 'rocket' && Math.random() < 0.85) {
      this.game.effects.spawnParticle(
        p.x - this.dir.x * 0.5, p.y, p.z - this.dir.z * 0.5,
        randRange(-1, 1), randRange(0.5, 2), randRange(-1, 1),
        0xffa64d, 0.35, -1
      );
    }

    // collide with enemies
    for (const enemy of this.game.enemies) {
      if (enemy.dead || this.hitSet.has(enemy)) continue;
      const rr = enemy.radius + 0.35;
      if (dist2DSq(p, enemy.mesh.position) < rr * rr) {
        if (this.aoe) {
          this.detonate();
          this.dead = true;
          return;
        }
        this.hitSet.add(enemy);
        this.game.damageEnemy(enemy, this.damage, { crit: this.crit, source: this.source });
        this.game.effects.hitSpark(p, this.weapon.color);
        if (this.hitSet.size > this.pierce) {
          this.dead = true;
          return;
        }
      }
    }
  }

  detonate() {
    this.game.explode(this.mesh.position, this.aoe, this.damage, { source: this.source, crit: this.crit });
  }

  dispose() {
    this.game.scene.remove(this.mesh);
    this.mat.dispose();
  }
}

export class WeaponManager {
  constructor(game, player) {
    this.game = game;
    this.player = player;
    // ammo state per weapon
    this.state = WEAPONS.map((w) => ({
      def: w,
      owned: w.unlockLevel <= 1,
      ammo: w.ammoMax,
    }));
    this.index = 0;
    this.cooldown = 0;
    this.recoil = 0;
    this.weaponMesh = null;
    this._attachMesh();
  }

  get current() { return this.state[this.index]; }

  _attachMesh() {
    if (this.weaponMesh) {
      this.player.parts.gunMount.remove(this.weaponMesh);
      this.weaponMesh.traverse((o) => {
        if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
      });
    }
    const def = this.current.def;
    this.weaponMesh = buildWeaponMesh(def.id, def.color);
    this.player.parts.gunMount.add(this.weaponMesh);
  }

  // called on level-up: unlock weapons whose level requirement is met
  checkUnlocks(level) {
    const unlocked = [];
    for (const s of this.state) {
      if (!s.owned && level >= s.def.unlockLevel) {
        s.owned = true;
        unlocked.push(s.def);
      }
    }
    return unlocked;
  }

  select(i) {
    if (i < 0 || i >= this.state.length) return false;
    if (!this.state[i].owned || i === this.index) return false;
    this.index = i;
    this.cooldown = Math.max(this.cooldown, 0.12);
    this._attachMesh();
    this.game.hud.refreshHotbar();
    this.game.audio.uiClick();
    return true;
  }

  cycle(dirn) {
    const n = this.state.length;
    for (let step = 1; step < n; step++) {
      const i = (this.index + dirn * step + n * step) % n;
      if (this.state[i].owned) { this.select(i); return; }
    }
  }

  addAmmo(weaponId, fraction = 1) {
    const s = this.state.find((x) => x.def.id === weaponId);
    if (!s || s.def.ammoMax === Infinity) return;
    s.ammo = Math.min(s.def.ammoMax, s.ammo + Math.ceil(s.def.ammoMax * fraction));
    this.game.hud.refreshHotbar();
  }

  refillAll(fraction = 0.35) {
    for (const s of this.state) {
      if (s.def.ammoMax === Infinity || !s.owned) continue;
      s.ammo = Math.min(s.def.ammoMax, s.ammo + Math.ceil(s.def.ammoMax * fraction));
    }
    this.game.hud.refreshHotbar();
  }

  tryFire(origin, dir) {
    if (this.cooldown > 0) return false;
    const s = this.current;
    const def = s.def;
    if (s.ammo <= 0) {
      this.game.audio.error();
      this.cooldown = 0.3;
      return false;
    }

    const mods = this.player.mods;
    const rate = def.fireRate * mods.fireRate * (this.player.buffs.adrenaline > 0 ? 1.6 : 1);
    this.cooldown = 1 / rate;

    if (s.ammo !== Infinity) {
      s.ammo--;
      this.game.hud.refreshHotbar();
    }

    const damageMul = mods.damage * (this.player.charDef.stats.damageMul || 1);
    const critChance = mods.critChance + (this.player.charDef.stats.critBonus || 0)
      + (this.player.buffs.cloakCrit ? 1 : 0);

    for (let i = 0; i < def.pellets; i++) {
      const spread = def.spread * (def.pellets > 1 ? 1 : mods.spreadMul ?? 1);
      const a = Math.atan2(dir.x, dir.z) + randRange(-spread, spread);
      const d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const crit = Math.random() < critChance;
      this.game.projectiles.push(new Projectile(this.game, def, origin, d, damageMul, { crit }));
    }
    // firing breaks cloak (and consumes the guaranteed crit)
    if (this.player.buffs.cloakCrit || this.player.buffs.cloak > 0) {
      this.player.buffs.cloakCrit = false;
      this.player.buffs.cloak = 0;
      this.player.setCloaked(false);
    }

    this.recoil = 1;
    this.game.effects.muzzleFlash(origin, dir, def.color);
    this.game.audio.shoot(def.id);
    this.game.shake(def.id === 'rocket' ? 0.25 : def.id === 'shotgun' ? 0.18 : 0.05);
    return true;
  }

  update(dt) {
    this.cooldown -= dt;
    // weapon recoil animation
    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dt * 9);
      this.weaponMesh.position.z = -this.recoil * 0.22;
    }
  }

  dispose() {
    if (this.weaponMesh) {
      this.weaponMesh.traverse((o) => {
        if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
      });
    }
  }
}

// simulate all live projectiles (player + turret)
export function updateProjectiles(game, dt) {
  const arr = game.projectiles;
  for (let i = arr.length - 1; i >= 0; i--) {
    const p = arr[i];
    p.update(dt);
    if (p.dead) {
      p.dispose();
      arr.splice(i, 1);
    }
  }
}
