// Builds the static city from the OSM map: buildings, roads, flyover, railway, water, trees, poles & wires.
import * as THREE from 'three';
import { GeoBuilder, UNIT_SPHERE, UNIT_HEMI, UNIT_ICO, unitCyl } from './geo.js';
import * as T from './textures.js';
import { rng, rand, randi, pick, hash2 } from './util.js';
import { MAJOR, CityMap } from './map.js';
import { VEHICLES, outfit, personUpper, legGeo, armGeo } from './models.js';

const PALETTE = ['#d6cab3', '#c9b898', '#ddd2bd', '#b7c0bc', '#d3b7a6', '#c2a991', '#acb2b5', '#d9cda6', '#c79a8c',
  '#9bb2a7', '#dcd8cf', '#b8a48c', '#a8967d', '#d4bd98', '#93a5b8', '#c3b2c6', '#9c988f', '#aaa69c', '#bcc4ad', '#c9c0b0', '#b0aba0'];
const AWNING = ['#1e5bb8', '#b8261e', '#1f7a3d', '#8c8c8c', '#d4a017', '#2b8a8a', '#5b3b8a'];
const ROAD_Y = { trunk: 0.1, primary: 0.1, primary_link: 0.095, secondary: 0.09, secondary_link: 0.088, tertiary: 0.08,
  tertiary_link: 0.078, unclassified: 0.07, residential: 0.065, living_street: 0.055, service: 0.05, pedestrian: 0.045, footway: 0.04, construction: 0.1 };
const ROAD_TINT = { trunk: '#77726a', primary: '#77726a', primary_link: '#77726a', secondary: '#7a756d', secondary_link: '#7a756d',
  tertiary: '#7e7970', tertiary_link: '#7e7970', unclassified: '#726e67', residential: '#78736a', living_street: '#837c70',
  service: '#7b756b', pedestrian: '#928a7e', footway: '#988f83', construction: '#8a8680' };
const FLOOR = 3.1;

class Chunks {
  constructor(S = 150) { this.S = S; this.m = new Map(); }
  b(x, z, kind) {
    const k = Math.floor(x / this.S) + ',' + Math.floor(z / this.S) + ',' + kind;
    let c = this.m.get(k);
    if (!c) { c = { kind, b: new GeoBuilder() }; this.m.set(k, c); }
    return c.b;
  }
  emit(scene, mats, cast) {
    for (const c of this.m.values()) {
      if (c.b.empty) continue;
      const mesh = new THREE.Mesh(c.b.build(), mats[c.kind]);
      mesh.castShadow = !!cast[c.kind]; mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}

// left-normals with miter for a polyline
function normals(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    let lx = 0, lz = 0, l0 = null;
    for (const [a, b] of [[i - 1, i], [i, i + 1]]) {
      if (a < 0 || b >= pts.length) continue;
      const dx = pts[b].x - pts[a].x, dz = pts[b].z - pts[a].z, L = Math.hypot(dx, dz) || 1;
      lx += dz / L; lz += -dx / L; if (!l0) l0 = [dz / L, -dx / L];
    }
    const L = Math.hypot(lx, lz) || 1; lx /= L; lz /= L;
    const sc = 1 / Math.max(0.35, lx * l0[0] + lz * l0[1]);
    out.push([lx * sc, lz * sc]);
  }
  return out;
}
function cumulative(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)); return c; }
function lerpPt(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }; }
function subPoly(pts, cum, a, b) {
  const out = [];
  const at = (s) => { for (let i = 1; i < pts.length; i++) if (cum[i] >= s) return lerpPt(pts[i - 1], pts[i], (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)); return pts[pts.length - 1]; };
  out.push(at(a));
  for (let i = 0; i < pts.length; i++) if (cum[i] > a && cum[i] < b) out.push(pts[i]);
  out.push(at(b));
  return out;
}
// keep intervals of [0,len] away from given positions
function keepRanges(len, cuts, trim) {
  let ranges = [[0, len]];
  for (const c of cuts) {
    const nr = [];
    for (const [a, b] of ranges) {
      if (c + trim <= a || c - trim >= b) { nr.push([a, b]); continue; }
      if (c - trim > a) nr.push([a, c - trim]);
      if (c + trim < b) nr.push([c + trim, b]);
    }
    ranges = nr;
  }
  return ranges.filter(([a, b]) => b - a > 2);
}

