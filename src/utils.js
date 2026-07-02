// ============ shared math / helper utilities ============
import * as THREE from 'three';

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const randRange = (min, max) => min + Math.random() * (max - min);
export const randInt = (min, max) => Math.floor(randRange(min, max + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function pickN(arr, n) {
  const copy = arr.slice();
  const out = [];
  while (out.length < n && copy.length > 0) {
    out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  }
  return out;
}

// distance on the ground plane (ignores Y)
export function dist2D(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export function dist2DSq(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  return dx * dx + dz * dz;
}

// angle from a to b on the ground plane (atan2 in XZ)
export function angleTo(a, b) {
  return Math.atan2(b.x - a.x, b.z - a.z);
}

// shortest-arc angle interpolation
export function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// exponential smoothing factor that is frame-rate independent
export function damp(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

export function formatNumber(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 10000) return (n / 1000).toFixed(1) + 'k';
  return Math.floor(n).toString();
}

const _v3 = new THREE.Vector3();
// project a world position to CSS pixel coordinates; returns null if behind camera
export function worldToScreen(pos, camera, out = {}) {
  _v3.copy(pos).project(camera);
  if (_v3.z > 1) return null;
  out.x = (_v3.x * 0.5 + 0.5) * window.innerWidth;
  out.y = (-_v3.y * 0.5 + 0.5) * window.innerHeight;
  return out;
}

export function el(tag, className, parent, html) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (html !== undefined) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

// simple persistent save data
const SAVE_KEY = 'core-defenders-save-v1';
export function loadSave() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
  } catch {
    return {};
  }
}
export function writeSave(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch { /* storage unavailable — ignore */ }
}
