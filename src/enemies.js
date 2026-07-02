// ============ enemy types, AI, ranged enemy projectiles ============
import * as THREE from 'three';
import { dist2D, dist2DSq, angleTo, lerpAngle, damp, randRange, clamp } from './utils.js';
import { PLAY_RADIUS, CORE_RADIUS } from './world.js';

export const ENEMY_TYPES = {
  grunt: {
    id: 'grunt', name: 'Husk',
    hp: 42, speed: 6.4, damage: 9, attackRate: 1.1, radius: 0.65,
    xp: 8, scrap: 4, aggro: 11,
    color: 0x7ac74f, eyeColor: 0xd6ff4d, scale: 1,
  },
  runner: {
    id: 'runner', name: 'Skitter',
    hp: 26, speed: 11.5, damage: 6, attackRate: 1.4, radius: 0.55,
    xp: 10, scrap: 5, aggro: 15,
    color: 0xc9e04a, eyeColor: 0xfff84d, scale: 0.82,
  },
  spitter: {
    id: 'spitter', name: 'Lobber',
    hp: 55, speed: 5.2, damage: 11, attackRate: 0.55, radius: 0.8,
    xp: 16, scrap: 8, aggro: 18, ranged: true, range: 13,
    color: 0x38d4b0, eyeColor: 0x8afff0, scale: 1.05,
  },
  brute: {
    id: 'brute', name: 'Mauler',
    hp: 220, speed: 3.9, damage: 26, attackRate: 0.6, radius: 1.15,
    xp: 25, scrap: 12, aggro: 10,
    color: 0x9257d6, eyeColor: 0xe0b3ff, scale: 1.55,
  },
  boss: {
    id: 'boss', name: 'OVERLORD',
    hp: 1400, speed: 3.2, damage: 45, attackRate: 0.45, radius: 2.1,
    xp: 150, scrap: 60, aggro: 22, boss: true,
    color: 0xd63b5f, eyeColor: 0xff8a9d, scale: 2.6,
  },
};

// shared geometries (built lazily, never disposed per-enemy)
const geoCache = {};
function G(key, make) {
  if (!geoCache[key]) geoCache[key] = make();
  return geoCache[key];
}

