// Vehicle + person models built from smooth primitives (rounded boxes, extruded silhouettes, capsules).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GeoBuilder, UNIT_SPHERE, unitCyl, halfCyl } from './geo.js';
import { rng, rand, pick } from './util.js';

export const SKIN = ['#8d5a3b', '#a86d45', '#6f4329', '#b97f55', '#7a4a2e', '#9b6542'];
export const SHIRT = ['#f2f2f2', '#2f5fa8', '#c0392b', '#3b7d4f', '#e0b33a', '#7d4fa0', '#555', '#d9771f', '#9fc5e8', '#efe0c0', '#e8e4d8', '#38495c'];
export const LUNGI = ['#2b4c7e', '#3d6b4f', '#6b2d3b', '#4a4a6a', '#7a6a3a', '#2f5f6f', '#5b3b6b'];
export const PANTS = ['#2b2f3a', '#3c3f44', '#1f2a44', '#5a4c3c', '#6b6b6b', '#2a3b52'];
export const KAMEEZ = ['#c2185b', '#7b1fa2', '#00897b', '#f9a825', '#d84315', '#3949ab', '#e91e63', '#2e7d32', '#ad1457', '#6d4c41'];
const CAR_COLORS = ['#f2f2f2', '#f2f2f2', '#e9e9e9', '#c9ccd1', '#c9ccd1', '#1d1f24', '#8a1c1c', '#24416b', '#6b6f75', '#e5e1d3'];
const BUS_COLORS = ['#b8262d', '#1f6f3a', '#1d4f9e', '#e6e2d6', '#d46a12', '#6b2fa0', '#c9a227', '#2a7f8f'];
const STRIPES = ['#f5d142', '#ffffff', '#1a1a1a', '#2aa198', '#e53935'];
const GLASS = '#1c252b';

const rbCache = new Map();
function rbox(b, w, h, d, r, color, x, y, z, ry = 0) {
  const k = [w, h, d, r].map((v) => v.toFixed(2)).join();
  if (!rbCache.has(k)) rbCache.set(k, new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)));
  b.geom(rbCache.get(k), color, x, y, z, 0, ry, 0);
}
const exCache = new Map();
function side(key, pts, width, bevel = 0.06) {
  if (!exCache.has(key)) {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
    g.translate(0, 0, -(width - 2 * bevel) / 2); g.rotateY(-Math.PI / 2);
    exCache.set(key, g);
  }
  return exCache.get(key);
}
function wheel(b, x, y, z, r, w, rim = '#9a9a9a') {
  b.geom(unitCyl(12), '#151515', x, y, z, 0, 0, Math.PI / 2, r, w, r);
  b.geom(unitCyl(12), rim, x + Math.sign(x || 1) * (w / 2 + 0.005), y, z, 0, 0, Math.PI / 2, r * 0.55, 0.02, r * 0.55);
}
const TORUS = new THREE.TorusGeometry(1, 0.06, 4, 14);
function spokeWheel(b, x, y, z, r) {
  b.geom(TORUS, '#1a1a1a', x, y, z, 0, Math.PI / 2, 0, r, r, r);
  for (let k = 0; k < 6; k++) b.box(0.012, r * 2, 0.012, '#8a8a8a', x, y, z, (k * Math.PI) / 6, 0, 0);
}

// ---------- people ----------
const CAPS = new Map();
const cap = (r, l) => { const k = r + '_' + l; if (!CAPS.has(k)) CAPS.set(k, new THREE.CapsuleGeometry(r, l, 2, 7)); return CAPS.get(k); };
const CONE = new Map();
const cone = (t, bt) => { const k = t + '_' + bt; if (!CONE.has(k)) CONE.set(k, new THREE.CylinderGeometry(t, bt, 1, 10)); return CONE.get(k); };
const HEAD = new THREE.SphereGeometry(1, 10, 7);