export function buildCity(scene, renderer, map) {
  const ch = new Chunks();
  const wire = new Map(); // chunk -> positions
  const wireAt = (x, z) => { const k = Math.floor(x / 150) + ',' + Math.floor(z / 150); if (!wire.has(k)) wire.set(k, []); return wire.get(k); };
  const out = { circles: [], gates: [], polyGrid: new Map(), signs: [] };
  const PC = 32;
  const pillarAt = new Map();
  const addCircle = (x, z, r, top = 99) => out.circles.push({ x, z, r, top });

  // ---------- signs: generic + real names from OSM ----------
  const signs = T.GENERIC_SIGNS.slice();
  const nGeneric = signs.length;
  const poiSign = new Map();
  const goodPoi = map.pois.filter((p) => /restaurant|cafe|fast_food|pharmacy|bank|marketplace|hospital|clinic|school|college|place_of_worship|community_centre|supermarket|clothes|bakery|mobile|electronics|jewelry|hardware|convenience|police/.test(p.a || ''))
    .map((p) => ({ p, k: (/marketplace|college|hospital|police/.test(p.a) ? 0 : /place_of_worship|school/.test(p.a) ? 150 : 300) + Math.hypot(p.x - 150, p.z - 300) * 0.3 }))
    .sort((a, b) => a.k - b.k).map((o) => o.p)
    .filter((p, i, arr) => arr.findIndex((q) => q.n === p.n) === i).slice(0, T.ATLAS_CELLS - nGeneric);
  for (const p of goodPoi) { poiSign.set(p, signs.length); signs.push([p.n.replace(/\s*\(.*?\)\s*/g, ' ').trim(), p.a === 'place_of_worship' ? 'Masjid' : '', null]); }

  // ---------- buildings ----------
  const bld = map.buildings.map((b) => {
    const p = [];
    for (let i = 0; i < b.p.length; i += 2) p.push([b.p[i], b.p[i + 1]]);
    let A = 0;
    for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; A += x0 * z1 - x1 * z0; }
    if (A > 0) p.reverse();
    const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length;
    return { ...b, pts: p, area: Math.abs(A) / 2, cx, cz };
  });
  // attach POI names to the building they're in / nearest
  for (const [poi, k] of poiSign) {
    let best = null, bd = 25;
    for (const b of bld) { const d = Math.hypot(b.cx - poi.x, b.cz - poi.z); if (d < bd && b.area > 30) { bd = d; best = b; } }
    if (best) best.signK = k;
  }
  for (const b of bld) building(b);

  function building(b) {
    const P = b.pts, h = hash2(b.cx, b.cz);
    if (P.length < 3 || b.area < 6) return;
    // which walls face a street?
    const walls = [];
    let nearMajor = false;
    for (let i = 0; i < P.length; i++) {
      const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length];
      const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.2) continue;
      const dx = (x1 - x0) / len, dz = (z1 - z0) / len, nx = -dz, nz = dx;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      let front = null;
      if (len > 2.5) {
        const nr = map.nearestRoad(mx + nx * 2, mz + nz * 2);
        if (nr && nr.d < 5) {
          const s = nr.seg, sl = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
          if (Math.abs(((s.bx - s.ax) * dx + (s.bz - s.az) * dz) / sl) > 0.7 && nr.seg.r.t !== 'footway') front = nr.seg.r;
        }
      }
      if (front && MAJOR.has(front.t)) nearMajor = true;
      walls.push({ x0, z0, x1, z1, len, dx, dz, nx, nz, mx, mz, front });
    }
    let floors;
    if (b.lv) floors = Math.min(b.lv, 20);
    else if (b.k === 'shed') floors = 1;
    else if (b.k === 'mosque') floors = 2;
    else if (b.k === 'school') floors = 4;
    else if (b.area < 30) floors = 1 + Math.floor(h * 2);
    else if (b.area < 70) floors = 2 + Math.floor(h * 4);
    else floors = 4 + Math.floor(Math.pow(h, 0.8) * 6) + (nearMajor ? 2 : 0) + (b.area > 600 ? 2 : 0);
    const shed = floors === 1 && b.k !== 'mosque';
    const H = shed ? 3 : floors * FLOOR;
    const variant = b.k === 'mosque' ? 0 : h < 0.14 ? 4 : Math.floor(hash2(b.cz, b.cx) * 4);
    const color = b.k === 'mosque' ? '#f4f2ea' : variant === 4 ? '#ffffff' : shed ? pick(['#7d8a93', '#8a6b55', '#6f7b6a', '#9a8f80']) : PALETTE[Math.floor(hash2(b.cx + 1, b.cz) * PALETTE.length)];
    const dirt = hash2(b.cx * 3, b.cz), grime = 0.72 + 0.28 * hash2(b.cz, b.cx * 5);
    const fb = ch.b(b.cx, b.cz, shed ? 'plain' : 'f' + variant);
    const pl = ch.b(b.cx, b.cz, 'plain');
    let u = hash2(b.cz, 3) * 4;
    for (const w of walls) {
      fb.wallAO(w.x0, w.z0, w.x1, w.z1, 0, H, u, u + w.len / 3.2, 0, shed ? 1 : floors, new THREE.Color(color).multiplyScalar(grime), 0.5, 2.5, dirt);
      u += w.len / 3.2;
    }
    // roof
    const contour = P.map(([x, z]) => new THREE.Vector2(x, z));
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { tris = []; }
    const roofC = shed ? pick(['#8e9499', '#7a5a45', '#5e6b72', '#6b7075']) : new THREE.Color(pick(['#8f8a80', '#7d786f', '#6f6b64', '#9a958a', '#857a6a'])).multiplyScalar(0.8 + 0.3 * h);
    for (const [a, c, d] of tris) {
      const A = P[a], C = P[c], D = P[d];
      // up-facing triangle (polygon is clockwise in x/z after the reverse above)
      pl.tri([A[0], H, A[1]], [C[0], H, C[1]], [D[0], H, D[1]], roofC);
    }
    if (shed) { addPoly(b, P, H); return; }
    // parapet
    const pc = new THREE.Color(color).multiplyScalar(0.88);
    for (const w of walls) {
      pl.wall(w.x0, w.z0, w.x1, w.z1, H, H + 0.9, 0, 0, 0, 0, pc);
      const ix0 = w.x0 - w.nx * 0.15, iz0 = w.z0 - w.nz * 0.15, ix1 = w.x1 - w.nx * 0.15, iz1 = w.z1 - w.nz * 0.15;
      pl.wall(ix1, iz1, ix0, iz0, H, H + 0.9, 0, 0, 0, 0, pc);
      pl.quad([ix0, H + 0.9, iz0], [w.x0, H + 0.9, w.z0], [w.x1, H + 0.9, w.z1], [ix1, H + 0.9, iz1], [[0, 0], [0, 0], [0, 0], [0, 0]], pc);
    }
    // roof clutter
    if (b.area > 40 && b.k !== 'mosque') {
      const inside = (fx, fz) => { // random point well inside
        for (let t = 0; t < 8; t++) {
          const x = b.cx + (rng() - 0.5) * Math.sqrt(b.area) * fx, z = b.cz + (rng() - 0.5) * Math.sqrt(b.area) * fz;
          if (pointIn(P, x, z) && distToPoly(P, x, z) > 1.3) return [x, z];
        }
        return null;
      };
      let q = inside(0.8, 0.8); if (q && rng() < 0.6) pl.box(2.6, 2.6, 3, color, q[0], H + 1.3, q[1], 0, rng() * 3, 0);
      for (let k = 0; k < (rng() < 0.4 ? 2 : 1); k++) {
        q = inside(0.8, 0.8);
        if (q && rng() < 0.85) { pl.box(1.4, 0.45, 1.4, '#7a7a7a', q[0], H + 0.22, q[1]); pl.geom(unitCyl(8), '#1c1c1c', q[0], H + 1.15, q[1], 0, 0, 0, 0.65, 1.4, 0.65); }
      }
      q = inside(0.7, 0.7);
      if (q && rng() < 0.3) { for (let k = 0; k < 5; k++) pl.box(0.5, rand(0.5, 0.9), 0.03, pick(['#c0392b', '#2e86c1', '#f1c40f', '#ecf0f1', '#8e44ad', '#16a085']), q[0] + k * 0.6 - 1.2, H + 1.3, q[1]); wireAt(q[0], q[1]).push(q[0] - 1.6, H + 1.7, q[1], q[0] + 1.6, H + 1.7, q[1]); }
      if (rng() < 0.15) { q = inside(0.6, 0.6); if (q) for (let k = 0; k < 4; k++) pl.geom(UNIT_ICO, pick(['#3f6b2a', '#4d7c2f']), q[0] + rand(-1, 1), H + 0.5, q[1] + rand(-1, 1), 0, 0, 0, 0.45, 0.4, 0.45); }
    }
    // street-facing detail
    const balcony = hash2(b.cx, b.cz + 7);
    const railC = pick(['#e8e8e8', '#2e5e45', '#4a4a4a', '#6b4a2b']);
    let signDone = false;
    for (const w of walls) {
      if (!w.front || b.k === 'mosque') continue;
      const yaw = Math.atan2(-w.dz, w.dx);
      const shop = floors >= 2 && w.front.t !== 'footway' && (MAJOR.has(w.front.t) || hash2(w.mx, w.mz) < 0.55);
      if (shop) {
        const o = 0.03, sb = ch.b(b.cx, b.cz, 'shop'), su = hash2(w.mz, w.mx);
        sb.wall(w.x0 + w.nx * o, w.z0 + w.nz * o, w.x1 + w.nx * o, w.z1 + w.nz * o, 0, 3.2, su, su + w.len / 16, 0, 1);
        // one awning + signboard per shop-sized piece of the wall
        const nSeg = Math.max(1, Math.round(w.len / 5)), segL = w.len / nSeg;
        for (let q = 0; q < nSeg; q++) {
          const cxq = w.x0 + w.dx * (q + 0.5) * segL, czq = w.z0 + w.dz * (q + 0.5) * segL;
          if (rng() < 0.6) pl.box(segL * 0.94, 0.05, 1.3, pick(AWNING), cxq + w.nx * 0.65, 3.15 - rng() * 0.2, czq + w.nz * 0.65, 0.22, yaw, 0, 'YXZ');
          const k = !signDone && b.signK !== undefined ? b.signK : rng() < 0.6 ? randi(0, nGeneric) : -1;
          if (k < 0) continue;
          let sw = Math.min(segL * 0.9, 7.5), sh = sw / 5;
          if (sh > 1.4) { sh = 1.4; sw = 7; }
          const [u0, u1, v0, v1] = T.signUV(k), o2 = 0.14, y0 = 3.4;
          ch.b(b.cx, b.cz, 'sign').wall(cxq - w.dx * sw / 2 + w.nx * o2, czq - w.dz * sw / 2 + w.nz * o2, cxq + w.dx * sw / 2 + w.nx * o2, czq + w.dz * sw / 2 + w.nz * o2, y0, y0 + sh, u0, u1, v0, v1);
          signDone = signDone || k === b.signK;
        }
      }
      if (floors < 3) continue;
      const bays = Math.max(1, Math.floor(w.len / 3.2)), bw = w.len / bays;
      for (let f = 1; f < floors; f++) {
        const y = f * FLOOR;
        // chajja (sunshade) over each floor's windows
        pl.slab(w.mx, y + 2.42, w.mz, w.dx, w.dz, w.nx, w.nz, w.len, 0.5, 0.08, color);
        if (balcony < 0.3) continue;
        for (let k = 0; k < bays; k++) {
          if (balcony < 0.65 && (k + f) % 2) continue;
          const t = (k + 0.5) * bw, bx = w.x0 + w.dx * t, bz = w.z0 + w.dz * t, bwid = bw * 0.82;
          pl.slab(bx, y, bz, w.dx, w.dz, w.nx, w.nz, bwid, 1.0, 0.14, color);
          pl.panel(bx + w.nx * 1.0, y + 0.62, bz + w.nz * 1.0, w.dx, w.dz, bwid, 0.95, railC, true);
          if (rng() < 0.3) pl.panel(bx + w.nx * 1.04, y + 0.85, bz + w.nz * 1.04, w.dx, w.dz, bwid * 0.6, rand(0.4, 0.8), pick(['#c0392b', '#2e86c1', '#f1c40f', '#ecf0f1', '#8e44ad', '#16a085', '#e67e22']));
          if (rng() < 0.12) pl.box(0.8, 0.5, 0.3, '#e0e0e0', bx + w.nx * 0.2 + w.dx * 0.6, y + 1.9, bz + w.nz * 0.2 + w.dz * 0.6, 0, yaw, 0);
        }
      }
    }
    if (b.k === 'mosque') mosque(b, P, H);
    addPoly(b, P, H);
  }

  function mosque(b, P, H) {
    const pl = ch.b(b.cx, b.cz, 'plain'), G = '#2f8a52', W = '#f4f2ea';
    const r = Math.min(Math.sqrt(b.area) * 0.32, 7);
    pl.geom(unitCyl(24), W, b.cx, H + 0.6, b.cz, 0, 0, 0, r * 1.02, 1.2, r * 1.02);
    pl.geom(UNIT_HEMI, G, b.cx, H + 1.2, b.cz, 0, 0, 0, r, r * 1.1, r);
    pl.geom(unitCyl(8), '#d4af37', b.cx, H + 1.2 + r * 1.1 + 0.8, b.cz, 0, 0, 0, 0.1, 1.6, 0.1);
    if (b.area > 100) {
      const [vx, vz] = P[0], dx = b.cx - vx, dz = b.cz - vz, L = Math.hypot(dx, dz) || 1;
      const mx = vx + (dx / L) * 1.6, mz = vz + (dz / L) * 1.6, mh = H + 14;
      pl.geom(unitCyl(14), W, mx, mh / 2, mz, 0, 0, 0, 1.0, mh, 1.0);
      for (const y of [mh - 7, mh - 3]) pl.geom(unitCyl(14), G, mx, y, mz, 0, 0, 0, 1.5, 0.45, 1.5);
      pl.geom(UNIT_HEMI, G, mx, mh, mz, 0, 0, 0, 1.0, 1.4, 1.0);
      pl.geom(unitCyl(8), '#d4af37', mx, mh + 2, mz, 0, 0, 0, 0.07, 1.4, 0.07);
    }
  }

  function addPoly(b, P, H) {
    const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
    const poly = { P, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), H };
    for (let i = Math.floor(poly.x0 / PC); i <= Math.floor(poly.x1 / PC); i++)
      for (let j = Math.floor(poly.z0 / PC); j <= Math.floor(poly.z1 / PC); j++) {
        const k = i * 100000 + j; if (!out.polyGrid.has(k)) out.polyGrid.set(k, []); out.polyGrid.get(k).push(poly);
      }
  }

  // ---------- roads ----------
  const cutsFor = (r, cum) => r.nd.map((i, k) => (map.nodes[i].use > 1 || k === 0 || k === r.nd.length - 1 ? cum[k] : null)).filter((v) => v !== null);
  for (const r of map.roads) {
    if (r.t === 'construction' && !r.elev) continue;
    const pts = r.pts, cum = cumulative(pts), N = normals(pts), w = r.w, y0 = ROAD_Y[r.t] ?? 0.05, tint = ROAD_TINT[r.t] || '#7a756c';
    const elevated = r.elev;
    // surface
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], c = pts[i], na = N[i - 1], nc = N[i];
      const ya = a.y + (a.y > 0.25 ? 0.02 : y0), yc = c.y + (c.y > 0.25 ? 0.02 : y0);
      const mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2, rb = ch.b(mx, mz, 'road');
      const h = w / 2, s = 1 / 6;
      const RA = [a.x - na[0] * h, ya, a.z - na[1] * h], RC = [c.x - nc[0] * h, yc, c.z - nc[1] * h];
      const LA = [a.x + na[0] * h, ya, a.z + na[1] * h], LC = [c.x + nc[0] * h, yc, c.z + nc[1] * h];
      rb.quadC(RA, RC, LC, LA, [[RA[0] * s, RA[2] * s], [RC[0] * s, RC[2] * s], [LC[0] * s, LC[2] * s], [LA[0] * s, LA[2] * s]],
        new THREE.Color(tint), new THREE.Color(tint), new THREE.Color(tint), new THREE.Color(tint));
      if (elevated && Math.max(a.y, c.y) > 0.25) deckSegment(a, c, na, nc, w, r.t === 'construction');
    }
    // round joins at node ends (ground)
    if (!elevated) for (let k = 0; k < pts.length; k++) {
      const p = pts[k]; if (!(k === 0 || k === pts.length - 1 || p.use > 1)) continue;
      const rb = ch.b(p.x, p.z, 'road'), R = w / 2, n = 12, s = 1 / 6;
      for (let q = 0; q < n; q++) {
        const a0 = (q / n) * Math.PI * 2, a1 = ((q + 1) / n) * Math.PI * 2;
        const A = [p.x + Math.cos(a1) * R, y0 - 0.001, p.z + Math.sin(a1) * R], B = [p.x + Math.cos(a0) * R, y0 - 0.001, p.z + Math.sin(a0) * R], C = [p.x, y0 - 0.001, p.z];
        rb.tri(C, A, B, tint, s);
      }
    }
    // markings
    const big = MAJOR.has(r.t) || r.t.endsWith('_link');
    if (big && w >= 6) {
      const ranges = elevated ? [[1, cum[cum.length - 1] - 1]] : keepRanges(cum[cum.length - 1], cutsFor(r, cum), w * 0.6 + 2);
      for (const [a, b] of ranges) {
        const sp = subPoly(pts, cum, a, b);
        if (!r.o || w >= 7) dashes(sp, 0, 0.14, 3, 5, r.o ? '#e8e5d8' : '#e8d9a0');
        line(sp, w / 2 - 0.45, 0.12, '#d8d4c8'); line(sp, -(w / 2 - 0.45), 0.12, '#d8d4c8');
      }
    }
    // raised footpaths with kerbs along main ground roads
    if (!elevated && MAJOR.has(r.t) && w >= 7) {
      for (const [a, b] of keepRanges(cum[cum.length - 1], cutsFor(r, cum), 7)) {
        const sp = subPoly(pts, cum, a, b), Ns = normals(sp);
        for (const side of [1, -1]) {
          const inner = side * (w / 2 + 0.05), outer = side * (w / 2 + 2.4);
          for (let i = 1; i < sp.length; i++) {
            const p = sp[i - 1], q = sp[i], np = Ns[i - 1], nq = Ns[i];
            const sb = ch.b((p.x + q.x) / 2, (p.z + q.z) / 2, 'side'), y = 0.17, s = 0.5;
            const I0 = [p.x + np[0] * inner, y, p.z + np[1] * inner], I1 = [q.x + nq[0] * inner, y, q.z + nq[1] * inner];
            const O0 = [p.x + np[0] * outer, y, p.z + np[1] * outer], O1 = [q.x + nq[0] * outer, y, q.z + nq[1] * outer];
            const uv = (P) => [P[0] * s, P[2] * s];
            if (side > 0) sb.quad(I0, I1, O1, O0, [uv(I0), uv(I1), uv(O1), uv(O0)], '#a9a194');
            else sb.quad(O0, O1, I1, I0, [uv(O0), uv(O1), uv(I1), uv(I0)], '#a9a194');
            // kerb face toward the road
            const kc = '#bdb7aa';
            if (side > 0) sb.quad([I0[0], 0, I0[2]], [I1[0], 0, I1[2]], I1, I0, [[0, 0], [0.5, 0], [0.5, 0.1], [0, 0.1]], kc);
            else sb.quad([I1[0], 0, I1[2]], [I0[0], 0, I0[2]], I0, I1, [[0, 0], [0.5, 0], [0.5, 0.1], [0, 0.1]], kc);
          }
        }
      }
    }
  }
  function line(pts, off, wd, color) { stripe(pts, off, wd, color, null); }
  function dashes(pts, off, wd, on, offL, color) { stripe(pts, off, wd, color, [on, offL]); }
  function stripe(pts, off, wd, color, pat) {
    const N = normals(pts), cum = cumulative(pts), total = cum[cum.length - 1];
    const step = pat ? pat[0] + pat[1] : total;
    for (let s0 = 0.5; s0 < total - 0.5; s0 += step) {
      const s1 = Math.min(total - 0.5, s0 + (pat ? pat[0] : total));
      const sp = subPoly(pts, cum, s0, s1), sn = normals(sp);
      for (let i = 1; i < sp.length; i++) {
        const a = sp[i - 1], c = sp[i], na = sn[i - 1], nc = sn[i];
        const ya = a.y + (a.y > 0.25 ? 0.035 : 0.12), yc = c.y + (c.y > 0.25 ? 0.035 : 0.12);
        const A = (p, n, y, o) => [p.x + n[0] * o, y, p.z + n[1] * o];
        const mb = ch.b((a.x + c.x) / 2, (a.z + c.z) / 2, 'mark');
        mb.quad(A(a, na, ya, off - wd / 2), A(c, nc, yc, off - wd / 2), A(c, nc, yc, off + wd / 2), A(a, na, ya, off + wd / 2), [[0, 0], [0, 0], [0, 0], [0, 0]], color);
      }
    }
  }

  // ---------- flyover deck, girders, parapets, pillars ----------
  function deckSegment(a, c, na, nc, w, construction) {
    const pl = ch.b((a.x + c.x) / 2, (a.z + c.z) / 2, 'concrete'), h = w / 2;
    const conc = construction ? '#bdb8ad' : '#cdc8bd', dark = '#9c978c';
    const E = (p, n, o, y) => [p.x + n[0] * o, y, p.z + n[1] * o];
    const depth = construction ? 1.8 : 1.4;
    const bot = (y) => (y < 4 ? 0 : y - depth);
    const uvw = (l, y0, y1) => [[0, y0 / 4], [l / 4, y0 / 4], [l / 4, y1 / 4], [0, y1 / 4]];
    const L = Math.hypot(c.x - a.x, c.z - a.z);
    // girder sides (ramps become solid retaining walls near the ground)
    for (const side of [1, -1]) {
      const o = side * (h + 0.4);
      const A0 = E(a, na, o, bot(a.y)), C0 = E(c, nc, o, bot(c.y)), A1 = E(a, na, o, a.y + 0.02), C1 = E(c, nc, o, c.y + 0.02);
      if (side > 0) pl.quad(C0, A0, A1, C1, uvw(L, 0, 2), dark); else pl.quad(A0, C0, C1, A1, uvw(L, 0, 2), dark);
    }
    // underside
    if (a.y > 4 || c.y > 4) {
      const ya = bot(a.y), yc = bot(c.y);
      pl.quad(E(a, na, h + 0.4, ya), E(c, nc, h + 0.4, yc), E(c, nc, -h - 0.4, yc), E(a, na, -h - 0.4, ya), [[0, 0], [1, 0], [1, 1], [0, 1]], dark);
    }
    // jersey-barrier parapets
    for (const side of [1, -1]) {
      const i0 = side * h, o0 = side * (h + 0.4), ya = a.y + 0.02, yc = c.y + 0.02, ph = 0.95;
      const IA = E(a, na, i0, ya), IC = E(c, nc, i0, yc), OA = E(a, na, o0, ya), OC = E(c, nc, o0, yc);
      const up = (P, d = ph) => [P[0], P[1] + d, P[2]];
      if (side > 0) {
        pl.quad(IA, IC, up(IC), up(IA), uvw(L, 0, 1), conc);
        pl.quad(OC, OA, up(OA), up(OC), uvw(L, 0, 1), conc);
        pl.quad(up(IA), up(IC), up(OC), up(OA), uvw(L, 0, 1), conc);
      } else {
        pl.quad(IC, IA, up(IA), up(IC), uvw(L, 0, 1), conc);
        pl.quad(OA, OC, up(OC), up(OA), uvw(L, 0, 1), conc);
        pl.quad(up(OA), up(OC), up(IC), up(IA), uvw(L, 0, 1), conc);
      }
    }
    // pillars every ~24 m where high enough
    const n = Math.floor(L / 24) + 1;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = a.x + (c.x - a.x) * t, z = a.z + (c.z - a.z) * t, y = a.y + (c.y - a.y) * t;
      if (y < 4.5) continue;
      const key = Math.round(x / 8) + ',' + Math.round(z / 8); if (pillarAt.has(key)) continue; pillarAt.set(key, 1);
      const top = y - depth, yaw = Math.atan2(c.x - a.x, c.z - a.z), R = construction ? 1.1 : 0.85;
      pl.geom(unitCyl(16), conc, x, top / 2, z, 0, 0, 0, R, top, R);
      pl.box(w * 0.75, 1.1, 1.8, conc, x, top - 0.55, z, 0, yaw, 0);
      addCircle(x, z, R + 0.1, top);
    }
  }

  // ---------- areas: water, grass, pitches ----------
  for (const a of map.areas) {
    const P = []; for (let i = 0; i < a.p.length; i += 2) P.push([a.p[i], a.p[i + 1]]);
    let A = 0; for (let i = 0; i < P.length; i++) { const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length]; A += x0 * z1 - x1 * z0; }
    if (A > 0) P.reverse();
    let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(P.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch { continue; }
    const cx = P.reduce((s, q) => s + q[0], 0) / P.length, cz = P.reduce((s, q) => s + q[1], 0) / P.length;
    const kind = a.k === 'water' ? 'water' : 'grass', y = a.k === 'water' ? 0.03 : a.k === 'pitch' ? 0.03 : 0.025;
    const bb = ch.b(cx, cz, kind), s = 0.25;
    for (const [i, j, k] of tris) {
      const I = P[i], J = P[j], K = P[k];
      bb.tri([I[0], y, I[1]], [J[0], y, J[1]], [K[0], y, K[1]], a.k === 'pitch' ? '#d8e0b8' : '#ffffff', s);
    }
    if (a.k === 'water') { // concrete ghat edge
      const pl = ch.b(cx, cz, 'plain');
      for (let i = 0; i < P.length; i++) { const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length]; pl.wall(x1, z1, x0, z0, 0, 0.35, 0, 0, 0, 0, '#a8a296'); }
    } else {
      const n = Math.min(40, Math.floor(Math.abs(A) / 2 / 120));
      for (let k = 0; k < n; k++) {
        const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
        const x = rand(Math.min(...xs), Math.max(...xs)), z = rand(Math.min(...zs), Math.max(...zs));
        if (pointIn(P, x, z) && distToPoly(P, x, z) > 2) tree(x, z);
      }
    }
  }

  function tree(x, z, s = rand(0.8, 1.3)) {
    const pl = ch.b(x, z, 'plain');
    if (rng() < 0.3) { // coconut palm
      const H = 8 * s, lean = rand(-0.15, 0.15);
      for (let k = 0; k < 4; k++) pl.geom(unitCyl(7), '#6b5a46', x + lean * k * 2, H / 8 + (k * H) / 4, z, 0, 0, lean, 0.16 - k * 0.02, H / 4 + 0.1, 0.16 - k * 0.02);
      const tx = x + lean * 8, ty = H;
      for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; pl.box(0.5, 0.05, 3.2, pick(['#4f7a2a', '#5e8a30', '#3f6b25']), tx + Math.sin(a) * 1.4, ty - 0.3, z + Math.cos(a) * 1.4, 0.35, a, 0, 'YXZ'); }
    } else {
      pl.geom(unitCyl(7), '#5a4030', x, 1.6 * s, z, 0, 0, 0, 0.18 * s, 3.2 * s, 0.18 * s);
      for (let k = 0; k < 3; k++) pl.geom(UNIT_ICO, pick(['#3f6b2a', '#4d7c2f', '#2f5d26', '#567d34']), x + rand(-1, 1) * s, (3.8 + rand(0, 1.4)) * s, z + rand(-1, 1) * s, rand(0, 3), rand(0, 3), 0, 1.8 * s, 1.5 * s, 1.8 * s);
    }
    addCircle(x, z, 0.3);
  }

  // ---------- poles, wires, roadside trees, parked vehicles ----------
  const catenary = (ax, ay, az, bx, by, bz, sag) => {
    const arr = wireAt((ax + bx) / 2, (az + bz) / 2);
    let px = ax, py = ay, pz = az;
    for (let i = 1; i <= 8; i++) {
      const t = i / 8, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t - sag * 4 * t * (1 - t);
      arr.push(px, py, pz, x, y, z); px = x; py = y; pz = z;
    }
  };
  let parked = 0;
  const parkedModels = { rickshaw: [], cng: [], car: [] };
  for (const r of map.roads) {
    if (r.elev || !/primary$|secondary$|tertiary$|residential|unclassified|living_street/.test(r.t)) continue;
    const pts = r.pts, cum = cumulative(pts), N = normals(pts), total = cum[cum.length - 1];
    const sides = MAJOR.has(r.t) ? [1, -1] : [r.nd[0] % 2 ? 1 : -1];
    for (const side of sides) {
      let prev = null;
      const off = side * (r.w / 2 + (MAJOR.has(r.t) ? 2.0 : 0.45));
      for (let s = rand(3, 15); s < total - 3; s += rand(26, 34)) {
        let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
        const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), p = lerpPt(pts[i - 1], pts[i], t), n = N[i - 1];
        const x = p.x + n[0] * off, z = p.z + n[1] * off;
        const nrr = map.nearestRoad(x, z); if (nrr && nrr.d < -0.2) { prev = null; continue; }
        const pl = ch.b(x, z, 'plain');
        pl.box(0.26, 9.5, 0.26, '#9b978f', x, 4.75, z);
        pl.box(1.4, 0.12, 0.12, '#6b6660', x, 9, z, 0, Math.atan2(n[0], n[1]), 0);
        if (rng() < 0.12) pl.box(0.8, 1.2, 0.8, '#7c8086', x - n[0] * side * 0.5, 6.6, z - n[1] * side * 0.5);
        if (rng() < 0.15) { pl.box(0.9, 0.5, 0.04, pick(['#c62828', '#1565c0', '#2e7d32', '#f9a825']), x + n[0] * 0.15, 3, z + n[1] * 0.15, 0, Math.atan2(n[0], n[1]), 0); }
        addCircle(x, z, 0.25);
        if (MAJOR.has(r.t)) { // street lamp arm over the road
          const dx = -side * n[0], dz = -side * n[1], ly = Math.atan2(dx, dz);
          pl.box(0.08, 0.08, 1.8, '#77736c', x + dx * 0.9, 8.1, z + dz * 0.9, 0, ly, 0);
          ch.b(x, z, 'lamp').box(0.3, 0.12, 0.6, '#fff', x + dx * 1.8, 8.0, z + dz * 1.8, 0, ly, 0);
          const gx = x + dx * 1.8, gz = z + dz * 1.8, gb = ch.b(gx, gz, 'glow'), R = 9;
          gb.quad([gx - R, 0.22, gz - R], [gx - R, 0.22, gz + R], [gx + R, 0.22, gz + R], [gx + R, 0.22, gz - R], [[0, 0], [0, 1], [1, 1], [1, 0]], '#fff');
        }
        if (rng() < 0.4) {
          const arr = wireAt(x, z); const y = 7.6, rad = rand(0.3, 0.7);
          let lx = x + rad, lz = z, ly = y;
          for (let q = 1; q <= 12; q++) {
            const a = (q / 12) * Math.PI * 3, nx = x + Math.cos(a) * rad * rand(0.6, 1.2), nz = z + Math.sin(a) * rad * rand(0.6, 1.2), ny = y + rand(-0.6, 0.3);
            arr.push(lx, ly, lz, nx, ny, nz); lx = nx; ly = ny; lz = nz;
          }
        }
        if (prev && Math.hypot(prev[0] - x, prev[1] - z) < 45) for (const y of [8.95, 8.6, 8.2, 7.8, 7.3]) {
          const o = rand(-0.5, 0.5); catenary(prev[0] + n[0] * o, y, prev[1] + n[1] * o, x + n[0] * o, y, z + n[1] * o, rand(0.4, 1.2));
        }
        if (rng() < 0.1) catenary(x, 8.6, z, p.x - n[0] * off, 7.5, p.z - n[1] * off, rand(0.5, 1.2));
        prev = [x, z];
        if (MAJOR.has(r.t) && rng() < 0.2) { const tx = p.x + n[0] * (off + side * 0.2) + (pts[i].x - pts[i - 1].x) * 0.3 / ((cum[i] - cum[i - 1]) || 1) * 10; const tz = p.z + n[1] * (off + side * 0.2); const nt = map.nearestRoad(tx, tz); if (!nt || nt.d > 0.5) tree(tx, tz, rand(0.7, 1)); }
      }
      // parked rickshaws / CNGs / cars on residential streets
      if (!MAJOR.has(r.t) && r.w >= 4) for (let s = rand(5, 40); s < total - 5 && parked < 180; s += rand(35, 90)) {
        let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
        const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), p = lerpPt(pts[i - 1], pts[i], t), n = N[i - 1];
        const type = rng() < 0.55 ? 'rickshaw' : rng() < 0.6 ? 'cng' : 'car';
        const pool = parkedModels[type]; if (pool.length < 6) pool.push(VEHICLES[type]());
        const m = pick(pool), o = -side * (r.w / 2 - m.wid / 2 - 0.15);
        const x = p.x + n[0] * o, z = p.z + n[1] * o, yaw = Math.atan2(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z) + (rng() < 0.5 ? Math.PI : 0);
        ch.b(x, z, 'veh').append(m.geo, x, 0, z, yaw);
        out.circles.push({ x, z, r: m.wid / 2 + 0.2, top: 2, parked: true, len: m.len, yaw });
        parked++;
      }
    }
  }

  // ---------- street life: vendors with customers, festoons and banners ----------
  const CK = [['man', 0.4], ['man_lungi', 0.25], ['woman', 0.2], ['kid', 0.08], ['panjabi', 0.07]];
  const ck = () => { let q = rng(); for (const [k, w] of CK) if ((q -= w) <= 0) return k; return 'man'; };
  const pool = { stand: [], sit: [] };
  function personGeo(pose) {
    const P = pool[pose];
    if (P.length < 24) {
      const kind = ck(), o = outfit(kind), b = new GeoBuilder(), lg = legGeo(o.legs), am = armGeo(o.top, o.skin);
      const dy = pose === 'sit' ? -0.45 : 0;
      personUpper(b, o, 0, dy, 0);
      for (const sx of [-1, 1]) {
        b.append(lg, sx * 0.09, 0.9 + dy, 0, 0, pose === 'sit' ? -1.25 : rand(-0.1, 0.1));
        b.append(am, sx * 0.24, 1.45 + dy, 0, 0, pose === 'sit' ? -0.6 : rand(-0.2, 0.15));
      }
      const g = b.build();
      if (kind === 'kid') { g.scale(0.68, 0.68, 0.68); }
      P.push(g); return g;
    }
    return pick(P);
  }
  const vendorPool = { tea: [], fuchka: [], fruit: [] };
  function vendorGeo(type) {
    const P = vendorPool[type];
    if (P.length >= 4) return pick(P);
    const b = new GeoBuilder();
    if (type === 'tea') {
      b.box(1.6, 0.9, 0.7, '#6b4a2b', 0, 0.45, 0); b.box(1.7, 0.05, 0.8, '#8a6a45', 0, 0.92, 0);
      b.geom(unitCyl(10), '#b8b8b8', -0.5, 1.07, 0, 0, 0, 0, 0.13, 0.25, 0.13);
      b.geom(unitCyl(8), '#d35400', -0.5, 0.97, 0, 0, 0, 0, 0.18, 0.06, 0.18);
      for (let j = 0; j < 5; j++) b.geom(unitCyl(8), pick(['#e8c547', '#d35400', '#f5f5dc', '#c0392b']), 0.05 + j * 0.15, 1.05, -0.15, 0, 0, 0, 0.06, 0.2, 0.06);
      for (let j = 0; j < 6; j++) b.box(0.12, 0.08, 0.12, '#f5f5f5', 0.05 + j * 0.13, 0.99, 0.18);
      b.box(2.4, 0.04, 2.0, pick(['#2459b3', '#1f7a3d', '#b8261e', '#555']), 0, 2.3, 0.3, 0.12, 0, 0);
      for (const sx of [-1, 1]) b.box(0.05, 2.2, 0.05, '#444', sx * 1.1, 1.15, 1.2);
      b.box(1.8, 0.07, 0.38, '#5a3e24', 0, 0.45, 1.3);
      for (const sx of [-0.8, 0.8]) b.box(0.06, 0.42, 0.3, '#3e2a18', sx, 0.21, 1.3);
      b.append(personGeo('stand'), 0.2, 0, -0.55, 0);
      for (let j = 0; j < randi(1, 4); j++) b.append(personGeo('sit'), -0.6 + j * 0.6, 0, 1.35, Math.PI);
      if (rng() < 0.6) b.append(personGeo('stand'), rand(-1.4, 1.4), 0, 2.1, Math.PI + rand(-0.5, 0.5));
    } else if (type === 'fuchka') {
      b.box(1.3, 0.7, 0.8, '#c0392b', 0, 0.75, 0); b.box(1.2, 0.5, 0.6, '#bcd8e0', 0, 1.35, 0);
      for (let j = 0; j < 6; j++) b.geom(UNIT_SPHERE, '#e6c27a', -0.4 + j * 0.16, 1.2, 0, 0, 0, 0, 0.07, 0.06, 0.07);
      b.geom(unitCyl(10), '#d0d0d0', 0.45, 1.18, -0.1, 0, 0, 0, 0.12, 0.18, 0.12);
      for (const sx of [-1, 1]) b.geom(unitCyl(12), '#222', sx * 0.7, 0.35, 0, 0, 0, Math.PI / 2, 0.35, 0.06, 0.35);
      b.box(0.04, 0.04, 1.2, '#444', 0, 0.55, -0.9);
      b.append(personGeo('stand'), 0, 0, -0.75, 0);
      for (let j = 0; j < randi(1, 4); j++) b.append(personGeo('stand'), rand(-0.8, 0.8), 0, rand(0.8, 1.3), Math.PI + rand(-0.6, 0.6));
    } else {
      b.box(1.3, 0.08, 1.8, '#5a3e24', 0, 0.72, 0);
      for (const sx of [-1, 1]) b.geom(unitCyl(12), '#222', sx * 0.68, 0.35, -0.4, 0, 0, Math.PI / 2, 0.35, 0.05, 0.35);
      b.geom(unitCyl(12), '#222', 0, 0.35, 1.2, 0, 0, Math.PI / 2, 0.33, 0.05, 0.33);
      const fruit = [['#f39c12', 0.12], ['#f4d03f', 0.1], ['#7cb342', 0.13], ['#c0392b', 0.09], ['#8e44ad', 0.08]];
      for (let j = 0; j < 4; j++) { const [c, r] = pick(fruit); for (let q = 0; q < 10; q++) b.geom(UNIT_ICO, c, -0.4 + (j % 2) * 0.8 + rand(-0.25, 0.25), 0.82 + rand(0, 0.18), -0.5 + Math.floor(j / 2) * 0.9 + rand(-0.3, 0.3), 0, 0, 0, r, r, r); }
      b.geom(unitCyl(8), '#555', 0.6, 1.4, -0.7, 0, 0, 0, 0.03, 1.4, 0.03);
      b.geom(unitCyl(12, 0), pick(['#c0392b', '#2471a3', '#f1c40f', '#1e8449']), 0.6, 2.2, -0.7, 0, 0, 0, 1.1, 0.4, 1.1);
      b.append(personGeo('stand'), 0.2, 0, -1.3, 0);
      if (rng() < 0.7) b.append(personGeo('stand'), rand(-0.6, 0.6), 0, 1.4, Math.PI + rand(-0.5, 0.5));
    }
    const g = b.build(); P.push(g); return g;
  }
  let vendors = 0;
  const flagCol = ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#fb8c00', '#8e24aa', '#ffffff', '#00acc1'];
  for (const r of map.roads) {
    if (r.elev || r.t === 'footway' || r.t === 'construction' || r.t === 'service') continue;
    const pts = r.pts, cum = cumulative(pts), total = cum[cum.length - 1];
    const at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); const a = pts[i - 1], c = pts[i], L = Math.hypot(c.x - a.x, c.z - a.z) || 1; return { p: lerpPt(a, c, t), nx: (c.z - a.z) / L, nz: -(c.x - a.x) / L }; };
    if (MAJOR.has(r.t) && r.w >= 7) {
      for (const [a, b] of keepRanges(total, cutsFor(r, cum), 8)) for (let s = a + rand(5, 30); s < b - 3 && vendors < 160; s += rand(35, 80)) {
        const { p, nx, nz } = at(s), side = rng() < 0.5 ? 1 : -1, off = side * (r.w / 2 + 1.75);
        const x = p.x + nx * off, z = p.z + nz * off;
        const nr = map.nearestRoad(x, z); if (nr && nr.d < 0.5) continue;
        const type = pick(['tea', 'tea', 'fuchka', 'fruit']);
        ch.b(x, z, 'veh').append(vendorGeo(type), x, 0.17, z, Math.atan2(-side * nx, -side * nz));
        addCircle(x, z, 1.0); vendors++;
      }
    } else if (r.w >= 3.5) {
      for (let s = rand(10, 60); s < total - 5; s += rand(50, 120)) {
        if (rng() > 0.45) continue;
        const { p, nx, nz } = at(s), e = r.w / 2 + 0.6;
        const ax = p.x + nx * e, az = p.z + nz * e, bx = p.x - nx * e, bz = p.z - nz * e;
        if (rng() < 0.6) { // festoon of little flags
          const y = rand(5, 7), sag = rand(0.3, 0.8), arr = wireAt(p.x, p.z), N = Math.max(4, Math.floor((2 * e) / 0.45));
          const fb = ch.b(p.x, p.z, 'plain'); let px = ax, py = y, pz = az;
          for (let i = 1; i <= N; i++) {
            const t = i / N, x = ax + (bx - ax) * t, z = az + (bz - az) * t, yy = y - sag * 4 * t * (1 - t);
            arr.push(px, py, pz, x, yy, z);
            const mx = (px + x) / 2, mz = (pz + z) / 2, my = (py + yy) / 2 - 0.38, c = pick(flagCol);
            fb.quad([px, py, pz], [x, yy, z], [mx, my, mz], [mx, my, mz], [[0, 0], [0, 0], [0, 0], [0, 0]], c);
            fb.quad([x, yy, z], [px, py, pz], [mx, my, mz], [mx, my, mz], [[0, 0], [0, 0], [0, 0], [0, 0]], c);
            px = x; py = yy; pz = z;
          }
        } else { // printed banner across the lane
          const y = rand(4.2, 5.5), span = 2 * e, bw = Math.min(span - 0.6, 8), bh = Math.min(bw / 5, 1.3);
          const cx = p.x, cz = p.z, dx = -nx, dz = -nz;
          const [u0, u1, v0, v1] = T.signUV(randi(0, nGeneric)), sb = ch.b(cx, cz, 'sign');
          const x0 = cx - dx * bw / 2, z0 = cz - dz * bw / 2, x1 = cx + dx * bw / 2, z1 = cz + dz * bw / 2;
          sb.wall(x0, z0, x1, z1, y, y + bh, u0, u1, v0, v1); sb.wall(x1, z1, x0, z0, y, y + bh, u0, u1, v0, v1);
          const arr = wireAt(cx, cz);
          arr.push(ax, y + bh, az, x0, y + bh, z0, bx, y + bh, bz, x1, y + bh, z1, ax, y, az, x0, y, z0, bx, y, bz, x1, y, z1);
        }
      }
    }
  }

  // ---------- railway ----------
  const gravel = ch;
  const sleepers = [];
  for (const rl of map.rails) {
    const pts = rl.pts, N = normals(pts), cum = cumulative(pts);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], c = pts[i], na = N[i - 1], nc = N[i];
      const gb = gravel.b((a.x + c.x) / 2, (a.z + c.z) / 2, 'gravel'), s = 1 / 3;
      const E = (p, n, o, y) => [p.x + n[0] * o, y, p.z + n[1] * o];
      const q = [E(a, na, -1.8, 0.03), E(c, nc, -1.8, 0.03), E(c, nc, 1.8, 0.03), E(a, na, 1.8, 0.03)];
      gb.quad(q[0], q[1], q[2], q[3], q.map((v) => [v[0] * s, v[2] * s]), '#ffffff');
      const pl = ch.b((a.x + c.x) / 2, (a.z + c.z) / 2, 'plain');
      for (const o of [-0.72, 0.72]) {
        pl.quad(E(a, na, o - 0.04, 0.2), E(c, nc, o - 0.04, 0.2), E(c, nc, o + 0.04, 0.2), E(a, na, o + 0.04, 0.2), [[0, 0], [0, 0], [0, 0], [0, 0]], '#9a958e');
        pl.quad(E(c, nc, o + 0.04, 0.06), E(a, na, o + 0.04, 0.06), E(a, na, o + 0.04, 0.2), E(c, nc, o + 0.04, 0.2), [[0, 0], [0, 0], [0, 0], [0, 0]], '#5a524a');
        pl.quad(E(a, na, o - 0.04, 0.06), E(c, nc, o - 0.04, 0.06), E(c, nc, o - 0.04, 0.2), E(a, na, o - 0.04, 0.2), [[0, 0], [0, 0], [0, 0], [0, 0]], '#5a524a');
      }
      const L = cum[i] - cum[i - 1], yaw = Math.atan2(c.x - a.x, c.z - a.z);
      for (let s2 = 0; s2 < L; s2 += 0.7) { const t = s2 / L; sleepers.push([a.x + (c.x - a.x) * t, a.z + (c.z - a.z) * t, yaw]); }
    }
  }
  {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.12, 0.24), new THREE.MeshStandardMaterial({ color: '#77706a', roughness: 1 }), sleepers.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    sleepers.forEach(([x, z, yaw], i) => { e.set(0, yaw, 0); q.setFromEuler(e); v.set(x, 0.09, z); im.setMatrixAt(i, m4.compose(v, q, one)); });
    im.receiveShadow = true; scene.add(im);
  }
  // level crossing gates
  for (const c of map.crossings) {
    const w = c.road.w, nx = -c.rdz, nz = c.rdx;
    // which way along the road is the rail? booms sit 4.5 m either side of the track
    c.booms = [];
    for (const s of [-1, 1]) {
      const bx = c.x + c.rdx * s * 4.5, bz = c.z + c.rdz * s * 4.5;
      const px = bx + nx * s * (w / 2 + 0.4), pz = bz + nz * s * (w / 2 + 0.4);
      const pl = ch.b(px, pz, 'plain');
      pl.box(0.35, 1.2, 0.35, '#e0b000', px, 0.6, pz);
      const gb = new GeoBuilder(), len = w + 0.4;
      for (let k = 0; k < len; k += 1) gb.box(0.12, 0.12, Math.min(1, len - k), k % 2 ? '#f5f5f5' : '#d92020', 0, 0, k + Math.min(1, len - k) / 2);
      gb.box(0.25, 0.3, 0.5, '#333', 0, 0, -0.3);
      const boom = new THREE.Mesh(gb.build(), new THREE.MeshStandardMaterial({ vertexColors: true }));
      boom.position.set(px, 1.15, pz); boom.rotation.order = 'YXZ';
      boom.rotation.y = Math.atan2(-nx * s, -nz * s); boom.castShadow = true;
      scene.add(boom); c.booms.push(boom);
    }
    const hx = c.x + c.rdx * 7 + nx * (w / 2 + 3), hz = c.z + c.rdz * 7 + nz * (w / 2 + 3);
    ch.b(hx, hz, 'plain').box(2.2, 2.6, 2.2, '#e8e0c8', hx, 1.3, hz);
    ch.b(hx, hz, 'plain').box(2.6, 0.15, 2.6, '#8b2d1f', hx, 2.65, hz);
    out.gates.push(c);
  }

  // ---------- ground ----------
  {
    const t = T.groundTexture(renderer); t.repeat.set(250, 250);
    const g = new THREE.PlaneGeometry(2000, 2000); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); m.receiveShadow = true; scene.add(m);
  }

  // ---------- materials + emit ----------
  const tex = T.facadeTextures(renderer);
  const signTex = T.signAtlas(renderer, signs);
  const asphalt = T.asphaltTexture(renderer), conc = T.concreteTexture(renderer);
  const mats = {
    plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    concrete: new THREE.MeshStandardMaterial({ map: conc, vertexColors: true, roughness: 0.92 }),
    shop: new THREE.MeshStandardMaterial({ map: T.shopTexture(renderer), roughness: 0.8 }),
    sign: new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.12 }),
    road: new THREE.MeshStandardMaterial({ map: asphalt, vertexColors: true, roughness: 0.95 }),
    mark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    side: new THREE.MeshStandardMaterial({ map: T.sidewalkTexture(renderer), vertexColors: true, roughness: 0.95 }),
    gravel: new THREE.MeshStandardMaterial({ map: T.gravelTexture(renderer), roughness: 1 }),
    grass: new THREE.MeshStandardMaterial({ map: T.grassTexture(renderer), vertexColors: true, roughness: 1 }),
    water: new THREE.MeshStandardMaterial({ color: '#3f5f55', roughness: 0.08, metalness: 0.2 }),
    veh: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide }),
  };
  const night = T.facadeNightTextures(renderer);
  tex.forEach((t, i) => (mats['f' + i] = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.92, emissive: '#ffffff', emissiveMap: night[i], emissiveIntensity: 0 })));
  mats.shop.emissive = new THREE.Color('#ffffff'); mats.shop.emissiveMap = mats.shop.map; mats.shop.emissiveIntensity = 0;
  mats.lamp = new THREE.MeshStandardMaterial({ color: '#dddddd', emissive: '#ffd9a0', emissiveIntensity: 0, roughness: 0.4 });
  {
    const [gc, gx] = [document.createElement('canvas'), null]; gc.width = gc.height = 128;
    const x = gc.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,205,140,0.85)'); g.addColorStop(0.45, 'rgba(255,175,95,0.3)'); g.addColorStop(1, 'rgba(255,160,80,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
    mats.glow = new THREE.MeshBasicMaterial({ map: gt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  }
  out.mats = mats;
  // 0 = day, 1 = full night
  out.setNight = (n) => {
    for (let i = 0; i < tex.length; i++) mats['f' + i].emissiveIntensity = n * 1.1;
    mats.shop.emissiveIntensity = n * 0.55;
    mats.sign.emissiveIntensity = 0.12 + n * 0.8;
    mats.lamp.emissiveIntensity = n * 3;
    mats.glow.visible = n > 0.05; mats.glow.opacity = n;
  };
  out.setNight(0);
  const cast = { plain: 1, concrete: 1, f0: 1, f1: 1, f2: 1, f3: 1, f4: 1, veh: 1, lamp: 1 };
  ch.emit(scene, mats, cast);
  const wireMat = new THREE.LineBasicMaterial({ color: '#161616' });
  for (const arr of wire.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    scene.add(new THREE.LineSegments(g, wireMat));
  }

  // ---------- queries ----------
  out.collide = (p, rad) => {
    const ci = Math.floor(p.x / PC), cj = Math.floor(p.z / PC);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      for (const poly of out.polyGrid.get((ci + di) * 100000 + cj + dj) || []) {
        if (p.y > poly.H + 0.5 || p.x < poly.x0 - rad || p.x > poly.x1 + rad || p.z < poly.z0 - rad || p.z > poly.z1 + rad) continue;
        const [d, qx, qz] = nearestOnPoly(poly.P, p.x, p.z);
        const inside = pointIn(poly.P, p.x, p.z);
        if (inside || d < rad) {
          let nx = p.x - qx, nz = p.z - qz; const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
          if (inside) { nx = -nx; nz = -nz; }
          p.x = qx + nx * rad; p.z = qz + nz * rad;
        }
      }
    }
    for (const c of out.circles) {
      if (p.y > c.top) continue;
      const dx = p.x - c.x, dz = p.z - c.z; if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
      if (c.parked) { // oriented box
        const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), a = dx * fx + dz * fz, b = dx * fz - dz * fx;
        const ea = c.len / 2 + rad, eb = c.r;
        if (Math.abs(a) < ea && Math.abs(b) < eb) {
          if (ea - Math.abs(a) < eb - Math.abs(b)) { const s = Math.sign(a) || 1, pen = ea - Math.abs(a); p.x += fx * s * pen; p.z += fz * s * pen; }
          else { const s = Math.sign(b) || 1, pen = eb - Math.abs(b); p.x += fz * s * pen; p.z -= fx * s * pen; }
        }
        continue;
      }
      const d = Math.hypot(dx, dz), R = c.r + rad;
      if (d < R && d > 1e-4) { p.x = c.x + (dx / d) * R; p.z = c.z + (dz / d) * R; }
    }
  };
  out.insideBuilding = (x, z, y) => {
    for (const poly of out.polyGrid.get(Math.floor(x / PC) * 100000 + Math.floor(z / PC)) || []) {
      if (y < poly.H + 0.9 && x > poly.x0 && x < poly.x1 && z > poly.z0 && z < poly.z1 && pointIn(poly.P, x, z)) return true;
    }
    return false;
  };
  out.groundAt = (x, z, y) => {
    const deck = map.deckAt(x, z, y);
    if (deck) return { y: deck.h + 0.02, deck };
    const nr = map.nearestRoad(x, z);
    if (nr && MAJOR.has(nr.seg.r.t) && nr.d > 0.05 && nr.d < 2.4 && nr.seg.r.w >= 7) return { y: 0.17 };
    return { y: 0 };
  };
  out.update = (dt, train) => {
    for (const g of out.gates) {
      g.closed = train.closedAt(g.s);
      g.amt += ((g.closed ? 0 : 1) - g.amt) * Math.min(1, dt * 1.5);
      for (const b of g.booms) b.rotation.x = -1.45 * g.amt;
    }
  };
  return out;
}

export function pointIn(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function nearestOnPoly(P, x, z) {
  let bd = 1e9, bx = 0, bz = 0;
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [cx, cz] = P[(i + 1) % P.length];
    const dx = cx - ax, dz = cz - az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < bd) { bd = d; bx = px; bz = pz; }
  }
  return [bd, bx, bz];
}
function distToPoly(P, x, z) { return nearestOnPoly(P, x, z)[0]; }
