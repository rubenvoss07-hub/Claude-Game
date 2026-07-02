// ============ tower-defense building system: placement, turrets, traps ============
import * as THREE from 'three';
import { dist2D, dist2DSq, clamp, angleTo, lerpAngle, damp } from './utils.js';
import { Projectile } from './weapons.js';
import { PLAY_RADIUS, GATE_DISTANCE } from './world.js';

export const CELL = 2; // build grid cell size

export const BUILDING_DEFS = [
  {
    id: 'wall', name: 'Barricade', icon: '🧱', cost: 10, hp: 380, colRadius: 1.15,
    desc: 'Cheap and tough. Funnel enemies away from the core.',
  },
  {
    id: 'turret', name: 'Gun Turret', icon: '🗼', cost: 40, hp: 170, colRadius: 0.95,
    range: 15, fireRate: 2.4, damage: 11,
    desc: 'Automatically shoots the nearest enemy.',
  },
  {
    id: 'tesla', name: 'Tesla Coil', icon: '⚡', cost: 65, hp: 130, colRadius: 0.85,
    range: 8.5, fireRate: 0.75, damage: 20, chains: 4,
    desc: 'Chains lightning between nearby enemies.',
  },
  {
    id: 'frost', name: 'Frost Emitter', icon: '❄️', cost: 30, hp: 110, colRadius: 0.85,
    range: 5.5, slow: 0.5,
    desc: 'Slows all enemies in its aura by 50%.',
  },
  {
    id: 'mine', name: 'Prox Mine', icon: '💣', cost: 15, hp: 60, colRadius: 0.5,
    damage: 95, aoe: 3.6, noBlock: true,
    desc: 'Explodes when an enemy steps close. Single use.',
  },
  {
    id: 'harvester', name: 'Scrap Rig', icon: '⚙️', cost: 50, hp: 150, colRadius: 0.95,
    income: 5, interval: 5,
    desc: 'Generates +5 scrap every 5 seconds.',
  },
];

// synthetic weapon defs used by turret projectiles
const TURRET_WEAPON = {
  id: 'turretgun', color: 0xffc65c, damage: 1, fireRate: 1,
  projSpeed: 55, spread: 0, pellets: 1,
};
const SENTRY_DEF = {
  id: 'sentry', name: 'Sentry', icon: '🤖', cost: 0, hp: 90, colRadius: 0.7,
  range: 13, fireRate: 3.2, damage: 9, temp: true, life: 14,
};

function makeBuildingMesh(def, mats) {
  const g = new THREE.Group();
  const steel = mats.steel, dark = mats.dark, glow = mats.glow, gold = mats.gold, ice = mats.ice;
  const M = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };

  switch (def.id) {
    case 'wall': {
      M(new THREE.BoxGeometry(2, 1.9, 0.9), steel, 0, 0.95, 0);
      M(new THREE.BoxGeometry(0.5, 0.4, 1.0), dark, -0.7, 2.05, 0);
      M(new THREE.BoxGeometry(0.5, 0.4, 1.0), dark, 0.05, 2.05, 0);
      M(new THREE.BoxGeometry(0.5, 0.4, 1.0), dark, 0.75, 2.05, 0);
      break;
    }
    case 'turret': {
      M(new THREE.CylinderGeometry(0.85, 1.05, 0.7, 8), dark, 0, 0.35, 0);
      const head = new THREE.Group();
      head.position.y = 1.1;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.6, 1.0), steel);
      box.castShadow = true;
      head.add(box);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6), dark);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.05, 0.85);
      head.add(barrel);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.1), glow);
      lamp.position.set(0, 0.28, 0.3);
      head.add(lamp);
      g.add(head);
      g.userData.head = head;
      break;
    }
    case 'tesla': {
      M(new THREE.CylinderGeometry(0.55, 0.75, 0.5, 8), dark, 0, 0.25, 0);
      M(new THREE.CylinderGeometry(0.16, 0.3, 1.8, 6), steel, 0, 1.4, 0);
      const orb = M(new THREE.SphereGeometry(0.45, 10, 8), glow, 0, 2.6, 0);
      g.userData.orb = orb;
      break;
    }
    case 'frost': {
      M(new THREE.CylinderGeometry(0.7, 0.85, 0.5, 6), dark, 0, 0.25, 0);
      const crys = M(new THREE.OctahedronGeometry(0.55, 0), ice, 0, 1.15, 0);
      g.userData.orb = crys;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(def.range - 0.15, def.range, 40),
        new THREE.MeshBasicMaterial({
          color: 0x8ae8ff, transparent: true, opacity: 0.22,
          side: THREE.DoubleSide, depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.1;
      g.add(ring);
      g.userData.ring = ring;
      break;
    }
    case 'mine': {
      M(new THREE.CylinderGeometry(0.5, 0.6, 0.22, 8), dark, 0, 0.11, 0);
      const light = M(new THREE.SphereGeometry(0.13, 6, 5), glow, 0, 0.28, 0);
      g.userData.blinker = light;
      break;
    }
    case 'harvester': {
      M(new THREE.BoxGeometry(1.5, 1.1, 1.5), steel, 0, 0.55, 0);
      M(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 6), dark, 0.4, 1.5, 0.4);
      const dish = M(new THREE.ConeGeometry(0.5, 0.35, 8), gold, 0.4, 2.0, 0.4);
      dish.rotation.x = 0.6;
      g.userData.dish = dish;
      const gear = M(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 8), gold, -0.35, 1.15, -0.2);
      gear.rotation.x = Math.PI / 2;
      g.userData.gear = gear;
      break;
    }
    case 'sentry': {
      M(new THREE.ConeGeometry(0.5, 0.6, 4), dark, 0, 0.3, 0);
      const head = new THREE.Group();
      head.position.y = 0.95;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), steel);
      head.add(dome);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 6), dark);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0, 0.5);
      head.add(barrel);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), glow);
      eye.position.set(0, 0.12, 0.32);
      head.add(eye);
      g.add(head);
      g.userData.head = head;
      break;
    }
  }
  return g;
}