export function outfit(kind) {
  const skin = pick(SKIN);
  if (kind === 'woman') { const k = pick(KAMEEZ); return { kind, skin, top: k, legs: pick(['#f2e6d0', '#e8d5b0', k, '#222']), scarf: pick(KAMEEZ), hijab: rng() < 0.5 ? pick(['#111', '#3b2a4a', '#6b4b3a', '#1d3557', '#e8e0d0']) : null }; }
  if (kind === 'panjabi') return { kind, skin, top: '#f4f2ea', legs: '#e8e4d8', cap: '#ffffff' };
  if (kind === 'police') return { kind, skin, top: '#e9e4d6', legs: '#1c2541', cap: '#f5f5f5' };
  if (kind === 'kid') return { kind, skin, top: pick(['#f5f5f5', '#9fc5e8', '#f6b26b', '#e06666']), legs: pick(PANTS) };
  if (kind === 'man_lungi') return { kind, skin, top: pick(SHIRT), lungi: pick(LUNGI), legs: skin };
  return { kind: 'man', skin, top: pick(SHIRT), legs: pick(PANTS) };
}
// torso + head (+lungi/kameez) into builder b, standing origin at feet
export function personUpper(b, o, x = 0, y = 0, z = 0) {
  if (o.kind === 'woman' || o.kind === 'panjabi') b.geom(cone(0.19, 0.26), o.top, x, y + 1.02, z, 0, 0, 0, 1, o.kind === 'woman' ? 0.85 : 1.0, 0.8);
  b.geom(cap(0.17, 0.32), o.top, x, y + 1.25, z, 0, 0, 0, 1.25, 1, 0.78);
  if (o.lungi) b.geom(cone(0.19, 0.23), o.lungi, x, y + 0.62, z, 0, 0, 0, 1, 0.62, 0.85);
  else if (o.kind !== 'woman' && o.kind !== 'panjabi') b.geom(cap(0.15, 0.1), o.legs, x, y + 0.9, z, 0, 0, Math.PI / 2, 0.9, 1.3, 0.8);
  if (o.scarf) b.geom(cap(0.06, 0.36), o.scarf, x, y + 1.43, z + 0.02, 0, 0, Math.PI / 2, 1, 1, 1);
  b.geom(cap(0.05, 0.06), o.skin, x, y + 1.5, z);
  b.geom(HEAD, o.skin, x, y + 1.62, z, 0, 0, 0, 0.105, 0.125, 0.115);
  if (o.hijab) b.geom(HEAD, o.hijab, x, y + 1.62, z - 0.01, 0, 0, 0, 0.13, 0.15, 0.135);
  else if (o.cap) { b.geom(unitCyl(12), o.cap, x, y + 1.72, z, 0, 0, 0, 0.11, 0.06, 0.11); if (o.kind === 'police') b.box(0.2, 0.02, 0.1, '#111', x, y + 1.7, z + 0.13); }
  else b.geom(HEAD, '#15110f', x, y + 1.665, z - 0.015, 0, 0, 0, 0.11, 0.075, 0.12);
}
export function legGeo(color, skin) {
  const b = new GeoBuilder();
  b.geom(cap(0.07, 0.68), color, 0, -0.42, 0);
  b.geom(cap(0.05, 0.12), '#2a1f1a', 0, -0.86, 0.06, Math.PI / 2, 0, 0);
  return b.build();
}
export function armGeo(color, skin) {
  const b = new GeoBuilder();
  b.geom(cap(0.055, 0.22), color, 0, -0.14, 0);
  b.geom(cap(0.045, 0.22), skin, 0, -0.42, 0);
  return b.build();
}
// seated person merged into a vehicle (rider). y = seat height
function rider(b, x, y, z, o = outfit(rng() < 0.85 ? 'man' : 'man_lungi'), opts = {}) {
  b.geom(cap(0.17, 0.3), o.top, x, y + 0.36, z, 0, 0, 0, 1.2, 1, 0.78);
  b.geom(HEAD, o.skin, x, y + 0.78, z, 0, 0, 0, 0.105, 0.125, 0.115);
  if (opts.helmet) b.geom(HEAD, opts.helmet, x, y + 0.82, z, 0, 0, 0, 0.15, 0.14, 0.16);
  else b.geom(HEAD, '#15110f', x, y + 0.83, z - 0.015, 0, 0, 0, 0.11, 0.075, 0.12);
  const lg = o.lungi || o.legs;
  for (const s of [-1, 1]) {
    b.geom(cap(0.075, 0.3), lg, x + s * 0.1, y + 0.05, z + 0.22, Math.PI / 2, 0, 0);
    b.geom(cap(0.06, 0.32), o.legs === lg ? lg : o.skin, x + s * 0.1, y - 0.22, z + 0.42);
    b.geom(cap(0.05, 0.32), o.top, x + s * 0.2, y + 0.42, z + 0.2, 1.1, 0, 0);
  }
}

