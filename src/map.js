// Loads data/khilgaon.json (from OpenStreetMap) and builds: node heights (flyover ramps),
// a road graph for traffic, a walk graph for people, spatial lookups, and the railway line.
export const DRIVE = new Set(['trunk', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary',
  'tertiary_link', 'unclassified', 'residential', 'living_street', 'service']);
export const MAJOR = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
export const SLOPE = 0.065;

export async function loadMap(url) {
  const d = await (await fetch(url)).json();
  return new CityMap(d);
}

export class CityMap {
  constructor(d) {
    this.half = d.half; this.pois = d.pois; this.buildings = d.buildings; this.areas = d.areas;
    this.nodes = d.nodes.map(([x, z]) => ({ x, z, y: 0, use: 0 }));
    // pedestrian/foot bridges are tiny; drop them so they don't become floating strips
    this.roads = d.roads.filter((r) => !(r.b && (r.t === 'footway' || r.t === 'pedestrian')));
    const ELEV = new Set(['trunk', 'primary', 'primary_link', 'secondary', 'construction']);
    for (const r of this.roads) { r.elev = !!r.b && ELEV.has(r.t); for (const i of r.nd) this.nodes[i].use++; }
    this.computeHeights();
    for (const r of this.roads) r.pts = r.nd.map((i) => this.nodes[i]);
    this.rails = d.rails.map((r) => ({ svc: r.svc, pts: r.nd.map((i) => this.nodes[i]) }));
    this.drive = this.graph((r) => DRIVE.has(r.t));
    this.walk = this.graph((r) => !r.elev && r.t !== 'construction');
    this.buildIndex();
    this.buildRailLine();
  }

  computeHeights() {
    const H = (r) => (r.t === 'construction' ? 15 : r.l >= 2 ? 13 : 7.5);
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
    // relax: h(v) = min(h0(v), h(u) + slope * dist)  -> ramps that rise at SLOPE until the deck height
    const queue = [...h.keys()].sort((a, b) => h.get(a) - h.get(b));
    const done = new Set();
    while (queue.length) {
      queue.sort((a, b) => h.get(a) - h.get(b));
      const u = queue.shift(); if (done.has(u)) continue; done.add(u);
      for (const [v, l] of adj.get(u) || []) {
        const nh = h.get(u) + SLOPE * l;
        if (nh < h.get(v)) { h.set(v, nh); queue.push(v); }
      }
    }
    for (const [i, v] of h) this.nodes[i].y = v;
  }

  // split roads into edges between junctions; out[node] = list of {e, dir} you can leave by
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
        const ids = r.nd.slice(st, k + 1);
        const pts = ids.map((i) => this.nodes[i]);
        const cum = [0];
        for (let q = 1; q < pts.length; q++) cum.push(cum[q - 1] + Math.hypot(pts[q].x - pts[q - 1].x, pts[q].z - pts[q - 1].z));
        const e = { id: edges.length, a: ids[0], b: ids[ids.length - 1], pts, cum, len: cum[cum.length - 1], r, w: r.w, oneway: !!r.o };
        if (e.len > 0.5) {
          edges.push(e);
          addOut(e.a, { e, dir: 1 });
          if (!e.oneway) addOut(e.b, { e, dir: -1 });
        }
        st = k;
      }
    }
    return { edges, out };
  }

  // position on an edge. s = distance travelled in direction dir. writes into o {x,y,z,dx,dz}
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
    this.edgeGrid = new Map();
    for (const e of this.drive.edges) {
      const m = e.pts[e.pts.length >> 1], k = Math.floor(m.x / 100) * 100000 + Math.floor(m.z / 100);
      if (!this.edgeGrid.has(k)) this.edgeGrid.set(k, []); this.edgeGrid.get(k).push(e);
    }
  }
  segsNear(x, z) { return this.segGrid.get(Math.floor(x / this.C) * 100000 + Math.floor(z / this.C)) || []; }
  static proj(s, x, z) {
    const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2));
    const px = s.ax + dx * t, pz = s.az + dz * t;
    return [Math.hypot(x - px, z - pz), t];
  }
  // nearest ground road: {d (distance minus half width), seg}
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
  // height of an elevated deck under (x,z) close to current height y, else null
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
  edgesNear(x, z, r) {
    const out = [], R = Math.ceil(r / 100);
    const ci = Math.floor(x / 100), cj = Math.floor(z / 100);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const l = this.edgeGrid.get((ci + i) * 100000 + cj + j); if (l) out.push(...l);
    }
    return out;
  }

  buildRailLine() {
    // join mainline rail ways into chains, keep the longest as the train route
    const ways = this.rails.filter((r) => !r.svc).map((r) => r.pts.slice());
    const chains = [];
    while (ways.length) {
      let c = ways.pop(), grown = true;
      while (grown) {
        grown = false;
        for (let i = 0; i < ways.length; i++) {
          const w = ways[i], h = c[0], t = c[c.length - 1];
          if (w[0] === t) c = c.concat(w.slice(1));
          else if (w[w.length - 1] === t) c = c.concat(w.slice(0, -1).reverse());
          else if (w[w.length - 1] === h) c = w.slice(0, -1).concat(c);
          else if (w[0] === h) c = w.slice(1).reverse().concat(c);
          else continue;
          ways.splice(i, 1); grown = true; break;
        }
      }
      chains.push(c);
    }
    const len = (c) => c.reduce((s, p, i) => (i ? s + Math.hypot(p.x - c[i - 1].x, p.z - c[i - 1].z) : 0), 0);
    chains.sort((a, b) => len(b) - len(a));
    // keep the longest stretch that lies inside the map area
    const lim = (p) => Math.abs(p.x) < this.half[0] + 150 && Math.abs(p.z) < this.half[1] + 150;
    let pts = [], run = [];
    for (const p of chains[0] || []) { if (lim(p)) run.push(p); else { if (run.length > pts.length) pts = run; run = []; } }
    if (run.length > pts.length) pts = run;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    this.railLine = { pts, cum, len: cum[cum.length - 1] || 0, a: pts[0], b: pts[pts.length - 1] };
    // level crossings: rail line x ground roads
    this.crossings = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      for (const r of this.roads) {
        if (r.elev || !(DRIVE.has(r.t) || r.t === 'pedestrian')) continue;
        for (let k = 1; k < r.pts.length; k++) {
          const c = r.pts[k - 1], d = r.pts[k];
          const hit = segX(a, b, c, d);
          if (!hit) continue;
          const x = a.x + (b.x - a.x) * hit[0], z = a.z + (b.z - a.z) * hit[0];
          if (this.crossings.some((q) => Math.hypot(q.x - x, q.z - z) < 12)) continue;
          const L = Math.hypot(d.x - c.x, d.z - c.z);
          this.crossings.push({ x, z, s: cum[i - 1] + hit[0] * (cum[i] - cum[i - 1]), road: r, rdx: (d.x - c.x) / L, rdz: (d.z - c.z) / L, closed: false, amt: 1 });
        }
      }
    }
  }
}
function segX(a, b, c, d) {
  const r1 = b.x - a.x, r2 = b.z - a.z, s1 = d.x - c.x, s2 = d.z - c.z, den = r1 * s2 - r2 * s1;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * s2 - (c.z - a.z) * s1) / den, u = ((c.x - a.x) * r2 - (c.z - a.z) * r1) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}