function buildEnemyMesh(type) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: type.color, roughness: 0.7, flatShading: true });
  const darkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(type.color).multiplyScalar(0.45), roughness: 0.8, flatShading: true,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: type.eyeColor, emissive: type.eyeColor, emissiveIntensity: 2.4,
  });
  const mats = [bodyMat, darkMat, eyeMat];

  // hunched body
  const body = new THREE.Mesh(G('e-body', () => new THREE.SphereGeometry(0.62, 7, 6)), bodyMat);
  body.position.y = 1.0;
  body.scale.set(1, 1.15, 0.9);
  body.castShadow = true;
  group.add(body);

  // head
  const head = new THREE.Mesh(G('e-head', () => new THREE.SphereGeometry(0.34, 6, 5)), darkMat);
  head.position.set(0, 1.62, 0.3);
  group.add(head);

  // eyes
  const eyeGeo = G('e-eye', () => new THREE.SphereGeometry(0.09, 5, 4));
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.13, 1.68, 0.56);
  group.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.13, 1.68, 0.56);
  group.add(eyeR);

  // claw arms
  const armGeo = G('e-arm', () => {
    const g = new THREE.ConeGeometry(0.16, 0.95, 5);
    g.translate(0, -0.45, 0);
    return g;
  });
  const armL = new THREE.Mesh(armGeo, darkMat);
  armL.position.set(-0.62, 1.25, 0.15);
  armL.rotation.z = 0.5;
  armL.rotation.x = -0.5;
  group.add(armL);
  const armR = new THREE.Mesh(armGeo, darkMat);
  armR.position.set(0.62, 1.25, 0.15);
  armR.rotation.z = -0.5;
  armR.rotation.x = -0.5;
  group.add(armR);

  // stub legs
  const legGeo = G('e-leg', () => {
    const g = new THREE.BoxGeometry(0.22, 0.55, 0.28);
    g.translate(0, -0.275, 0);
    return g;
  });
  const legL = new THREE.Mesh(legGeo, darkMat);
  legL.position.set(-0.25, 0.55, 0);
  group.add(legL);
  const legR = new THREE.Mesh(legGeo, darkMat);
  legR.position.set(0.25, 0.55, 0);
  group.add(legR);

  // spikes for brutes/bosses
  if (type.id === 'brute' || type.id === 'boss') {
    const spikeGeo = G('e-spike', () => new THREE.ConeGeometry(0.13, 0.55, 4));
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(spikeGeo, darkMat);
      s.position.set(randRange(-0.35, 0.35), 1.35 + i * 0.14, -0.4);
      s.rotation.x = -0.9;
      group.add(s);
    }
  }
  if (type.id === 'boss') {
    const crown = new THREE.Mesh(G('e-crown', () => new THREE.ConeGeometry(0.2, 0.7, 4)), eyeMat);
    crown.position.set(0, 2.1, 0.15);
    group.add(crown);
  }
  if (type.id === 'spitter') {
    // bloated sac
    const sac = new THREE.Mesh(G('e-sac', () => new THREE.SphereGeometry(0.34, 6, 5)), eyeMat);
    sac.position.set(0, 0.95, -0.45);
    group.add(sac);
  }

  group.scale.setScalar(type.scale);

  // health bar (billboard planes)
  const barGroup = new THREE.Group();
  barGroup.position.y = 2.3 * type.scale;
  const barBg = new THREE.Mesh(
    G('e-barbg', () => new THREE.PlaneGeometry(1.5, 0.18)),
    new THREE.MeshBasicMaterial({ color: 0x210c10, transparent: true, opacity: 0.85, depthWrite: false })
  );
  const barFg = new THREE.Mesh(
    G('e-barfg', () => {
      const g = new THREE.PlaneGeometry(1.42, 0.11);
      g.translate(0.71, 0, 0); // scale from left edge
      return g;
    }),
    new THREE.MeshBasicMaterial({ color: 0x62e05a, transparent: true, opacity: 0.95, depthWrite: false })
  );
  barFg.position.set(-0.71, 0, 0.01);
  barGroup.add(barBg, barFg);
  barGroup.visible = false;
  group.add(barGroup);
  mats.push(barBg.material, barFg.material);

  return { group, parts: { body, armL, armR, legL, legR, barGroup, barFg }, mats };
}

let enemySeq = 0;

export class Enemy {
  constructor(game, typeId, pos, waveScale = 1) {
    this.game = game;
    this.id = ++enemySeq;
    this.type = ENEMY_TYPES[typeId];
    const built = buildEnemyMesh(this.type);
    this.mesh = built.group;
    this.parts = built.parts;
    this.mats = built.mats;
    this.mesh.position.copy(pos);
    game.scene.add(this.mesh);

    this.maxHp = this.type.hp * waveScale;
    this.hp = this.maxHp;
    this.speed = this.type.speed * randRange(0.9, 1.1);
    this.damage = this.type.damage * (0.85 + waveScale * 0.15);
    this.radius = this.type.radius;
    this.dead = false;

    this.walkPhase = Math.random() * 10;
    this.attackCooldown = randRange(0.2, 0.8);
    this.slowUntil = 0;
    this.slowFactor = 1;
    this.hitFlash = 0;

    // 'core' | 'player' | building instance
    this.target = 'core';
    this.retargetTimer = Math.random() * 0.5;
  }

  get position() { return this.mesh.position; }

  targetInfo() {
    const t = this.target;
    if (t === 'player') {
      return { pos: this.game.player.mesh.position, radius: 0.6, kind: 'player' };
    }
    if (t !== 'core' && t.alive) {
      return { pos: t.mesh.position, radius: t.def.colRadius, kind: 'building', ref: t };
    }
    return { pos: _CORE_POS, radius: CORE_RADIUS, kind: 'core' };
  }