// ---------- vehicles (forward = +z, origin on the ground at centre) ----------
export const VEHICLES = {
  car() {
    const b = new GeoBuilder(), micro = rng() < 0.3, c = pick(CAR_COLORS);
    let len, wid;
    if (micro) {
      len = 4.7; wid = 1.85;
      rbox(b, wid, 1.55, len, 0.2, c, 0, 1.12, 0);
      rbox(b, wid + 0.02, 0.55, len * 0.78, 0.12, GLASS, 0, 1.5, -0.25);
      rbox(b, wid * 0.88, 0.7, 0.12, 0.05, GLASS, 0, 1.42, len / 2 - 0.02);
    } else {
      len = 4.35; wid = 1.76;
      b.geom(side('carBody', [[-2.1, 0.32], [-2.15, 0.62], [-2.05, 0.9], [-1.3, 0.98], [1.2, 0.98], [1.95, 0.84], [2.15, 0.62], [2.12, 0.32]], wid), c);
      b.geom(side('carCab', [[-1.35, 0.96], [-0.85, 1.4], [0.45, 1.43], [1.15, 0.96]], wid - 0.2, 0.05), GLASS);
      b.geom(side('carRoof', [[-0.8, 1.38], [-0.82, 1.45], [0.42, 1.48], [0.47, 1.41]], wid - 0.16, 0.04), c);
      for (const s of [-1, 1]) b.box(0.08, 0.42, 0.1, c, s * 0.74, 1.18, -0.2, 0, 0, s * 0.18);
    }
    for (const s of [-1, 1]) {
      b.box(0.34, 0.12, 0.05, '#fff6d0', s * 0.6, 0.8, len / 2 + 0.05);
      b.box(0.3, 0.12, 0.05, '#b3121b', s * 0.62, 0.86, -len / 2 - 0.05);
      b.box(0.1, 0.08, 0.16, c, s * (wid / 2 + 0.06), 1.0, 0.8);
      for (const t of [-1, 1]) wheel(b, s * (wid / 2 - 0.12), 0.32, t * len * 0.31, 0.32, 0.22);
    }
    b.box(wid * 0.98, 0.16, 0.14, '#2a2a2a', 0, 0.42, len / 2 + 0.02);
    b.box(wid * 0.98, 0.16, 0.14, '#2a2a2a', 0, 0.42, -len / 2 - 0.02);
    b.box(0.5, 0.13, 0.02, '#f2f2f2', 0, 0.55, -len / 2 - 0.1);
    return { geo: b.build(), len, wid, speed: rand(8, 12), horn: 'car', type: 'car' };
  },
  bus() {
    if (rng() < 0.25) return VEHICLES.brtc();
    const b = new GeoBuilder(), len = 10.5, wid = 2.5, c = pick(BUS_COLORS), c2 = pick(STRIPES);
    rbox(b, wid, 2.6, len, 0.3, c, 0, 1.85, 0);
    rbox(b, wid + 0.03, 0.95, len * 0.84, 0.1, GLASS, 0, 2.45, -0.4);
    rbox(b, wid * 0.92, 1.15, 0.1, 0.05, GLASS, 0, 2.35, len / 2 - 0.02);
    b.box(wid + 0.04, 0.28, len * 0.97, c2, 0, 1.55, 0);
    b.box(wid + 0.04, 0.1, len * 0.97, c2, 0, 3.0, 0);
    rbox(b, 1.6, 0.25, 3, 0.08, '#c8c8c8', 0, 3.25, -1);
    b.box(1.3, 0.3, 0.04, '#111', 0, 3.0, len / 2 + 0.04);
    b.box(0.05, 2.0, 1.0, '#2a2a2a', wid / 2 + 0.02, 1.6, len / 2 - 1.6);
    for (let i = 0; i < 6; i++) b.box(0.03, rand(0.15, 0.5), rand(0.3, 1.2), pick(['#5a5048', '#3d3833', '#7a6a55']), (rng() < 0.5 ? 1 : -1) * (wid / 2 + 0.02), rand(0.8, 1.4), rand(-4.5, 4.5));
    for (const s of [-1, 1]) {
      b.box(0.3, 0.2, 0.05, '#fff6d0', s * 0.9, 0.95, len / 2 + 0.03);
      b.box(0.2, 0.3, 0.05, '#b3121b', s * 1.0, 1.0, -len / 2 - 0.03);
      b.box(0.06, 0.5, 0.06, '#222', s * (wid / 2 + 0.15), 2.2, len / 2 - 0.3);
      for (const t of [-1, 1]) wheel(b, s * 1.05, 0.5, t * 3.4, 0.5, 0.32);
    }
    return { geo: b.build(), len, wid, speed: rand(7, 9.5), horn: 'bus', type: 'bus' };
  },
  // red BRTC double-decker
  brtc() {
    const b = new GeoBuilder(), len = 10.8, wid = 2.5, R = '#c62828';
    rbox(b, wid, 4.0, len, 0.35, R, 0, 2.55, 0);
    for (const y of [2.25, 3.95]) rbox(b, wid + 0.03, 0.85, len * 0.86, 0.1, GLASS, 0, y, -0.3);
    rbox(b, wid * 0.92, 1.0, 0.1, 0.05, GLASS, 0, 2.2, len / 2 - 0.02);
    rbox(b, wid * 0.92, 0.85, 0.1, 0.05, GLASS, 0, 3.95, len / 2 - 0.02);
    b.box(wid + 0.04, 0.22, len * 0.97, '#f5f5f5', 0, 1.6, 0);
    b.box(wid + 0.04, 0.12, len * 0.97, '#f5f5f5', 0, 3.2, 0);
    b.box(1.5, 0.3, 0.04, '#111', 0, 3.3, len / 2 + 0.04);
    b.box(0.05, 2.0, 1.0, '#2a2a2a', wid / 2 + 0.02, 1.5, len / 2 - 1.6);
    for (const s of [-1, 1]) {
      b.box(0.3, 0.2, 0.05, '#fff6d0', s * 0.9, 0.95, len / 2 + 0.03);
      b.box(0.2, 0.3, 0.05, '#b3121b', s * 1.0, 1.0, -len / 2 - 0.03);
      for (const t of [-1, 1]) wheel(b, s * 1.05, 0.5, t * 3.4, 0.5, 0.32);
    }
    return { geo: b.build(), len, wid, speed: rand(6.5, 8.5), horn: 'bus', type: 'bus' };
  },
  cng() {
    const b = new GeoBuilder(), len = 2.75, wid = 1.4, G = '#2c8c3c', D = '#1f5a2b';
    rbox(b, 1.3, 0.5, 2.25, 0.08, G, 0, 0.58, -0.15);
    rbox(b, 0.95, 0.8, 0.6, 0.22, G, 0, 0.88, 1.0);
    rbox(b, 1.38, 1.02, 1.9, 0.07, D, 0, 1.32, -0.25);
    rbox(b, 1.42, 0.12, 2.05, 0.06, G, 0, 1.86, -0.22);
    rbox(b, 1.4, 0.28, 1.9, 0.06, G, 0, 0.95, -0.25);
    for (let k = -3; k <= 3; k++) b.box(1.4, 0.02, 0.02, '#163f1f', 0, 1.35 + k * 0.1, -0.25);
    b.box(1.15, 0.55, 0.04, '#2a3a40', 0, 1.48, 0.7);
    b.geom(UNIT_SPHERE, '#fff3c4', 0, 1.05, 1.31, 0, 0, 0, 0.09, 0.09, 0.05);
    rider(b, 0, 0.85, 0.15, outfit('man'));
    if (rng() < 0.6) rider(b, -0.3, 0.85, -0.75, outfit(rng() < 0.5 ? 'man' : 'woman'));
    wheel(b, 0, 0.26, 1.05, 0.26, 0.14);
    for (const s of [-1, 1]) wheel(b, s * 0.62, 0.26, -0.75, 0.26, 0.14);
    return { geo: b.build(), len, wid, speed: rand(6.5, 9), horn: 'cng', type: 'cng' };
  },
  rickshaw() {
    const b = new GeoBuilder(), len = 2.7, wid = 1.15;
    const body = pick(['#c0262d', '#1f6f3a', '#2346a0', '#d9a400']), hood = pick(['#1a1a1a', '#1d3f8a', '#8a1d1d', '#0f5d3a', '#5a2d82']);
    for (const s of [-1, 1]) spokeWheel(b, s * 0.56, 0.36, -0.75, 0.36);
    spokeWheel(b, 0, 0.33, 1.05, 0.33);
    b.box(1.12, 0.04, 0.04, '#333', 0, 0.36, -0.75);
    rbox(b, 1.0, 0.36, 0.62, 0.08, body, 0, 0.76, -0.7);
    rbox(b, 1.02, 0.13, 0.56, 0.05, '#b31b3b', 0, 0.99, -0.68);
    rbox(b, 1.06, 0.58, 0.07, 0.03, pick(['#f2c14e', '#e85d75', '#4fb3bf', '#9b5de5']), 0, 0.86, -1.04);
    b.geom(halfCyl(), hood, 0, 1.05, -0.95, 0, 0, Math.PI / 2, 0.6, 1.08, 0.55);
    for (let k = 0; k < 8; k++) b.box(0.1, 0.08, 0.02, pick(['#ffd54f', '#e53935', '#43a047', '#ffffff']), -0.45 + k * 0.13, 1.08, -0.4);
    b.box(0.05, 0.05, 1.6, '#333', 0, 0.55, 0.2);
    b.box(0.8, 0.04, 0.4, '#444', 0, 0.5, -0.3);
    b.box(0.04, 0.6, 0.04, '#333', 0, 0.7, 1.0);
    b.box(0.6, 0.035, 0.035, '#333', 0, 1.05, 0.95);
    b.box(0.2, 0.06, 0.26, '#222', 0, 0.95, 0.5);
    rider(b, 0, 0.95, 0.42, outfit(rng() < 0.6 ? 'man_lungi' : 'man'));
    if (rng() < 0.55) rider(b, rand(-0.2, 0.2), 1.02, -0.78, outfit(rng() < 0.5 ? 'woman' : 'man'));
    return { geo: b.build(), len, wid, speed: rand(2.8, 3.8), horn: 'bell', type: 'rickshaw' };
  },
  bike() {
    const b = new GeoBuilder(), len = 2.0, wid = 0.75, c = pick(['#b3121b', '#111', '#1d3f8a', '#555']);
    wheel(b, 0, 0.31, 0.68, 0.31, 0.1, '#777'); wheel(b, 0, 0.31, -0.68, 0.31, 0.1, '#777');
    rbox(b, 0.3, 0.32, 0.6, 0.1, c, 0, 0.82, 0.15);
    rbox(b, 0.26, 0.25, 0.9, 0.06, '#222', 0, 0.55, -0.1);
    rbox(b, 0.28, 0.08, 0.6, 0.04, '#111', 0, 0.92, -0.3);
    b.box(0.7, 0.035, 0.035, '#222', 0, 1.1, 0.55);
    b.geom(UNIT_SPHERE, '#fff6d0', 0, 0.98, 0.75, 0, 0, 0, 0.09, 0.09, 0.05);
    rider(b, 0, 0.92, -0.25, outfit('man'), { helmet: pick(['#222', '#c00', '#fff', '#1d3f8a']) });
    if (rng() < 0.4) rider(b, 0, 0.96, -0.65, outfit(rng() < 0.5 ? 'woman' : 'man'));
    return { geo: b.build(), len, wid, speed: rand(9, 13), horn: 'bike', type: 'bike' };
  },
};

// crew for imported (.glb) vehicle bodies; a few cached variants
const crewCache = {};
export function crewGeo(type) {
  const list = (crewCache[type] ||= []);
  if (list.length >= 8) return pick(list);
  const b = new GeoBuilder();
  if (type === 'cng') {
    rider(b, 0, 0.82, 0.18, outfit('man'));
    if (rng() < 0.65) rider(b, rand(-0.3, 0.3), 0.78, -0.55, outfit(rng() < 0.5 ? 'woman' : 'man'));
  } else if (type === 'rickshaw') {
    rider(b, 0, 1.02, 0.28, outfit(rng() < 0.6 ? 'man_lungi' : 'man'));
    if (rng() < 0.6) rider(b, rand(-0.18, 0.18), 1.02, -0.6, outfit(rng() < 0.5 ? 'woman' : 'man'));
  }
  const g = b.build(); list.push(g); return g;
}
