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
  curzon: { x: -823, z: 6812 },       // Curzon Hall, Dhaka University
  aparajeyo: { x: -1752, z: 6012 },   // Aparajeyo Bangla, in front of the Arts Faculty
  raju: { x: -1459, z: 6229 },        // Raju Memorial Sculpture, TSC
};

// the clothes shop (Jamdani Fashion House) building: the Stone Atelier model, set back behind the footpath
const ATELIER = { w: 13.64, d: 11.69 };
function atelierSpot(map) {
  const f = map.frontOf(150, 6655); if (!f) return null;
  const off = f.w / 2 + 2.7 + ATELIER.d / 2;
  return { x: f.qx + f.nx * off, z: f.qz + f.nz * off, yaw: Math.atan2(-f.nx, -f.nz), f };
}
export function sector1Plan(map) {
  const at = atelierSpot(map);
  const a = map.toXZ(23.7350, 90.4135), b = map.toXZ(23.7262, 90.4225); // Motijheel / Dilkusha business district
  return {
    skip: [...[SITE.baitul, SITE.stadium, SITE.kamalapur, SITE.minar, SITE.curzon].map((s) => ({ x: s.x, z: s.z, r: 6 })), ...(at ? [{ x: at.x, z: at.z, r: 10 }] : [])],
    tall: [{ x0: a.x, z0: a.z, x1: b.x, z1: b.z, min: 10, max: 24 }],
    busy: [(() => { const p = map.toXZ(23.765, 90.385), q = map.toXZ(23.725, 90.430); return { x0: p.x, z0: p.z, x1: q.x, z1: q.z }; })()],
    styled: [
      { re: /^Supreme Court Main Building$/, color: '#f3f1ea', floors: 3, dome: 0.11 },
      { re: /^Old High Court Building$/, color: '#efe9da', floors: 2, dome: 0.12, corners: true },
      { re: /^Bangabhaban$/, color: '#f6f5f0', floors: 3, dome: 0.1, corners: true },
      { re: /^Supreme Court (Annex|Bar Association)/, color: '#ece8de', floors: 4 },
      { re: /^National Press Club$/, color: '#e9e3d3', floors: 3 },
    ],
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
// the downloaded model (assets/models/landmarks/shaheed_minar.glb, faces south) when it loaded, else the hand-made one
const MINAR_POSTS = [[2.8, -10.6], [5.05, -10.15], [8.95, -8.95], [10.9, -8.1], [14.1, -6.1]]; // frame posts, model metres (x mirrored)
function minarModel(scene, o, col) {
  const { x, z } = SITE.minar;
  o.position.set(x, 0, z); o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); scene.add(o);
  for (const [px, pz] of MINAR_POSTS) for (const s of [-1, 1]) col(x + s * px, z + pz, 0.5);
}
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

// ---------- Curzon Hall: red brick, horseshoe arcades, domed pavilions ----------
function curzon(b, add) {
  const { x, z } = SITE.curzon, W = 94, D = 48, H = 11, BR = '#9e4630', CR = '#e9dcbc', DK = '#3a2a24';
  b.box(W, H, D, BR, x, H / 2, z);
  b.box(W + 0.6, 0.6, D + 0.6, CR, x, H + 0.3, z);                      // cornice
  b.box(W + 0.4, 0.4, D + 0.4, CR, x, 5.6, z);                          // floor band
  for (let k = 0; k < Math.floor(W / 2.2); k++) b.box(0.7, 0.8, D + 0.7, CR, x - W / 2 + 1 + k * 2.2, H + 1, z); // parapet kiosks
  const arch = (cx, cy, cz, nx, nz) => { // cream frame, dark opening, round top
    const ry = Math.atan2(nx, nz);
    b.box(2.5, 3.2, 0.25, CR, cx, cy, cz, 0, ry, 0);
    b.geom(unitCyl(14), CR, cx + nx * 0.02, cy + 1.6, cz + nz * 0.02, Math.PI / 2, ry, 0, 1.25, 0.25, 1.25, 'YXZ');
    b.box(1.9, 3.0, 0.3, DK, cx + nx * 0.03, cy - 0.15, cz + nz * 0.03, 0, ry, 0);
    b.geom(unitCyl(14), DK, cx + nx * 0.05, cy + 1.35, cz + nz * 0.05, Math.PI / 2, ry, 0, 0.95, 0.3, 0.95, 'YXZ');
  };
  for (const s of [-1, 1]) {
    for (let k = 0; k < 26; k++) { const ax = x - W / 2 + 3 + k * ((W - 6) / 25); if (Math.abs(ax - x) < 8) continue; for (const f of [0, 1]) arch(ax, 2.3 + f * 5.4, z + s * (D / 2 + 0.05), 0, s); }
    for (let k = 0; k < 12; k++) for (const f of [0, 1]) arch(x + s * (W / 2 + 0.05), 2.3 + f * 5.4, z - D / 2 + 4 + k * ((D - 8) / 11), s, 0);
    // central porch with a dome
    b.box(16, 15, 5, BR, x, 7.5, z + s * (D / 2 + 2.5)); b.box(16.6, 0.7, 5.6, CR, x, 15.2, z + s * (D / 2 + 2.5));
    for (const t of [-1, 0, 1]) arch(x + t * 4.5, 2.6, z + s * (D / 2 + 5.05), 0, s);
    b.geom(UNIT_HEMI, CR, x, 15.5, z + s * (D / 2 + 1.5), 0, 0, 0, 4.2, 4.6, 4.2);
    b.geom(unitCyl(8, 0.1), CR, x, 20.6, z + s * (D / 2 + 1.5), 0, 0, 0, 0.3, 1.4, 0.3);
  }
  // corner towers with chhatris
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = x + sx * (W / 2 - 2), tz = z + sz * (D / 2 - 2);
    b.box(6, 15, 6, BR, tx, 7.5, tz); b.box(6.6, 0.6, 6.6, CR, tx, 15.3, tz);
    for (const a of [0.785, 2.356, 3.927, 5.498]) b.box(0.35, 2.6, 0.35, CR, tx + Math.cos(a) * 2.1, 16.9, tz + Math.sin(a) * 2.1);
    b.geom(UNIT_HEMI, CR, tx, 18.2, tz, 0, 0, 0, 2.6, 2.4, 2.6);
  }
  add(rect(x, z, W, D), H + 1);
  for (const s of [-1, 1]) add(rect(x, z + s * (D / 2 + 2.5), 16, 5), 15);
}

