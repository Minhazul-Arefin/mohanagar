// Navigation: landmarks, GPS route finding (A* over the road network), and the full-screen map (M).
import { MAJOR } from './map.js';

export const LANDMARKS = [
  ['Jatiya Sangsad Bhaban (Parliament)', 23.7625, 90.3784],
  ['Hazrat Shahjalal Intl. Airport', 23.8433, 90.3978],
  ['Tejgaon Air Base (old airport)', 23.7765, 90.3870],
  ['Sadarghat Launch Terminal', 23.7058, 90.4093],
  ['Ahsan Manzil', 23.7086, 90.4061],
  ['Lalbagh Fort', 23.7189, 90.3882],
  ['Hajiganj Fort (on the Balu, Demra)', 23.7346, 90.4930],
  ['Baitul Mukarram National Mosque', 23.7295, 90.4122],
  ['Shapla Chattar, Motijheel', 23.7266, 90.4216],
  ['Kamalapur Railway Station', 23.7317, 90.4256],
  ['Bangabandhu National Stadium', 23.7280, 90.4135],
  ['Central Shaheed Minar', 23.7271, 90.3966],
  ['Dhaka University (Curzon Hall)', 23.7266, 90.4021],
  ['Ramna Park', 23.7380, 90.4006],
  ['Shahbag', 23.7385, 90.3955],
  ['Farmgate', 23.7577, 90.3897],
  ['Bashundhara City Mall', 23.7510, 90.3905],
  ['Hatirjheel', 23.7570, 90.4060],
  ['Taltola Market, Khilgaon', 23.7516, 90.4247],
  ['Mohakhali', 23.7781, 90.4005],
  ['Banani', 23.7940, 90.4040],
  ['Gulshan 1 Circle', 23.7806, 90.4167],
  ['Gulshan 2 Circle', 23.7949, 90.4143],
  ['Baridhara', 23.8005, 90.4219],
  ['Dhaka Cantonment', 23.8223, 90.3958],
  ['Sher-e-Bangla Cricket Stadium, Mirpur', 23.8069, 90.3634],
  ['National Zoo, Mirpur', 23.8115, 90.3445],
  ['National Botanical Garden', 23.8170, 90.3470],
  ['Dhanmondi Lake', 23.7460, 90.3760],
  ['New Market', 23.7334, 90.3840],
  ['Kuril Flyover', 23.8160, 90.4210],
  ['Uttara Sector 7', 23.8740, 90.3995],
  ['Gabtoli Bus Terminal', 23.7830, 90.3440],
  ['Jatrabari (Mayor Hanif Flyover)', 23.7104, 90.4340],
  ['Babubazar Bridge (Buriganga)', 23.7115, 90.4005],
  ['Bashundhara R/A', 23.8190, 90.4440],
];

class Heap {
  constructor() { this.k = []; this.v = []; }
  push(v, k) { const K = this.k, V = this.v; K.push(k); V.push(v); let i = K.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= K[i]) break; [K[p], K[i]] = [K[i], K[p]]; [V[p], V[i]] = [V[i], V[p]]; i = p; } }
  pop() {
    const K = this.k, V = this.v, top = V[0], lk = K.pop(), lv = V.pop();
    if (K.length) { K[0] = lk; V[0] = lv; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < K.length && K[l] < K[m]) m = l; if (r < K.length && K[r] < K[m]) m = r; if (m === i) break; [K[m], K[i]] = [K[i], K[m]]; [V[m], V[i]] = [V[i], V[m]]; i = m; } }
    return top;
  }
  get size() { return this.k.length; }
}

