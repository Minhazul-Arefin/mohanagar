// Builds the city from OpenStreetMap data in 400 m tiles that stream in around the player:
// buildings, roads, flyovers/expressways, metro viaduct, railway, runways, trees, poles & wires, street life.
import * as THREE from 'three';
import { GeoBuilder, UNIT_SPHERE, UNIT_HEMI, UNIT_ICO, unitCyl } from './geo.js';
import * as T from './textures.js';
import { rng, rand, randi, pick, hash2, seed } from './util.js';
import { MAJOR, CityMap } from './map.js';
import { outfit, personUpper, legGeo, armGeo } from './models.js';

const PALETTE = ['#d6cab3', '#c9b898', '#ddd2bd', '#b7c0bc', '#d3b7a6', '#c2a991', '#acb2b5', '#d9cda6', '#c79a8c',
  '#9bb2a7', '#dcd8cf', '#b8a48c', '#a8967d', '#d4bd98', '#93a5b8', '#c3b2c6', '#9c988f', '#aaa69c', '#bcc4ad', '#c9c0b0', '#b0aba0'];
const AWNING = ['#1e5bb8', '#b8261e', '#1f7a3d', '#8c8c8c', '#d4a017', '#2b8a8a', '#5b3b8a'];
const ROAD_Y = { trunk: 0.1, primary: 0.1, primary_link: 0.095, secondary: 0.09, secondary_link: 0.088, tertiary: 0.08,
  tertiary_link: 0.078, unclassified: 0.07, residential: 0.065, living_street: 0.055, service: 0.05, pedestrian: 0.045, footway: 0.04, construction: 0.1 };
const ROAD_TINT = { trunk: '#77726a', primary: '#77726a', primary_link: '#77726a', secondary: '#7a756d', secondary_link: '#7a756d',
  tertiary: '#7e7970', tertiary_link: '#7e7970', unclassified: '#726e67', residential: '#78736a', living_street: '#837c70',
  service: '#7b756b', pedestrian: '#928a7e', footway: '#988f83', construction: '#8a8680' };
const FLOOR = 3.1;

