// ============ playable character roster + stylized 3D model builder ============
import * as THREE from 'three';

export const CHARACTERS = [
  {
    id: 'commando',
    name: 'VANCE',
    role: 'COMMANDO',
    roleColor: '#ff9d5c',
    portrait: '🪖',
    desc: 'Frontline soldier. Balanced stats and raw explosive firepower keep any horde honest.',
    stats: { maxHp: 120, speed: 11.2, damageMul: 1.1 },
    statBars: { HP: 0.7, SPD: 0.6, DMG: 0.75 },
    abilities: ['fragBarrage', 'adrenaline'],
    colors: { body: 0x4a5d3a, accent: 0xff9d5c, head: 0xd9a066, helmet: 0x37452c },
  },
  {
    id: 'engineer',
    name: 'WRENCH',
    role: 'ENGINEER',
    roleColor: '#ffd24d',
    portrait: '🔧',
    desc: 'Master builder. Cheaper structures, deployable sentries and repair tech make her base unbreakable.',
    stats: { maxHp: 100, speed: 10.4, damageMul: 0.9, buildDiscount: 0.8, turretDamageMul: 1.25 },
    statBars: { HP: 0.55, SPD: 0.5, DMG: 0.5 },
    abilities: ['sentry', 'repairPulse'],
    colors: { body: 0x8a6d3b, accent: 0xffd24d, head: 0xc98d5e, helmet: 0xe8b93c },
  },
  {
    id: 'ranger',
    name: 'NYX',
    role: 'RANGER',
    roleColor: '#b98cff',
    portrait: '🏹',
    desc: 'Ghost of the wastes. Fast, deadly precision shots and cloaking tech for hit-and-run tactics.',
    stats: { maxHp: 85, speed: 12.8, damageMul: 1.0, critBonus: 0.1 },
    statBars: { HP: 0.45, SPD: 0.85, DMG: 0.65 },
    abilities: ['railShot', 'cloak'],
    colors: { body: 0x2d2a45, accent: 0xb98cff, head: 0xd9b3a0, helmet: 0x413b66 },
  },
];

export function getCharacter(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

// Builds a stylized low-poly humanoid. Returns { group, parts } where parts
// holds references used by the walk/aim animation.
export function buildCharacterMesh(def) {
  const c = def.colors;
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: c.body, roughness: 0.75, flatShading: true });
  const accentMat = new THREE.MeshStandardMaterial({
    color: c.accent, roughness: 0.5, emissive: c.accent, emissiveIntensity: 0.25, flatShading: true,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: c.head, roughness: 0.8, flatShading: true });
  const helmetMat = new THREE.MeshStandardMaterial({ color: c.helmet, roughness: 0.6, flatShading: true });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.7, flatShading: true });

  // torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.05, 0.55), bodyMat);
  torso.position.y = 1.25;
  torso.castShadow = true;
  group.add(torso);

  // chest plate accent
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.14), accentMat);
  chest.position.set(0, 1.42, 0.3);
  group.add(chest);

  // head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.52), headMat);
  head.position.y = 2.12;
  head.castShadow = true;
  group.add(head);

  // helmet variants per class
  if (def.id === 'commando') {
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 0.58), helmetMat);
    helm.position.y = 2.36;
    group.add(helm);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.06), darkMat);
    visor.position.set(0, 2.18, 0.28);
    group.add(visor);
  } else if (def.id === 'engineer') {
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.26, 8), helmetMat);
    helm.position.y = 2.4;
    group.add(helm);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xfff6c9, emissive: 0xffe98a, emissiveIntensity: 2 }));
    lamp.position.set(0, 2.4, 0.4);
    group.add(lamp);
  } else {
    // ranger hood
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.62, 6), helmetMat);
    hood.position.y = 2.44;
    group.add(hood);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.04),
      new THREE.MeshStandardMaterial({ color: c.accent, emissive: c.accent, emissiveIntensity: 2.4 }));
    eyeL.position.set(-0.12, 2.14, 0.28);
    group.add(eyeL);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    group.add(eyeR);
  }

  // backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.28), darkMat);
  pack.position.set(0, 1.35, -0.4);
  group.add(pack);
  const packLight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.05), accentMat);
  packLight.position.set(0.14, 1.5, -0.56);
  group.add(packLight);

  // legs (pivot at hip)
  const legGeo = new THREE.BoxGeometry(0.3, 0.85, 0.34);
  legGeo.translate(0, -0.425, 0);
  const legL = new THREE.Mesh(legGeo, darkMat);
  legL.position.set(-0.24, 0.85, 0);
  legL.castShadow = true;
  group.add(legL);
  const legR = new THREE.Mesh(legGeo.clone(), darkMat);
  legR.position.set(0.24, 0.85, 0);
  legR.castShadow = true;
  group.add(legR);

  // arms (pivot at shoulder), posed holding a weapon forward
  const armGeo = new THREE.BoxGeometry(0.22, 0.72, 0.24);
  armGeo.translate(0, -0.3, 0);
  const armL = new THREE.Mesh(armGeo, bodyMat);
  armL.position.set(-0.6, 1.68, 0.05);
  armL.rotation.x = -1.15;
  armL.rotation.z = 0.5;
  group.add(armL);
  const armR = new THREE.Mesh(armGeo.clone(), bodyMat);
  armR.position.set(0.6, 1.68, 0.05);
  armR.rotation.x = -1.15;
  armR.rotation.z = -0.5;
  group.add(armR);

  // weapon mount — weapon meshes get attached here by the weapon system
  const gunMount = new THREE.Group();
  gunMount.position.set(0.18, 1.45, 0.62);
  group.add(gunMount);

  return {
    group,
    parts: { torso, head, legL, legR, armL, armR, gunMount },
    materials: [bodyMat, accentMat, headMat, helmetMat, darkMat],
  };
}