export class Nav {
  constructor(map) {
    this.map = map;
    this.landmarks = LANDMARKS.map(([n, lat, lon]) => ({ n, ...map.toXZ(lat, lon) }));
    // undirected adjacency over the drive graph (GPS ignores one-ways, like most riders do)
    this.adj = new Map();
    const add = (a, o) => { if (!this.adj.has(a)) this.adj.set(a, []); this.adj.get(a).push(o); };
    for (const e of map.drive.edges) { if (e.r.t === 'construction') continue; add(e.a, { e, to: e.b, fwd: true }); add(e.b, { e, to: e.a, fwd: false }); }
    // keep only the biggest connected road network (airport / campus roads can be islands)
    const comp = new Map(); let best = -1, bestSize = 0, id = 0;
    for (const start of this.adj.keys()) {
      if (comp.has(start)) continue;
      const stack = [start]; comp.set(start, id); let size = 0;
      while (stack.length) { const u = stack.pop(); size++; for (const o of this.adj.get(u)) if (!comp.has(o.to)) { comp.set(o.to, id); stack.push(o.to); } }
      if (size > bestSize) { bestSize = size; best = id; }
      id++;
    }
    this.main = new Set([...comp].filter(([, c]) => c === best).map(([n]) => n));
    this.dest = null; this.route = null; this.check = 0;
  }
  nearestNode(x, z) {
    for (const R of [250, 700, 1800]) { // widen the search (e.g. landmarks in the middle of the airfield)
      let best = null, bd = 1e9;
      for (const e of this.map.edgesNear(x, z, R)) for (const n of [e.a, e.b]) {
        const p = this.map.nodes[n], d = Math.hypot(p.x - x, p.z - z);
        if (d < bd && this.main.has(n)) { bd = d; best = n; }
      }
      if (best != null) return best;
    }
    return null;
  }
  findRoute(x0, z0, x1, z1) {
    const N = this.map.nodes, s = this.nearestNode(x0, z0), g = this.nearestNode(x1, z1);
    if (s == null || g == null) return null;
    const gp = N[g], dist = new Map([[s, 0]]), prev = new Map(), heap = new Heap();
    heap.push(s, 0);
    let it = 0;
    while (heap.size && it++ < 400000) {
      const u = heap.pop();
      if (u === g) break;
      const du = dist.get(u);
      for (const o of this.adj.get(u) || []) {
        const nd = du + o.e.len * (o.e.r.elev ? 0.9 : MAJOR.has(o.e.r.t) ? 0.95 : 1.15); // prefer main roads a little
        if (nd < (dist.get(o.to) ?? Infinity)) {
          dist.set(o.to, nd); prev.set(o.to, { from: u, o });
          const p = N[o.to]; heap.push(o.to, nd + Math.hypot(p.x - gp.x, p.z - gp.z));
        }
      }
    }
    if (!prev.has(g) && s !== g) return null;
    const steps = [];
    for (let v = g; v !== s; v = prev.get(v).from) steps.push(prev.get(v).o);
    steps.reverse();
    const pts = [{ x: N[s].x, z: N[s].z }];
    for (const o of steps) { const P = o.fwd ? o.e.pts : o.e.pts.slice().reverse(); for (let i = 1; i < P.length; i++) pts.push({ x: P[i].x, z: P[i].z }); }
    pts.push({ x: x1, z: z1 });
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    return { pts, cum, len: cum[cum.length - 1] };
  }
  setDestination(name, x, z, px, pz) {
    this.dest = { n: name, x, z };
    this.route = this.findRoute(px, pz, x, z);
    this.check = 1;
  }
  clear() { this.dest = null; this.route = null; }
  // nearest point index on the route and distance to it
  progress(px, pz) {
    const r = this.route; if (!r) return null;
    let bi = 0, bd = 1e9;
    for (let i = 0; i < r.pts.length; i++) { const d = Math.hypot(r.pts[i].x - px, r.pts[i].z - pz); if (d < bd) { bd = d; bi = i; } }
    return { i: bi, off: bd, left: r.len - r.cum[bi] + bd };
  }
  // called every frame: returns HUD info
  update(dt, px, pz) {
    if (!this.dest) return null;
    const straight = Math.hypot(this.dest.x - px, this.dest.z - pz);
    if (straight < 30) { const n = this.dest.n; this.clear(); return { arrived: n }; }
    this.check -= dt;
    let pr = this.progress(px, pz);
    if (this.check < 0) { this.check = 1.5; if (!pr || pr.off > 45) { this.route = this.findRoute(px, pz, this.dest.x, this.dest.z); pr = this.progress(px, pz); } }
    // point to steer toward: ~35 m ahead on the route
    let tx = this.dest.x, tz = this.dest.z;
    if (pr) { const r = this.route, want = r.cum[pr.i] + 35; let j = pr.i; while (j < r.pts.length - 1 && r.cum[j] < want) j++; tx = r.pts[j].x; tz = r.pts[j].z; }
    return { name: this.dest.n, dist: pr ? pr.left : straight, tx, tz };
  }
  drawRoute(ctx, lineWidth) {
    const r = this.route; if (!r) return;
    ctx.beginPath(); r.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)));
    ctx.lineWidth = lineWidth * 1.6; ctx.strokeStyle = 'rgba(60,0,60,0.55)'; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
    ctx.lineWidth = lineWidth; ctx.strokeStyle = '#d63af9'; ctx.stroke();
  }
}