// ---------- stylised bronze/stone figure groups (Aparajeyo Bangla, Raju Memorial) ----------
function figure(b, x, z, ry, h, c, opts = {}) {
  const f = new GeoBuilder(), s = h / 1.75;
  f.geom(unitCyl(10, 0.75), c, 0, 0.45 * s, 0, 0, 0, 0, 0.22 * s, 0.9 * s, 0.16 * s);           // legs / lungi or sari
  f.geom(unitCyl(10, 0.8), c, 0, 1.15 * s, 0, 0, 0, 0, 0.21 * s, 0.55 * s, 0.14 * s);           // torso
  f.geom(UNIT_SPHERE, c, 0, 1.58 * s, 0, 0, 0, 0, 0.12 * s, 0.14 * s, 0.13 * s);                 // head
  for (const sd of [-1, 1]) {
    const up = opts.raise === sd;
    f.geom(unitCyl(6), c, sd * 0.27 * s, (up ? 1.55 : 1.05) * s, 0, 0, 0, sd * (up ? -0.25 : 0.12), 0.05 * s, 0.6 * s, 0.05 * s);
  }
  if (opts.rifle) f.box(0.05 * s, 0.05 * s, 1.0 * s, c, 0.3 * s, 1.5 * s, 0, 1.2, 0, 0);
  b.append(f.build(), x, opts.y || 0, z, ry);
}
function sculptures(b, col) {
  const A = SITE.aparajeyo, BZ = '#6f6a5e';
  b.box(7, 1.8, 5, '#d8d4ca', A.x, 0.9, A.z); b.box(7.6, 0.3, 5.6, '#bdb8ad', A.x, 0.15, A.z);
  figure(b, A.x - 1.3, A.z, Math.PI, 2.7, BZ, { y: 1.8, rifle: true });  // freedom-fighter student
  figure(b, A.x, A.z - 0.4, Math.PI, 2.9, BZ, { y: 1.8, raise: 1 });      // farmer with a raised arm
  figure(b, A.x + 1.3, A.z, Math.PI, 2.5, BZ, { y: 1.8 });                // the woman with a first-aid bag
  col(A.x, A.z, 3.4);
  const R = SITE.raju, ST = '#55524c';
  b.box(6, 1.2, 3, '#c9c4b8', R.x, 0.6, R.z);
  for (let k = 0; k < 7; k++) figure(b, R.x - 2.4 + k * 0.8, R.z + (k % 2) * 0.3, 0, 2.2, ST, { y: 1.2, raise: k === 3 ? 1 : 0 });
  col(R.x, R.z, 2.4);
}