let buildingSeq = 0;

export class Building {
  constructor(manager, def, pos, rotY = 0) {
    this.manager = manager;
    this.game = manager.game;
    this.id = ++buildingSeq;
    this.def = def;
    this.alive = true;
    this.hp = def.hp;
    this.maxHp = def.hp;
    this.fireCooldown = Math.random() * 0.5;
    this.incomeTimer = def.interval || 0;
    this.life = def.life || Infinity;

    this.mesh = makeBuildingMesh(def, manager.mats);
    this.mesh.position.copy(pos);
    this.mesh.rotation.y = rotY;
    this.game.scene.add(this.mesh);

    // spawn pop animation
    this.spawnScale = 0;
  }

  takeDamage(amount) {
    if (!this.alive) return;
    this.hp -= amount;
    this.game.effects.hitSpark(
      this.mesh.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xffb36a);
    if (this.hp <= 0) this.destroy(false);
  }

  destroy(sold) {
    if (!this.alive) return;
    this.alive = false;
    if (!sold) {
      this.game.effects.explosion(this.mesh.position, 1.6, 0x8a94a8);
      this.game.audio.explosion();
    }
    this.manager.remove(this);
  }

  update(dt) {
    const g = this.game;

    if (this.spawnScale < 1) {
      this.spawnScale = Math.min(1, this.spawnScale + dt * 5);
      const s = 0.4 + 0.6 * this.spawnScale;
      this.mesh.scale.setScalar(s);
    }

    // temp buildings (sentry) expire
    if (this.life !== Infinity) {
      this.life -= dt;
      if (this.life <= 0) {
        this.game.effects.burst(this.mesh.position, { color: 0x9adfff, count: 10, speed: 4, upward: 3, life: 0.5 });
        this.destroy(true);
        return;
      }
      if (this.life < 3) this.mesh.visible = Math.sin(g.time * 12) > -0.4; // expiring blink
    }

    // damaged smoke
    if (this.hp < this.maxHp * 0.4 && Math.random() < dt * 6) {
      const p = this.mesh.position;
      g.effects.spawnParticle(p.x, 1.6, p.z, 0, 1.6, 0, 0x333333, 0.9, -0.5);
    }

    const def = this.def;
    switch (def.id) {
      case 'turret':
      case 'sentry': {
        this.fireCooldown -= dt;
        const target = this._nearestEnemy(def.range);
        if (target) {
          const head = this.mesh.userData.head;
          const a = angleTo(this.mesh.position, target.position) - this.mesh.rotation.y;
          head.rotation.y = lerpAngle(head.rotation.y, a, damp(12, dt));
          if (this.fireCooldown <= 0) {
            this.fireCooldown = 1 / def.fireRate;
            const origin = this.mesh.position.clone();
            origin.y = def.id === 'sentry' ? 1.0 : 1.2;
            const dir = new THREE.Vector3(
              target.position.x - origin.x, 0, target.position.z - origin.z).normalize();
            const dmgMul = def.damage
              * g.player.mods.turretDamage
              * (g.player.charDef.stats.turretDamageMul || 1);
            g.projectiles.push(
              new Projectile(g, TURRET_WEAPON, origin, dir, dmgMul, { source: 'turret' }));
            g.audio.turretShoot();
          }
        }
        break;
      }
      case 'tesla': {
        this.fireCooldown -= dt;
        const orb = this.mesh.userData.orb;
        orb.rotation.y += dt * 3;
        if (this.fireCooldown <= 0) {
          const targets = this._enemiesInRange(def.range, def.chains);
          if (targets.length) {
            this.fireCooldown = 1 / def.fireRate;
            let from = this.mesh.position.clone();
            from.y = 2.6;
            const dmgMul = g.player.mods.turretDamage * (g.player.charDef.stats.turretDamageMul || 1);
            for (const t of targets) {
              const to = t.position.clone();
              to.y = 1.2;
              g.effects.lightning(from, to);
              g.damageEnemy(t, def.damage * dmgMul, { source: 'turret' });
              from = to;
            }
            g.audio.tesla();
          }
        }
        break;
      }
      case 'frost': {
        const orb = this.mesh.userData.orb;
        orb.rotation.y += dt * 1.5;
        orb.position.y = 1.15 + Math.sin(g.time * 2.2) * 0.12;
        this.mesh.userData.ring.rotation.z += dt * 0.4;
        for (const e of g.enemies) {
          if (!e.dead && dist2D(e.position, this.mesh.position) < def.range) {
            e.applySlow(def.slow, 0.35);
            if (Math.random() < dt * 3) {
              g.effects.spawnParticle(
                e.position.x, 0.5, e.position.z, 0, 1.2, 0, 0x8ae8ff, 0.5, -0.5);
            }
          }
        }
        break;
      }
      case 'mine': {
        const blinker = this.mesh.userData.blinker;
        blinker.material.emissiveIntensity = 1.5 + Math.sin(g.time * 8) * 1.4;
        for (const e of g.enemies) {
          if (!e.dead && dist2D(e.position, this.mesh.position) < 1.6 + e.radius) {
            g.explode(this.mesh.position, def.aoe, def.damage, { source: 'turret' });
            this.destroy(true); // no secondary explosion effect
            return;
          }
        }
        break;
      }
      case 'harvester': {
        this.mesh.userData.gear.rotation.y += dt * 2.2;
        this.mesh.userData.dish.rotation.y += dt * 0.8;
        this.incomeTimer -= dt;
        if (this.incomeTimer <= 0) {
          this.incomeTimer = def.interval;
          g.addScrap(def.income, this.mesh.position.clone().add(new THREE.Vector3(0, 2.4, 0)));
        }
        break;
      }
    }
  }

