// ============ procedural WebAudio sound effects (no asset files) ============

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.55;
    this.enabled = true;
    this._noiseBuffer = null;
    this._lastPlay = {}; // throttle identical sfx spam
  }

  // must be called from a user gesture
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);

    // pre-render 1s of white noise for percussive sounds
    const len = this.ctx.sampleRate;
    this._noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this._noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  _ready(name, throttleMs = 30) {
    if (!this.ctx || !this.enabled) return false;
    const now = performance.now();
    if (this._lastPlay[name] && now - this._lastPlay[name] < throttleMs) return false;
    this._lastPlay[name] = now;
    return true;
  }

  tone({ freq = 440, endFreq = null, dur = 0.15, type = 'square', gain = 0.2, delay = 0 }) {
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise({ dur = 0.2, gain = 0.25, filterFreq = 2000, filterType = 'lowpass', delay = 0 }) {
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  // ---- named game sfx ----
  shoot(weaponId) {
    if (!this._ready('shoot-' + weaponId, 40)) return;
    switch (weaponId) {
      case 'pistol':
        this.tone({ freq: 620, endFreq: 140, dur: 0.09, type: 'square', gain: 0.14 });
        break;
      case 'smg':
        this.tone({ freq: 480, endFreq: 180, dur: 0.06, type: 'sawtooth', gain: 0.1 });
        break;
      case 'shotgun':
        this.noise({ dur: 0.22, gain: 0.3, filterFreq: 1400 });
        this.tone({ freq: 190, endFreq: 60, dur: 0.18, type: 'square', gain: 0.18 });
        break;
      case 'rifle':
        this.tone({ freq: 950, endFreq: 120, dur: 0.16, type: 'sawtooth', gain: 0.17 });
        this.noise({ dur: 0.1, gain: 0.1, filterFreq: 3200 });
        break;
      case 'rocket':
        this.noise({ dur: 0.35, gain: 0.22, filterFreq: 900 });
        this.tone({ freq: 140, endFreq: 40, dur: 0.32, type: 'sawtooth', gain: 0.2 });
        break;
      default:
        this.tone({ freq: 500, endFreq: 150, dur: 0.08, type: 'square', gain: 0.12 });
    }
  }

  turretShoot() {
    if (!this._ready('turret', 60)) return;
    this.tone({ freq: 720, endFreq: 260, dur: 0.06, type: 'triangle', gain: 0.07 });
  }

  spit() {
    if (!this._ready('spit', 80)) return;
    this.tone({ freq: 320, endFreq: 480, dur: 0.12, type: 'sine', gain: 0.06 });
  }

  hit() {
    if (!this._ready('hit', 50)) return;
    this.tone({ freq: 260, endFreq: 90, dur: 0.07, type: 'square', gain: 0.09 });
  }

  crit() {
    if (!this._ready('crit', 80)) return;
    this.tone({ freq: 900, endFreq: 300, dur: 0.12, type: 'square', gain: 0.13 });
  }

  enemyDie() {
    if (!this._ready('die', 60)) return;
    this.tone({ freq: 300, endFreq: 40, dur: 0.25, type: 'sawtooth', gain: 0.13 });
  }

  explosion() {
    if (!this._ready('boom', 90)) return;
    this.noise({ dur: 0.6, gain: 0.4, filterFreq: 700 });
    this.tone({ freq: 90, endFreq: 25, dur: 0.5, type: 'sine', gain: 0.35 });
  }

  playerHurt() {
    if (!this._ready('hurt', 200)) return;
    this.tone({ freq: 220, endFreq: 110, dur: 0.16, type: 'square', gain: 0.2 });
  }

  coreHit() {
    if (!this._ready('corehit', 350)) return;
    this.tone({ freq: 420, endFreq: 200, dur: 0.3, type: 'triangle', gain: 0.22 });
    this.tone({ freq: 320, endFreq: 160, dur: 0.3, type: 'triangle', gain: 0.18, delay: 0.08 });
  }

  pickup() {
    if (!this._ready('pickup', 60)) return;
    this.tone({ freq: 700, endFreq: 1200, dur: 0.09, type: 'sine', gain: 0.11 });
  }

  scrapPickup() {
    if (!this._ready('scrap', 70)) return;
    this.tone({ freq: 1100, endFreq: 1500, dur: 0.05, type: 'triangle', gain: 0.07 });
  }

  levelUp() {
    if (!this._ready('lvl', 300)) return;
    const notes = [440, 554, 659, 880];
    notes.forEach((f, i) => this.tone({ freq: f, dur: 0.22, type: 'triangle', gain: 0.16, delay: i * 0.09 }));
  }

  build() {
    if (!this._ready('build', 100)) return;
    this.tone({ freq: 200, endFreq: 320, dur: 0.12, type: 'square', gain: 0.14 });
    this.noise({ dur: 0.1, gain: 0.1, filterFreq: 2400 });
  }

  sell() {
    if (!this._ready('sell', 100)) return;
    this.tone({ freq: 500, endFreq: 240, dur: 0.14, type: 'triangle', gain: 0.12 });
  }

  error() {
    if (!this._ready('err', 150)) return;
    this.tone({ freq: 160, dur: 0.14, type: 'sawtooth', gain: 0.12 });
  }

  dash() {
    if (!this._ready('dash', 150)) return;
    this.noise({ dur: 0.18, gain: 0.14, filterFreq: 4200, filterType: 'highpass' });
  }

  abilityCast() {
    if (!this._ready('cast', 150)) return;
    this.tone({ freq: 520, endFreq: 1040, dur: 0.2, type: 'sine', gain: 0.16 });
  }

  tesla() {
    if (!this._ready('tesla', 120)) return;
    this.noise({ dur: 0.12, gain: 0.13, filterFreq: 5200, filterType: 'highpass' });
    this.tone({ freq: 1800, endFreq: 500, dur: 0.09, type: 'sawtooth', gain: 0.06 });
  }

  waveStart() {
    if (!this._ready('wave', 500)) return;
    this.tone({ freq: 196, dur: 0.4, type: 'sawtooth', gain: 0.18 });
    this.tone({ freq: 294, dur: 0.4, type: 'sawtooth', gain: 0.16, delay: 0.18 });
    this.tone({ freq: 392, dur: 0.55, type: 'sawtooth', gain: 0.18, delay: 0.36 });
  }

  waveClear() {
    if (!this._ready('clear', 500)) return;
    [523, 659, 784, 1046].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.3, type: 'triangle', gain: 0.14, delay: i * 0.1 }));
  }

  gameOver() {
    if (!this._ready('over', 800)) return;
    [392, 330, 262, 196].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.5, type: 'sawtooth', gain: 0.15, delay: i * 0.22 }));
  }

  uiClick() {
    if (!this._ready('ui', 40)) return;
    this.tone({ freq: 800, endFreq: 600, dur: 0.05, type: 'sine', gain: 0.08 });
  }
}