  retarget() {
    const g = this.game;
    const p = this.position;
    const playerVisible = !g.player.dead && g.player.buffs.cloak <= 0;
    const dPlayer = playerVisible ? dist2D(p, g.player.mesh.position) : Infinity;

    if (this.target === 'player') {
      // drop aggro if the player escapes far enough (or cloaks/dies)
      if (dPlayer > this.type.aggro * 1.8) this.target = 'core';
      return;
    }
    if (dPlayer < this.type.aggro) {
      this.target = 'player';
      return;
    }
    // keep bashing a blocking building until it falls
    if (this.target !== 'core' && this.target.alive) return;
    this.target = 'core';
  }

  applySlow(factor, duration) {
    this.slowFactor = Math.min(this.slowFactor === 1 ? factor : this.slowFactor, factor);
    this.slowUntil = Math.max(this.slowUntil, this.game.time + duration);
  }

  update(dt) {
    const g = this.game;
    const pos = this.mesh.position;

    this.retargetTimer -= dt;
    if (this.retargetTimer <= 0) {
      this.retargetTimer = 0.4 + Math.random() * 0.3;
      this.retarget();
    }

    const info = this.targetInfo();
    const distToTarget = dist2D(pos, info.pos);
    const isRanged = this.type.ranged;
    const attackDist = isRanged
      ? this.type.range
      : info.radius + this.radius + 0.35;

    let slowed = 1;
    if (g.time < this.slowUntil) slowed = this.slowFactor;
    else this.slowFactor = 1;

    this.attackCooldown -= dt;

    if (distToTarget > attackDist) {
      // ---- move toward target ----
      const a = angleTo(pos, info.pos);
      const spd = this.speed * slowed;
      pos.x += Math.sin(a) * spd * dt;
      pos.z += Math.cos(a) * spd * dt;
      this.mesh.rotation.y = lerpAngle(this.mesh.rotation.y, a, damp(10, dt));

      // walk animation
      this.walkPhase += dt * spd * 1.6;
      const swing = Math.sin(this.walkPhase) * 0.5;
      this.parts.legL.rotation.x = swing;
      this.parts.legR.rotation.x = -swing;
      this.parts.armL.rotation.x = -0.5 - swing * 0.4;
      this.parts.armR.rotation.x = -0.5 + swing * 0.4;
      this.parts.body.position.y = 1.0 + Math.abs(Math.sin(this.walkPhase)) * 0.08;
    } else {
      // ---- attack ----
      const a = angleTo(pos, info.pos);
      this.mesh.rotation.y = lerpAngle(this.mesh.rotation.y, a, damp(12, dt));
      if (this.attackCooldown <= 0) {
        this.attackCooldown = 1 / this.type.attackRate;
        if (isRanged) {
          this._spit(info);
        } else {
          this._melee(info);
        }
      }
    }

    // buildings block movement; bash the one in the way
    const blocked = g.build.resolveCollision(pos, this.radius);
    if (blocked && this.target === 'core' && blocked.alive) {
      this.target = blocked;
    }

    pos.x = clamp(pos.x, -PLAY_RADIUS - 6, PLAY_RADIUS + 6);
    pos.z = clamp(pos.z, -PLAY_RADIUS - 6, PLAY_RADIUS + 6);

    // hit flash decay
    if (this.hitFlash > 0) {
      this.hitFlash -= dt * 6;
      const f = Math.max(0, this.hitFlash);
      this.mats[0].emissive = this.mats[0].emissive || new THREE.Color();
      this.mats[0].emissive.setRGB(f, f * 0.6, f * 0.6);
      this.mats[0].emissiveIntensity = 1;
    }

    // health bar
    const bar = this.parts.barGroup;
    if (this.hp < this.maxHp) {
      bar.visible = true;
      bar.quaternion.copy(g.camera.quaternion);
      const frac = clamp(this.hp / this.maxHp, 0, 1);
      this.parts.barFg.scale.x = frac;
      this.parts.barFg.material.color.setHSL(frac * 0.33, 0.85, 0.55);
    }
  }