// ---------- parks: dense instanced trees, paths, benches, the Ramna Batamul ----------
const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
const segD = (x, z, a, c) => { const dx = c[0] - a[0], dz = c[1] - a[1], L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
// kit: { trees: [[mesh parts]...], bushes: [...] } from assets/models/nature/plants.glb, or null for the built-in trees
async function parks(b, scene, map, city, rnd, kit) {
  const out = [];
  const trunkG = new THREE.CylinderGeometry(0.2, 0.32, 1, 6).translate(0, 0.5, 0);
  const crownG = new THREE.IcosahedronGeometry(1, 1);
  { const p = crownG.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.82 + 0.3 * Math.abs(Math.sin(p.getX(i) * 5.1 + p.getY(i) * 3.7 + p.getZ(i) * 4.3)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); } crownG.computeVertexNormals(); }
  const trunkM = new THREE.MeshStandardMaterial({ color: '#5a4434', roughness: 0.95 }), crownM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
  const GREENS = ['#355f22', '#3f6b2a', '#4a7a2c', '#2d5420', '#567d34'].map((c) => new THREE.Color(c));
  const water = city.bigAreas.filter((a) => a.k === 'water');
  const wide = !!kit?.models; // the trees.glb canopies are about twice as wide as the old ones: plant them further apart
  for (const [name, la, lo, sp0] of [['Ramna Park', 23.7380, 90.4006, 10], ['Suhrawardy Udyan', 23.7330, 90.3985, 11], ['Osmani Udyan', 23.7300, 90.4080, 10]]) {
    const spacing = wide ? sp0 * 1.7 : sp0;
    const c = map.toXZ(la, lo);
    const area = city.bigAreas.find((a) => a.k === 'grass' && c.x > a.x0 && c.x < a.x1 && c.z > a.z0 && c.z < a.z1 && inPoly(a.P, c.x, c.z));
    if (!area) continue;
    const wet = water.filter((w) => w.x1 > area.x0 && w.x0 < area.x1 && w.z1 > area.z0 && w.z0 < area.z1);
    // buildings inside the park (OSM tiles)
    const blds = [];
    for (let i = Math.floor(area.x0 / map.TILE); i <= Math.floor(area.x1 / map.TILE); i++) for (let j = Math.floor(area.z0 / map.TILE); j <= Math.floor(area.z1 / map.TILE); j++) {
      let d; try { d = await map.loadTile(i, j); } catch { continue; }
      for (const bb of (d && d.b) || []) { const P = []; for (let q = 0; q < bb.p.length; q += 2) P.push([bb.p[q], bb.p[q + 1]]); const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]); if (Math.max(...xs) > area.x0 && Math.min(...xs) < area.x1 && Math.max(...zs) > area.z0 && Math.min(...zs) < area.z1) blds.push({ P, x0: Math.min(...xs) - 3, x1: Math.max(...xs) + 3, z0: Math.min(...zs) - 3, z1: Math.max(...zs) + 3 }); }
    }
    const isWet = (x, z, m = 0) => wet.some((w) => x > w.x0 - m && x < w.x1 + m && z > w.z0 - m && z < w.z1 + m && (inPoly(w.P, x, z) || (m && [[m, 0], [-m, 0], [0, m], [0, -m]].some(([dx, dz]) => inPoly(w.P, x + dx, z + dz)))));
    const inBld = (x, z) => blds.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && (inPoly(q.P, x, z) || inPoly(q.P, x + 2.5, z) || inPoly(q.P, x - 2.5, z) || inPoly(q.P, x, z + 2.5) || inPoly(q.P, x, z - 2.5)));
    const ok = (x, z) => inPoly(area.P, x, z) && !isWet(x, z, 2.5) && !inBld(x, z) && !(map.nearestRoad(x, z)?.d < 3);
    // footpaths: a few straight walks between edge points through the middle
    const paths = [];
    const mid = [(area.x0 + area.x1) / 2, (area.z0 + area.z1) / 2];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI + rnd() * 0.5, R = Math.max(area.x1 - area.x0, area.z1 - area.z0);
      const A = [mid[0] + Math.cos(a) * R, mid[1] + Math.sin(a) * R], B = [mid[0] - Math.cos(a) * R, mid[1] - Math.sin(a) * R];
      let run = null;
      for (let t = 0; t <= 1.0001; t += 1 / 120) {
        const x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t, good = inPoly(area.P, x, z) && !isWet(x, z, 1.5) && !inBld(x, z);
        if (good) { if (!run) run = [x, z]; run[2] = x; run[3] = z; }
        if ((!good || t > 1) && run) { if (Math.hypot(run[2] - run[0], run[3] - run[1]) > 20) paths.push([[run[0], run[1]], [run[2], run[3]]]); run = null; }
      }
    }
    for (const [P0, P1] of paths) {
      const L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), dx = (P1[0] - P0[0]) / L, dz = (P1[1] - P0[1]) / L, nx = -dz * 1.3, nz = dx * 1.3;
      b.quad([P0[0] + nx, 0.045, P0[1] + nz], [P1[0] + nx, 0.045, P1[1] + nz], [P1[0] - nx, 0.045, P1[1] - nz], [P0[0] - nx, 0.045, P0[1] - nz], [[0, 0], [0, 0], [0, 0], [0, 0]], '#b9ab8c');
      for (let s = 12; s < L - 6; s += 26) { const bx = P0[0] + dx * s - nx * 1.6, bz = P0[1] + dz * s - nz * 1.6, ry = Math.atan2(dx, dz); b.box(0.5, 0.08, 1.8, '#6b4a2b', bx, 0.45, bz, 0, ry, 0); b.box(0.08, 0.5, 1.8, '#6b4a2b', bx - Math.cos(ry) * -0.25, 0.7, bz + Math.sin(ry) * -0.25, 0, ry, 0); for (const e of [-0.7, 0.7]) b.box(0.4, 0.45, 0.08, '#444', bx + dx * e, 0.22, bz + dz * e, 0, ry, 0); }
    }
    const nearPath = (x, z) => paths.some(([P0, P1]) => segD(x, z, P0, P1) < 3.2);
    // trees on a jittered grid, in 160 m blocks so far ones can be hidden / culled
    const blocks = new Map();
    for (let x = area.x0 + spacing / 2; x < area.x1; x += spacing) for (let z = area.z0 + spacing / 2; z < area.z1; z += spacing) {
      const tx = x + (rnd() - 0.5) * spacing * 0.8, tz = z + (rnd() - 0.5) * spacing * 0.8;
      if (rnd() < 0.12 || !ok(tx, tz) || nearPath(tx, tz)) continue;
      const k = Math.floor(tx / 160) + ',' + Math.floor(tz / 160); if (!blocks.has(k)) blocks.set(k, []);
      blocks.get(k).push([tx, tz, 0.8 + rnd() * 0.6, Math.floor(rnd() * GREENS.length)]);
      city.addColumn(tx, tz, 0.35);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    if (kit) { // the low-poly plants kit: every tree of the park as instances of the kit's 12 trees, bushes along the walks
      const place = [];
      const far = []; // trees.glb trees go to the city's tree sets, which swap in the light versions with distance
      for (const list of blocks.values()) for (const [x, z, s] of list) {
        if (kit.models) { const t = pick3(rnd, kit.models); far.push([t, x, z, rnd() * 6.283, t.base * (0.9 + (s - 0.8) * 0.8)]); continue; }
        const t = pick3(rnd, kit.trees); place.push([t, x, z, (t.base || 1) * (0.9 + (s - 0.8) * 0.8)]);
      }
      if (far.length) city.addTrees(far);
      for (const [P0, P1] of paths) {
        const L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), dx = (P1[0] - P0[0]) / L, dz = (P1[1] - P0[1]) / L;
        for (let s = 4; s < L - 4; s += 3 + rnd() * 5) for (const e of [-1, 1]) {
          const x = P0[0] + dx * s - dz * e * 2.4, z = P0[1] + dz * s + dx * e * 2.4;
          if (kit.bushes.length && rnd() < 0.55 && ok(x, z)) place.push([pick3(rnd, kit.bushes), x, z, 0.8 + rnd() * 0.5]);
        }
      }
      const byPlant = new Map(); for (const p of place) { if (!byPlant.has(p[0])) byPlant.set(p[0], []); byPlant.get(p[0]).push(p); }
      for (const [plant, list] of byPlant) for (const part of plant) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        list.forEach(([, x, z, s], i) => { q.setFromAxisAngle(v.set(0, 1, 0), x * 1.7 + z); im.setMatrixAt(i, m4.compose(v.set(x, 0, z), q, sc.set(s, s, s))); });
        im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); out.push({ m: im, x: c.x, z: c.z });
      }
    } else for (const list of blocks.values()) {
      const tr = new THREE.InstancedMesh(trunkG, trunkM, list.length), cr = new THREE.InstancedMesh(crownG, crownM, list.length);
      let cx = 0, cz = 0;
      list.forEach(([x, z, s, g], i) => {
        cx += x / list.length; cz += z / list.length;
        tr.setMatrixAt(i, m4.compose(v.set(x, 0, z), q.identity(), sc.set(s, 4.2 * s, s)));
        q.setFromAxisAngle(v.set(0, 1, 0), x * 1.7 + z);
        cr.setMatrixAt(i, m4.compose(v.set(x, 5.6 * s, z), q, sc.set(3.4 * s, 2.6 * s, 3.4 * s)));
        cr.setColorAt(i, GREENS[g]);
      });
      for (const m of [tr, cr]) { m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); out.push({ m, x: cx, z: cz }); }
    }
    // the Ramna Batamul: the great banyan by the lake (Pohela Boishakh's stage)
    if (name === 'Ramna Park' && wet.length) {
      const lake = wet.sort((p, r) => (r.x1 - r.x0) * (r.z1 - r.z0) - (p.x1 - p.x0) * (p.z1 - p.z0))[0];
      let bx = (lake.x0 + lake.x1) / 2, bz = lake.z1 + 25;
      for (let t = 0; t < 40 && !ok(bx, bz); t++) bz += 4;
      if (ok(bx, bz)) {
        b.geom(unitCyl(10, 0.8), '#5d4a3a', bx, 3, bz, 0, 0, 0, 1.6, 6, 1.6);
        for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, r = 6 + (k % 3) * 3; b.geom(unitCyl(6, 0.4), '#6b5644', bx + Math.cos(a) * r / 2, 6.5, bz + Math.sin(a) * r / 2, 0, -a, 1.1, 0.5, r * 1.15, 0.5, 'YXZ'); b.geom(unitCyl(5), '#7a6450', bx + Math.cos(a) * r, 3.5, bz + Math.sin(a) * r, 0, 0, 0, 0.18, 7, 0.18); }
        for (let k = 0; k < 14; k++) { const a = rnd() * 6.28, r = rnd() * 9; b.geom(UNIT_SPHERE, pick3(rnd, ['#2f5a22', '#3a6a28', '#447430']), bx + Math.cos(a) * r, 9 + rnd() * 3, bz + Math.sin(a) * r, 0, 0, 0, 5 + rnd() * 2, 3, 5 + rnd() * 2); }
        b.box(16, 0.8, 7, '#d8cfbd', bx, 0.4, bz + 12);                    // the stage under it
        city.addColumn(bx, bz, 1.7);
      }
    }
  }
  return out;
}
const pick3 = (rnd, a) => a[Math.floor(rnd() * a.length)];

