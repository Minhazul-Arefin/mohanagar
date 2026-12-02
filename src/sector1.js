// Sector 1 (Motijheel · Ramna · Khilgaon): hand-made landmark models placed on their real OSM footprints.
// sector1Plan(map) runs before the city is built (which OSM blocks to replace, where the high-rises are);
// createSector1(scene, map, city) adds the models and their colliders.
import * as THREE from 'three';
import { GeoBuilder, UNIT_SPHERE, UNIT_HEMI, unitCyl } from './geo.js';

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.02, side: THREE.DoubleSide });
const WATER = new THREE.MeshStandardMaterial({ color: '#3d6f86', roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.85 });

// footprints in world metres (centres of the OSM buildings they replace)
const SITE = {
  baitul: { x: 255, z: 6579 },        // Baitul Mukarram National Mosque
  stadium: { x: 357, z: 6744 },       // Bangabandhu National Stadium
  kamalapur: { x: 1667, z: 6361 },    // Kamalapur Railway Station (OSM outline centre)
  minar: { x: -1361, z: 6790 },       // Central Shaheed Minar plaza
  shapla: { x: 1185, z: 6903 },       // Shapla Chattar roundabout, Motijheel
};

export function sector1Plan(map) {
  const a = map.toXZ(23.7350, 90.4135), b = map.toXZ(23.7262, 90.4225); // Motijheel / Dilkusha business district
  return {
    skip: [SITE.baitul, SITE.stadium, SITE.kamalapur, SITE.minar].map((s) => ({ x: s.x, z: s.z, r: 6 })),
    tall: [{ x0: a.x, z0: a.z, x1: b.x, z1: b.z, min: 10, max: 24 }],
  };
}

function label(lines, w, h, bg = '#14532d', fg = '#ffffff') {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w);
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = fg;
  lines.forEach(([t, size, weight], i) => { x.font = `${weight || 700} ${size}px "Hind Siliguri", sans-serif`; x.fillText(t, 512, c.height * (i + 0.5) / lines.length); });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.15 }));
  return m;
}
const ring = (cx, cz, r, n = 24) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cz + Math.sin((i / n) * Math.PI * 2) * r]);
const rect = (cx, cz, w, d) => [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx - w / 2, cz + d / 2]];

// ---------- Baitul Mukarram: the white cube on a podium ----------
function baitul(b, add, city) {
  const { x, z } = SITE.baitul, W = '#f3f1ea', SH = '#d9d5ca';
  b.box(104, 5, 80, SH, x, 2.5, z);                                     // podium with shops
  for (let k = 0; k < 16; k++) b.box(4.2, 3.2, 0.1, '#3b3f44', x - 48 + k * 6.4, 1.8, z + 40.05);   // shop fronts (south)
  for (let k = 0; k < 16; k++) b.box(4.2, 3.2, 0.1, '#3b3f44', x - 48 + k * 6.4, 1.8, z - 40.05);   // (north)
  const cx = x - 22, C = 40, H = 30;                                    // the cube: prayer hall at the west end
  b.box(C, H, C, W, cx, 5 + H / 2, z);
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {         // tall recessed window slots on each face
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
      const t = -C / 2 + 4 + i * ((C - 8) / 5), y = 5 + 4.5 + j * 6.5;
      b.box(nz ? 1.6 : 0.12, 4.6, nx ? 1.6 : 0.12, '#59616a', cx + nx * (C / 2 + 0.02) + nz * t, y, z + nz * (C / 2 + 0.02) + nx * t);
    }
  }
  b.box(C + 0.8, 1.0, C + 0.8, SH, cx, 5 + H + 0.5, z);                // cornice
  // courtyard arcade to the east
  for (let k = 0; k < 9; k++) for (const s of [-1, 1]) b.box(0.9, 6, 0.9, W, x + 2 + k * 5.5, 8, z + s * 26);
  for (const s of [-1, 1]) b.box(46, 1.2, 4, W, x + 24, 11.6, z + s * 26);
  b.box(3, 4, 3, W, x + 24, 7, z);                                      // ablution fountain
  b.geom(UNIT_HEMI, W, x + 24, 9, z, 0, 0, 0, 2, 1.6, 2);
  // eastern gate: three arches
  for (let k = -1; k <= 1; k++) { b.box(1.4, 9, 1.4, W, x + 51, 9.5, z + k * 7 - 2.8); b.box(1.4, 9, 1.4, W, x + 51, 9.5, z + k * 7 + 2.8); b.box(1.6, 1.4, 7, W, x + 51, 13.3, z + k * 7); }
  add(rect(x, z, 104, 80), 5);
  add(rect(cx, z, C, C), 5 + H);
  const sign = label([['বায়তুল মোকাররম জাতীয় মসজিদ', 64], ['Baitul Mukarram National Mosque', 40, 500]], 14, 2.6);
  sign.position.set(x + 52.2, 5.9, z); sign.rotation.y = Math.PI / 2; city.signs.push(sign);
}

