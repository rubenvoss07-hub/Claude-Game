// ============ survival wave director ============
import * as THREE from 'three';
import { Enemy } from './enemies.js';
import { randRange, pick } from './utils.js';
import { GATE_DISTANCE } from './world.js';

const GATES = [
  new THREE.Vector3(0, 0, -GATE_DISTANCE),
  new THREE.Vector3(0, 0, GATE_DISTANCE),
  new THREE.Vector3(-GATE_DISTANCE, 0, 0),
  new THREE.Vector3(GATE_DISTANCE, 0, 0),
];

const FIRST_INTERMISSION = 22;
const INTERMISSION = 26;
const MAX_ALIVE = 70;

// what a given wave is made of
function composition(wave) {
  const list = [];
  const add = (type, n) => { for (let i = 0; i < n; i++) list.push(type); };

  add('grunt', 5 + Math.ceil(wave * 2.1));
  if (wave >= 2) add('runner', 2 + Math.ceil(wave * 1.3));
  if (wave >= 3) add('spitter', 1 + Math.ceil(wave * 0.8));
  if (wave >= 4) add('brute', Math.ceil((wave - 2) * 0.7));
  if (wave % 5 === 0) add('boss', Math.floor(wave / 10) + 1);

  // shuffle so batches feel mixed
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export class WaveManager {
  constructor(game) {
    this.game = game;
    this.wave = 0;
    this.state = 'intermission';
    this.timer = FIRST_INTERMISSION;
    this.queue = [];
    this.spawnTimer = 0;
    this.hpScale = 1;
  }

  get enemiesRemaining() {
    return this.queue.length + this.game.enemies.length;
  }

  get isBossWave() { return this.wave > 0 && this.wave % 5 === 0; }

  skipIntermission() {
    if (this.state === 'intermission' && this.timer > 1.5) {
      // reward early starts with a bit of scrap
      const bonus = Math.round(this.timer * 0.8);
      this.timer = 1.5;
      if (bonus > 2) {
        this.game.addScrap(bonus);
        this.game.effects.floatText(
          this.game.player.mesh.position.clone().setY(3.2),
          `EARLY BIRD +${bonus} 🪙`, 'scrap', { rise: 50, dur: 1.4 });
      }
    }
  }

  startWave() {
    this.wave++;
    this.state = 'active';
    this.queue = composition(this.wave);
    this.spawnTimer = 0.5;
    this.hpScale = 1 + (this.wave - 1) * 0.16;
    this.game.audio.waveStart();
    this.game.hud.showWaveBanner(
      this.isBossWave ? `⚠ WAVE ${this.wave} ⚠` : `WAVE ${this.wave}`,
      this.isBossWave ? 'THE OVERLORD APPROACHES' : `${this.queue.length} hostiles inbound`);
    this.game.hud.refreshWave();
  }

  _spawnOne() {
    const type = this.queue.shift();
    if (!type) return;
    const gate = pick(GATES);
    const pos = gate.clone();
    pos.x += randRange(-3, 3);
    pos.z += randRange(-3, 3);
    const e = new Enemy(this.game, type, pos, this.hpScale);
    this.game.enemies.push(e);
    this.game.effects.burst(pos, { color: 0x9a4dff, count: 10, speed: 4, upward: 4, life: 0.5 });
  }

  onWaveCleared() {
    this.state = 'intermission';
    this.timer = INTERMISSION;
    const g = this.game;
    g.audio.waveClear();

    // clear rewards
    const scrapBonus = 25 + this.wave * 8;
    g.addScrap(scrapBonus);
    g.player.heal(20);
    g.healCore(60);
    g.stats.wavesCleared = this.wave;
    g.hud.showWaveBanner(`WAVE ${this.wave} CLEARED`, `+${scrapBonus} 🪙 salvage · build up your defenses!`);
    g.hud.refreshWave();

    // every few waves gift a useful item
    if (this.wave % 2 === 0) g.inventory.add(pick(['medkit', 'ammobox', 'grenade']), 1);
    if (this.wave % 4 === 0) g.inventory.add(pick(['battery', 'corefrag']), 1);
  }

  update(dt) {
    if (this.state === 'intermission') {
      this.timer -= dt;
      if (this.timer <= 0) this.startWave();
    } else {
      // trickle spawns from the queue
      if (this.queue.length > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this.game.enemies.length < MAX_ALIVE) {
          // spawn a small batch
          const batch = Math.min(this.queue.length, 2 + Math.floor(this.wave / 3));
          for (let i = 0; i < batch; i++) this._spawnOne();
          this.spawnTimer = Math.max(0.55, 1.7 - this.wave * 0.06);
        }
      } else if (this.game.enemies.length === 0) {
        this.onWaveCleared();
      }
    }
  }
}
