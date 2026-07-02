// ============ app bootstrap: renderer, save data, menu <-> game flow ============
import * as THREE from 'three';
import { AudioManager } from './audio.js';
import { MenuManager } from './menu.js';
import { Game } from './game.js';
import { getCharacter } from './characters.js';
import { loadSave, writeSave } from './utils.js';

class App {
  constructor() {
    this.isTouchDevice = window.matchMedia('(pointer: coarse)').matches
      || navigator.maxTouchPoints > 0
      || 'ontouchstart' in window;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    // mobile GPUs: cap the pixel ratio a bit lower to keep the frame rate up
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isTouchDevice ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    document.getElementById('app').appendChild(this.renderer.domElement);

    this.save = loadSave();
    this.settings = Object.assign(
      // touchControls: null = auto-detect; aimAssist only applies to touch aiming
      { volume: 0.55, shadows: true, bloom: true, shake: true, touchControls: null, aimAssist: true },
      this.save.settings);

    this.audio = new AudioManager();
    this.audio.volume = this.settings.volume;
    // browsers require a user gesture before audio can start
    window.addEventListener('pointerdown', () => this.audio.init(), { passive: true });
    window.addEventListener('keydown', () => this.audio.init());

    this.menu = new MenuManager(this);
    this.game = null;

    window.addEventListener('resize', () => {
      const w = window.innerWidth, h = window.innerHeight;
      this.renderer.setSize(w, h);
      if (this.game) this.game.onResize(w, h);
    });

    this.menu.showMain();

    this.clock = new THREE.Clock();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);

    // exposed for debugging / automated tests
    window.app = this;
  }

  _loop() {
    requestAnimationFrame(this._loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.game) this.game.frame(dt);
  }

  startGame(charId) {
    if (this.game) {
      this.game.dispose();
      this.game = null;
    }
    this.menu.clear();
    this.renderer.shadowMap.enabled = this.settings.shadows;
    document.body.classList.add('playing');
    this.game = new Game(this, getCharacter(charId));
  }

  // called by the game after the death sequence finishes
  endGame(result) {
    result.newBest = result.wave > (this.save.bestWave || 0);
    this.save.bestWave = Math.max(this.save.bestWave || 0, result.wave);
    this.save.totalKills = (this.save.totalKills || 0) + result.kills;
    this.save.gamesPlayed = (this.save.gamesPlayed || 0) + 1;
    writeSave(this.save);

    this.game.dispose();
    this.game = null;
    document.body.classList.remove('playing', 'build-mode');
    this.menu.showGameOver(result);
  }

  quitToMenu() {
    if (this.game) {
      this.game.dispose();
      this.game = null;
    }
    document.body.classList.remove('playing', 'build-mode');
    this.menu.showMain();
  }

  persistSettings() {
    this.save.settings = this.settings;
    writeSave(this.save);
  }

  applyShadows(on) {
    this.renderer.shadowMap.enabled = on;
    if (this.game) {
      this.game.scene.traverse((o) => {
        if (o.material) o.material.needsUpdate = true;
      });
    }
  }

  applyBloom(on) {
    if (this.game) this.game.bloomPass.enabled = on;
  }

  get touchEnabled() {
    const t = this.settings.touchControls;
    return t == null ? this.isTouchDevice : !!t;
  }

  applyTouchMode() {
    if (this.game) this.game.touch.setEnabled(this.touchEnabled);
  }
}

new App();
