// ============ keyboard + mouse input, mouse->world raycasting ============
import * as THREE from 'three';

export class InputManager {
  constructor(game) {
    this.game = game;
    this.touch = null; // TouchControls, wired up by Game after construction
    this.keys = new Set();
    this.mouseDown = false;
    this.rightDown = false;
    this.mouseX = window.innerWidth / 2;
    this.mouseY = window.innerHeight / 2;
    this.ndc = new THREE.Vector2();
    this.mouseWorld = new THREE.Vector3(0, 0, 5);
    this._ray = new THREE.Raycaster();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._crosshair = document.getElementById('crosshair');

    this._onKeyDown = (e) => {
      // keep browser shortcuts working, but stop game keys from scrolling etc.
      if (['Tab', 'Space'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        this.game.onKeyDown(e.code);
      }
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onMouseMove = (e) => {
      // in touch mode the sticks own aiming; ignore synthetic mouse moves
      if (this.touchActive) return;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      this._crosshair.style.left = e.clientX + 'px';
      this._crosshair.style.top = e.clientY + 'px';
    };
    this._onMouseDown = (e) => {
      // ignore clicks on menu overlays, HUD buttons and touch UI
      if (e.target.closest('#menu-root')) return;
      if (this.touchActive) return;
      if (e.target.closest('#hud-root')) return;
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.rightDown = true;
      this.game.onMouseDown(e.button);
    };
    this._onMouseUp = (e) => {
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.rightDown = false;
    };
    this._onWheel = (e) => this.game.onWheel(Math.sign(e.deltaY));
    this._onContext = (e) => e.preventDefault();
    this._onBlur = () => {
      this.keys.clear();
      this.mouseDown = false;
      this.rightDown = false;
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('contextmenu', this._onContext);
    window.addEventListener('blur', this._onBlur);
  }

  key(code) { return this.keys.has(code); }

  get touchActive() { return !!(this.touch && this.touch.enabled); }

  // unified movement input: keyboard (unit) + touch stick (analog), capped at 1
  getMoveVector(out) {
    out.set(0, 0, 0);
    // camera looks toward -Z offset; screen-up equals world -Z
    if (this.key('KeyW') || this.key('ArrowUp')) out.z -= 1;
    if (this.key('KeyS') || this.key('ArrowDown')) out.z += 1;
    if (this.key('KeyA') || this.key('ArrowLeft')) out.x -= 1;
    if (this.key('KeyD') || this.key('ArrowRight')) out.x += 1;
    if (this.touchActive && this.touch.moveActive) {
      out.x += this.touch.moveVec.x;
      out.z += this.touch.moveVec.z;
    }
    const l = out.length();
    if (l > 1) out.multiplyScalar(1 / l);
    return out;
  }

  // unified fire input: mouse button or deflected aim stick
  isFiring() {
    return this.mouseDown || (this.touchActive && this.touch.firing);
  }

  // recompute the mouse's position on the ground plane
  updateMouseWorld(camera) {
    this._ray.setFromCamera(this.ndc, camera);
    const hit = new THREE.Vector3();
    if (this._ray.ray.intersectPlane(this._plane, hit)) {
      this.mouseWorld.copy(hit);
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('contextmenu', this._onContext);
    window.removeEventListener('blur', this._onBlur);
  }
}
