// Map model for the whole world: road graph (traffic), walk graph (people), flyover/expressway heights,
// spatial lookups, the railway line, and per-tile indexes used by the streaming city builder.
export const DRIVE = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary',
  'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'service']);
export const MAJOR = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
const ELEV = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'construction']);
export const SLOPE = 0.065;

export async function loadMap(base) {
  const [meta, roads] = await Promise.all([fetch(base + 'meta.json').then((r) => r.json()), fetch(base + 'roads.json').then((r) => r.json())]);
  return new CityMap({ ...meta, ...roads }, base);
}

// tiny binary heap keyed by f(x)
class Heap {
  constructor(f) { this.a = []; this.f = f; }
  push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (this.f(a[p]) <= this.f(a[i])) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && this.f(a[l]) < this.f(a[m])) m = l; if (r < a.length && this.f(a[r]) < this.f(a[m])) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
  get size() { return this.a.length; }
}

export class CityMap {
  constructor(d, base = '') {
    this.base = base; this.origin = d.origin; this.half = d.half; this.TILE = d.tile || 400; this.pois = d.pois || []; this.areas = d.areas || [];
    this.tileList = d.tiles || [];
    this.nodes = d.nodes.map(([x, z]) => ({ x, z, y: 0, use: 0 }));
    // footbridges are kept apart (drawn as the overbridge / arch bridge models), not as roads
    this.footBridges = d.roads.filter((r) => r.b && (r.t === 'footway' || r.t === 'pedestrian') && !/jet bridge/i.test(r.n || '')).map((r) => ({ n: r.n, nd: r.nd }));
    this.roads = d.roads.filter((r) => !(r.b && (r.t === 'footway' || r.t === 'pedestrian')));
    // Dhaka's back lanes are narrower than the generic OSM defaults
    const NARROW = { residential: [5.5, 4.6], living_street: [4.2, 3.6], service: [4, 3.4], unclassified: [6, 5.2] };
    for (const r of this.roads) { const n = NARROW[r.t]; if (n && r.w === n[0]) r.w = n[1]; }
    for (const r of this.roads) { r.elev = !!r.b && ELEV.has(r.t); for (const i of r.nd) this.nodes[i].use++; }
    this.computeHeights();
    for (const r of this.roads) r.pts = r.nd.map((i) => this.nodes[i]);
    for (const f of this.footBridges) f.pts = f.nd.map((i) => this.nodes[i]);
    this.snapFlyovers();
    this.rails = (d.rails || []).map((r) => ({ k: r.k || 'rail', svc: r.svc, elev: !!r.b && r.k !== 'rail', n: r.n, pts: r.nd.map((i) => this.nodes[i]) }));
    this.aero = (d.aero || []).map((a) => ({ ...a, pts: a.nd.map((i) => this.nodes[i]) }));
    this.drive = this.graph((r) => DRIVE.has(r.t));
    this.walk = this.graph((r) => !r.elev && r.t !== 'construction' && !r.t.startsWith('motorway'));
    this.buildIndex();
    this.markMedians();
    this.buildRailLine();
    this.buildMetroLine();
    this.findBases();
    this.buildTileIndex();
  }