// ---------- Bangabandhu National Stadium: open bowl, track, floodlights ----------
function stadium(b, add) {
  const { x, z } = SITE.stadium, OA = 108, OB = 116, IA = 60, IB = 88, N = 48, TOP = 16;
  const E = (a, A, B) => [x + Math.cos(a) * A, z + Math.sin(a) * B];
  const seat = ['#1f6f43', '#c0392b', '#1f6f43', '#e6e6e6'];
  for (let k = 0; k < N; k++) {
    if (k % 12 === 0) continue; // four gates into the bowl
    const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
    const o0 = E(a0, OA, OB), o1 = E(a1, OA, OB), i0 = E(a0, IA, IB), i1 = E(a1, IA, IB);
    // raked seating: inner edge 2.5 m up, outer edge at the top
    b.quad([i0[0], 2.5, i0[1]], [i1[0], 2.5, i1[1]], [o1[0], TOP, o1[1]], [o0[0], TOP, o0[1]], [[0, 0], [0, 0], [0, 0], [0, 0]], seat[Math.floor(k / 3) % 4]);
    b.wall(o1[0], o1[1], o0[0], o0[1], 0, TOP + 1.2, 0, 0, 0, 0, k % 2 ? '#d8d2c4' : '#cfc8b8');   // outer wall
    b.wall(i0[0], i0[1], i1[0], i1[1], 0, 2.5, 0, 0, 0, 0, '#e8e4da');                               // pitch-side wall
    for (let r = 1; r < 6; r++) { const t = r / 6, p0 = [i0[0] + (o0[0] - i0[0]) * t, i0[1] + (o0[1] - i0[1]) * t], p1 = [i1[0] + (o1[0] - i1[0]) * t, i1[1] + (o1[1] - i1[1]) * t]; b.wall(p0[0], p0[1], p1[0], p1[1], 2.5 + (TOP - 2.5) * t, 2.7 + (TOP - 2.5) * t, 0, 0, 0, 0, '#bcb6a8'); }
    // outer facade columns
    b.box(1.2, TOP + 1.2, 1.2, '#efebe2', o0[0], (TOP + 1.2) / 2, o0[1]);
    // roof over the west grandstand
    if (Math.cos(a0) < -0.75) {
      const r0 = E(a0, IA + 6, IB + 6), r1 = E(a1, IA + 6, IB + 6);
      b.quad([r0[0], TOP + 6, r0[1]], [r1[0], TOP + 6, r1[1]], [o1[0], TOP + 8, o1[1]], [o0[0], TOP + 8, o0[1]], [[0, 0], [0, 0], [0, 0], [0, 0]], '#e9e9e6');
    }
    add([o0, o1, i1, i0], TOP);
  }
  // running track
  for (let k = 0; k < N; k++) {
    const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
    const o0 = E(a0, IA - 1, IB - 1), o1 = E(a1, IA - 1, IB - 1), i0 = E(a0, IA - 11, IB - 11), i1 = E(a1, IA - 11, IB - 11);
    b.tri([o0[0], 0.07, o0[1]], [o1[0], 0.07, o1[1]], [i1[0], 0.07, i1[1]], '#a4533a'); b.tri([o0[0], 0.07, o0[1]], [i1[0], 0.07, i1[1]], [i0[0], 0.07, i0[1]], '#a4533a');
    b.tri([i0[0], 0.06, i0[1]], [i1[0], 0.06, i1[1]], [x, 0.06, z], '#4f8a3a');
  }
  b.box(0.15, 2.4, 7.3, '#ffffff', x, 1.2, z - (IB - 22)); b.box(0.15, 2.4, 7.3, '#ffffff', x, 1.2, z + (IB - 22)); // goals
  // four floodlight towers
  for (const a of [0.8, 2.35, 3.93, 5.5]) {
    const [tx, tz] = E(a, OA + 6, OB + 6);
    b.geom(unitCyl(8, 0.6), '#9aa0a6', tx, 24, tz, 0, 0, 0, 1.1, 48, 1.1);
    const yaw = Math.atan2(x - tx, z - tz);
    b.box(9, 6, 0.8, '#5c6166', tx, 49, tz, 0.35, yaw, 0, 'YXZ');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.box(1.6, 1.4, 0.2, '#fffbe6', tx + Math.cos(yaw) * (-3.3 + i * 2.2) + Math.sin(yaw) * 0.5, 47.3 + j * 1.8, tz - Math.sin(yaw) * (-3.3 + i * 2.2) + Math.cos(yaw) * 0.5, 0.35, yaw, 0, 'YXZ');
  }
}