  _nearestEnemy(range) {
    let best = null, bestD = range * range;
    for (const e of this.game.enemies) {
      if (e.dead) continue;
      const d = dist2DSq(e.position, this.mesh.position);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  _enemiesInRange(range, max) {
    const out = [];
    for (const e of this.game.enemies) {
      if (e.dead) continue;
      if (dist2D(e.position, this.mesh.position) < range) {
        out.push(e);
        if (out.length >= max) break;
      }
    }
    return out;
  }

  dispose() {
    this.game.scene.remove(this.mesh);
    this.mesh.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        // ring/bar materials are per-instance; shared mats are disposed by the manager
        if (o.material && !this.manager.sharedMats.has(o.material)) o.material.dispose();
      }
    });
  }
}

export class BuildManager {
  constructor(game) {
    this.game = game;
    this.buildings = [];
    this.grid = new Map(); // "cx,cz" -> building
    this.active = false;
    this.selected = 0;
    this.ghostRot = 0;
    this.ghost = null;
    this.ghostValid = false;

    // shared materials
    this.mats = {
      steel: new THREE.MeshStandardMaterial({ color: 0x7d8a99, roughness: 0.55, metalness: 0.45, flatShading: true }),
      dark: new THREE.MeshStandardMaterial({ color: 0x323a45, roughness: 0.7, metalness: 0.3, flatShading: true }),
      glow: new THREE.MeshStandardMaterial({ color: 0xffc65c, emissive: 0xffa63d, emissiveIntensity: 1.8 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.5, metalness: 0.6, flatShading: true }),
      ice: new THREE.MeshStandardMaterial({
        color: 0x9aeaff, emissive: 0x3db8d9, emissiveIntensity: 1.2, roughness: 0.3, flatShading: true,
      }),
    };
    this.sharedMats = new Set(Object.values(this.mats));

    this.ghostMatValid = new THREE.MeshBasicMaterial({
      color: 0x6dff8a, transparent: true, opacity: 0.45, depthWrite: false,
    });
    this.ghostMatInvalid = new THREE.MeshBasicMaterial({
      color: 0xff5964, transparent: true, opacity: 0.45, depthWrite: false,
    });

    // grid helper shown during build mode
    const gridHelper = new THREE.GridHelper(PLAY_RADIUS * 2, PLAY_RADIUS, 0x4de8ff, 0x1b4a56);
    gridHelper.material.transparent = true;
    gridHelper.material.opacity = 0.16;
    gridHelper.position.y = 0.05;
    gridHelper.visible = false;
    game.scene.add(gridHelper);
    this.gridHelper = gridHelper;

    this.SENTRY_DEF = SENTRY_DEF;
  }