  // OSM often draws a flyover a few metres beside the road it actually stands over. Move elevated sections
  // onto the road below (between the two carriageways of a divided road), fading in with height so the
  // ramps still meet the ground where they should.
  snapFlyovers() {
    const C = 40, grid = new Map();
    for (const r of this.roads) {
      if (r.elev || !MAJOR.has(r.t)) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i], seg = { a, b, r };
        for (let x = Math.floor(Math.min(a.x, b.x) / C); x <= Math.floor(Math.max(a.x, b.x) / C); x++)
          for (let z = Math.floor(Math.min(a.z, b.z) / C); z <= Math.floor(Math.max(a.z, b.z) / C); z++) { const k = x * 100000 + z; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(seg); }
      }
    }
    const shift = new Map(); // node -> [sx, sz, n]
    for (const r of this.roads) {
      if (!r.elev) continue;
      const P = r.pts, raw = [];
      for (let k = 0; k < P.length; k++) {
        const p = P[k], A = P[Math.max(0, k - 1)], B = P[Math.min(P.length - 1, k + 1)];
        const L = Math.hypot(B.x - A.x, B.z - A.z); if (L < 0.5 || p.y < 0.3) { raw.push(null); continue; }
        const dx = (B.x - A.x) / L, dz = (B.z - A.z) / L, nx = -dz, nz = dx;
        let left = null, right = null;
        const ci = Math.floor(p.x / C), cj = Math.floor(p.z / C);
        const cand = new Set(); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of grid.get((ci + i) * 100000 + cj + j) || []) cand.add(s);
        for (const s of cand) {
          const sx = s.b.x - s.a.x, sz = s.b.z - s.a.z, sl = Math.hypot(sx, sz) || 1;
          if (Math.abs((sx * dx + sz * dz) / sl) < 0.8) continue;          // must run alongside
          const t = ((p.x - s.a.x) * sx + (p.z - s.a.z) * sz) / (sl * sl); if (t < -0.1 || t > 1.1) continue;
          const qx = s.a.x + sx * t, qz = s.a.z + sz * t, off = (qx - p.x) * nx + (qz - p.z) * nz;
          if (Math.abs(off) > 30) continue;
          if (off >= 0 && (right === null || off < right)) right = off;
          if (off < 0 && (left === null || off > left)) left = off;
        }
        let o = null;
        if (left !== null && right !== null && right - left < 40) o = (left + right) / 2;
        else if (left !== null || right !== null) o = Math.abs(left ?? 1e9) < Math.abs(right ?? 1e9) ? left : right;
        raw.push(o === null ? null : [nx * o, nz * o]);
      }
      // smooth along the road so the deck stays straight
      for (let k = 0; k < P.length; k++) {
        let sx = 0, sz = 0, n = 0;
        for (let q = Math.max(0, k - 4); q <= Math.min(P.length - 1, k + 4); q++) if (raw[q]) { sx += raw[q][0]; sz += raw[q][1]; n++; }
        if (!n) continue;
        const f = Math.min(1, Math.max(0, (P[k].y - 0.3) / 5)), e = shift.get(P[k]) || [0, 0, 0];
        e[0] += (sx / n) * f; e[1] += (sz / n) * f; e[2]++; shift.set(P[k], e);
      }
    }
    for (const [p, [sx, sz, n]] of shift) { p.x += sx / n; p.z += sz / n; }
    this.flyShift = shift.size;
  }
  computeHeights() {
    const H = (r) => (r.t === 'construction' || r.t.startsWith('motorway') ? 15 : r.l >= 2 ? 13 : 7.5);
    const hmax = new Map(), ground = new Set(), adj = new Map();
    for (const r of this.roads) {
      if (!r.elev) { for (const i of r.nd) ground.add(i); continue; }
      for (let k = 0; k < r.nd.length; k++) {
        const i = r.nd[k];
        hmax.set(i, Math.max(hmax.get(i) ?? 0, H(r)));
        if (k > 0) {
          const j = r.nd[k - 1], a = this.nodes[i], b = this.nodes[j], l = Math.hypot(a.x - b.x, a.z - b.z);
          if (!adj.has(i)) adj.set(i, []); if (!adj.has(j)) adj.set(j, []);
          adj.get(i).push([j, l]); adj.get(j).push([i, l]);
        }
      }
    }
    const h = new Map();
    for (const [i, m] of hmax) h.set(i, ground.has(i) ? 0 : m);
    // h(v) = min(h0(v), h(u) + slope * dist): ramps rise at SLOPE up to the deck height
    const heap = new Heap((i) => h.get(i)), done = new Set();
    for (const i of h.keys()) heap.push(i);
    while (heap.size) {
      const u = heap.pop(); if (done.has(u)) continue; done.add(u);
      for (const [v, l] of adj.get(u) || []) {
        const nh = h.get(u) + SLOPE * l;
        if (nh < h.get(v)) { h.set(v, nh); heap.push(v); }
      }
    }
    for (const [i, v] of h) this.nodes[i].y = v;
  }

  graph(filter) {
    const cnt = new Map();
    const rs = this.roads.filter(filter);
    for (const r of rs) r.nd.forEach((i, k) => cnt.set(i, (cnt.get(i) || 0) + (k === 0 || k === r.nd.length - 1 ? 2 : 1)));
    const edges = [], out = new Map();
    const addOut = (n, o) => { if (!out.has(n)) out.set(n, []); out.get(n).push(o); };
    for (const r of rs) {
      let st = 0;
      for (let k = 1; k < r.nd.length; k++) {
        if (k < r.nd.length - 1 && cnt.get(r.nd[k]) < 2) continue;
        const ids = r.nd.slice(st, k + 1), pts = ids.map((i) => this.nodes[i]), cum = [0];
        for (let q = 1; q < pts.length; q++) cum.push(cum[q - 1] + Math.hypot(pts[q].x - pts[q - 1].x, pts[q].z - pts[q - 1].z));
        const e = { id: edges.length, a: ids[0], b: ids[ids.length - 1], pts, cum, len: cum[cum.length - 1], r, w: r.w, oneway: !!r.o };
        if (e.len > 0.5) { edges.push(e); addOut(e.a, { e, dir: 1 }); if (!e.oneway) addOut(e.b, { e, dir: -1 }); }
        st = k;
      }
    }
    // spatial grid of edges (100 m) for spawning near the player
    const grid = new Map();
    for (const e of edges) {
      const m = e.pts[e.pts.length >> 1], k = Math.floor(m.x / 100) * 100000 + Math.floor(m.z / 100);
      if (!grid.has(k)) grid.set(k, []); grid.get(k).push(e);
    }
    return { edges, out, grid };
  }

  // lat/lon -> local metres (same projection as tools/build_world.py)
  toXZ(lat, lon) {
    const [lat0, lon0] = this.origin, KX = 111320 * Math.cos((lat0 * Math.PI) / 180);
    return { x: (lon - lon0) * KX, z: -(lat - lat0) * 110540 };
  }
  sample(e, s, dir, o) {
    let u = dir > 0 ? s : e.len - s;
    u = Math.max(0, Math.min(e.len, u));
    const c = e.cum;
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= u) lo = m; else hi = m; }
    const a = e.pts[lo], b = e.pts[hi], L = c[hi] - c[lo] || 1, t = (u - c[lo]) / L;
    o.x = a.x + (b.x - a.x) * t; o.y = a.y + (b.y - a.y) * t; o.z = a.z + (b.z - a.z) * t;
    o.dx = ((b.x - a.x) / L) * dir; o.dz = ((b.z - a.z) / L) * dir; o.dy = ((b.y - a.y) / L) * dir;
    return o;
  }

  buildIndex() {
    const C = 40; this.C = C; this.segGrid = new Map();
    const put = (seg) => {
      const x0 = Math.floor((Math.min(seg.ax, seg.bx) - seg.w) / C), x1 = Math.floor((Math.max(seg.ax, seg.bx) + seg.w) / C);
      const z0 = Math.floor((Math.min(seg.az, seg.bz) - seg.w) / C), z1 = Math.floor((Math.max(seg.az, seg.bz) + seg.w) / C);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const k = i * 100000 + j; if (!this.segGrid.has(k)) this.segGrid.set(k, []); this.segGrid.get(k).push(seg);
      }
    };
    for (const r of this.roads) for (let k = 1; k < r.pts.length; k++) {
      const a = r.pts[k - 1], b = r.pts[k];
      put({ ax: a.x, az: a.z, ay: a.y, bx: b.x, bz: b.z, by: b.y, w: r.w, r });
    }
  }
  segsNear(x, z) { return this.segGrid.get(Math.floor(x / this.C) * 100000 + Math.floor(z / this.C)) || []; }
  static proj(s, x, z) {
    const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2));
    return [Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t)), t];
  }
  // dual carriageways: a one-way main road with the opposite carriageway right beside it (on its right,
  // since Bangladesh drives on the left) gets a raised, tree-planted median. r.med = half the gap between them.
  markMedians() {
    for (const r of this.roads) {
      if (!r.o || r.elev || !MAJOR.has(r.t) || r.pts.length < 2) continue;
      const gaps = []; let tried = 0;
      const stepI = Math.max(1, Math.floor((r.pts.length - 1) / 6));
      for (let i = 1; i < r.pts.length; i += stepI) {
        const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 3) continue;
        tried++;
        const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L, rx = -dz, rz = dx, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        let best = null;
        for (const s of new Set([...this.segsNear(mx + rx * (r.w / 2 + 2), mz + rz * (r.w / 2 + 2)), ...this.segsNear(mx + rx * (r.w / 2 + 9), mz + rz * (r.w / 2 + 9))])) {
          if (s.r === r || !s.r.o || s.r.elev) continue;
          const sl = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
          if (((s.bx - s.ax) * dx + (s.bz - s.az) * dz) / sl > -0.9) continue; // must run the other way
          const [d] = CityMap.proj(s, mx, mz), side = (((s.ax + s.bx) / 2 - mx) * rx + ((s.az + s.bz) / 2 - mz) * rz);
          if (side <= 0) continue;
          const gap = d - r.w / 2 - s.w / 2;
          if (gap < 12 && (best === null || gap < best)) best = gap;
        }
        if (best !== null) gaps.push(best);
      }
      if (tried && gaps.length >= tried * 0.5) { gaps.sort((p, q) => p - q); r.med = Math.max(0, gaps[gaps.length >> 1] / 2); }
    }
  }
  // the spot beside the nearest road to (x, z): q = point on the road centre line, d = along the road,
  // n = outward (toward x, z), w = road width. Used to put shops / props facing the street.
  frontOf(x, z) {
    const nr = this.nearestRoad(x, z); if (!nr) return null;
    const g = nr.seg, L = Math.hypot(g.bx - g.ax, g.bz - g.az) || 1, dx = (g.bx - g.ax) / L, dz = (g.bz - g.az) / L;
    const t = Math.max(0, Math.min(1, ((x - g.ax) * dx + (z - g.az) * dz) / L)), qx = g.ax + dx * L * t, qz = g.az + dz * L * t;
    let nx = -dz, nz = dx; if ((x - qx) * nx + (z - qz) * nz < 0) { nx = -nx; nz = -nz; }
    return { qx, qz, dx, dz, nx, nz, w: g.w };
  }
  nearestRoad(x, z, groundOnly = true) {
    let best = null, bd = 1e9;
    for (const s of this.segsNear(x, z)) {
      if (groundOnly && s.r.elev) continue;
      if (s.r.t === 'footway' || s.r.t === 'construction') continue;
      const [d] = CityMap.proj(s, x, z), dd = d - s.w / 2;
      if (dd < bd) { bd = dd; best = s; }
    }
    return best ? { d: bd, seg: best } : null;
  }
  deckAt(x, z, y) {
    let best = null;
    for (const s of this.segsNear(x, z)) {
      if (!s.r.elev) continue;
      const [d, t] = CityMap.proj(s, x, z);
      if (d > s.w / 2 + 0.2) continue;
      const h = s.ay + (s.by - s.ay) * t;
      if (Math.abs(h - y) < 1.3 && (best === null || Math.abs(h - y) < Math.abs(best.h - y))) best = { h, d, s };
    }
    return best;
  }
  edgesNear(x, z, r, g = this.drive) {
    const out = [], R = Math.ceil(r / 100), ci = Math.floor(x / 100), cj = Math.floor(z / 100);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const l = g.grid.get((ci + i) * 100000 + cj + j); if (l) out.push(...l); }
    return out;
  }

  // the three bases: Dhaka Cantonment (army), BNS Haji Mohsin on the Buriganga (navy), Tejgaon (air force).
  // Closed to the public: no pedestrians, street stalls, parked or spawning traffic inside.
  findBases() {
    const poly = (a) => { const f = a.p, P = typeof f[0] === 'number' ? Array.from({ length: f.length / 2 }, (_, i) => [f[2 * i], f[2 * i + 1]]) : f; const xs = P.map((q) => q[0]), zs = P.map((q) => q[1]); return { P, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; };
    const at = (lat, lon) => [(lon - 90.41) * 101863, -(lat - 23.789) * 110540];
    const pick = (k, lat, lon) => { const [x, z] = at(lat, lon); return this.areas.filter((a) => a.k === k).map(poly).find((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inPoly(b.P, x, z)); };
    this.bases = [
      ['army', 'Dhaka Cantonment', pick('military', 23.81, 90.401)],
      ['navy', 'BNS Haji Mohsin (Bangladesh Navy)', pick('military', 23.6882, 90.4296)],
      ['air', 'BAF Base Bashar, Tejgaon', pick('aerodrome', 23.7789, 90.3841)],
    ].filter((b) => b[2]).map(([kind, name, b]) => ({ kind, name, ...b }));
  }
  restricted(x, z) { return (this.bases || []).some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inPoly(b.P, x, z)); }
  // Dhaka Metro Line 6: OSM maps its two tracks separately, a few metres apart and noisy. Merge them into one
  // smooth centreline (one viaduct, trains keep left 2 m either side), resampled every 20 m.
  buildMetroLine() {
    const ways = this.rails.filter((r) => r.k === 'subway' && r.elev && !r.svc);
    const ends = new Map(), used = new Set(), chains = [];
    ways.forEach((w, i) => { for (const p of [w.pts[0], w.pts[w.pts.length - 1]]) { if (!ends.has(p)) ends.set(p, []); ends.get(p).push(i); } });
    for (let i = 0; i < ways.length; i++) {
      if (used.has(i)) continue;
      used.add(i); let c = ways[i].pts.slice(); const members = [ways[i]];
      for (let grow = true; grow;) {
        grow = false;
        for (const end of [c[c.length - 1], c[0]]) {
          const j = (ends.get(end) || []).find((k) => !used.has(k)); if (j === undefined) continue;
          used.add(j); members.push(ways[j]); const w = ways[j].pts;
          if (end === c[c.length - 1]) c = c.concat(w[0] === end ? w.slice(1) : w.slice(0, -1).reverse());
          else c = (w[w.length - 1] === end ? w.slice(0, -1) : w.slice(1).reverse()).concat(c);
          grow = true; break;
        }
      }
      chains.push({ c, members });
    }
    const plen = (c) => c.reduce((s, p, i) => (i ? s + Math.hypot(p.x - c[i - 1].x, p.z - c[i - 1].z) : 0), 0);
    chains.sort((a, b) => plen(b.c) - plen(a.c));
    this.metroLine = { pts: [], cum: [0], len: 0, y: 11 };
    if (chains.length < 1 || plen(chains[0].c) < 1000) return;
    const A = chains[0].c, B = chains[1] && plen(chains[1].c) > 1000 ? chains[1].c : null;
    for (const ch of chains.slice(0, B ? 2 : 1)) for (const r of ch.members) r.main = true; // drawn as the one viaduct instead
    const near = (p, C) => { let best = null, bd = 12; for (let i = 1; i < C.length; i++) { const a = C[i - 1], b = C[i], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2)), x = a.x + dx * t, z = a.z + dz * t, d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = { x, z }; } } return best; };
    // resample A every 20 m, pull each point halfway to B, then smooth
    const cumA = [0]; for (let i = 1; i < A.length; i++) cumA.push(cumA[i - 1] + Math.hypot(A[i].x - A[i - 1].x, A[i].z - A[i - 1].z));
    const total = cumA[cumA.length - 1], n = Math.max(2, Math.round(total / 20)), raw = [];
    for (let k = 0, i = 1; k <= n; k++) {
      const u = (k / n) * total; while (i < A.length - 1 && cumA[i] < u) i++;
      const t = (u - cumA[i - 1]) / ((cumA[i] - cumA[i - 1]) || 1), p = { x: A[i - 1].x + (A[i].x - A[i - 1].x) * t, z: A[i - 1].z + (A[i].z - A[i - 1].z) * t };
      const q = B && near(p, B); raw.push(q ? { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 } : p);
    }
    let pts = raw;
    for (let it = 0; it < 3; it++) pts = pts.map((p, i) => (i === 0 || i === pts.length - 1 ? p : { x: (pts[i - 1].x + p.x * 2 + pts[i + 1].x) / 4, z: (pts[i - 1].z + p.z * 2 + pts[i + 1].z) / 4 }));
    const M = this.metroLine; M.pts = pts.map((p) => ({ x: p.x, z: p.z, y: M.y }));
    for (let i = 1; i < M.pts.length; i++) M.cum.push(M.cum[i - 1] + Math.hypot(M.pts[i].x - M.pts[i - 1].x, M.pts[i].z - M.pts[i - 1].z));
    M.len = M.cum[M.cum.length - 1];
  }
  buildRailLine() {
    const ways = this.rails.filter((r) => r.k === 'rail' && !r.svc).map((r) => r.pts.slice());
    const ends = new Map(); // endpoint node -> way indices, for fast chaining
    const chains = [], used = new Set();
    ways.forEach((w, i) => { for (const p of [w[0], w[w.length - 1]]) { if (!ends.has(p)) ends.set(p, []); ends.get(p).push(i); } });
    for (let i = 0; i < ways.length; i++) {
      if (used.has(i)) continue;
      used.add(i); let c = ways[i].slice();
      for (let grow = true; grow;) {
        grow = false;
        for (const end of [c[c.length - 1], c[0]]) {
          const j = (ends.get(end) || []).find((k) => !used.has(k)); if (j === undefined) continue;
          used.add(j); let w = ways[j];
          if (end === c[c.length - 1]) c = c.concat(w[0] === end ? w.slice(1) : w.slice(0, -1).reverse());
          else c = (w[w.length - 1] === end ? w.slice(0, -1) : w.slice(1).reverse()).concat(c);
          grow = true; break;
        }
      }
      chains.push(c);
    }
    const lim = (p) => Math.abs(p.x) < this.half[0] + 150 && Math.abs(p.z) < this.half[1] + 150;
    const len = (c) => c.reduce((s, p, i) => (i ? s + Math.hypot(p.x - c[i - 1].x, p.z - c[i - 1].z) : 0), 0);
    let pts = [];
    for (const c of chains) {
      let run = [];
      for (const p of c) { if (lim(p)) run.push(p); else { if (len(run) > len(pts)) pts = run; run = []; } }
      if (len(run) > len(pts)) pts = run;
    }
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    this.railLine = { pts, cum, len: cum[cum.length - 1] || 0 };
    // level crossings: rail line x ground roads (via the segment grid)
    this.crossings = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const seen = new Set();
      for (const p of [a, b, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }]) for (const s of this.segsNear(p.x, p.z)) {
        if (seen.has(s) || s.r.elev || !(DRIVE.has(s.r.t) || s.r.t === 'pedestrian')) continue; seen.add(s);
        const hit = segX(a, b, { x: s.ax, z: s.az }, { x: s.bx, z: s.bz });
        if (!hit) continue;
        const x = a.x + (b.x - a.x) * hit[0], z = a.z + (b.z - a.z) * hit[0];
        if (this.crossings.some((q) => Math.hypot(q.x - x, q.z - z) < 12)) continue;
        const L = Math.hypot(s.bx - s.ax, s.bz - s.az);
        this.crossings.push({ x, z, s: cum[i - 1] + hit[0] * (cum[i] - cum[i - 1]), road: s.r, rdx: (s.bx - s.ax) / L, rdz: (s.bz - s.az) / L, closed: false, amt: 1, booms: [] });
      }
    }
  }

  // which roads / rails / runways touch each tile (streaming)
  buildTileIndex() {
    const T = this.TILE, idx = new Map();
    const add = (key, kind, item) => { if (!idx.has(key)) idx.set(key, { roads: new Set(), rails: new Set(), aero: new Set() }); idx.get(key)[kind].add(item); };
    const walk = (pts, kind, item) => {
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k], q = pts[Math.min(k + 1, pts.length - 1)];
        const L = Math.hypot(q.x - p.x, q.z - p.z), n = Math.max(1, Math.ceil(L / (T / 2)));
        for (let s = 0; s <= n; s++) { const x = p.x + ((q.x - p.x) * s) / n, z = p.z + ((q.z - p.z) * s) / n; add(Math.floor(x / T) + ',' + Math.floor(z / T), kind, item); }
      }
    };
    for (const r of this.roads) walk(r.pts, 'roads', r);
    for (const r of this.rails) walk(r.pts, 'rails', r);
    for (const a of this.aero) walk(a.pts, 'aero', a);
    this.tileIdx = idx;
  }
  tileContent(i, j) { return this.tileIdx.get(i + ',' + j) || { roads: new Set(), rails: new Set(), aero: new Set() }; }
  async loadTile(i, j) {
    if (!this.tileList.some((t) => t[0] === i && t[1] === j)) return { b: [], a: [] };
    try { return await (await fetch(`${this.base}t/${i}_${j}.json`)).json(); } catch { return { b: [], a: [] }; }
  }
}
function segX(a, b, c, d) {
  const r1 = b.x - a.x, r2 = b.z - a.z, s1 = d.x - c.x, s2 = d.z - c.z, den = r1 * s2 - r2 * s1;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * s2 - (c.z - a.z) * s1) / den, u = ((c.x - a.x) * r2 - (c.z - a.z) * r1) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

function inPoly(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; }
  return c;
}