// ---------- Kamalapur Railway Station: the umbrella shell roofs ----------
function kamalapur(b, add, col, city) {
  const X0 = 1590, Z0 = 6265, NX = 8, NZ = 5, S = 16.5, LOW = 9.2, HIGH = 12.8, WT = '#ecebe6';
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const cx = X0 + S * (i + 0.5), cz = Z0 + S * (j + 0.5), h = S / 2 - 0.25, c = [cx, LOW, cz];
    const P = [[-h, -h], [0, -h], [h, -h], [h, 0], [h, h], [0, h], [-h, h], [-h, 0]].map(([dx, dz], k) => [cx + dx, k % 2 ? HIGH - 0.9 : HIGH, cz + dz]);
    for (let k = 0; k < 8; k++) b.quad(c, P[k], P[(k + 1) % 8], P[(k + 1) % 8], [[0, 0], [0, 0], [0, 0], [0, 0]], WT);
    for (let k = 0; k < 8; k++) { const p = P[k], q = P[(k + 1) % 8]; b.quad([p[0], p[1] - 0.35, p[2]], [q[0], q[1] - 0.35, q[2]], q, p, [[0, 0], [0, 0], [0, 0], [0, 0]], '#d6d3ca'); }
    b.geom(unitCyl(10, 0.7), '#e2dfd6', cx, LOW / 2, cz, 0, 0, 0, 0.75, LOW, 0.75);   // the umbrella's stem
    col(cx, cz, 0.8);
  }
  // glazed booking hall under the western shells
  const hx = 1606, hz = 6318, hw = 30, hd = 50;
  b.box(hw, 6, hd, '#7fa3b5', hx, 3, hz);
  for (let k = 0; k <= 10; k++) { b.box(0.3, 6, 0.3, '#f2f2f2', hx - hw / 2, 3, hz - hd / 2 + k * hd / 10); b.box(0.3, 6, 0.3, '#f2f2f2', hx + hw / 2, 3, hz - hd / 2 + k * hd / 10); }
  b.box(hw + 0.4, 0.5, hd + 0.4, '#f2f2f2', hx, 6.2, hz);
  add(rect(hx, hz, hw, hd), 6.4);
  // platforms (raised, between the tracks) north of the concourse
  for (const px of [1664, 1694, 1724]) { b.box(6, 0.9, 70, '#b7b1a5', px, 0.45, Z0 - 36); for (let k = 0; k < 6; k++) b.box(0.3, 4, 0.3, '#5b6066', px, 2.9, Z0 - 66 + k * 12); b.box(5, 0.2, 70, '#7a3b2e', px, 4.9, Z0 - 36); }
  const sign = label([['কমলাপুর রেলওয়ে স্টেশন', 64], ['Kamalapur Railway Station', 40, 500]], 16, 3, '#0b3d2e');
  sign.position.set(X0 - 0.4, 10.2, Z0 + 2.5 * S); sign.rotation.y = -Math.PI / 2; city.signs.push(sign);
}