// ---------- full-screen map ----------
const AREA = { water: '#8fb8cf', grass: '#a9c98f', pitch: '#b8d49a', military: '#b9c4a2', aerodrome: '#d3d6c0', apron: '#c2bfb8' };
export class BigMap {
  constructor(root, map, city, nav, opts) {
    Object.assign(this, { root, map, city, nav, ...opts }); // opts: onTaxi(x,z,name), getPlayer() -> {x,z,yaw}
    this.cv = root.querySelector('canvas'); this.list = root.querySelector('.places');
    this.open = false; this.scale = 0.08; this.cx = 0; this.cz = 0; this.drag = null;
    this.cache = null;
    root.querySelector('.close').onclick = () => this.toggle(false);
    this.cv.addEventListener('mousedown', (e) => { this.drag = { x: e.clientX, y: e.clientY, cx: this.cx, cz: this.cz, moved: false }; });
    addEventListener('mousemove', (e) => {
      if (!this.open || !this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
      this.cx = this.drag.cx - dx / this.scale; this.cz = this.drag.cz - dy / this.scale; this.draw();
    });
    addEventListener('mouseup', (e) => {
      if (!this.open || !this.drag) return;
      const moved = this.drag.moved; this.drag = null;
      if (moved) return;
      const r = this.cv.getBoundingClientRect(), w = this.toWorld(e.clientX - r.left, e.clientY - r.top);
      const p = this.getPlayer(); this.nav.setDestination('Map marker', w.x, w.z, p.x, p.z); this.draw(); this.renderList();
    });
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = this.cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, before = this.toWorld(mx, my);
      this.scale = Math.max(0.03, Math.min(2.5, this.scale * (e.deltaY < 0 ? 1.25 : 0.8)));
      const after = this.toWorld(mx, my); this.cx += before.x - after.x; this.cz += before.z - after.z; this.draw();
    }, { passive: false });
    this.renderList();
  }
  toWorld(sx, sy) { return { x: this.cx + (sx - this.cv.width / 2) / this.scale, z: this.cz + (sy - this.cv.height / 2) / this.scale }; }
  toggle(on = !this.open) {
    this.open = on; this.root.style.display = on ? 'flex' : 'none';
    if (on) {
      if (document.pointerLockElement) document.exitPointerLock();
      const p = this.getPlayer(); this.cx = p.x; this.cz = p.z;
      this.cv.width = this.cv.clientWidth; this.cv.height = this.cv.clientHeight;
      this.renderList(); this.draw();
    }
  }
  renderList() {
    const cur = this.nav.dest;
    this.list.innerHTML = '';
    if (cur) {
      const d = document.createElement('div'); d.className = 'cur';
      d.innerHTML = `<b>Route to:</b> ${cur.n}<div class="row"><button data-a="taxi">🚕 Taxi there</button><button data-a="clear">✖ Clear</button></div>`;
      d.querySelector('[data-a=taxi]').onclick = () => { this.toggle(false); this.onTaxi(cur.x, cur.z, cur.n); };
      d.querySelector('[data-a=clear]').onclick = () => { this.nav.clear(); this.renderList(); this.draw(); };
      this.list.appendChild(d);
    }
    // legend: shops, airport, missions (click = route there)
    if ((this.pois || []).length) {
      const h = document.createElement('div'); h.className = 'help'; h.innerHTML = '<b>Shops & places</b>'; this.list.appendChild(h);
      for (const l of this.pois) {
        const b = document.createElement('button'); b.className = 'place'; b.innerHTML = `<span style="color:${l.color}">${l.icon}</span> ${l.n}${l.sub ? ` <span style="opacity:.6">· ${l.sub}</span>` : ''}`;
        b.onclick = () => { const p = this.getPlayer(); this.nav.setDestination(l.n, l.x, l.z, p.x, p.z); this.cx = l.x; this.cz = l.z; this.renderList(); this.draw(); };
        this.list.appendChild(b);
      }
      const h2 = document.createElement('div'); h2.className = 'help'; h2.innerHTML = '<b>Landmarks</b>'; this.list.appendChild(h2);
    }
    for (const l of this.nav.landmarks) {
      const b = document.createElement('button'); b.className = 'place'; b.textContent = l.n;
      b.onclick = () => { const p = this.getPlayer(); this.nav.setDestination(l.n, l.x, l.z, p.x, p.z); this.cx = l.x; this.cz = l.z; this.renderList(); this.draw(); };
      this.list.appendChild(b);
    }
  }
  draw() {
    if (!this.open) return;
    const c = this.cv.getContext('2d'), W = this.cv.width, H = this.cv.height, S = this.scale, map = this.map;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#e4dccb'; c.fillRect(0, 0, W, H);
    c.setTransform(S, 0, 0, S, W / 2 - this.cx * S, H / 2 - this.cz * S);
    const view = { x0: this.cx - W / 2 / S, x1: this.cx + W / 2 / S, z0: this.cz - H / 2 / S, z1: this.cz + H / 2 / S };
    const poly = (P, f) => { c.beginPath(); P.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); c.closePath(); c.fillStyle = f; c.fill(); };
    for (const a of this.city.bigAreas) {
      if (a.x1 < view.x0 || a.x0 > view.x1 || a.z1 < view.z0 || a.z0 > view.z1) continue;
      poly(a.P, AREA[a.k] || AREA.grass); for (const h of a.holes) poly(h, '#e4dccb');
    }
    if (S > 0.35) for (const p of this.city.polysNear(this.cx, this.cz, Math.max(W, H) / 2 / S)) poly(p.P, '#cfc3ad');
    c.lineCap = 'round'; c.lineJoin = 'round';
    const minor = S > 0.18, px = 1 / S;
    for (const pass of [1, 2, 3]) for (const r of map.roads) {
      const big = r.elev ? 3 : MAJOR.has(r.t) || r.t.startsWith('motorway') || r.t.startsWith('trunk') ? 2 : 1;
      if (big !== pass || r.t === 'footway' || (big === 1 && !minor)) continue;
      const p = r.pts; if (!p.some((q) => q.x > view.x0 && q.x < view.x1 && q.z > view.z0 && q.z < view.z1)) continue;
      c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q.x, q.z) : c.moveTo(q.x, q.z)));
      c.lineWidth = Math.max(r.w, (big === 1 ? 1 : 2.2) * px); c.strokeStyle = big === 3 ? '#f3b35b' : big === 2 ? '#ffffff' : '#f6f1e6'; c.stroke();
    }
    c.setLineDash([6 * px, 4 * px]); c.strokeStyle = '#8a8078'; c.lineWidth = 2 * px;
    for (const r of map.rails) { c.beginPath(); r.pts.forEach((q, i) => (i ? c.lineTo(q.x, q.z) : c.moveTo(q.x, q.z))); c.stroke(); }
    c.setLineDash([]);
    this.nav.drawRoute(c, 5 * px);
    // sector grid
    if (this.sectors) {
      c.lineWidth = 3 * px; c.strokeStyle = 'rgba(29,53,87,0.55)'; c.setLineDash([12 * px, 8 * px]);
      for (const s of this.sectors) c.strokeRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0);
      c.setLineDash([]);
    }
    // landmarks + destination
    c.setTransform(1, 0, 0, 1, 0, 0);
    const scr = (x, z) => [(x - this.cx) * S + W / 2, (z - this.cz) * S + H / 2];
    if (this.sectors) {
      c.textAlign = 'center';
      for (const s of this.sectors) {
        const [sx, sy] = scr(s.cx, s.cz);
        c.font = '800 34px system-ui, sans-serif'; c.fillStyle = 'rgba(29,53,87,0.35)'; c.fillText(String(s.n), sx, sy);
        if (S < 0.2) { c.font = '700 13px system-ui, sans-serif'; c.fillStyle = 'rgba(29,53,87,0.6)'; c.fillText(s.name, sx, sy + 20); }
      }
    }
    c.font = '600 13px system-ui, sans-serif'; c.textAlign = 'center';
    for (const l of this.nav.landmarks) {
      const [sx, sy] = scr(l.x, l.z); if (sx < -50 || sy < -50 || sx > W + 50 || sy > H + 50) continue;
      c.fillStyle = '#1d3557'; c.beginPath(); c.arc(sx, sy, 5, 0, 7); c.fill();
      c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.strokeText(l.n, sx, sy - 9); c.fillStyle = '#1d3557'; c.fillText(l.n, sx, sy - 9);
    }
    c.font = '16px system-ui, sans-serif';
    for (const l of this.pois || []) { // shop / airport / mission icons
      const [sx, sy] = scr(l.x, l.z); if (sx < -30 || sy < -30 || sx > W + 30 || sy > H + 30) continue;
      c.fillStyle = l.color; c.beginPath(); c.arc(sx, sy, 12, 0, 7); c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
      c.fillStyle = '#fff'; c.fillText(l.icon, sx, sy + 6);
      if (S < 0.6 || this.scale > 0.15) { c.font = '700 12px system-ui, sans-serif'; c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.95)'; c.strokeText(l.n, sx, sy - 16); c.fillStyle = l.color; c.fillText(l.n, sx, sy - 16); c.font = '16px system-ui, sans-serif'; }
    }
    if (this.nav.dest) { const [sx, sy] = scr(this.nav.dest.x, this.nav.dest.z); c.fillStyle = '#d63af9'; c.beginPath(); c.moveTo(sx, sy); c.arc(sx, sy - 16, 9, Math.PI * 0.75, Math.PI * 2.25); c.closePath(); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(sx, sy - 16, 3.5, 0, 7); c.fill(); }
    const p = this.getPlayer(), [sx, sy] = scr(p.x, p.z);
    c.save(); c.translate(sx, sy); c.rotate(Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw)));
    c.fillStyle = '#d62828'; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(14, 0); c.lineTo(-9, -9); c.lineTo(-4, 0); c.lineTo(-9, 9); c.closePath(); c.stroke(); c.fill();
    c.restore();
  }
}