  get selectedDef() { return BUILDING_DEFS[this.selected]; }

  costOf(def) {
    const disc = this.game.player.charDef.stats.buildDiscount || 1;
    return Math.round(def.cost * disc);
  }

  toggle() {
    if (this.active) this.exit();
    else this.enter();
  }

  enter() {
    if (this.game.state !== 'playing') return;
    this.active = true;
    this.gridHelper.visible = true;
    document.body.classList.add('build-mode');
    this._makeGhost();
    // on touch, start the ghost just ahead of the player instead of a stale cursor point
    if (this.game.touch?.enabled) {
      const p = this.game.player.mesh.position;
      const d = this.game.player.getAimDir();
      const seed = new THREE.Vector3(p.x + d.x * 4, 0, p.z + d.z * 4);
      this.game.input.mouseWorld.copy(seed);
      seed.project(this.game.camera);
      this.game.input.ndc.set(seed.x, seed.y);
    }
    this.game.hud.refreshBuildBar();
    this.game.audio.uiClick();
  }

  exit() {
    this.active = false;
    this.gridHelper.visible = false;
    document.body.classList.remove('build-mode');
    this._removeGhost();
  }

  select(i) {
    if (i < 0 || i >= BUILDING_DEFS.length) return;
    this.selected = i;
    this._makeGhost();
    this.game.hud.refreshBuildBar();
    this.game.audio.uiClick();
  }

  rotate() {
    this.ghostRot = (this.ghostRot + Math.PI / 2) % (Math.PI * 2);
    if (this.ghost) this.ghost.rotation.y = this.ghostRot;
  }

  _removeGhost() {
    if (this.ghost) {
      this.game.scene.remove(this.ghost);
      this.ghost.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      this.ghost = null;
    }
  }