  _melee(info) {
    const g = this.game;
    // lunge animation
    this.parts.armL.rotation.x = -1.6;
    this.parts.armR.rotation.x = -1.6;
    if (info.kind === 'player') {
      // re-check range — player may have dashed away
      if (dist2D(this.position, g.player.mesh.position) < info.radius + this.radius + 0.6) {
        g.player.takeDamage(this.damage);
      }
    } else if (info.kind === 'core') {
      g.damageCore(this.damage);
      g.effects.hitSpark(new THREE.Vector3(this.position.x * 0.7, 2, this.position.z * 0.7), 0x4de8ff);
    } else if (info.kind === 'building' && info.ref.alive) {
      info.ref.takeDamage(this.damage);
    }
  }

  _spit(info) {
    const g = this.game;
    const from = this.position.clone();
    from.y = 1.4 * this.type.scale;
    const to = info.pos.clone();
    to.y = info.kind === 'core' ? 2.5 : 1.0;
    const dir = to.sub(from).normalize();
    g.enemyProjectiles.push(new EnemyProjectile(g, from, dir, this.damage));
    g.audio.spit();
  }

  onDamaged() {
    this.hitFlash = 1;
  }

  die() {
    this.dead = true;
    this.game.scene.remove(this.mesh);
  }

  dispose() {
    for (const m of this.mats) m.dispose();
  }
}

const _CORE_POS = new THREE.Vector3(0, 0, 0);

// ---------- spitter projectile ----------
const spitGeo = new THREE.SphereGeometry(0.22, 6, 5);

export class EnemyProjectile {
  constructor(game, origin, dir, damage) {
    this.game = game;
    this.dir = dir;
    this.speed = 17;
    this.damage = damage;
    this.life = 3;
    this.dead = false;
    this.mat = new THREE.MeshStandardMaterial({
      color: 0x5fffc9, emissive: 0x2bd98a, emissiveIntensity: 2.4,
    });
    this.mesh = new THREE.Mesh(spitGeo, this.mat);
    this.mesh.position.copy(origin);
    game.scene.add(this.mesh);
  }

  update(dt) {
    const p = this.mesh.position;
    p.addScaledVector(this.dir, this.speed * dt);
    this.life -= dt;
    if (this.life <= 0 || p.y < 0) { this.dead = true; return; }

    const g = this.game;
    // hit player
    if (!g.player.dead && dist2DSq(p, g.player.mesh.position) < 0.9 * 0.9 && p.y < 2.4) {
      g.player.takeDamage(this.damage);
      g.effects.hitSpark(p, 0x5fffc9);
      this.dead = true;
      return;
    }
    // hit core
    if (dist2DSq(p, _CORE_POS) < CORE_RADIUS * CORE_RADIUS && p.y < 5) {
      g.damageCore(this.damage);
      g.effects.hitSpark(p, 0x5fffc9);
      this.dead = true;
      return;
    }
    // hit buildings
    const b = g.build.buildingAt(p, 0.3);
    if (b) {
      b.takeDamage(this.damage);
      g.effects.hitSpark(p, 0x5fffc9);
      this.dead = true;
    }
  }

  dispose() {
    this.game.scene.remove(this.mesh);
    this.mat.dispose();
  }
}

// ---------- per-frame enemy bookkeeping (separation + projectiles) ----------
export function updateEnemies(game, dt) {
  const enemies = game.enemies;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.dead) {
      e.dispose();
      enemies.splice(i, 1);
      continue;
    }
    e.update(dt);
  }

  // pairwise separation so enemies do not stack
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j];
      const minD = a.radius + b.radius;
      const dx = b.position.x - a.position.x;
      const dz = b.position.z - a.position.z;
      const dsq = dx * dx + dz * dz;
      if (dsq > 0.0001 && dsq < minD * minD) {
        const d = Math.sqrt(dsq);
        const push = (minD - d) * 0.5;
        const nx = dx / d, nz = dz / d;
        a.position.x -= nx * push; a.position.z -= nz * push;
        b.position.x += nx * push; b.position.z += nz * push;
      }
    }
  }

  // spitter projectiles
  const eps = game.enemyProjectiles;
  for (let i = eps.length - 1; i >= 0; i--) {
    const p = eps[i];
    p.update(dt);
    if (p.dead) {
      p.dispose();
      eps.splice(i, 1);
    }
  }
}
