// ============ particles, floating combat text, shockwaves, lightning ============
import * as THREE from 'three';
import { worldToScreen, randRange, el } from './utils.js';

const MAX_PARTICLES = 3000;

export class EffectsManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.floaterRoot = document.getElementById('floaters');
    this.floaters = [];
    this.shockwaves = [];
    this.lightnings = [];
    this.flashes = [];

    // --- pooled GPU particle system (THREE.Points) ---
    this.pCount = MAX_PARTICLES;
    this.pPos = new Float32Array(this.pCount * 3);
    this.pCol = new Float32Array(this.pCount * 3);
    this.pVel = new Float32Array(this.pCount * 3);
    this.pLife = new Float32Array(this.pCount);     // remaining life
    this.pMaxLife = new Float32Array(this.pCount);
    this.pGravity = new Float32Array(this.pCount);
    this.pCursor = 0;
    this.pActive = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    // hide everything initially far below the map
    for (let i = 0; i < this.pCount; i++) this.pPos[i * 3 + 1] = -999;

    const mat = new THREE.PointsMaterial({
      size: 0.42,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this._swGeo = new THREE.RingGeometry(0.9, 1.0, 48);
    this._tmpColor = new THREE.Color();
  }

  // ---------- particles ----------
  spawnParticle(x, y, z, vx, vy, vz, color, life, gravity = -9) {
    const i = this.pCursor;
    this.pCursor = (this.pCursor + 1) % this.pCount;
    this.pPos[i * 3] = x; this.pPos[i * 3 + 1] = y; this.pPos[i * 3 + 2] = z;
    this.pVel[i * 3] = vx; this.pVel[i * 3 + 1] = vy; this.pVel[i * 3 + 2] = vz;
    this._tmpColor.set(color);
    this.pCol[i * 3] = this._tmpColor.r; this.pCol[i * 3 + 1] = this._tmpColor.g; this.pCol[i * 3 + 2] = this._tmpColor.b;
    this.pLife[i] = life;
    this.pMaxLife[i] = life;
    this.pGravity[i] = gravity;
  }

  burst(pos, { color = 0xffaa33, count = 14, speed = 7, upward = 4, life = 0.6, gravity = -12 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.spawnParticle(
        pos.x, pos.y, pos.z,
        Math.sin(a) * s, randRange(0.2, 1) * upward, Math.cos(a) * s,
        color, life * randRange(0.6, 1.2), gravity
      );
    }
  }

  muzzleFlash(pos, dir, color = 0xffd27a) {
    for (let i = 0; i < 5; i++) {
      const spread = 0.35;
      this.spawnParticle(
        pos.x, pos.y, pos.z,
        dir.x * randRange(6, 13) + randRange(-spread, spread) * 8,
        randRange(-1, 2.5),
        dir.z * randRange(6, 13) + randRange(-spread, spread) * 8,
        color, randRange(0.05, 0.14), 0
      );
    }
  }

  hitSpark(pos, color = 0xffe08a) {
    this.burst(pos, { color, count: 7, speed: 5, upward: 3.5, life: 0.35 });
  }

  bloodBurst(pos, color = 0x8bff5a) {
    this.burst(pos, { color, count: 12, speed: 6, upward: 4.5, life: 0.5 });
  }

  deathBurst(pos, color = 0x8bff5a) {
    this.burst(pos, { color, count: 26, speed: 9, upward: 6, life: 0.8 });
    this.burst(pos, { color: 0x222222, count: 8, speed: 3, upward: 5, life: 1.0, gravity: -4 });
  }

  explosion(pos, radius = 3.5, color = 0xff8a3d) {
    this.burst(pos, { color, count: 42, speed: radius * 4.2, upward: radius * 2.6, life: 0.8 });
    this.burst(pos, { color: 0xfff2ae, count: 18, speed: radius * 2.2, upward: radius * 2, life: 0.4 });
    this.burst(pos, { color: 0x333333, count: 14, speed: radius * 1.5, upward: radius * 3.2, life: 1.4, gravity: -3 });
    this.shockwave(pos, radius, color);
    this.flash(pos, color, radius * 3.2, 0.28);
  }

  levelUpBurst(pos) {
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      this.spawnParticle(
        pos.x + Math.sin(a) * 0.8, pos.y + 0.2, pos.z + Math.cos(a) * 0.8,
        Math.sin(a) * 3, randRange(6, 11), Math.cos(a) * 3,
        0xb98cff, randRange(0.7, 1.3), -6
      );
    }
    this.shockwave(pos, 4, 0xb98cff);
  }

  healBurst(pos) {
    this.burst(pos, { color: 0x6dff8a, count: 16, speed: 3, upward: 6, life: 0.9, gravity: -2 });
  }

  // ---------- shockwave ring ----------
  shockwave(pos, radius = 3.5, color = 0xffaa55, dur = 0.45) {
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this._swGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.12, pos.z);
    mesh.scale.setScalar(0.4);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, mat, t: 0, dur, radius });
  }

  // ---------- point light flash ----------
  flash(pos, color = 0xffaa55, intensity = 8, dur = 0.2) {
    if (this.flashes.length > 6) return; // cap live lights
    const light = new THREE.PointLight(color, intensity, 22, 1.8);
    light.position.set(pos.x, 2.5, pos.z);
    this.scene.add(light);
    this.flashes.push({ light, t: 0, dur, intensity });
  }

  // ---------- lightning arc (tesla) ----------
  lightning(from, to, color = 0x9adfff) {
    const pts = [];
    const seg = 7;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const x = from.x + (to.x - from.x) * t + (i > 0 && i < seg ? randRange(-0.5, 0.5) : 0);
      const y = from.y + (to.y - from.y) * t + (i > 0 && i < seg ? randRange(-0.35, 0.5) : 0);
      const z = from.z + (to.z - from.z) * t + (i > 0 && i < seg ? randRange(-0.5, 0.5) : 0);
      pts.push(new THREE.Vector3(x, y, z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.lightnings.push({ line, mat, geo, t: 0, dur: 0.16 });
  }

  // ---------- floating combat text (DOM) ----------
  floatText(pos, text, cls = '', { rise = 42, dur = 0.85 } = {}) {
    if (this.floaters.length > 60) return;
    const node = el('div', 'floater ' + cls, this.floaterRoot, text);
    this.floaters.push({
      node, pos: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z),
      t: 0, dur, rise,
      drift: randRange(-14, 14),
    });
  }

  damageNumber(pos, amount, crit = false) {
    this.floatText(pos, Math.round(amount).toString(), crit ? 'crit' : '', { dur: crit ? 1 : 0.75 });
  }

  // ---------- frame update ----------
  update(dt) {
    // particles
    for (let i = 0; i < this.pCount; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        this.pPos[i * 3 + 1] = -999;
        continue;
      }
      this.pVel[i * 3 + 1] += this.pGravity[i] * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
      if (this.pPos[i * 3 + 1] < 0.03) {
        this.pPos[i * 3 + 1] = 0.03;
        this.pVel[i * 3 + 1] *= -0.35;
        this.pVel[i * 3] *= 0.7;
        this.pVel[i * 3 + 2] *= 0.7;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;

    // shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.t += dt;
      const k = s.t / s.dur;
      if (k >= 1) {
        this.scene.remove(s.mesh);
        s.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      s.mesh.scale.setScalar(0.4 + k * s.radius);
      s.mat.opacity = 0.85 * (1 - k);
    }

    // lightning
    for (let i = this.lightnings.length - 1; i >= 0; i--) {
      const l = this.lightnings[i];
      l.t += dt;
      if (l.t >= l.dur) {
        this.scene.remove(l.line);
        l.geo.dispose();
        l.mat.dispose();
        this.lightnings.splice(i, 1);
        continue;
      }
      l.mat.opacity = 0.95 * (1 - l.t / l.dur);
    }

    // light flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t >= f.dur) {
        this.scene.remove(f.light);
        this.flashes.splice(i, 1);
        continue;
      }
      f.light.intensity = f.intensity * (1 - f.t / f.dur);
    }

    // floaters
    const screen = {};
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      if (f.t >= f.dur) {
        f.node.remove();
        this.floaters.splice(i, 1);
        continue;
      }
      const k = f.t / f.dur;
      const s = worldToScreen(f.pos, this.camera, screen);
      if (!s) { f.node.style.opacity = '0'; continue; }
      f.node.style.left = (s.x + f.drift * k) + 'px';
      f.node.style.top = (s.y - f.rise * k) + 'px';
      f.node.style.opacity = String(k > 0.6 ? (1 - k) / 0.4 : 1);
    }
  }

  dispose() {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
    for (const s of this.shockwaves) { this.scene.remove(s.mesh); s.mat.dispose(); }
    for (const l of this.lightnings) { this.scene.remove(l.line); l.geo.dispose(); l.mat.dispose(); }
    for (const f of this.flashes) this.scene.remove(f.light);
    this._swGeo.dispose();
    this.floaterRoot.innerHTML = '';
    this.floaters = [];
    this.shockwaves = [];
    this.lightnings = [];
    this.flashes = [];
  }
}