  _makeGhost() {
    this._removeGhost();
    const def = this.selectedDef;
    this.ghost = makeBuildingMesh(def, this.mats);
    // swap all materials for the translucent ghost material
    this.ghost.traverse((o) => {
      if (o.isMesh) {
        o.material = this.ghostMatValid;
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    this.ghost.rotation.y = this.ghostRot;
    this.game.scene.add(this.ghost);
  }

  cellKey(cx, cz) { return cx + ',' + cz; }

  snap(pos) {
    const cx = Math.round(pos.x / CELL);
    const cz = Math.round(pos.z / CELL);
    return { cx, cz, x: cx * CELL, z: cz * CELL };
  }

  isValidCell(cx, cz) {
    const x = cx * CELL, z = cz * CELL;
    if (Math.abs(x) > PLAY_RADIUS - 2 || Math.abs(z) > PLAY_RADIUS - 2) return false;
    if (this.grid.has(this.cellKey(cx, cz))) return false;
    if (Math.sqrt(x * x + z * z) < 7.5) return false; // core platform
    // keep spawn portals clear
    for (const gx of [[0, -GATE_DISTANCE], [0, GATE_DISTANCE], [-GATE_DISTANCE, 0], [GATE_DISTANCE, 0]]) {
      const dx = x - gx[0], dz = z - gx[1];
      if (dx * dx + dz * dz < 36) return false;
    }
    // not on top of the player
    if (dist2D({ x, z }, this.game.player.mesh.position) < 1.6) return false;
    return true;
  }

  update(dt) {
    for (const b of this.buildings) b.update(dt);

    if (this.active && this.ghost) {
      const mw = this.game.input.mouseWorld;
      if (mw) {
        const s = this.snap(mw);
        this.ghost.position.set(s.x, 0, s.z);
        this.ghostValid = this.isValidCell(s.cx, s.cz);
        const affordable = this.game.scrap >= this.costOf(this.selectedDef);
        const mat = this.ghostValid && affordable ? this.ghostMatValid : this.ghostMatInvalid;
        this.ghost.traverse((o) => { if (o.isMesh) o.material = mat; });
      }
    }
  }

  // returns true if placement happened
  tryPlace() {
    const mw = this.game.input.mouseWorld;
    if (!mw) return false;
    const s = this.snap(mw);
    const def = this.selectedDef;
    const cost = this.costOf(def);
    if (!this.isValidCell(s.cx, s.cz)) {
      this.game.audio.error();
      return false;
    }
    if (this.game.scrap < cost) {
      this.game.audio.error();
      this.game.hud.flashScrap();
      return false;
    }
    this.game.spendScrap(cost);
    const b = new Building(this, def, new THREE.Vector3(s.x, 0, s.z), this.ghostRot);
    b.cell = this.cellKey(s.cx, s.cz);
    this.buildings.push(b);
    this.grid.set(b.cell, b);
    this.game.audio.build();
    this.game.effects.burst(b.mesh.position, {
      color: 0xffc65c, count: 12, speed: 4, upward: 4, life: 0.5,
    });
    this.game.stats.built++;
    this.game.hud.refreshBuildBar();
    return true;
  }

  // sell the building under the cursor (right-click in build mode)
  trySell() {
    const mw = this.game.input.mouseWorld;
    if (!mw) return false;
    const b = this.buildingAt(mw, 0.4);
    if (!b || b.def.temp) return false;
    const refund = Math.round(this.costOf(b.def) * 0.6);
    this.game.addScrap(refund, b.mesh.position.clone().add(new THREE.Vector3(0, 2, 0)));
    b.destroy(true);
    this.game.audio.sell();
    return true;
  }

  // used by the engineer's sentry ability
  placeSentry(pos) {
    const b = new Building(this, SENTRY_DEF, pos.clone().setY(0), 0);
    this.buildings.push(b); // sentries do not occupy grid cells
    return b;
  }

  remove(building) {
    const i = this.buildings.indexOf(building);
    if (i >= 0) this.buildings.splice(i, 1);
    if (building.cell) this.grid.delete(building.cell);
    building.dispose();
    this.game.hud.refreshBuildBar();
  }

  // circle-vs-buildings collision; pushes pos out, returns a blocking building
  resolveCollision(pos, radius) {
    let blocker = null;
    for (const b of this.buildings) {
      if (!b.alive || b.def.noBlock) continue;
      const r = b.def.colRadius + radius;
      const dx = pos.x - b.mesh.position.x;
      const dz = pos.z - b.mesh.position.z;
      const dsq = dx * dx + dz * dz;
      if (dsq < r * r && dsq > 0.0001) {
        const d = Math.sqrt(dsq);
        pos.x = b.mesh.position.x + (dx / d) * r;
        pos.z = b.mesh.position.z + (dz / d) * r;
        blocker = b;
      }
    }
    return blocker;
  }

  buildingAt(pos, extra = 0) {
    for (const b of this.buildings) {
      if (!b.alive) continue;
      const r = b.def.colRadius + extra;
      if (dist2DSq(pos, b.mesh.position) < r * r) return b;
    }
    return null;
  }

  healAll(pos, radius, amount) {
    let healed = 0;
    for (const b of this.buildings) {
      if (!b.alive) continue;
      if (dist2D(pos, b.mesh.position) < radius && b.hp < b.maxHp) {
        b.hp = Math.min(b.maxHp, b.hp + amount);
        this.game.effects.healBurst(b.mesh.position);
        healed++;
      }
    }
    return healed;
  }

  dispose() {
    for (const b of [...this.buildings]) {
      b.alive = false;
      b.dispose();
    }
    this.buildings = [];
    this.grid.clear();
    this._removeGhost();
    this.game.scene.remove(this.gridHelper);
    this.gridHelper.material.dispose();
    this.gridHelper.geometry.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    this.ghostMatValid.dispose();
    this.ghostMatInvalid.dispose();
  }
}