// anything outside the tile being built is dropped (the neighbouring tile builds it)
const NULLB = new Proxy({}, { get: () => () => {} });
class Chunks {
  constructor(rect) { this.r = rect; this.m = new Map(); }
  inside(x, z) { const r = this.r; return !r || (x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1); }
  b(x, z, kind) {
    if (!this.inside(x, z)) return NULLB;
    // 100 m sub-chunks: small meshes build fast and cull well
    const key = kind + ':' + Math.floor((x - (this.r ? this.r.x0 : 0)) / 100) + ',' + Math.floor((z - (this.r ? this.r.z0 : 0)) / 100);
    let c = this.m.get(key);
    if (!c) { c = new GeoBuilder(); c.kind = kind; this.m.set(key, c); }
    return c;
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

const NOWIRE = { push() {} };
export function createCity(scene, renderer, map, opts = {}) {
  const out = { gates: map.crossings, tiles: new Map() };
  // opts.skip: [{x, z, r}] OSM buildings whose centre is here are replaced by hand-made landmarks
  // opts.tall: [{x0, z0, x1, z1, min, max}] business districts with high-rises (when OSM has no height)
  const SKIP = opts.skip || [], TALL = opts.tall || [], STYLED = opts.styled || [], BUSY = opts.busy || [];
  const busyAt = (x, z) => BUSY.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  // colliders for hand-made landmarks (not part of any tile)
  const stat = { polys: [], circles: [], polyGrid: new Map(), circleGrid: new Map() };
  const PC = 32, TS = map.TILE;
  // per-tile build context (one tile is built at a time)
  let ch, wire, pillarAt, cur;
  const wireAt = (x, z) => (ch.inside(x, z) ? wire : NOWIRE);
  // height of the flyover deck over (x,z) (pad m beyond its edges; only decks lower than `below`), 0 if none
  const deckAbove = (x, z, pad = 1.5, below = Infinity) => {
    let y = 0;
    for (const g of map.segsNear(x, z)) {
      if (!g.r.elev) continue;
      const dx = g.bx - g.ax, dz = g.bz - g.az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - g.ax) * dx + (z - g.az) * dz) / L2));
      const h = g.ay + (g.by - g.ay) * t;
      if (h < below && Math.hypot(x - g.ax - dx * t, z - g.az - dz * t) < g.w / 2 + pad) y = Math.max(y, h);
    }
    return y;
  };
  // ground obstacles stop below the lowest flyover deck over them, so they never block the cars driving on it
  const lowestDeck = (x, z, pad) => { let y = 0, d; while ((d = deckAbove(x, z, pad, y || Infinity)) > 0.3) y = d; return y; };
  const addCircle = (x, z, r, top = 99) => { if (!ch.inside(x, z)) return; const d = top > 2 ? lowestDeck(x, z, r) : 0; cur.circles.push({ x, z, r, top: d > 0.3 ? Math.min(top, d - 1.2) : top }); };
  // parked vehicles share a few models per type: drawn as instances, not copied into the tile mesh
  const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _y4 = new THREE.Vector3(0, 1, 0), _p4 = new THREE.Vector3(), _s4 = new THREE.Vector3(1, 1, 1);
  const geoKey = new Map(); // one instancing key per shared geometry (+ material)
  const keyOf = (geo, mat) => { const k = geo.uuid + (mat ? (Array.isArray(mat) ? mat.map((m) => m.uuid).join() : mat.uuid) : ''); if (!geoKey.has(k)) geoKey.set(k, { geo, mat }); return geoKey.get(k); };
  const instance = (geo, x, y, z, yaw, mat = null, local = null, sc = 1) => {
    if (!ch.inside(x, z)) return;
    const key = keyOf(geo, mat); if (!cur.inst.has(key)) cur.inst.set(key, []);
    const m = _m4.compose(_p4.set(x, y, z), _q4.setFromAxisAngle(_y4, yaw), _s4.set(sc, sc, sc)).clone();
    cur.inst.get(key).push(local ? m.multiply(local) : m);
  };
  // an imported vehicle model = a few meshes: instance each part
  const partsCache = new Map();
  const partsOf = (a) => {
    if (!partsCache.has(a)) { const L = []; a.scene.updateMatrixWorld(true); a.scene.traverse((o) => { if (o.isMesh) L.push({ geo: o.geometry, mat: o.material, m: o.matrixWorld.clone() }); }); partsCache.set(a, L); }
    return partsCache.get(a);
  };
  const instanceModel = (a, x, y, z, yaw, sc = 1) => { for (const p of partsOf(a)) instance(p.geo, x, y, z, yaw, p.mat, p.m, sc); };
  const PARKED = opts.parked || {}; // type -> [{ scene, len, wid, w }]
  const TREES = opts.trees || null; // name -> { scene, base }: the tree models (else the old built-in blobs)
  const TREE_MIX = { // Dhaka's roads are lined with debdaru, krishnachura and rain trees; medians get the slim ones and palms
    road: ['debdaru', 'debdaru', 'krishnachura', 'rain', 'mango', 'neem', 'jarul', 'palm_a'],
    median: ['debdaru', 'debdaru', 'krishnachura', 'palm_a', 'palm_b'],
    area: ['rain', 'mango', 'mango', 'krishnachura', 'neem', 'jarul', 'debdaru', 'palm_a', 'palm_b'] };
  const parkedModel = (type) => { const L = (PARKED[type] || []).filter((a) => a.w > 0); return L.length ? pick(L) : null; };

  // ---------- signs: generic + real names from OSM ----------
  const signs = T.GENERIC_SIGNS.slice();
  const nGeneric = signs.length;
  const poiSign = new Map();
  // real shop / place names, spread over the whole city: the best one in each 1.2 km cell
  // (so Uttara shows Uttara's shops, not Khilgaon's)
  const prio = (p) => (/marketplace|college|hospital|police/.test(p.a) ? 0 : /bank|pharmacy|restaurant|supermarket|school/.test(p.a) ? 1 : 2);
  const cells = new Map();
  for (const p of map.pois) {
    if (!/restaurant|cafe|fast_food|pharmacy|bank|marketplace|hospital|clinic|school|college|place_of_worship|community_centre|supermarket|clothes|bakery|mobile|electronics|jewelry|hardware|convenience|police/.test(p.a || '')) continue;
    if (!p.n || p.n.length > 42) continue;
    const k = Math.floor(p.x / 1200) * 1000 + Math.floor(p.z / 1200), c = cells.get(k);
    if (!c || prio(p) < prio(c) || (prio(p) === prio(c) && hash2(p.x, p.z) < hash2(c.x, c.z))) cells.set(k, p);
  }
  const goodPoi = [...cells.values()].sort((a, b) => prio(a) - prio(b) || hash2(a.z, a.x) - hash2(b.z, b.x)).slice(0, T.ATLAS_CELLS - nGeneric);
  for (const p of goodPoi) { poiSign.set(p, signs.length); signs.push([p.n.replace(/\s*\(.*?\)\s*/g, ' ').trim(), p.a === 'place_of_worship' ? 'Masjid' : '', null]); }

  const prepBuildings = (list) => list.map((b) => {
    const p = [];
    for (let i = 0; i < b.p.length; i += 2) p.push([b.p[i], b.p[i + 1]]);
    let A = 0;
    for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; A += x0 * z1 - x1 * z0; }
    if (A > 0) p.reverse();
    const area0 = Math.abs(A) / 2;
    // keep walls off the carriageway, the footpath of main roads, and out from under flyover decks
    for (const v of p) {
      for (let it = 0; it < 2; it++) {
        const nr = map.nearestRoad(v[0], v[1]); if (!nr) break;
        const sg = nr.seg, w = sg.w, dc = nr.d + w / 2, margin = w / 2 + (MAJOR.has(sg.r.t) && w >= 7 ? 2.6 : 0.25);
        if (dc >= margin) break;
        const sx = sg.bx - sg.ax, sz = sg.bz - sg.az, L2 = sx * sx + sz * sz || 1, t = Math.max(0, Math.min(1, ((v[0] - sg.ax) * sx + (v[1] - sg.az) * sz) / L2));
        let ox = v[0] - (sg.ax + sx * t), oz = v[1] - (sg.az + sz * t); const ol = Math.hypot(ox, oz);
        if (ol < 0.05) break; ox /= ol; oz /= ol;
        v[0] += ox * (margin - dc); v[1] += oz * (margin - dc);
      }
      for (const sg of map.segsNear(v[0], v[1])) {
        if (!sg.r.elev || Math.max(sg.ay, sg.by) < 4) continue;
        const sx = sg.bx - sg.ax, sz = sg.bz - sg.az, L2 = sx * sx + sz * sz || 1, t = Math.max(0, Math.min(1, ((v[0] - sg.ax) * sx + (v[1] - sg.az) * sz) / L2));
        let ox = v[0] - (sg.ax + sx * t), oz = v[1] - (sg.az + sz * t); const ol = Math.hypot(ox, oz), m = sg.w / 2 + 1.2;
        if (ol >= m || ol < 0.05) continue;
        v[0] += (ox / ol) * (m - ol); v[1] += (oz / ol) * (m - ol);
      }
    }
    A = 0; for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; A += x0 * z1 - x1 * z0; }
    if (A > 0 || Math.abs(A) / 2 < area0 * 0.45) return null; // squashed flat by the road: drop it
    const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length;
    return { ...b, pts: p, area: Math.abs(A) / 2, cx, cz };
  }).filter(Boolean);
  const attachSigns = (bld) => {
    for (const [poi, k] of poiSign) {
      if (!ch.inside(poi.x, poi.z)) continue;
      let best = null, bd = 25;
      for (const b of bld) { const d = Math.hypot(b.cx - poi.x, b.cz - poi.z); if (d < bd && b.area > 30) { bd = d; best = b; } }
      if (best) best.signK = k;
    }
  };

  function building(b) {
    const P = b.pts, h = hash2(b.cx, b.cz);
    if (P.length < 3 || b.area < 6) return;
    if (SKIP.some((z) => Math.hypot(b.cx - z.x, b.cz - z.z) < z.r)) return;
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
    if (b.h) floors = Math.max(1, Math.min(40, Math.round(b.h / FLOOR)));
    else if (b.lv) floors = Math.min(b.lv, 40);
    else if (b.k === 'shed') floors = 1;
    else if (b.k === 'mosque') floors = 2;
    else if (b.k === 'school') floors = 4;
    else if (b.k === 'terminal') floors = 4;
    else if (b.area < 30) floors = 1 + Math.floor(h * 2);
    else if (b.area < 70) floors = 2 + Math.floor(h * 4);
    else floors = 4 + Math.floor(Math.pow(h, 0.8) * 6) + (nearMajor ? 2 : 0) + (b.area > 600 ? 2 : 0);
    if (!b.h && !b.lv && b.area > 220 && b.k !== 'mosque' && b.k !== 'shed') {
      const zt = TALL.find((z) => b.cx > z.x0 && b.cx < z.x1 && b.cz > z.z0 && b.cz < z.z1);
      if (zt) floors = Math.max(floors, zt.min + Math.floor(Math.pow(hash2(b.cz, b.cx + 9), 1.4) * (zt.max - zt.min)) + (nearMajor ? 2 : 0));
    }
    const sty = b.n ? STYLED.find((q) => q.re.test(b.n)) : null;
    if (sty) floors = sty.floors;
    const shed = floors === 1 && b.k !== 'mosque';
    const H = shed ? 3 : floors * FLOOR;
    const variant = sty ? 4 : b.k === 'mosque' ? 0 : h < 0.14 ? 4 : Math.floor(hash2(b.cz, b.cx) * 4);
    const color = sty ? sty.color : b.k === 'mosque' ? '#f4f2ea' : variant === 4 ? '#ffffff' : shed ? pick(['#7d8a93', '#8a6b55', '#6f7b6a', '#9a8f80']) : PALETTE[Math.floor(hash2(b.cx + 1, b.cz) * PALETTE.length)];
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
      // Dhaka look: the next floor is "coming soon" - column stubs with rusty rebar sticking up at the corners
      if (hash2(b.cz + 3, b.cx) < 0.38 && floors >= 3) {
        for (const [x, z] of P) {
          const dd = Math.hypot(b.cx - x, b.cz - z) || 1, ix = x + ((b.cx - x) / dd) * 0.35, iz = z + ((b.cz - z) / dd) * 0.35;
          pl.box(0.35, 0.5, 0.35, '#9a968c', ix, H + 0.9 + 0.25, iz);
          for (let k = 0; k < 4; k++) pl.geom(unitCyl(4), '#5b3a26', ix + (k % 2 ? 0.1 : -0.1), H + 1.4 + 0.6, iz + (k > 1 ? 0.1 : -0.1), rand(-0.08, 0.08), 0, rand(-0.08, 0.08), 0.015, 1.2, 0.015);
        }
      }
      // satellite dish
      q = inside(0.8, 0.8);
      if (q && rng() < 0.25) { pl.geom(unitCyl(4), '#777', q[0], H + 0.5, q[1], 0, 0, 0, 0.03, 1, 0.03); pl.geom(UNIT_HEMI, '#dcdcdc', q[0], H + 1.1, q[1], 1.1, rng() * 6, 0, 0.45, 0.15, 0.45); }
    }
    // rooftop billboard over a main road
    if (floors >= 4 && floors <= 12 && rng() < 0.16) {
      const w = walls.filter((x) => x.front && MAJOR.has(x.front.t) && x.len > 6).sort((a, c) => c.len - a.len)[0];
      if (w) {
        const bw = Math.min(w.len * 0.85, 10), bh = bw / 5, y0 = H + 2.2, cx = w.mx - w.nx * 1.2, cz = w.mz - w.nz * 1.2;
        const [u0, u1, v0, v1] = T.signUV(randi(0, nGeneric));
        ch.b(b.cx, b.cz, 'sign').wall(cx - w.dx * bw / 2, cz - w.dz * bw / 2, cx + w.dx * bw / 2, cz + w.dz * bw / 2, y0, y0 + bh, u0, u1, v0, v1);
        pl.wall(cx + w.dx * bw / 2 - w.nx * 0.05, cz + w.dz * bw / 2 - w.nz * 0.05, cx - w.dx * bw / 2 - w.nx * 0.05, cz - w.dz * bw / 2 - w.nz * 0.05, y0, y0 + bh, 0, 0, 0, 0, '#3a3a3a');
        for (const t of [-0.4, 0.4]) pl.box(0.12, y0 - H + bh * 0.5, 0.12, '#4a4a4a', cx + w.dx * bw * t - w.nx * 0.3, H + (y0 - H + bh * 0.5) / 2, cz + w.dz * bw * t - w.nz * 0.3);
      }
    }
    // street-facing detail
    const balcony = hash2(b.cx, b.cz + 7);
    const railC = pick(['#e8e8e8', '#2e5e45', '#4a4a4a', '#6b4a2b']);
    let signDone = false;
    for (const w of walls) {
      if (!w.front || b.k === 'mosque' || sty) continue;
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
          if (rng() < 0.3) pl.box(0.8, 0.5, 0.3, '#e0e0e0', bx + w.nx * 0.2 + w.dx * 0.6, y + 1.9, bz + w.nz * 0.2 + w.dz * 0.6, 0, yaw, 0);
        }
      }
    }
    if (b.k === 'mosque') mosque(b, P, H);
    if (sty) landmarkRoof(b, P, H, sty);
    addPoly(b, P, H);
  }

  // named landmark buildings (Supreme Court, Old High Court, ...): domes and corner pavilions on the real footprint
  function landmarkRoof(b, P, H, sty) {
    const pl = ch.b(b.cx, b.cz, 'plain'), DC = sty.domeColor || '#f4f2ea', TRIM = sty.trim || '#e2d6b8';
    // arcade of arches all round the ground floor
    for (let i = 0; i < P.length; i++) {
      const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length], L = Math.hypot(x1 - x0, z1 - z0); if (L < 4) continue;
      const dx = (x1 - x0) / L, dz = (z1 - z0) / L, nx = -dz, nz = dx, ry = Math.atan2(nx, nz), n = Math.floor(L / 4);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) * (L / n), cx = x0 + dx * t + nx * 0.06, cz = z0 + dz * t + nz * 0.06;
        pl.box(2.0, 2.6, 0.12, '#3d3a36', cx, 1.3, cz, 0, ry, 0);
        pl.geom(unitCyl(12), '#3d3a36', cx, 2.6, cz, Math.PI / 2, ry, 0, 1.0, 0.12, 1.0, 'YXZ');
        if (sty.floors > 1) for (let f = 1; f < sty.floors; f++) pl.box(1.4, 1.9, 0.12, '#4a5056', cx, f * FLOOR + 1.4, cz, 0, ry, 0);
      }
      pl.slab(x0 + dx * L / 2, FLOOR - 0.15, z0 + dz * L / 2, dx, dz, nx, nz, L, 0.5, 0.25, TRIM);
    }
    if (sty.dome) {
      const r = Math.min(Math.sqrt(b.area) * sty.dome, 14);
      pl.geom(unitCyl(28), DC, b.cx, H + 1.0 + r * 0.25, b.cz, 0, 0, 0, r * 1.05, r * 0.5 + 2, r * 1.05);   // drum
      pl.geom(UNIT_HEMI, DC, b.cx, H + 2 + r * 0.5, b.cz, 0, 0, 0, r, r * 1.15, r);
      pl.geom(unitCyl(8, 0.2), '#d4af37', b.cx, H + 2 + r * 1.65 + 1, b.cz, 0, 0, 0, 0.3, 2, 0.3);
      addCircle(b.cx, b.cz, 0.1);
    }
    if (sty.corners) {
      const xs = P.map((q) => q[0]), zs = P.map((q) => q[1]);
      for (const [cx, cz] of [[Math.min(...xs), Math.min(...zs)], [Math.max(...xs), Math.min(...zs)], [Math.min(...xs), Math.max(...zs)], [Math.max(...xs), Math.max(...zs)]]) {
        // nearest footprint corner to each bounding-box corner
        let best = P[0], bd = 1e9; for (const q of P) { const d = Math.hypot(q[0] - cx, q[1] - cz); if (d < bd) { bd = d; best = q; } }
        const ix = best[0] + (b.cx - best[0]) * 0.04, iz = best[1] + (b.cz - best[1]) * 0.04;
        for (const a of [0.785, 2.356, 3.927, 5.498]) pl.box(0.3, 2.4, 0.3, TRIM, ix + Math.cos(a) * 1.3, H + 1.2 + 0.9, iz + Math.sin(a) * 1.3);
        pl.geom(UNIT_HEMI, DC, ix, H + 3.3, iz, 0, 0, 0, 1.8, 1.8, 1.8);
      }
    }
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
    cur.polys.push(poly);
    for (let i = Math.floor(poly.x0 / PC); i <= Math.floor(poly.x1 / PC); i++)
      for (let j = Math.floor(poly.z0 / PC); j <= Math.floor(poly.z1 / PC); j++) {
        const k = i * 100000 + j; if (!cur.polyGrid.has(k)) cur.polyGrid.set(k, []); cur.polyGrid.get(k).push(poly);
      }
  }

  // ---------- roads ----------
  const touches = (sp, m = 30) => { const r = ch.r; return sp.some((p) => p.x > r.x0 - m && p.x < r.x1 + m && p.z > r.z0 - m && p.z < r.z1 + m) || sp.length < 2; };
  const cutsFor = (r, cum) => r.nd.map((i, k) => (map.nodes[i].use > 1 || k === 0 || k === r.nd.length - 1 ? cum[k] : null)).filter((v) => v !== null);
  function* roadsPass(roads) {
  for (const r of roads) {
    yield;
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
        if (!touches(sp)) continue;
        if (!r.o || w >= 7) dashes(sp, 0, 0.14, 3, 5, r.o ? '#e8e5d8' : '#e8d9a0');
        line(sp, w / 2 - 0.45, 0.12, '#d8d4c8'); line(sp, -(w / 2 - 0.45), 0.12, '#d8d4c8');
      }
    }
    // raised footpaths with kerbs along main ground roads
    if (!elevated && MAJOR.has(r.t) && w >= 7) {
      for (const [a, b] of keepRanges(cum[cum.length - 1], cutsFor(r, cum), 7)) {
        const sp = subPoly(pts, cum, a, b);
        if (!touches(sp)) continue;
        const Ns = normals(sp);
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
    // dual carriageway: raised median (2 m+, kerbs painted black & yellow, grass and a row of trees) on the
    // right of the one-way road, where the opposite carriageway is (left-hand traffic)
    if (!elevated && r.med !== undefined) {
      const inner = -(w / 2 - 1.0), outer = -(w / 2 + r.med + 0.05), top = 0.24;
      const canon = pts[pts.length - 1].x - pts[0].x > 0 || (pts[pts.length - 1].x === pts[0].x && pts[pts.length - 1].z > pts[0].z);
      for (const [a, b] of keepRanges(cum[cum.length - 1], cutsFor(r, cum), w * 0.7 + 3)) {
        const sp = subPoly(pts, cum, a, b);
        if (!touches(sp)) continue;
        const Ns = normals(sp), spc = cumulative(sp);
        for (let i = 1; i < sp.length; i++) {
          const p = sp[i - 1], q = sp[i], np = Ns[i - 1], nq = Ns[i];
          const mb = ch.b((p.x + q.x) / 2, (p.z + q.z) / 2, 'plain');
          const I0 = [p.x + np[0] * inner, top, p.z + np[1] * inner], I1 = [q.x + nq[0] * inner, top, q.z + nq[1] * inner];
          const O0 = [p.x + np[0] * outer, top, p.z + np[1] * outer], O1 = [q.x + nq[0] * outer, top, q.z + nq[1] * outer];
          const Z = [[0, 0], [0, 0], [0, 0], [0, 0]];
          mb.quad(O0, O1, I1, I0, Z, '#5f7d3c');                       // grass top
          // kerb face toward this carriageway, painted in 1 m black / yellow blocks
          const L = spc[i] - spc[i - 1], nb = Math.max(1, Math.round(L));
          for (let k = 0; k < nb; k++) {
            const t0 = k / nb, t1 = (k + 1) / nb, A = [I0[0] + (I1[0] - I0[0]) * t0, 0, I0[2] + (I1[2] - I0[2]) * t0], B = [I0[0] + (I1[0] - I0[0]) * t1, 0, I0[2] + (I1[2] - I0[2]) * t1];
            const c = (Math.floor(spc[i - 1] + k) % 2) ? '#e0b520' : '#232323';
            mb.quad([B[0], 0, B[2]], [A[0], 0, A[2]], [A[0], top, A[2]], [B[0], top, B[2]], Z, c);
          }
        }
        if (!canon) continue; // the other carriageway plants the same trees
        const tl = spc[spc.length - 1], mid = (inner + outer) / 2;
        for (let s0 = 4 + hash2(pts[0].x, pts[0].z) * 6; s0 < tl - 3; s0 += rand(9, 14)) {
          let i = 1; while (i < sp.length - 1 && spc[i] < s0) i++;
          const p = sp[i - 1], q = sp[i], t = (s0 - spc[i - 1]) / ((spc[i] - spc[i - 1]) || 1), n = Ns[i];
          const x = p.x + (q.x - p.x) * t + n[0] * mid, z = p.z + (q.z - p.z) * t + n[1] * mid;
          if (deckAbove(x, z, 4) > 0.3) continue; // no trees growing into a flyover
          if (rng() < 0.8) tree(x, z, rand(0.75, 1.1), 'median');
          else { const pl = ch.b(x, z, 'plain'); for (let k = 0; k < 3; k++) pl.geom(UNIT_ICO, pick(['#3f6b2a', '#4d7c2f', '#5c8a34']), x + rand(-0.5, 0.5), top + 0.35, z + rand(-0.5, 0.5), 0, 0, 0, 0.55, 0.45, 0.55); }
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
      if (y < 4.5 || deckAbove(x, z, 1.5, y - 2) > 0.3) continue; // no pillar down through a lower deck
      const key = Math.round(x / 8) + ',' + Math.round(z / 8); if (pillarAt.has(key)) continue; pillarAt.set(key, 1);
      const top = y - depth, yaw = Math.atan2(c.x - a.x, c.z - a.z), R = construction ? 1.1 : 0.85;
      pl.geom(unitCyl(16), conc, x, top / 2, z, 0, 0, 0, R, top, R);
      pl.box(w * 0.75, 1.1, 1.8, conc, x, top - 0.55, z, 0, yaw, 0);
      addCircle(x, z, R + 0.1, top);
    }
  }

  // ---------- areas: water, grass, pitches ----------
  function* areasPass(areas) {
  for (const a of areas) {
    yield;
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
  }

  // where: 'road' (pavements), 'median' (dual carriageways), else parks / cantonment / open ground
  function tree(x, z, s = rand(0.8, 1.3), where = 'area') {
    if (deckAbove(x, z, 4) > 0.3 || nearFOB(x, z, 22)) return; // no trees growing into a flyover or an overbridge
    if (AIRFIELDS.some((a) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1 && pointIn(a.P, x, z))) return; // none on airfields (runways, taxiways, aprons)
    if (TREES) {
      const k = pick(TREE_MIX[where] || TREE_MIX.area), t = TREES[k];
      if (t) { if (ch.inside(x, z)) cur.trees.push([t, x, z, rng() * 6.283, t.base * s]); addCircle(x, z, 0.3); return; }
    }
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
  function* signalsPass() {
    for (const S of SIG) {
      if (!ch.inside(S.x, S.z)) continue;
      for (const a of S.arms) {
        // the signal stands at the kerb on the left of traffic coming in along this arm (Dhaka drives on the left), facing it
        const hx = -a.dx, hz = -a.dz, lx = hz, lz = -hx;
        const x = S.x + a.dx * S.back + lx * (a.w / 2 + 0.9), z = S.z + a.dz * S.back + lz * (a.w / 2 + 0.9);
        if (deckAbove(x, z, 1) > 0.3 && deckAbove(x, z, 1) < 7) continue;
        const nr = map.nearestRoad(x, z); if (nr && nr.d < -0.3) continue; // would stand in another road
        const yaw = Math.atan2(a.dx, a.dz), pl = ch.b(x, z, 'plain');
        pl.geom(unitCyl(8), '#3b3d40', x, 2.6, z, 0, 0, 0, 0.09, 5.2, 0.09);
        // mast arm over the outer lane with a second head
        const mx = x - lx * 2.6, mz = z - lz * 2.6;
        pl.box(0.08, 0.08, 2.7, '#3b3d40', (x + mx) / 2, 5.1, (z + mz) / 2, 0, Math.atan2(lx, lz), 0);
        for (const [hx0, hz0, hy] of [[x, z, 3.4], [mx, mz, 4.35]]) {
          const fx = hx0 + a.dx * 0.2, fz = hz0 + a.dz * 0.2;
          pl.box(0.36, 1.05, 0.26, '#1d1f21', hx0, hy, hz0, 0, yaw, 0);
          pl.box(0.5, 1.2, 0.03, '#111', hx0 - a.dx * 0.12, hy, hz0 - a.dz * 0.12, 0, yaw, 0); // back plate
          [['r', 0.32], ['y', 0], ['g', -0.32]].forEach(([c, dy]) => ch.b(x, z, `sig${S.g}${a.ph}${c}`).box(0.22, 0.22, 0.05, '#fff', fx, hy + dy, fz, 0, yaw, 0));
        }
        addCircle(x, z, 0.2);
      }
      yield;
    }
  }
  function* polesPass(roads) {
    let parked = 0;
  for (const r of roads) {
    yield;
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
        if (!ch.inside(x, z) && !ch.inside(x + 40, z) && !ch.inside(x - 40, z) && !ch.inside(x, z + 40) && !ch.inside(x, z - 40)) { prev = [x, z]; continue; }
        const nrr = map.nearestRoad(x, z); if (nrr && nrr.d < -0.2) { prev = null; continue; }
        if (deckAbove(x, z, 2.5) > 0.3 || nearFOB(x, z, 24)) { prev = null; continue; } // no poles (or their wires) through a flyover or an overbridge
        if (prev && deckAbove((prev[0] + x) / 2, (prev[1] + z) / 2, 1) > 0.3) prev = null;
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
        if (MAJOR.has(r.t) && rng() < 0.2) { const tx = p.x + n[0] * (off + side * 0.2) + (pts[i].x - pts[i - 1].x) * 0.3 / ((cum[i] - cum[i - 1]) || 1) * 10; const tz = p.z + n[1] * (off + side * 0.2); const nt = map.nearestRoad(tx, tz); if (!nt || nt.d > 0.5) tree(tx, tz, rand(0.7, 1), 'road'); }
      }
      // parked rickshaws / CNGs / cars on residential streets
      const busyR = busyAt(pts[0].x, pts[0].z);
      if (!MAJOR.has(r.t) && r.w >= 4) for (let s = rand(5, 40); s < total - 5 && parked < (busyR ? 45 : 25); s += busyR ? rand(14, 35) : rand(35, 90)) {
        let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
        const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), p = lerpPt(pts[i - 1], pts[i], t), n = N[i - 1];
        const type = rng() < 0.55 ? 'rickshaw' : rng() < 0.6 ? 'cng' : 'car';
        const m = parkedModel(type); if (!m || map.restricted(p.x, p.z)) continue;
        const o = -side * (r.w / 2 - m.wid / 2 - 0.15);
        const x = p.x + n[0] * o, z = p.z + n[1] * o, yaw = Math.atan2(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z) + (rng() < 0.5 ? Math.PI : 0);
        instanceModel(m, x, 0, z, yaw);
        if (ch.inside(x, z)) cur.circles.push({ x, z, r: m.wid / 2 + 0.2, top: 2, parked: true, len: m.len, yaw });
        if (++parked % 3 === 0) yield;
      }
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
    } else if (type === 'fuchka') {
      b.box(1.3, 0.7, 0.8, '#c0392b', 0, 0.75, 0); b.box(1.2, 0.5, 0.6, '#bcd8e0', 0, 1.35, 0);
      for (let j = 0; j < 6; j++) b.geom(UNIT_SPHERE, '#e6c27a', -0.4 + j * 0.16, 1.2, 0, 0, 0, 0, 0.07, 0.06, 0.07);
      b.geom(unitCyl(10), '#d0d0d0', 0.45, 1.18, -0.1, 0, 0, 0, 0.12, 0.18, 0.12);
      for (const sx of [-1, 1]) b.geom(unitCyl(12), '#222', sx * 0.7, 0.35, 0, 0, 0, Math.PI / 2, 0.35, 0.06, 0.35);
      b.box(0.04, 0.04, 1.2, '#444', 0, 0.55, -0.9);
    } else {
      b.box(1.3, 0.08, 1.8, '#5a3e24', 0, 0.72, 0);
      for (const sx of [-1, 1]) b.geom(unitCyl(12), '#222', sx * 0.68, 0.35, -0.4, 0, 0, Math.PI / 2, 0.35, 0.05, 0.35);
      b.geom(unitCyl(12), '#222', 0, 0.35, 1.2, 0, 0, Math.PI / 2, 0.33, 0.05, 0.33);
      const fruit = [['#f39c12', 0.12], ['#f4d03f', 0.1], ['#7cb342', 0.13], ['#c0392b', 0.09], ['#8e44ad', 0.08]];
      for (let j = 0; j < 4; j++) { const [c, r] = pick(fruit); for (let q = 0; q < 10; q++) b.geom(UNIT_ICO, c, -0.4 + (j % 2) * 0.8 + rand(-0.25, 0.25), 0.82 + rand(0, 0.18), -0.5 + Math.floor(j / 2) * 0.9 + rand(-0.3, 0.3), 0, 0, 0, r, r, r); }
      b.geom(unitCyl(8), '#555', 0.6, 1.4, -0.7, 0, 0, 0, 0.03, 1.4, 0.03);
      b.geom(unitCyl(12, 0), pick(['#c0392b', '#2471a3', '#f1c40f', '#1e8449']), 0.6, 2.2, -0.7, 0, 0, 0, 1.1, 0.4, 1.1);
    }
    const g = b.build(); P.push(g); return g;
  }
  const flagCol = ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#fb8c00', '#8e24aa', '#ffffff', '#00acc1'];
  function* lifePass(roads) {
    let vendors = 0;
  for (const r of roads) {
    yield;
    if (r.elev || r.t === 'footway' || r.t === 'construction' || r.t === 'service') continue;
    const pts = r.pts, cum = cumulative(pts), total = cum[cum.length - 1];
    const at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); const a = pts[i - 1], c = pts[i], L = Math.hypot(c.x - a.x, c.z - a.z) || 1; return { p: lerpPt(a, c, t), nx: (c.z - a.z) / L, nz: -(c.x - a.x) / L }; };
    if (MAJOR.has(r.t) && r.w >= 7) {
      const busy = busyAt(pts[0].x, pts[0].z), cap = busy ? 70 : 24;
      for (const [a, b] of keepRanges(total, cutsFor(r, cum), 8)) for (let s = a + rand(5, 30); s < b - 3 && vendors < cap; s += busy ? rand(14, 35) : rand(35, 80)) {
        const { p, nx, nz } = at(s), side = rng() < 0.5 ? 1 : -1, off = side * (r.w / 2 + 1.75);
        const x = p.x + nx * off, z = p.z + nz * off;
        if (!ch.inside(x, z) || map.restricted(x, z)) continue;
        const nr = map.nearestRoad(x, z); if (nr && nr.d < 0.5) continue;
        const type = pick(['tea', 'tea', 'fuchka', 'fruit']);
        instance(vendorGeo(type), x, 0.17, z, Math.atan2(-side * nx, -side * nz));
        addCircle(x, z, 1.0); vendors++;
      }
    } else if (r.w >= 3.5) {
      for (let s = rand(10, 60); s < total - 5; s += rand(50, 120)) {
        if (rng() > 0.45) continue;
        const { p, nx, nz } = at(s), e = r.w / 2 + 0.6;
        if (!ch.inside(p.x, p.z)) continue;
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
  }

  // ---------- railway ----------
  const sleepers = [];
  // Dhaka Metro Line 6: one viaduct along the merged centreline, two tracks 4 m apart
  const ML = map.metroLine, MLN = ML && ML.pts.length > 1 ? normals(ML.pts) : [];
  function* metroPass() {
    if (!MLN.length) return;
    for (let i = 1; i < ML.pts.length; i++) {
      const a = ML.pts[i - 1], c = ML.pts[i];
      if (!ch.inside((a.x + c.x) / 2, (a.z + c.z) / 2)) continue;
      deckSegment(a, c, MLN[i - 1], MLN[i], 10, false);
      const dx = c.x - a.x, dz = c.z - a.z, L = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), n = MLN[i - 1];
      const pl = ch.b((a.x + c.x) / 2, (a.z + c.z) / 2, 'plain');
      for (const t of [-2, 2]) {
        const mx = (a.x + c.x) / 2 + n[0] * t, mz = (a.z + c.z) / 2 + n[1] * t;
        pl.box(2.6, 0.16, L + 0.3, '#77746e', mx, ML.y + 0.08, mz, 0, yaw, 0); // track bed
        for (const g of [-0.72, 0.72]) pl.box(0.08, 0.14, L + 0.3, '#4a4744', mx + n[0] * g, ML.y + 0.23, mz + n[1] * g, 0, yaw, 0);
      }
      if (i % 8 === 0) yield;
    }
  }
  function* railsPass(rails) {
  for (const rl of rails) {
    yield;
    if (rl.main) continue; // the Line 6 tracks: drawn by metroPass
    const pts = rl.elev ? rl.pts.map((p) => ({ x: p.x, z: p.z, y: 11 })) : rl.pts, N = normals(pts), cum = cumulative(pts);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], c = pts[i], na = N[i - 1], nc = N[i];
      if (rl.elev) { deckSegment(a, c, na, nc, 8.5, false); continue; } // elevated metro viaduct
      const gb = ch.b((a.x + c.x) / 2, (a.z + c.z) / 2, 'gravel'), s = 1 / 3;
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
      for (let s2 = 0; s2 < L; s2 += 0.7) { const t = s2 / L, x = a.x + (c.x - a.x) * t, z = a.z + (c.z - a.z) * t; if (ch.inside(x, z)) sleepers.push([x, z, yaw]); }
    }
  }
  }
  // airport runways & taxiways
  function* aeroPass(list) {
    for (const ar of list) {
      yield;
      const pts = ar.pts.map((p) => ({ x: p.x, z: p.z, y: 0 })), N = normals(pts), cum = cumulative(pts), h = ar.w / 2;
      const run = ar.k === 'runway', tint = run ? '#55544f' : '#67655e';
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], c = pts[i], na = N[i - 1], nc = N[i], rb = ch.b((a.x + c.x) / 2, (a.z + c.z) / 2, 'road'), s = 1 / 6, y = run ? 0.06 : 0.055;
        const RA = [a.x - na[0] * h, y, a.z - na[1] * h], RC = [c.x - nc[0] * h, y, c.z - nc[1] * h], LA = [a.x + na[0] * h, y, a.z + na[1] * h], LC = [c.x + nc[0] * h, y, c.z + nc[1] * h];
        const col = new THREE.Color(tint);
        rb.quadC(RA, RC, LC, LA, [[RA[0] * s, RA[2] * s], [RC[0] * s, RC[2] * s], [LC[0] * s, LC[2] * s], [LA[0] * s, LA[2] * s]], col, col, col, col);
      }
      if (run) { dashes(pts, 0, 0.9, 30, 20, '#e8e8e0'); line(pts, h - 1.5, 0.9, '#e8e8e0'); line(pts, -(h - 1.5), 0.9, '#e8e8e0'); }
      else line(pts, 0, 0.3, '#e0b400');
    }
  }
  function sleeperMesh() {
    if (!sleepers.length) return null;
    const im = new THREE.InstancedMesh(SLEEPER_GEO, SLEEPER_MAT, sleepers.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    sleepers.forEach(([x, z, yaw], i) => { e.set(0, yaw, 0); q.setFromEuler(e); v.set(x, 0.09, z); im.setMatrixAt(i, m4.compose(v, q, one)); });
    im.receiveShadow = true; sleepers.length = 0;
    return im;
  }
  const SLEEPER_GEO = new THREE.BoxGeometry(2.5, 0.12, 0.24), SLEEPER_MAT = new THREE.MeshStandardMaterial({ color: '#77706a', roughness: 1 });
  // level crossing gates inside this tile
  function gates(group) {
    for (const c of map.crossings) {
      if (!ch.inside(c.x, c.z)) continue;
      const w = c.road.w, nx = -c.rdz, nz = c.rdx;
      c.booms = [];
      for (const s of [-1, 1]) {
        const bx = c.x + c.rdx * s * 4.5, bz = c.z + c.rdz * s * 4.5;
        const px = bx + nx * s * (w / 2 + 0.4), pz = bz + nz * s * (w / 2 + 0.4);
        ch.b(px, pz, 'plain').box(0.35, 1.2, 0.35, '#e0b000', px, 0.6, pz);
        const gb = new GeoBuilder(), len = w + 0.4;
        for (let k = 0; k < len; k += 1) gb.box(0.12, 0.12, Math.min(1, len - k), k % 2 ? '#f5f5f5' : '#d92020', 0, 0, k + Math.min(1, len - k) / 2);
        gb.box(0.25, 0.3, 0.5, '#333', 0, 0, -0.3);
        const boom = new THREE.Mesh(gb.build(), mats.plain);
        boom.position.set(px, 1.15, pz); boom.rotation.order = 'YXZ';
        boom.rotation.y = Math.atan2(-nx * s, -nz * s); boom.castShadow = true;
        group.add(boom); c.booms.push(boom);
      }
      const hx = c.x + c.rdx * 7 + nx * (w / 2 + 3), hz = c.z + c.rdz * 7 + nz * (w / 2 + 3);
      const pl = ch.b(c.x, c.z, 'plain');
      pl.box(2.2, 2.6, 2.2, '#e8e0c8', hx, 1.3, hz); pl.box(2.6, 0.15, 2.6, '#8b2d1f', hx, 2.65, hz);
    }
  }
  // trees scattered over the green parts of big areas (cantonment, airport edges, parks) inside this tile
  function* scatterPass() {
    const r = ch.r;
    for (const a of bigAreas) {
      if (!(a.k === 'military' || a.k === 'grass')) continue; // (not airfields: their grass is kept clear)
      if (a.x1 < r.x0 || a.x0 > r.x1 || a.z1 < r.z0 || a.z0 > r.z1) continue;
      const n = a.k === 'military' ? 60 : a.k === 'grass' ? 25 : 10;
      for (let k = 0; k < n; k++) {
        const x = rand(r.x0, r.x1), z = rand(r.z0, r.z1);
        if (!pointIn(a.P, x, z)) continue;
        const nr = map.nearestRoad(x, z); if (nr && nr.d < 3) continue;
        if (insideBuilding(x, z, 0)) continue;
        tree(x, z);
      }
      yield;
    }
  }

  // ---------- big areas built once: rivers, lakes, airport, cantonment ----------
  const bigAreas = map.areas.map((a) => {
    const ring = (flat) => { const P = []; for (let i = 0; i < flat.length; i += 2) P.push([flat[i], flat[i + 1]]); return P; };
    const P = ring(a.p), xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
    return { k: a.k, P, holes: (a.h || []).map(ring), x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  out.bigAreas = bigAreas;
  const AIRFIELDS = bigAreas.filter((a) => a.k === 'aerodrome');

  // ---------- materials ----------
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
    water: new THREE.MeshStandardMaterial({ color: '#3c5a55', roughness: 0.06, metalness: 0.25 }),
    veh: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide }),
  };
  const night = T.facadeNightTextures(renderer);
  tex.forEach((t, i) => (mats['f' + i] = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.92, emissive: '#ffffff', emissiveMap: night[i], emissiveIntensity: 0 })));
  mats.shop.emissive = new THREE.Color('#ffffff'); mats.shop.emissiveMap = mats.shop.map; mats.shop.emissiveIntensity = 0;
  mats.lamp = new THREE.MeshStandardMaterial({ color: '#dddddd', emissive: '#ffd9a0', emissiveIntensity: 0, roughness: 0.4 });
  {
    const gc = document.createElement('canvas'); gc.width = gc.height = 128;
    const x = gc.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,205,140,0.85)'); g.addColorStop(0.45, 'rgba(255,175,95,0.3)'); g.addColorStop(1, 'rgba(255,160,80,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
    mats.glow = new THREE.MeshBasicMaterial({ map: gt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  }
  out.mats = mats;
  out.setNight = (n) => {
    for (let i = 0; i < tex.length; i++) mats['f' + i].emissiveIntensity = n * 1.1;
    mats.shop.emissiveIntensity = n * 0.55;
    mats.sign.emissiveIntensity = 0.12 + n * 0.8;
    mats.lamp.emissiveIntensity = n * 3;
    mats.glow.visible = n > 0.05; mats.glow.opacity = n;
  };
  out.setNight(0);

  // ---------- traffic signals at the big junctions ----------
  // two phases per junction (the arms along one axis, then the crossing ones), two timing groups across the city
  const SIG_COL = { r: '#ff2a1a', y: '#ffb21a', g: '#2aff6a' }, SIG_OFF = '#2a2522', SIG_T = 30;
  for (const g of [0, 1]) for (const ph of [0, 1]) for (const c in SIG_COL) mats[`sig${g}${ph}${c}`] = new THREE.MeshBasicMaterial({ color: SIG_OFF, fog: true });
  const SIG = [];
  {
    const arms = new Map();
    for (const r of map.roads) {
      if (r.elev || !MAJOR.has(r.t) || r.w < 6) continue;
      r.nd.forEach((ni, k) => {
        const n = r.pts[k]; if (n.use < 2 || n.y > 0.3) return;
        if (!arms.has(ni)) arms.set(ni, []);
        for (const kk of [k - 1, k + 1]) {
          if (kk < 0 || kk >= r.pts.length) continue;
          const q = r.pts[kk], dx = q.x - n.x, dz = q.z - n.z, l = Math.hypot(dx, dz);
          if (l > 0.5) arms.get(ni).push({ dx: dx / l, dz: dz / l, w: r.w, r });
        }
      });
    }
    for (const [ni, L] of arms) {
      if (L.length < 3 || new Set(L.map((a) => a.r)).size < 2 || !L.some((a) => a.w >= 7)) continue;
      const n = map.nodes[ni];
      if (SIG.some((q) => Math.hypot(q.x - n.x, q.z - n.z) < 30)) continue; // dual carriageways meet at several nodes
      if (map.crossings.some((c) => Math.hypot(c.x - n.x, c.z - n.z) < 40)) continue;
      const ax = Math.atan2(L[0].dx, L[0].dz);
      const back = Math.max(...L.map((a) => a.w)) / 2 + 3;
      SIG.push({ x: n.x, z: n.z, g: hash2(n.x, n.z) < 0.5 ? 0 : 1, back, arms: L.map((a) => ({ ...a, ph: Math.abs(Math.sin(Math.atan2(a.dx, a.dz) - ax)) < 0.7 ? 0 : 1 })) });
    }
  }
  out.signals = SIG;

  // ---------- footbridges, where OSM has them: over a road the foot overbridge model, over water the arch bridge ----------
  const FOB = [], ARCH = [];
  for (const f of map.footBridges || []) {
    const P = f.pts; if (P.length < 2) continue;
    const a = P[0], b = P[P.length - 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 20 || L > 170) continue;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
    if (map.restricted(mx, mz) || deckAbove(mx, mz, 6) > 0.3) continue;
    // a ground road crossing under it, roughly at right angles?
    let road = null;
    for (const g of map.segsNear(mx, mz)) {
      if (g.r.elev || !/^(motorway|trunk|primary|secondary|tertiary)/.test(g.r.t)) continue;
      const gx = g.bx - g.ax, gz = g.bz - g.az, gl = Math.hypot(gx, gz) || 1;
      if (Math.abs((gx * ux + gz * uz) / gl) > 0.5) continue;
      const t = Math.max(0, Math.min(1, ((mx - g.ax) * gx + (mz - g.az) * gz) / (gl * gl)));
      if (Math.hypot(mx - g.ax - gx * t, mz - g.az - gz * t) < L / 2) { road = { dx: gx / gl, dz: gz / gl }; break; }
    }
    if (road) { if (!FOB.some((q) => Math.hypot(q.x - mx, q.z - mz) < 30)) FOB.push({ x: mx, z: mz, dx: road.dx, dz: road.dz, kx: Math.max(0.8, Math.min(2.4, L / 20)), n: f.n }); }
    else if (L > 60 && bigAreas.some((w) => w.k === 'water' && mx > w.x0 && mx < w.x1 && mz > w.z0 && mz < w.z1 && pointIn(w.P, mx, mz))) ARCH.push({ x: mx, z: mz, ux, uz, L, n: f.n });
  }
  out.footBridges = FOB; out.archBridges = ARCH;
  const nearFOB = (x, z, r) => FOB.some((q) => Math.abs(q.x - x) < r && Math.abs(q.z - z) < r);
  // phase light: 'g' 0-12 s, 'y' 12-15 s, 'r' 15-30 s for phase 0; phase 1 the other half
  const sigState = (t, g, ph) => { const u = (((t + g * 15 - ph * 15) % SIG_T) + SIG_T) % SIG_T; return u < 12 ? 'g' : u < 15 ? 'y' : 'r'; };
  out.signalAt = (sig, ph) => sigState(sigClock, sig.g, ph);
  let sigClock = 0;
  const cast = { plain: 1, concrete: 1, f0: 1, f1: 1, f2: 1, f3: 1, f4: 1, veh: 1, lamp: 1 };
  const wireMat = new THREE.LineBasicMaterial({ color: '#161616' });

  // ---------- ground + big areas ----------
  {
    const t = T.groundTexture(renderer), W = 2 * map.half[0] + 3000, H = 2 * map.half[1] + 3000; t.repeat.set(W / 8, H / 8);
    const g = new THREE.PlaneGeometry(W, H); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); m.receiveShadow = true; scene.add(m);
    const AREA = { water: ['water', 0.035, '#ffffff'], grass: ['grass', 0.02, '#ffffff'], pitch: ['grass', 0.025, '#d8e0b8'],
      military: ['grass', 0.012, '#9aa58a'], aerodrome: ['grass', 0.01, '#c4c8a8'], apron: ['road', 0.03, '#8d8a83'] };
    const bs = {};
    for (const a of bigAreas) {
      const [kind, y, col] = AREA[a.k] || AREA.grass;
      let tris = [];
      try { tris = THREE.ShapeUtils.triangulateShape(a.P.map(([x, z]) => new THREE.Vector2(x, z)), a.holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)))); } catch { continue; }
      const all = a.P.concat(...a.holes), b = (bs[kind + y] ||= { kind, b: new GeoBuilder() }).b, s = kind === 'road' ? 1 / 6 : 0.25;
      for (const [i, j, k] of tris) b.tri([all[i][0], y, all[i][1]], [all[j][0], y, all[j][1]], [all[k][0], y, all[k][1]], col, s);
    }
    for (const { kind, b } of Object.values(bs)) if (!b.empty) { const m2 = new THREE.Mesh(b.build(), mats[kind]); m2.receiveShadow = true; scene.add(m2); }
  }

  // ---------- one tile, built a little at a time ----------
  function* buildTile(i, j, data) {
    const rect = { x0: i * TS, x1: (i + 1) * TS, z0: j * TS, z1: (j + 1) * TS };
    seed(i * 7919 + j * 104729 + 17);
    ch = new Chunks(rect); wire = []; pillarAt = new Map();
    cur = { i, j, polys: [], circles: [], polyGrid: new Map(), group: new THREE.Group(), inst: new Map(), trees: [] };
    const content = map.tileContent(i, j);
    const roads = [...content.roads];
    cur.step = 'prep';
    const bld = prepBuildings(data.b || []);
    attachSigns(bld);
    let n = 0;
    cur.step = 'buildings';
    for (const b of bld) { building(b); n += 1 + (b.area > 400 ? 3 : 0); if (n >= 6) { n = 0; yield; } }
    cur.step = 'areas'; yield* areasPass(data.a || []);
    cur.step = 'roads'; yield* roadsPass(roads);
    cur.step = 'poles'; yield* polesPass(roads);
    cur.step = 'signals'; yield* signalsPass();
    cur.step = 'life'; yield* lifePass(roads);
    cur.step = 'rails'; yield* railsPass([...content.rails]);
    cur.step = 'metro'; yield* metroPass();
    cur.step = 'aero'; yield* aeroPass([...content.aero]);
    cur.step = 'trees'; yield* scatterPass();
    cur.step = 'meshes';
    gates(cur.group);
    for (const b of ch.m.values()) { // turn each builder into a mesh, one per step
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), mats[b.kind]);
      mesh.castShadow = !!cast[b.kind]; mesh.receiveShadow = true; cur.group.add(mesh);
      yield;
    }
    for (const [{ geo, mat }, list] of cur.inst) {
      const im = new THREE.InstancedMesh(geo, mat || mats.veh, list.length);
      list.forEach((m, k) => im.setMatrixAt(k, m)); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.userData.shared = true;
      cur.group.add(im);
    }
    if (wire.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); cur.group.add(new THREE.LineSegments(g, wireMat)); }
    const sl = sleeperMesh(); if (sl) cur.group.add(sl);
    return cur;
  }

  // ---------- trees: one instanced set per model part, refilled around the player every 20 m ----------
  // full models close by, then the light '_lo' and '_far' versions, none past the fog
  const TREE_NEAR = 110, TREE_MID = 200, TREE_FAR = 380, treeStatic = [], treeSets = new Map();
  let treeAt = null;
  const _tm = new THREE.Matrix4();
  function packTrees(px, pz) {
    treeAt = [px, pz];
    const lists = new Map();
    const add = (r) => {
      const d = Math.hypot(r[1] - px, r[2] - pz); if (d > TREE_FAR) return;
      const t = r[0], m = d < TREE_NEAR ? t : d < TREE_MID ? t.lo || t : t.far || t.lo || t;
      if (!lists.has(m)) lists.set(m, []); lists.get(m).push(r);
    };
    for (const t of out.tiles.values()) for (const r of t.trees || []) add(r);
    for (const r of treeStatic) add(r);
    for (const im of treeSets.values()) im.count = 0;
    for (const [m, L] of lists) for (const p of partsOf(m)) {
      let im = treeSets.get(p);
      if (!im || im.instanceMatrix.count < L.length) {
        if (im) { scene.remove(im); im.dispose(); }
        im = new THREE.InstancedMesh(p.geo, p.mat, Math.ceil(L.length * 1.5) + 16);
        im.castShadow = true; im.receiveShadow = true; scene.add(im); treeSets.set(p, im);
      }
      L.forEach((r, k) => im.setMatrixAt(k, _tm.compose(_p4.set(r[1], 0, r[2]), _q4.setFromAxisAngle(_y4, r[3]), _s4.set(r[4], r[4], r[4])).multiply(p.m)));
      im.count = L.length; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
    }
  }
  // trees placed outside the tiles (parks): [model, x, z, yaw, scale]
  out.addTrees = (list) => { treeStatic.push(...list); treeAt = null; };
  out.treeModels = TREES;

  // ---------- streaming: keep tiles around the player built ----------
  const LOAD_R = 650, DROP_R = 950;
  let job = null; // { key, gen } or { key, fetching }
  const tileKey = (i, j) => i + ',' + j;
  function wanted(px, pz) {
    const list = [], R = Math.ceil(LOAD_R / TS), ci = Math.floor(px / TS), cj = Math.floor(pz / TS);
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const d = Math.hypot((i + 0.5) * TS - px, (j + 0.5) * TS - pz);
      if (d < LOAD_R + TS * 0.7 && !out.tiles.has(tileKey(i, j))) list.push([d, i, j]);
    }
    return list.sort((a, b) => a[0] - b[0]);
  }
  function finish(t) {
    scene.add(t.group); treeAt = null;
    out.tiles.set(tileKey(t.i, t.j), t);
  }
  function drop(px, pz) {
    for (const [k, t] of out.tiles) {
      const d = Math.hypot((t.i + 0.5) * TS - px, (t.j + 0.5) * TS - pz);
      if (d < DROP_R) continue;
      scene.remove(t.group);
      t.group.traverse((o) => { if (o.geometry && o.geometry !== SLEEPER_GEO && !o.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
      for (const c of map.crossings) if (c.booms.length && c.booms[0].parent === t.group) c.booms = [];
      out.tiles.delete(k); treeAt = null;
    }
  }
  // call every frame; spends at most `budget` ms building
  out.stream = (px, pz, budget = 5) => {
    drop(px, pz);
    if (!treeAt || Math.hypot(px - treeAt[0], pz - treeAt[1]) > 20) packTrees(px, pz);
    const t0 = performance.now();
    while (performance.now() - t0 < budget) {
      if (!job) {
        const w = wanted(px, pz)[0]; if (!w) return;
        const [, i, j] = w, key = tileKey(i, j);
        job = { key, i, j, fetching: true };
        map.loadTile(i, j).then((data) => { if (job && job.key === key) { job.fetching = false; job.gen = buildTile(i, j, data); } });
        return;
      }
      if (job.fetching) return;
      const s0 = performance.now();
      const r = job.gen.next();
      const took = performance.now() - s0; if (took > (out.slowest?.ms || 0)) out.slowest = { ms: took, at: cur && cur.step };
      if (r.done) { finish(r.value); job = null; }
    }
  };
  // build everything near (px,pz) right now (loading screen)
  out.preload = async (px, pz, radius = 450, onTile) => {
    const list = wanted(px, pz).filter((w) => w[0] < radius);
    for (const [, i, j] of list) {
      const data = await map.loadTile(i, j);
      const g = buildTile(i, j, data); let r;
      do { r = g.next(); } while (!r.done);
      finish(r.value);
      if (onTile) await onTile(out.tiles.size, list.length);
    }
  };

  // ---------- queries (look at the tiles around the point) ----------
  function* near(x, z) {
    const ci = Math.floor(x / TS), cj = Math.floor(z / TS);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const t = out.tiles.get(tileKey(ci + di, cj + dj)); if (t) yield t; }
    if (cur && cur.polyGrid && !out.tiles.has(tileKey(cur.i, cur.j))) yield cur; // tile being built
    if (stat.polys.length || stat.circles.length) yield stat;
  }
  // hand-made landmark colliders: polygon [[x,z],...] with a height, or a round column
  out.addCollider = (P, H) => {
    const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
    const poly = { P, H, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    stat.polys.push(poly);
    for (let i = Math.floor(poly.x0 / PC); i <= Math.floor(poly.x1 / PC); i++) for (let j = Math.floor(poly.z0 / PC); j <= Math.floor(poly.z1 / PC); j++) {
      const k = i * 100000 + j; if (!stat.polyGrid.has(k)) stat.polyGrid.set(k, []); stat.polyGrid.get(k).push(poly);
    }
  };
  out.addColumn = (x, z, r, top = 99) => {
    const c = { x, z, r, top }, k = Math.floor(x / PC) * 100000 + Math.floor(z / PC);
    stat.circles.push(c); if (!stat.circleGrid.has(k)) stat.circleGrid.set(k, []); stat.circleGrid.get(k).push(c);
  };
  const polysAt = function* (x, z) {
    const k = Math.floor(x / PC) * 100000 + Math.floor(z / PC);
    for (const t of near(x, z)) for (const p of t.polyGrid.get(k) || []) yield p;
  };
  out.collide = (p, rad) => {
    const ci = Math.floor(p.x / PC), cj = Math.floor(p.z / PC);
    for (const t of near(p.x, p.z)) {
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        for (const poly of t.polyGrid.get((ci + di) * 100000 + cj + dj) || []) {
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
      const cl = t.circleGrid ? [-1, 0, 1].flatMap((di) => [-1, 0, 1].flatMap((dj) => t.circleGrid.get((ci + di) * 100000 + cj + dj) || [])) : t.circles;
      for (const c of cl) {
        if (p.y > c.top) continue;
        const dx = p.x - c.x, dz = p.z - c.z; if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
        if (c.parked) {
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
    }
  };
  function insideBuilding(x, z, y) {
    for (const poly of polysAt(x, z)) if (y < poly.H + 0.9 && x > poly.x0 && x < poly.x1 && z > poly.z0 && z < poly.z1 && pointIn(poly.P, x, z)) return true;
    return false;
  }
  out.insideBuilding = insideBuilding;
  out.polysNear = (x, z, r) => {
    const res = [], seen = new Set();
    for (const t of out.tiles.values()) {
      if (Math.abs((t.i + 0.5) * TS - x) > r + TS || Math.abs((t.j + 0.5) * TS - z) > r + TS) continue;
      for (const p of t.polys) if (!seen.has(p) && p.x1 > x - r && p.x0 < x + r && p.z1 > z - r && p.z0 < z + r) { seen.add(p); res.push(p); }
    }
    for (const p of stat.polys) if (p.x1 > x - r && p.x0 < x + r && p.z1 > z - r && p.z0 < z + r) res.push(p);
    return res;
  };
  out.groundAt = (x, z, y) => {
    const deck = map.deckAt(x, z, y);
    if (deck) return { y: deck.h + 0.02, deck };
    const nr = map.nearestRoad(x, z);
    if (nr && MAJOR.has(nr.seg.r.t) && nr.d > 0.05 && nr.d < 2.4 && nr.seg.r.w >= 7) return { y: 0.17 };
    return { y: 0 };
  };
  out.update = (dt, train) => {
    sigClock += dt;
    for (const g of [0, 1]) for (const ph of [0, 1]) { const on = sigState(sigClock, g, ph); for (const c in SIG_COL) mats[`sig${g}${ph}${c}`].color.set(c === on ? SIG_COL[c] : SIG_OFF); }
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