// ---------- market stalls: Shahbag flowers, Taltola bazaar ----------
function stalls(b, map, add, kind, pts) {
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  const A = { x: Math.min(...xs), z: Math.min(...zs) }, B = { x: Math.max(...xs), z: Math.max(...zs) };
  const L = Math.hypot(B.x - A.x, B.z - A.z), n = Math.max(6, Math.floor(L / 3.4));
  const FL = ['#d81b60', '#c62828', '#ff8f00', '#fdd835', '#ffffff', '#f06292', '#ab47bc', '#ffb300'];
  const VEG = ['#2e7d32', '#c62828', '#f9a825', '#6d4c41', '#7cb342', '#ef6c00', '#8d6e63', '#e0e0e0'];
  const ROOF = kind === 'flower' ? ['#e0e0e0', '#1565c0', '#2e7d32'] : ['#1565c0', '#ef6c00', '#00897b', '#6d6d6d'];
  let placed = 0;
  for (let k = 0; k <= n; k++) {
    const t = k / n, px = A.x + (B.x - A.x) * t, pz = A.z + (B.z - A.z) * t;
    const nr = map.nearestRoad(px, pz); if (!nr || nr.seg.r.w < 5) continue;
    const s = nr.seg, sl = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1, dx = (s.bx - s.ax) / sl, dz = (s.bz - s.az) / sl;
    const tt = Math.max(0, Math.min(1, ((px - s.ax) * dx + (pz - s.az) * dz) / sl)), qx = s.ax + dx * sl * tt, qz = s.az + dz * sl * tt;
    let nx = -dz, nz = dx; if ((px - qx) * nx + (pz - qz) * nz < 0) { nx = -nx; nz = -nz; }
    const off = s.w / 2 + 1.5, cx = qx + nx * off, cz = qz + nz * off, ry = Math.atan2(dx, dz);
    const u = (a, o) => [cx + dx * a + nx * o, cz + dz * a + nz * o];
    // counter, back, poles, tarp roof
    let p = u(0, 0.1); b.box(2.8, 0.85, 1.1, '#8d6e4a', p[0], 0.43, p[1], 0, ry, 0);
    p = u(0, 0.75); b.box(2.9, 2.3, 0.06, '#a1887f', p[0], 1.15, p[1], 0, ry, 0);
    for (const e of [-1.4, 1.4]) for (const o of [-0.5, 0.75]) { p = u(e, o); b.box(0.06, 2.5, 0.06, '#777', p[0], 1.25, p[1]); }
    p = u(0, 0.1); b.box(3.2, 0.05, 1.9, ROOF[k % ROOF.length], p[0], 2.55, p[1], 0.12 * (kind === 'flower' ? 1 : -1), ry, 0, 'YXZ');
    // goods
    const G = kind === 'flower' ? FL : VEG;
    for (let i = 0; i < 6; i++) {
      p = u(-1.1 + i * 0.44, -0.05);
      if (kind === 'flower') { b.geom(unitCyl(8, 1.2), '#5d6d7e', p[0], 1.0, p[1], 0, 0, 0, 0.16, 0.3, 0.16); b.geom(UNIT_SPHERE, G[(k * 3 + i) % G.length], p[0], 1.32, p[1], 0, 0, 0, 0.24, 0.2, 0.24); }
      else b.geom(UNIT_SPHERE, G[(k * 5 + i) % G.length], p[0], 0.98, p[1], 0, 0, 0, 0.22, 0.12, 0.22);
    }
    if (kind === 'flower') for (let i = 0; i < 5; i++) { p = u(-1.2 + i * 0.6, -0.65); b.geom(unitCyl(6), FL[(i + k) % FL.length], p[0], 2.0, p[1], 0, 0, 0, 0.05, 0.9, 0.05); } // hanging garlands
    const c0 = u(-1.45, -0.45), c1 = u(1.45, -0.45), c2 = u(1.45, 0.8), c3 = u(-1.45, 0.8);
    add([c0, c1, c2, c3], 1.0);
    placed++;
  }
  return placed;
}

