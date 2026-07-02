// ============ environment: terrain, lighting, base core, spawn portals, decor ============
import * as THREE from 'three';
import { randRange, pick } from './utils.js';

export const WORLD_SIZE = 190;         // ground extent
export const PLAY_RADIUS = 86;          // player/enemy clamp (half-extent, square)
export const CORE_RADIUS = 3.2;         // collision radius of the base core
export const GATE_DISTANCE = 80;        // spawn portal distance from center

function makeGroundTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  // base: dark mossy ground
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.72);
  grad.addColorStop(0, '#2e4632');
  grad.addColorStop(0.55, '#263b2c');
  grad.addColorStop(1, '#16241d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // noise patches
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const r = randRange(2, 14);
    const shade = Math.random();
    ctx.fillStyle = shade > 0.6
      ? `rgba(70, 110, 72, ${randRange(0.04, 0.13)})`
      : `rgba(14, 22, 16, ${randRange(0.05, 0.16)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // subtle tech grid to hint at build cells
  ctx.strokeStyle = 'rgba(120, 200, 190, 0.055)';
  ctx.lineWidth = 1;
  const cells = 48;
  for (let i = 0; i <= cells; i++) {
    const p = (i / cells) * size;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
  }

  // scorch marks / variation
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const r = randRange(14, 44);
    const g2 = ctx.createRadialGradient(x, y, 0, x, y, r);
    g2.addColorStop(0, `rgba(10, 14, 10, ${randRange(0.1, 0.24)})`);
    g2.addColorStop(1, 'rgba(10, 14, 10, 0)');
    ctx.fillStyle = g2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.decor = new THREE.Group();
    this.gates = [];
    this.animated = [];
    this._disposables = [];

    this._setupLights();
    this._setupGround();
    this._setupCore();
    this._setupGates();
    this._setupDecor();
    scene.add(this.decor);
  }

  _track(...objs) { this._disposables.push(...objs); }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0x9fc4e8, 0x243425, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2dc, 2.5);
    sun.position.set(45, 70, 25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -70;
    sun.shadow.camera.right = 70;
    sun.shadow.camera.top = 70;
    sun.shadow.camera.bottom = -70;
    sun.shadow.camera.far = 200;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);
    this.sun = sun;
    // sun follows the camera target so shadows stay crisp near the action
    this.sunAnchor = new THREE.Object3D();
    this.scene.add(this.sunAnchor);
    sun.target = this.sunAnchor;

    const rim = new THREE.DirectionalLight(0x4d7dff, 0.35);
    rim.position.set(-40, 30, -50);
    this.scene.add(rim);

    this.scene.fog = new THREE.Fog(0x0a1218, 60, 210);
    this.scene.background = new THREE.Color(0x0a1218);
  }

  _setupGround() {
    const tex = makeGroundTexture();
    this._track(tex);
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0.02 });
    this._track(geo, mat);
    const ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;

    // outer ring of dark cliffs enclosing the arena
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x232c36, roughness: 0.9, flatShading: true });
    this._track(cliffMat);
    const cliffGeo = new THREE.DodecahedronGeometry(6, 0);
    this._track(cliffGeo);
    const cliffs = new THREE.Group();
    const ringR = PLAY_RADIUS + 10;
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + randRange(-0.05, 0.05);
      const r = ringR + randRange(-2, 7);
      const m = new THREE.Mesh(cliffGeo, cliffMat);
      m.position.set(Math.sin(a) * r, randRange(-1.5, 2.5), Math.cos(a) * r);
      m.scale.set(randRange(0.9, 2.3), randRange(1.1, 2.8), randRange(0.9, 2.3));
      m.rotation.set(randRange(0, 3), randRange(0, 3), randRange(0, 3));
      m.castShadow = true;
      m.receiveShadow = true;
      cliffs.add(m);
    }
    this.scene.add(cliffs);
    this.cliffs = cliffs;
  }

  _setupCore() {
    const group = new THREE.Group();

    // stone platform
    const platGeo = new THREE.CylinderGeometry(4.6, 5.4, 0.7, 8);
    const platMat = new THREE.MeshStandardMaterial({ color: 0x39434f, roughness: 0.8, flatShading: true });
    this._track(platGeo, platMat);
    const plat = new THREE.Mesh(platGeo, platMat);
    plat.position.y = 0.35;
    plat.receiveShadow = true;
    plat.castShadow = true;
    group.add(plat);

    // inner glowing ring
    const ringGeo = new THREE.TorusGeometry(3.4, 0.14, 10, 40);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x4de8ff, emissive: 0x4de8ff, emissiveIntensity: 2.2, roughness: 0.4,
    });
    this._track(ringGeo, ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.78;
    group.add(ring);

    // the crystal itself
    const crysGeo = new THREE.OctahedronGeometry(1.9, 0);
    const crysMat = new THREE.MeshStandardMaterial({
      color: 0x7df3ff, emissive: 0x2bd9f2, emissiveIntensity: 1.6,
      roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.94, flatShading: true,
    });
    this._track(crysGeo, crysMat);
    const crystal = new THREE.Mesh(crysGeo, crysMat);
    crystal.position.y = 3.4;
    crystal.castShadow = true;
    group.add(crystal);
    this.crystal = crystal;
    this.crystalMat = crysMat;

    // small orbiting shards
    this.shards = [];
    const shardGeo = new THREE.TetrahedronGeometry(0.34, 0);
    this._track(shardGeo);
    for (let i = 0; i < 5; i++) {
      const shard = new THREE.Mesh(shardGeo, crysMat);
      group.add(shard);
      this.shards.push({ mesh: shard, phase: (i / 5) * Math.PI * 2, r: 2.9, speed: randRange(0.6, 1.1) });
    }

    const light = new THREE.PointLight(0x4de8ff, 26, 30, 1.6);
    light.position.y = 4;
    group.add(light);
    this.coreLight = light;

    this.scene.add(group);
    this.coreGroup = group;
  }

  _setupGates() {
    const gatePositions = [
      new THREE.Vector3(0, 0, -GATE_DISTANCE),
      new THREE.Vector3(0, 0, GATE_DISTANCE),
      new THREE.Vector3(-GATE_DISTANCE, 0, 0),
      new THREE.Vector3(GATE_DISTANCE, 0, 0),
    ];
    const pillarGeo = new THREE.CylinderGeometry(0.55, 0.8, 6.5, 6);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2c2438, roughness: 0.75, flatShading: true });
    const discGeo = new THREE.CircleGeometry(2.6, 36);
    this._track(pillarGeo, pillarMat, discGeo);

    for (const pos of gatePositions) {
      const g = new THREE.Group();
      g.position.copy(pos);
      g.lookAt(0, 0, 0);

      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(pillarGeo, pillarMat);
        pillar.position.set(side * 3, 3.25, 0);
        pillar.castShadow = true;
        g.add(pillar);
        const capGeo = new THREE.ConeGeometry(0.8, 1.2, 6);
        const capMat = new THREE.MeshStandardMaterial({
          color: 0xb95cff, emissive: 0x8a2be2, emissiveIntensity: 1.8, flatShading: true,
        });
        this._track(capGeo, capMat);
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(side * 3, 7, 0);
        g.add(cap);
      }

      const discMat = new THREE.MeshBasicMaterial({
        color: 0x8a2be2, transparent: true, opacity: 0.55,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      this._track(discMat);
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.y = 3.1;
      g.add(disc);

      const glow = new THREE.PointLight(0x9a4dff, 10, 18, 1.8);
      glow.position.y = 3.5;
      g.add(glow);

      this.scene.add(g);
      this.gates.push({ group: g, disc, discMat, pos: pos.clone() });
    }
  }

  _setupDecor() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.9, flatShading: true });
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x2f5e3a, roughness: 0.85, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x3a7048, roughness: 0.85, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x27503f, roughness: 0.85, flatShading: true }),
    ];
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x55606c, roughness: 0.95, flatShading: true });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x69f7d4, emissive: 0x1fbf94, emissiveIntensity: 1.4, roughness: 0.3, flatShading: true,
    });
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.4, 6);
    const leafGeo = new THREE.IcosahedronGeometry(1.5, 0);
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const crysGeo = new THREE.ConeGeometry(0.42, 1.7, 5);
    this._track(trunkMat, ...leafMats, rockMat, crystalMat, trunkGeo, leafGeo, rockGeo, crysGeo);

    const isClear = (x, z) => {
      // keep spawn lanes and the base area clear
      if (Math.sqrt(x * x + z * z) < 16) return false;
      if (Math.abs(x) < 7 && Math.abs(z) < GATE_DISTANCE + 8) return false;
      if (Math.abs(z) < 7 && Math.abs(x) < GATE_DISTANCE + 8) return false;
      return true;
    };

    for (let i = 0; i < 60; i++) {
      const x = randRange(-PLAY_RADIUS, PLAY_RADIUS);
      const z = randRange(-PLAY_RADIUS, PLAY_RADIUS);
      if (!isClear(x, z)) continue;
      const roll = Math.random();
      if (roll < 0.42) {
        // tree
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 1.2;
        trunk.castShadow = true;
        tree.add(trunk);
        const canopy = new THREE.Mesh(leafGeo, pick(leafMats));
        canopy.position.y = randRange(2.6, 3.3);
        canopy.scale.setScalar(randRange(0.8, 1.5));
        canopy.castShadow = true;
        tree.add(canopy);
        tree.position.set(x, 0, z);
        tree.rotation.y = randRange(0, Math.PI * 2);
        this.decor.add(tree);
      } else if (roll < 0.78) {
        // rock cluster
        const n = Math.random() < 0.5 ? 1 : 2;
        for (let k = 0; k < n; k++) {
          const rock = new THREE.Mesh(rockGeo, rockMat);
          rock.position.set(x + randRange(-1.4, 1.4), randRange(0.1, 0.4), z + randRange(-1.4, 1.4));
          rock.scale.set(randRange(0.5, 1.6), randRange(0.4, 1.1), randRange(0.5, 1.6));
          rock.rotation.set(randRange(0, 3), randRange(0, 3), randRange(0, 3));
          rock.castShadow = true;
          rock.receiveShadow = true;
          this.decor.add(rock);
        }
      } else {
        // glowing crystal cluster
        const cluster = new THREE.Group();
        const n = 2 + Math.floor(Math.random() * 3);
        for (let k = 0; k < n; k++) {
          const c = new THREE.Mesh(crysGeo, crystalMat);
          c.position.set(randRange(-0.7, 0.7), randRange(0.4, 0.8), randRange(-0.7, 0.7));
          c.rotation.set(randRange(-0.4, 0.4), randRange(0, 3), randRange(-0.4, 0.4));
          c.scale.setScalar(randRange(0.7, 1.6));
          cluster.add(c);
        }
        cluster.position.set(x, 0, z);
        this.decor.add(cluster);
      }
    }
  }

  update(dt, time, playerPos) {
    // core crystal idle animation
    this.crystal.rotation.y += dt * 0.7;
    this.crystal.position.y = 3.4 + Math.sin(time * 1.4) * 0.25;
    for (const s of this.shards) {
      const a = time * s.speed + s.phase;
      s.mesh.position.set(Math.sin(a) * s.r, 2.6 + Math.sin(a * 2.3) * 0.7, Math.cos(a) * s.r);
      s.mesh.rotation.x += dt * 2;
      s.mesh.rotation.y += dt * 1.4;
    }
    this.coreLight.intensity = 22 + Math.sin(time * 2.4) * 5;

    // portal shimmer
    for (const gate of this.gates) {
      gate.disc.rotation.z += dt * 0.8;
      gate.discMat.opacity = 0.45 + Math.sin(time * 3 + gate.pos.x) * 0.15;
    }

    // keep shadow camera centered near player
    if (playerPos) {
      this.sun.position.set(playerPos.x + 45, 70, playerPos.z + 25);
      this.sunAnchor.position.set(playerPos.x, 0, playerPos.z);
    }
  }

  // visual feedback when the core is hurt
  setCoreHealth(frac) {
    const c = new THREE.Color().lerpColors(new THREE.Color(0xff3a4a), new THREE.Color(0x2bd9f2), frac);
    this.crystalMat.emissive.copy(c);
    this.crystalMat.color.copy(c).lerp(new THREE.Color(0xffffff), 0.35);
  }

  dispose() {
    this.scene.remove(this.ground, this.cliffs, this.coreGroup, this.decor);
    for (const g of this.gates) this.scene.remove(g.group);
    for (const d of this._disposables) d.dispose && d.dispose();
  }
}