// ---------- Central Shaheed Minar ----------
function minar(b, col) {
  const { x, z } = SITE.minar, M = '#f5f4f0', cz = z - 4; // faces south (+z)
  for (let s = 0; s < 3; s++) b.box(64 - s * 6, 0.15, 30 - s * 4, s % 2 ? '#e6e3dc' : '#f0eee8', x, 0.075 + s * 0.15, cz + s);
  const top = 0.45;
  // a frame: two posts, a top bar and slender bars inside; lean = forward bend of the top part (the bowing mother)
  const frame = (fx, fz, w, h, ry, bend = 0) => {
    const f = new GeoBuilder(), hb = bend ? h * 0.72 : h;
    for (const s of [-1, 1]) f.box(0.55, hb, 0.55, M, s * w / 2, hb / 2, 0);
    for (let k = 1; k < 5; k++) f.box(0.14, hb, 0.14, M, -w / 2 + (k * w) / 5, hb / 2, 0);
    if (bend) {
      const L = h - hb, by = hb + Math.cos(bend) * L / 2, bz = Math.sin(bend) * L / 2;
      for (const s of [-1, 1]) f.box(0.55, L, 0.55, M, s * w / 2, by, bz, bend, 0, 0);
      for (let k = 1; k < 5; k++) f.box(0.14, L, 0.14, M, -w / 2 + (k * w) / 5, by, bz, bend, 0, 0);
      f.box(w + 0.55, 0.55, 0.55, M, 0, hb + Math.cos(bend) * L, Math.sin(bend) * L);
    } else f.box(w + 0.55, 0.55, 0.55, M, 0, h, 0);
    b.append(f.build(), fx, top, fz, ry);
    for (const s of [-1, 1]) col(fx + Math.cos(ry) * s * w / 2, fz - Math.sin(ry) * s * w / 2, 0.45);
  };
  b.geom(unitCyl(40), '#d32f2f', x, top + 8, cz - 3.2, Math.PI / 2, 0, 0, 4.6, 0.3, 4.6); // the red sun behind
  frame(x, cz - 1.5, 7, 15.5, 0, 0.6);
  frame(x - 8.5, cz + 0.8, 3.6, 10.5, 0.35); frame(x + 8.5, cz + 0.8, 3.6, 10.5, -0.35);
  frame(x - 14, cz + 3.4, 3.2, 9, 0.6); frame(x + 14, cz + 3.4, 3.2, 9, -0.6);
}

// ---------- Shapla Chattar: the water-lily fountain ----------
function shapla(b, water, add) {
  const { x, z } = SITE.shapla, R = 15;
  for (let k = 0; k < 36; k++) { const a0 = (k / 36) * Math.PI * 2, a1 = ((k + 1) / 36) * Math.PI * 2; b.wall(x + Math.cos(a1) * R, z + Math.sin(a1) * R, x + Math.cos(a0) * R, z + Math.sin(a0) * R, 0, 0.7, 0, 0, 0, 0, '#d9d4c8'); b.tri([x + Math.cos(a0) * R, 0.7, z + Math.sin(a0) * R], [x + Math.cos(a1) * R, 0.7, z + Math.sin(a1) * R], [x + Math.cos(a1) * (R - 0.6), 0.7, z + Math.sin(a1) * (R - 0.6)], '#e8e4da'); b.tri([x + Math.cos(a0) * R, 0.7, z + Math.sin(a0) * R], [x + Math.cos(a1) * (R - 0.6), 0.7, z + Math.sin(a1) * (R - 0.6)], [x + Math.cos(a0) * (R - 0.6), 0.7, z + Math.sin(a0) * (R - 0.6)], '#e8e4da'); }
  water.geometry = new THREE.CircleGeometry(R - 0.6, 40).rotateX(-Math.PI / 2); water.position.set(x, 0.5, z);
  b.geom(unitCyl(16), '#e8e4da', x, 2.5, z, 0, 0, 0, 2.2, 4, 2.2);                       // pedestal
  const petal = (n, len, tilt, y, off, c) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + off, f = new GeoBuilder();
      f.geom(UNIT_SPHERE, c, 0, 0, len / 2, 0, 0, 0, len * 0.16, 0.18, len / 2);
      b.append(f.build(), x, y, z, a, -tilt);
    }
  };
  petal(10, 3.2, 0.05, 1.0, 0, '#4f7f2e');                                                  // lily pads
  petal(12, 7, 0.45, 4.6, 0, '#fbfaf7'); petal(10, 5.6, 0.85, 4.9, 0.3, '#f7f0f2'); petal(8, 4.2, 1.2, 5.2, 0.1, '#f3e4ea');
  b.geom(UNIT_SPHERE, '#d8c24a', x, 5.6, z, 0, 0, 0, 1.1, 0.8, 1.1);
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; b.geom(unitCyl(6, 0.3), '#e3f2fd', x + Math.cos(a) * 10, 1.6, z + Math.sin(a) * 10, 0, 0, 0, 0.12, 2.2, 0.12); } // jets
  add(ring(x, z, R + 0.3, 24), 0.7);
}

export function createSector1(scene, map, city) {
  const b = new GeoBuilder();
  city.signs = [];
  const add = (P, H) => city.addCollider(P, H), col = (x, z, r) => city.addColumn(x, z, r);
  const water = new THREE.Mesh(undefined, WATER);
  baitul(b, add, city); stadium(b, add); kamalapur(b, add, col, city); minar(b, col); shapla(b, water, add);
  const mesh = new THREE.Mesh(b.build(), MAT); mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh, water, ...city.signs);
  return { mesh, sites: SITE };
}