export async function createSector1(scene, map, city, props = {}) {
  const b = new GeoBuilder();
  city.signs = [];
  const add = (P, H) => city.addCollider(P, H), col = (x, z, r) => city.addColumn(x, z, r);
  const water = new THREE.Mesh(undefined, WATER);
  baitul(b, add, city); stadium(b, add); kamalapur(b, add, col, city); if (props.minar) minarModel(scene, props.minar, col); else minar(b, col); shapla(b, water, add);
  curzon(b, add); sculptures(b, col);
  let sd = 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  let kit = null;
  if (props.plants) { // split the kit into plants (each a list of mesh parts); leaves as cut-outs so instances needn't be sorted
    kit = { trees: [], bushes: [] };
    for (const n of props.plants.children) {
      const parts = []; n.traverse((m) => { if (!m.isMesh) return; parts.push(m); if (m.material.transparent) Object.assign(m.material, { transparent: false, alphaTest: 0.5, depthWrite: true, side: THREE.DoubleSide }); });
      if (parts.length) (n.name.startsWith('Tree') ? kit.trees : kit.bushes).push(parts);
    }
    if (!kit.trees.length) kit = null;
  }
  if (props.trees) { // the park trees: rain trees, mango, krishnachura, neem, jarul and palms from trees.glb
    const models = [];
    for (const [k, n] of [['rain', 3], ['mango', 3], ['krishnachura', 2], ['neem', 2], ['jarul', 1], ['palm_a', 1], ['palm_b', 1]]) for (let i = 0; i < n && props.trees[k]; i++) models.push(props.trees[k]);
    if (models.length) { kit ||= { trees: [], bushes: [] }; kit.models = models; }
  }
  const trees = await parks(b, scene, map, city, rnd, kit);
  const florists = map.pois.filter((p) => p.a === 'florist' && Math.hypot(p.x + 1430, p.z - 5715) < 80);
  const nFlower = florists.length >= 2 ? stalls(b, map, add, 'flower', florists) : 0;
  const tt = map.toXZ(23.7516, 90.4247), nVeg = stalls(b, map, add, 'veg', [{ x: tt.x - 35, z: tt.z - 20 }, { x: tt.x + 35, z: tt.z + 20 }]);
  const at = atelierSpot(map);
  if (at && props.atelier) {
    const o = props.atelier; o.position.set(at.x, 0, at.z); o.rotation.y = at.yaw; o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); scene.add(o);
    const c = Math.cos(at.yaw), sn = Math.sin(at.yaw), hw = ATELIER.w / 2, hd = ATELIER.d / 2;
    add([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([px, pz]) => [at.x + px * c + pz * sn, at.z - px * sn + pz * c]), 8.5);
  }
  const mesh = new THREE.Mesh(b.build(), MAT); mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh, water, ...city.signs);
  return {
    mesh, sites: SITE, trees, stalls: nFlower + nVeg,
    update(px, pz) { for (const t of trees) t.m.visible = Math.abs(t.x - px) < 700 && Math.abs(t.z - pz) < 700; },
  };
}
