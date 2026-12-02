// Vehicles driving on the real OSM road graph (incl. the flyover). Left-hand traffic, brake for anything
// ahead, honk a lot, stop at closed rail gates. Vehicles live in a bubble around the player.
import * as THREE from 'three';
import { VEHICLES, crewGeo } from './models.js';
import { rng, rand, pick } from './util.js';
import { MAJOR } from './map.js';

export const VMAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2, side: THREE.DoubleSide });
// night lights: one additive mesh per vehicle (lamps + light pool on the road), hidden by day
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
export const LIGHT_MAT = new THREE.MeshBasicMaterial({ map: glowTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, visible: false });
const lightCache = new Map();
function lightGeo(m) {
  const key = m.type + m.len.toFixed(1);
  if (lightCache.has(key)) return lightCache.get(key);
  const P = [], U = [], C = [];
  const quad = (a, b, c, d, col) => {
    for (const [p, uv] of [[a, [0, 0]], [b, [1, 0]], [c, [1, 1]], [a, [0, 0]], [c, [1, 1]], [d, [0, 1]]]) { P.push(...p); U.push(...uv); C.push(...col); }
  };
  const hl = m.len / 2 + 0.06, y = m.type === 'bus' ? 0.95 : m.type === 'rickshaw' ? 1.0 : 0.82;
  const xs = m.type === 'bike' || m.type === 'rickshaw' || m.type === 'cng' ? [0] : [-(m.wid / 2 - 0.3), m.wid / 2 - 0.3];
  const W = [1.0, 0.92, 0.75], R = [0.9, 0.08, 0.05], dim = m.type === 'rickshaw' ? 0.35 : 1;
  for (const x of xs) {
    const s = 0.35;
    quad([x - s, y - s, hl], [x + s, y - s, hl], [x + s, y + s, hl], [x - s, y + s, hl], W.map((v) => v * dim));
    if (m.type !== 'rickshaw') { const t = 0.22; quad([x - t, y - t, -hl], [x + t, y - t, -hl], [x + t, y + t, -hl], [x - t, y + t, -hl], R); }
  }
  if (m.type !== 'rickshaw') { // light pool on the road ahead
    const w = m.type === 'bike' ? 2.2 : 3.6, L = 9, z0 = hl - 1;
    quad([-w, 0.14, z0], [w, 0.14, z0], [w, 0.14, z0 + L], [-w, 0.14, z0 + L], [0.55, 0.5, 0.42]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  lightCache.set(key, g); return g;
}
const isBig = (e) => MAJOR.has(e.r.t) || e.r.t.endsWith('_link') || e.r.elev;
const ALLOW = {
  car: (e) => e.r.t !== 'pedestrian',
  bus: (e) => isBig(e) || e.r.t === 'unclassified',
  cng: (e) => e.r.t !== 'pedestrian',
  rickshaw: (e) => !e.r.elev && e.r.t !== 'primary_link',
  bike: () => true,
};
const MIX_BIG = [['car', 0.36], ['bus', 0.17], ['cng', 0.22], ['bike', 0.13], ['rickshaw', 0.12]];
const MIX_SMALL = [['rickshaw', 0.55], ['cng', 0.18], ['bike', 0.15], ['car', 0.12]];
function weighted(mix) { let r = rng(); for (const [k, w] of mix) if ((r -= w) <= 0) return k; return mix[0][0]; }

export class Traffic {
  constructor(scene, map, sound, opts = {}) {
    this.scene = scene; this.map = map; this.sound = sound;
    this.count = opts.count ?? 150; this.R = opts.radius ?? 260;
    this.vehicles = []; this.pools = {}; this.o = {}; this.nextId = 0; this.assets = opts.assets || {};
  }
  model(type) {
    const a = this.assets[type];
    if (a && (type !== 'car' || rng() < 0.2)) {
      const sp = { cng: [6.5, 9], rickshaw: [2.8, 3.8], car: [8, 12] }[type] || [6, 9];
      return { asset: this.variant(type), len: a.userData.len, wid: a.userData.wid, speed: rand(...sp), horn: type === 'rickshaw' ? 'bell' : type, type, crew: type !== 'car' };
    }
    const p = (this.pools[type] ||= []);
    if (p.length < 12) { const m = VEHICLES[type](); p.push(m); return m; }
    return pick(p);
  }
  // a vehicle the player owns (bought at the showroom): parked at x,z, never despawned
  spawnParked(type, x, z, yaw, forceAsset = true) {
    let m;
    if (forceAsset && this.assets[type]) { const a = this.assets[type]; m = { asset: this.variant(type), len: a.userData.len, wid: a.userData.wid, speed: 10, horn: type === 'rickshaw' ? 'bell' : type, type, crew: false }; }
    else m = this.model(type);
    let mesh;
    if (m.asset) { mesh = new THREE.Group(); mesh.add(m.asset.clone(true)); mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }
    else { mesh = new THREE.Mesh(m.geo, VMAT); mesh.castShadow = true; }
    mesh.rotation.order = 'YXZ';
    const lights = new THREE.Mesh(lightGeo(m), LIGHT_MAT); lights.frustumCulled = false; mesh.add(lights);
    this.scene.add(mesh);
    const v = { id: this.nextId++, type, e: null, dir: 1, s: 0, speed: 0, max: m.speed, halfLen: m.len / 2, halfW: m.wid / 2, mesh,
      pos: new THREE.Vector3(x, 0.1, z), fx: Math.sin(yaw), fz: Math.cos(yaw), yaw, stuck: 0, ghost: 0, honkCd: 0, horn: m.horn, lat: 0, parked: true, owned: true, crewOff: true };
    mesh.position.copy(v.pos); mesh.rotation.y = yaw;
    this.vehicles.push(v);
    return v;
  }
  spawn(px, pz, minR, maxR) {
    const edges = this.map.edgesNear(px, pz, maxR);
    if (!edges.length) return;
    for (let t = 0; t < 25; t++) {
      const e = pick(edges);
      if (e.r.t === 'construction' || e.len < 4) continue;
      const dir = e.oneway ? 1 : rng() < 0.5 ? 1 : -1, s = rand(0, e.len);
      const o = this.map.sample(e, s, dir, this.o);
      const d = Math.hypot(o.x - px, o.z - pz);
      if (d < minR || d > maxR) continue;
      const type = weighted(isBig(e) ? MIX_BIG : MIX_SMALL);
      if (!ALLOW[type](e) || (type === 'bus' && e.w < 6)) continue;
      if (this.vehicles.some((v) => Math.abs(v.pos.x - o.x) < 12 && Math.abs(v.pos.z - o.z) < 12 && Math.abs(v.pos.y - o.y) < 3)) continue;
      const m = this.model(type);
      let mesh;
      if (m.asset) { // imported Blender model + procedural crew
        mesh = new THREE.Group();
        mesh.add(m.asset.clone(true));
        if (m.crew) mesh.add(new THREE.Mesh(crewGeo(type), VMAT));
        mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      } else { mesh = new THREE.Mesh(m.geo, VMAT); mesh.castShadow = true; }
      mesh.rotation.order = 'YXZ';
      const lights = new THREE.Mesh(lightGeo(m), LIGHT_MAT); lights.frustumCulled = false; mesh.add(lights);
      this.scene.add(mesh);
      const v = { id: this.nextId++, type, e, dir, s, speed: m.speed * 0.7, max: m.speed, halfLen: m.len / 2, halfW: m.wid / 2,
        mesh, pos: new THREE.Vector3(o.x, o.y, o.z), fx: o.dx, fz: o.dz, yaw: Math.atan2(o.dx, o.dz), stuck: 0, ghost: 0, honkCd: rand(1, 8), horn: m.horn, lat: 0 };
      this.pickLat(v);
      this.place(v, 1);
      this.vehicles.push(v);
      return v;
    }
  }
  // a few colour variants of an imported model (cars get their own paint)
  variant(type) {
    const list = ((this.variants ||= {})[type] ||= []);
    if (list.length >= 5) return pick(list);
    const o = this.assets[type].clone(true);
    if (type === 'car') {
      const paint = pick(['#e8e8e8', '#c9ccd1', '#1d1f24', '#8a1c1c', '#24416b', '#d9a441', '#5a6b4a']);
      o.traverse((m) => { if (m.isMesh) m.material = [].concat(m.material).map((x) => (/carpaint/i.test(x.name) ? Object.assign(x.clone(), { color: new THREE.Color(paint) }) : x)); if (m.isMesh && m.material.length === 1) m.material = m.material[0]; });
    }
    list.push(o); return o;
  }
  pickLat(v) {
    const w = v.e.w, room = Math.max(0, w / 2 - v.halfW - 0.25);
    if (v.e.oneway) v.lat = v.e.r.med !== undefined ? rand(Math.min(room, -room + 1.3), room) * 0.85 : rand(-room, room) * 0.8; // keep off the median (right side)
    else v.lat = Math.min(room, Math.max(0.2, w / 4 + (v.type === 'rickshaw' ? 0.6 : rand(-0.3, 0.3))));
  }
  place(v, snap = 0) {
    const o = this.map.sample(v.e, v.s, v.dir, this.o);
    const L = Math.hypot(o.dx, o.dz) || 1, dx = o.dx / L, dz = o.dz / L;
    v.fx = dx; v.fz = dz;
    const y = o.y > 0.25 ? o.y + 0.03 : 0.1;
    v.pos.set(o.x + dz * v.lat, y, o.z - dx * v.lat);
    const want = Math.atan2(dx, dz);
    let d = want - v.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    v.yaw += snap ? d : d * Math.min(1, v.dt * 6 || 1);
    v.mesh.position.copy(v.pos);
    v.mesh.rotation.y = v.yaw;
    v.mesh.rotation.x = -Math.atan(o.dy || 0);
  }
  nextEdge(v) {
    const node = v.dir > 0 ? v.e.b : v.e.a;
    const opts = (this.map.drive.out.get(node) || []).filter((o) => o.e !== v.e && ALLOW[v.type](o.e) && o.e.r.t !== 'construction');
    if (!opts.length) {
      if (!v.e.oneway) { v.dir = -v.dir; v.s = 0; return true; }
      return false;
    }
    let best = null, tot = 0;
    const ws = opts.map((o) => {
      const p = this.map.sample(o.e, 1.5, o.dir, {});
      const dot = v.fx * p.dx + v.fz * p.dz;
      let w = 0.15 + Math.pow(Math.max(0, dot + 1) / 2, 3) * 2;
      if (isBig(o.e) === isBig(v.e)) w *= 1.6;
      tot += w; return w;
    });
    let r = rng() * tot;
    for (let i = 0; i < opts.length; i++) { if ((r -= ws[i]) <= 0) { best = opts[i]; break; } }
    best = best || opts[0];
    v.e = best.e; v.dir = best.dir;
    if (v.e.oneway || Math.abs(v.lat) > v.e.w / 2 - v.halfW) this.pickLat(v);
    return true;
  }
  remove(v) { this.scene.remove(v.mesh); }

  update(dt, t, player, peds, gates) {
    const V = this.vehicles;
    // keep the bubble around the player full
    for (let i = V.length - 1; i >= 0; i--) {
      const v = V[i];
      if (v.player || v.passenger || v.owned) continue;
      if (Math.hypot(v.pos.x - player.x, v.pos.z - player.z) > this.R + 40) { this.remove(v); V.splice(i, 1); }
    }
    for (let k = 0; k < 4 && V.length < this.count; k++) this.spawn(player.x, player.z, V.length < this.count * 0.5 ? 15 : this.R * 0.55, this.R);

    const closed = gates.filter((g) => g.closed);
    for (const v of V) {
      if (v.player || v.parked) continue; // driven by the player / left parked
      v.dt = dt;
      const fx = v.fx, fz = v.fz, lx = fz, lz = -fx;
      const look = v.halfLen + 5 + v.speed * 1.6;
      let target = v.max * (v.e.w < 4.5 ? 0.6 : 1), blocker = null;
      for (const o of V) {
        if (o === v) continue;
        const rx = o.pos.x - v.pos.x, rz = o.pos.z - v.pos.z;
        if (Math.abs(rx) > look + 12 || Math.abs(rz) > look + 12 || Math.abs(o.pos.y - v.pos.y) > 2.5) continue;
        const a = rx * fx + rz * fz;
        if (a <= 0) continue;
        const align = o.fx * fx + o.fz * fz;
        if (v.ghost > 0 && align < 0.7) continue;
        const ef = Math.abs(align) * o.halfLen + Math.abs(o.fz * fx - o.fx * fz) * o.halfW;
        const el = Math.abs(o.fx * lx + o.fz * lz) * o.halfLen + Math.abs(o.fz * lx - o.fx * lz) * o.halfW;
        if (Math.abs(rx * lx + rz * lz) - v.halfW - el > 0.3) continue;
        const gap = a - v.halfLen - ef;
        if (gap > look) continue;
        const tg = Math.max(0, gap - 1.3) * 1.4;
        if (tg < target) { target = tg; blocker = o; }
      }
      const check = (p, r) => {
        const rx = p.x - v.pos.x, rz = p.z - v.pos.z;
        if (Math.abs(rx) > look + 4 || Math.abs(rz) > look + 4 || Math.abs((p.y || 0) - v.pos.y) > 2.5) return;
        const a = rx * fx + rz * fz;
        if (a <= 0 || Math.abs(rx * lx + rz * lz) > v.halfW + r) return;
        const gap = a - v.halfLen - 0.3;
        if (gap > look) return;
        const tg = Math.max(0, gap - 1.5) * 1.2;
        if (tg < target) { target = tg; blocker = p; }
      };
      for (const p of peds) check(p, 0.6);
      for (const g of closed) {
        if (Math.hypot(v.pos.x - g.x, v.pos.z - g.z) < 5.5) continue; // already on the crossing: clear it
        for (const s of [-1, 1]) check({ x: g.x + g.rdx * s * 4.5, z: g.z + g.rdz * s * 4.5, y: 0, gate: true }, g.road.w / 2 + 1);
      }
      const acc = target > v.speed ? 2.5 : v.speed - target > 4 ? 25 : 10;
      v.speed = Math.max(0, v.speed + Math.max(-acc * dt, Math.min(acc * dt, target - v.speed)));
      v.s += v.speed * dt;
      let guard = 0;
      while (v.s > v.e.len && guard++ < 4) {
        const rest = v.s - v.e.len;
        if (!this.nextEdge(v)) { v.s = v.e.len; v.speed = 0; break; }
        v.s = rest;
      }
      if (v.ghost > 0) v.ghost -= dt;
      if (v.speed < 0.2 && blocker && blocker.id !== undefined) {
        v.stuck += dt;
        if (v.stuck > 4 && (v.id < blocker.id || v.stuck > 9)) { v.ghost = 3; v.stuck = 0; }
      } else v.stuck = Math.max(0, v.stuck - dt);
      v.honkCd -= dt;
      if (blocker && v.speed < 1 && v.honkCd <= 0) {
        if (blocker.id === undefined || rng() < 0.4) this.sound.play(v.horn, v.pos.x, v.pos.z);
        v.honkCd = rand(2.5, 7);
      } else if (v.honkCd <= 0 && rng() < dt * 0.015) { this.sound.play(v.horn, v.pos.x, v.pos.z); v.honkCd = rand(4, 10); }
      this.place(v);
      if (v.type === 'rickshaw' || v.type === 'cng') v.mesh.position.y += Math.abs(Math.sin(t * 7 + v.id)) * 0.02 * Math.min(1, v.speed);
    }
  }
  pushOut(p, r) {
    for (const v of this.vehicles) {
      const dx = p.x - v.pos.x, dz = p.z - v.pos.z;
      if (dx * dx + dz * dz > 64 || Math.abs(p.y - v.pos.y) > 2) continue;
      const a = dx * v.fx + dz * v.fz, b = dx * v.fz - dz * v.fx;
      const ea = v.halfLen + r, eb = v.halfW + r;
      if (Math.abs(a) < ea && Math.abs(b) < eb) {
        const pa = ea - Math.abs(a), pb = eb - Math.abs(b);
        if (pa < pb) { const s = Math.sign(a) || 1; p.x += v.fx * s * pa; p.z += v.fz * s * pa; }
        else { const s = Math.sign(b) || 1; p.x += v.fz * s * pb; p.z -= v.fx * s * pb; }
      }
    }
  }
}
