// ============ character abilities (Q / E) ============
import * as THREE from 'three';
import { dist2D, randRange } from './utils.js';

export const ABILITY_DEFS = {
  fragBarrage: {
    id: 'fragBarrage', name: 'Frag Barrage', icon: '💣', cd: 14,
    desc: 'Call down 5 grenades around the cursor.',
    cast(game, player) {
      const mw = game.input.mouseWorld;
      if (!mw) return false;
      const center = mw.clone();
      for (let i = 0; i < 5; i++) {
        const off = new THREE.Vector3(randRange(-3.5, 3.5), 0, randRange(-3.5, 3.5));
        if (i === 0) off.set(0, 0, 0);
        const at = center.clone().add(off);
        game.schedule(0.25 + i * 0.16, () => {
          game.explode(at, 3.2, 62 * player.mods.damage, { source: 'player' });
        });
        // incoming marker
        game.effects.shockwave(at, 1.4, 0xff9d5c, 0.4 + i * 0.16);
      }
      return true;
    },
  },
  adrenaline: {
    id: 'adrenaline', name: 'Adrenaline', icon: '⚡', cd: 18, buff: 'adrenaline',
    desc: '+60% fire rate, +30% speed for 5s.',
    cast(game, player) {
      player.buffs.adrenaline = 5;
      game.effects.burst(player.mesh.position, {
        color: 0xffe14d, count: 22, speed: 5, upward: 6, life: 0.7,
      });
      return true;
    },
  },
  sentry: {
    id: 'sentry', name: 'Deploy Sentry', icon: '🤖', cd: 20,
    desc: 'Deploy a temporary auto-sentry (14s).',
    cast(game, player) {
      const mw = game.input.mouseWorld;
      const pos = mw && dist2D(mw, player.mesh.position) < 10
        ? mw.clone()
        : player.mesh.position.clone().add(player.getAimDir().multiplyScalar(2.5));
      game.build.placeSentry(pos);
      game.effects.shockwave(pos, 2, 0x9adfff);
      return true;
    },
  },
  repairPulse: {
    id: 'repairPulse', name: 'Repair Pulse', icon: '💚', cd: 16,
    desc: 'Heal yourself 35 HP and nearby structures 150 HP.',
    cast(game, player) {
      player.heal(35);
      game.build.healAll(player.mesh.position, 10, 150);
      game.effects.shockwave(player.mesh.position, 10, 0x6dff8a, 0.6);
      return true;
    },
  },
  railShot: {
    id: 'railShot', name: 'Rail Lance', icon: '🎯', cd: 10,
    desc: 'Fire a piercing energy lance through all enemies.',
    cast(game, player) {
      const mw = game.input.mouseWorld;
      if (!mw) return false;
      const from = player.getMuzzle().clone();
      const dir = new THREE.Vector3(mw.x - player.mesh.position.x, 0, mw.z - player.mesh.position.z).normalize();
      const range = 42;

      // hit every enemy near the beam line
      let hits = 0;
      for (const e of game.enemies) {
        if (e.dead) continue;
        const rel = new THREE.Vector3(e.position.x - from.x, 0, e.position.z - from.z);
        const t = rel.dot(dir);
        if (t < 0 || t > range) continue;
        const perp = Math.sqrt(Math.max(0, rel.lengthSq() - t * t));
        if (perp < e.radius + 0.8) {
          game.damageEnemy(e, 130 * player.mods.damage, { crit: true, source: 'player' });
          hits++;
        }
      }

      // beam visual
      const end = from.clone().addScaledVector(dir, range);
      const geo = new THREE.CylinderGeometry(0.12, 0.12, range, 6);
      geo.translate(0, range / 2, 0);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd8b3ff, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const beam = new THREE.Mesh(geo, mat);
      beam.position.copy(from);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      game.scene.add(beam);
      let t = 0;
      const fade = (dt) => {
        t += dt;
        mat.opacity = 0.95 * (1 - t / 0.35);
        beam.scale.x = beam.scale.z = 1 - t / 0.45;
        if (t >= 0.35) {
          game.scene.remove(beam);
          geo.dispose(); mat.dispose();
          return true; // done
        }
        return false;
      };
      game.transients.push(fade);
      game.effects.flash(from, 0xb98cff, 10, 0.25);
      game.effects.muzzleFlash(from, dir, 0xb98cff);
      game.shake(0.3);
      return true;
    },
  },
  cloak: {
    id: 'cloak', name: 'Shadow Cloak', icon: '👻', cd: 18, buff: 'cloak',
    desc: 'Vanish for 4s. Your next shot is a guaranteed crit.',
    cast(game, player) {
      player.buffs.cloak = 4;
      player.buffs.cloakCrit = true;
      player.setCloaked(true);
      game.effects.burst(player.mesh.position, {
        color: 0xb98cff, count: 20, speed: 4, upward: 4, life: 0.6,
      });
      return true;
    },
  },
};

export class AbilityManager {
  constructor(game, player) {
    this.game = game;
    this.player = player;
    this.slots = player.charDef.abilities.map((id) => ({
      def: ABILITY_DEFS[id],
      cooldown: 0,
    }));
  }

  cast(i) {
    const slot = this.slots[i];
    if (!slot || slot.cooldown > 0 || this.game.state !== 'playing' || this.player.dead) return;
    const ok = slot.def.cast(this.game, this.player);
    if (ok !== false) {
      slot.cooldown = slot.def.cd * this.player.mods.abilityCd;
      slot.maxCooldown = slot.cooldown;
      this.game.audio.abilityCast();
    }
  }

  update(dt) {
    for (const s of this.slots) {
      if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);
    }
  }
}
