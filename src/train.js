// A commuter train running along the real railway line; level-crossing gates close as it approaches.
import * as THREE from 'three';
import { GeoBuilder, UNIT_SPHERE } from './geo.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng, rand, pick } from './util.js';
import { SKIN, SHIRT } from './models.js';

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 });
const RBC = new Map();
const rb = (w, h, d, r) => { const k = [w, h, d, r].join(); if (!RBC.has(k)) RBC.set(k, new RoundedBoxGeometry(w, h, d, 2, r)); return RBC.get(k); };

function coach(color, len) {
  const b = new GeoBuilder();
  b.geom(rb(3.0, 3.0, len, 0.18), color, 0, 2.45, 0);
  b.box(3.04, 0.75, len - 2.5, '#1d2328', 0, 2.75, 0);
  for (let z = -len / 2 + 2; z < len / 2 - 1.5; z += 1.5) b.box(3.06, 0.75, 0.12, color, 0, 2.75, z);
  b.box(3.06, 0.14, len, '#e3b505', 0, 2.1, 0);
  b.geom(rb(2.8, 0.35, len - 0.4, 0.15), '#6a6c6c', 0, 4.0, 0);
  b.box(2.6, 0.3, len - 1, '#222', 0, 0.95, 0);
  for (const s of [-1, 1]) {
    b.box(3.05, 2.2, 0.9, '#22282c', 0, 2.1, s * (len / 2 - 1.2));
    b.box(2.5, 0.7, 3, '#1b1b1b', 0, 0.55, s * (len / 2 - 3.5));
  }
  const n = rng() < 0.6 ? Math.floor(rand(2, 10)) : 0;
  for (let k = 0; k < n; k++) {
    const x = rand(-1, 1), z = rand(-len / 2 + 1, len / 2 - 1);
    b.box(0.42, 0.5, 0.3, pick(SHIRT), x, 4.45, z);
    b.geom(UNIT_SPHERE, pick(SKIN), x, 4.85, z, 0, 0, 0, 0.12, 0.14, 0.13);
  }
  return b.build();
}
function loco(len) {
  const b = new GeoBuilder();
  b.geom(rb(3.0, 3.4, len, 0.25), '#1f4e8c', 0, 2.65, 0);
  b.box(3.04, 0.3, len, '#f2c200', 0, 1.7, 0);
  b.box(3.02, 1.2, 0.1, '#f2c200', 0, 2.2, len / 2);
  b.box(2.6, 0.8, 0.06, '#1d2328', 0, 3.6, len / 2 + 0.02);
  b.box(2.6, 0.2, len - 1, '#555', 0, 4.45, 0);
  b.geom(UNIT_SPHERE, '#fff8d0', 0, 3.2, len / 2 + 0.05, 0, 0, 0, 0.2, 0.2, 0.08);
  for (const s of [-1, 1]) b.box(2.5, 0.8, 3.2, '#1b1b1b', 0, 0.55, s * (len / 2 - 3));
  return b.build();
}

export class Train {
  // swap the built-in coaches for a model (faces +Z, real length taken from the model)
  setCoach(model) {
    const len = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).z;
    for (const c of this.cars.slice(1)) {
      this.scene.remove(c.mesh); const m = model.clone(true); m.traverse((o) => (o.castShadow = true)); m.visible = c.mesh.visible; c.mesh = m; c.len = len; this.scene.add(m);
    }
    this.length = this.cars.reduce((s, c) => s + c.len + 0.8, 0);
  }
  constructor(scene, map, sound) {
    this.scene = scene;
    this.map = map; this.line = map.railLine; this.sound = sound;
    this.active = false; this.timer = 25; this.dir = -1; this.speed = 12;
    const color = pick(['#2f5d3a', '#7a2e22', '#3b4a5a']);
    this.cars = [{ len: 17, mesh: new THREE.Mesh(loco(17), MAT) }];
    for (let i = 0; i < 8; i++) this.cars.push({ len: 19, mesh: new THREE.Mesh(coach(color, 19), MAT) });
    this.length = this.cars.reduce((s, c) => s + c.len + 0.8, 0);
    for (const c of this.cars) { c.mesh.castShadow = true; c.mesh.visible = false; scene.add(c.mesh); c.x = 1e9; c.z = 1e9; }
    this.head = 0; this.o = {};
  }
  at(u, o) { // point on the line, extrapolated past the ends
    const L = this.line, P = L.pts, C = L.cum;
    if (P.length < 2) { o.x = o.z = 1e9; return o; }
    let i = 1;
    if (u <= 0) i = 1; else if (u >= L.len) i = P.length - 1; else { let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m] <= u) lo = m; else hi = m; } i = hi; }
    const a = P[i - 1], b = P[i], seg = C[i] - C[i - 1] || 1, t = (u - C[i - 1]) / seg;
    o.x = a.x + (b.x - a.x) * t; o.z = a.z + (b.z - a.z) * t;
    return o;
  }
  start() {
    if (this.line.len < 50) return;
    this.active = true; this.dir *= -1;
    this.head = this.dir > 0 ? -60 : this.line.len + 60;
    this.honked = new Set();
    for (const c of this.cars) c.mesh.visible = true;
  }
  update(dt) {
    if (!this.active) { this.timer -= dt; if (this.timer <= 0) this.start(); return; }
    this.head += this.dir * this.speed * dt;
    let u = this.head;
    const f = {}, r = {};
    for (const c of this.cars) {
      const front = u, rear = u - this.dir * c.len;
      this.at(front, f); this.at(rear, r);
      c.x = (f.x + r.x) / 2; c.z = (f.z + r.z) / 2; c.fx = f.x - r.x; c.fz = f.z - r.z;
      const L = Math.hypot(c.fx, c.fz) || 1; c.fx /= L; c.fz /= L;
      c.mesh.position.set(c.x, 0.2, c.z); c.mesh.rotation.y = Math.atan2(c.fx, c.fz);
      u = rear - this.dir * 0.8;
    }
    this.tail = u;
    for (const g of this.map.crossings) {
      const a = (g.s - this.head) * this.dir;
      if (a > 80 && a < 130 && !this.honked.has(g)) { this.honked.add(g); const h = this.at(this.head, {}); this.sound.play('train', h.x, h.z); }
    }
    const tailA = (this.tail - (this.dir > 0 ? this.line.len : 0)) * this.dir;
    if (tailA > 60) { this.active = false; this.timer = rand(40, 70); for (const c of this.cars) { c.mesh.visible = false; c.x = c.z = 1e9; } }
  }
  closedAt(s) {
    if (!this.active) return false;
    const a = (s - this.head) * this.dir;
    return a < 150 && a > -(this.length + 15);
  }
  pushOut(p) {
    if (!this.active) return;
    for (const c of this.cars) {
      const dx = p.x - c.x, dz = p.z - c.z;
      if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
      const a = dx * c.fx + dz * c.fz, b = dx * c.fz - dz * c.fx;
      if (Math.abs(a) < c.len / 2 + 0.3 && Math.abs(b) < 1.9) { const s = Math.sign(b) || 1, pen = 1.9 - Math.abs(b); p.x += c.fz * s * pen; p.z -= c.fx * s * pen; }
    }
  }
}