// builds the mesh for a weapon held by the player
export function buildWeaponMesh(weaponId, accentColor = 0x4de8ff) {
  const g = new THREE.Group();
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x2b333d, roughness: 0.45, metalness: 0.55, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentColor, emissive: accentColor, emissiveIntensity: 1.6, roughness: 0.3,
  });

  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };

  switch (weaponId) {
    case 'pistol':
      add(new THREE.BoxGeometry(0.14, 0.18, 0.42), gunMat, 0, 0, 0.1);
      add(new THREE.BoxGeometry(0.1, 0.06, 0.1), glowMat, 0, 0.04, 0.32);
      break;
    case 'smg':
      add(new THREE.BoxGeometry(0.16, 0.2, 0.6), gunMat, 0, 0, 0.15);
      add(new THREE.BoxGeometry(0.08, 0.16, 0.12), gunMat, 0, -0.16, 0.05);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 6), glowMat, 0, 0.02, 0.5).rotation.x = Math.PI / 2;
      break;
    case 'shotgun':
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.85, 8), gunMat, -0.045, 0.02, 0.22).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.85, 8), gunMat, 0.045, 0.02, 0.22).rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.16, 0.16, 0.3), gunMat, 0, -0.03, -0.15);
      add(new THREE.BoxGeometry(0.12, 0.05, 0.08), glowMat, 0, 0.09, 0.55);
      break;
    case 'rifle':
      add(new THREE.BoxGeometry(0.13, 0.16, 1.05), gunMat, 0, 0, 0.25);
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 6), glowMat, 0, 0.03, 0.75).rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.06, 0.14, 0.2), gunMat, 0, 0.14, 0.05); // scope
      break;
    case 'rocket':
      add(new THREE.CylinderGeometry(0.14, 0.14, 0.95, 10), gunMat, 0, 0.02, 0.2).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.16, 0.12, 0.2, 10), glowMat, 0, 0.02, 0.72).rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.1, 0.18, 0.25), gunMat, 0, -0.12, -0.1);
      break;
    default:
      add(new THREE.BoxGeometry(0.14, 0.16, 0.5), gunMat, 0, 0, 0.1);
  }
  return g;
}
