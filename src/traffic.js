// Vehicles driving on the real OSM road graph (incl. the flyover). Left-hand traffic, brake for anything
// ahead, honk a lot, stop at closed rail gates. Vehicles live in a bubble around the player.
import * as THREE from 'three';
import { VEHICLES, crewGeo } from './models.js';
import { rng, rand, pick } from './util.js';
import { MAJOR } from './map.js';
import { Rig } from './rig.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

// where the driver sits: x (+ = left side), root height, z as a fraction of half the length; wheel = hands forward
const SEAT = { // only open vehicles show a driver (cars, buses, trucks have tinted windows)
  cng: [0, 0.22, 0.25, 1], rickshaw: [0, 0.42, 0.45, 0], bike: [0, 0.32, -0.05, 0], cycle: [0, 0.3, -0.05, 0] };
// pedalled vehicles (in rickshaw_hd.glb's own units, scaled with the model): hip joint just above the saddle, crank centre [y, z], crank radius.
// The rider sits on the saddle and the feet follow the pedals round (two-bone IK), leaning to the handlebar.
const PEDAL = { rickshaw: { hip: [0, 1.24, -0.07], crank: [0.42, 0.15], r: 0.24, lean: 0.7, grip: [0.2, 1.15, 0.5] } };
const pedalOf = (v) => (v.mesh.isMesh ? null : PEDAL[v.type]); // the built-in fallback rickshaw has no such saddle
const _h = new THREE.Vector3(), _k = new THREE.Vector3(), _f = new THREE.Vector3(), _m = new THREE.Matrix4(), _aq = new THREE.Quaternion();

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
  truck: (e) => isBig(e),
  cycle: (e) => !e.r.elev && !e.r.t.startsWith('motorway'),
  ambulance: (e) => e.r.t !== 'pedestrian' && e.w >= 5,
  police: (e) => e.r.t !== 'pedestrian',
};
// everyday traffic only (premium cars and bikes are sold in the showroom); every vehicle is an imported model
const MIX_BIG = [['car', 0.3], ['bus', 0.16], ['cng', 0.22], ['rickshaw', 0.12], ['bike', 0.1], ['truck', 0.07], ['cycle', 0.02], ['ambulance', 0.012], ['police', 0.035]];
const MIX_SMALL = [['rickshaw', 0.5], ['cng', 0.2], ['car', 0.12], ['bike', 0.1], ['cycle', 0.1], ['police', 0.02]];
// pick by weight: scaled by the list's total (the weights needn't add up to 1; before this, anything past 1, like police, never came up)
function weighted(mix) { let r = rng() * mix.reduce((s, [, w]) => s + w, 0); for (const [k, w] of mix) if ((r -= w) <= 0) return k; return mix[0][0]; }

export class Traffic {
  constructor(scene, map, sound, opts = {}) {
    this.scene = scene; this.map = map; this.sound = sound;
    this.count = opts.count ?? 150; this.R = opts.radius ?? 260;
    this.vehicles = []; this.pools = {}; this.o = {}; this.nextId = 0; this.assets = opts.assets || {};
    this.driverTpl = opts.drivers || []; this.driverPool = []; this.driverCount = 0; this.driverT = 0;
  }
  // imported models of a type: [{ scene, len, wid, w, name }]
  pickAsset(type, name) {
    const L = this.assets[type]; if (!L || !L.length) return null;
    if (name) return L.find((a) => a.name === name) || null;
    const T = L.filter((a) => a.w > 0); if (!T.length) return null; // w = 0: showroom only
    let r = rng() * T.reduce((s, a) => s + a.w, 0); for (const a of T) if ((r -= a.w) <= 0) return a; return T[0];
  }
  model(type, name) {
    const a = this.pickAsset(type, name);
    if (a) {
      const sp = { cng: [6.5, 9], rickshaw: [2.8, 3.8], cycle: [3, 4.2], bike: [8, 11], car: [8, 12], truck: [6, 8.5], ambulance: [9, 12], police: [9, 12] }[type] || [6, 9];
      return { asset: this.variant(type, a), len: a.len, wid: a.wid, speed: rand(...sp), horn: type === 'rickshaw' ? 'bell' : type === 'truck' || type === 'ambulance' ? 'bus' : type === 'police' ? 'car' : type, type, crew: false };
    }
    return null; // no model for this type: don't spawn one
    const p = (this.pools[type] ||= []);
    if (p.length < 12) { const m = VEHICLES[type](); p.push(m); return m; }
    return pick(p);
  }
  // a vehicle the player owns (bought at the showroom): parked at x,z, never despawned
  spawnParked(type, x, z, yaw, name) {
    const m = this.model(type, name); if (!m) return null; m.crew = false;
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
      if (d < minR || d > maxR || this.map.restricted(o.x, o.z)) continue; // no traffic starts inside the bases
      const type = weighted(isBig(e) ? MIX_BIG : MIX_SMALL);
      if (!ALLOW[type](e) || (type === 'bus' && e.w < 6)) continue;
      if (this.vehicles.some((v) => Math.abs(v.pos.x - o.x) < 12 && Math.abs(v.pos.z - o.z) < 12 && Math.abs(v.pos.y - o.y) < 3)) continue;
      const m = this.model(type); if (!m) continue;
      let mesh;
      if (m.asset) { // imported Blender model + procedural crew
        mesh = new THREE.Group();
        mesh.add(m.asset.clone(true));
        if (m.crew) { const c = new THREE.Mesh(crewGeo(type), VMAT); c.name = 'crew'; mesh.add(c); }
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
  variant(type, a) {
    const list = ((this.variants ||= {})[a.name] ||= []);
    if (list.length >= (type === 'car' ? 8 : 1)) return pick(list);
    const o = a.scene.clone(true);
    if (type === 'car') { // a different paint job each time (models without a 'carpaint' material get tinted)
      const paint = pick(['#e8e8e8', '#c9ccd1', '#1d1f24', '#8a1c1c', '#24416b', '#d9a441', '#5a6b4a', '#f4f4f4', '#6b3a1e', '#3f7fbf']);
      const named = []; o.traverse((m) => { if (m.isMesh) [].concat(m.material).forEach((x) => { if (/carpaint/i.test(x.name)) named.push(x); }); });
      o.traverse((m) => {
        if (!m.isMesh) return;
        m.material = [].concat(m.material).map((x) => { if (named.length ? !/carpaint/i.test(x.name) : /glass|window|decal|optic|light/i.test(x.name)) return x; const c = x.clone(); c.color.set(named.length ? paint : new THREE.Color(paint).lerp(new THREE.Color('#ffffff'), 0.45)); return c; });
        if (m.material.length === 1) m.material = m.material[0];
      });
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

  // people from the character pack drive the vehicles near the player (a pool of 24, moved around as you go)
  seatDriver(v) {
    let d = this.driverPool.pop();
    if (!d && this.driverCount < 24 && this.driverTpl.length) { d = new Rig(cloneSkinned(pick(this.driverTpl))); if (!d.ok) return; this.driverCount++; }
    if (!d) return;
    this.placeRig(v, d); v.driver = d;
  }
  // sit a rigged character on / in an open vehicle (used for traffic drivers and for the player)
  placeRig(v, d) {
    const [sx, sy, sz, wheel] = SEAT[v.type] || SEAT.cng;
    // fit the driver in: head below the roof (closed vehicles), seat a little right of centre (right-hand drive)
    const H = (v.boxH ??= new THREE.Box3().setFromObject(v.mesh.children[0]).max.y - v.mesh.position.y);
    const P = pedalOf(v);
    const sc = P ? 1.05 : v.type === 'bus' || v.type === 'truck' || v.type === 'ambulance' ? 1 : v.type === 'car' || v.type === 'police' ? 0.78 : wheel ? 0.88 : 0.95;
    d.root.scale.setScalar(sc);
    d.root.position.set(sx * v.halfW, sy, sz * v.halfLen); d.root.rotation.set(0, 0, 0);
    v.mesh.add(d.root); v.mesh.updateMatrixWorld(true);
    d.pose(0, 0, 0, false);
    for (const s of ['Left', 'Right']) { d.turn(s + 'UpLeg', ['x', wheel ? -1.45 : -1.2]); d.turn(s + 'Leg', ['x', wheel ? 1.45 : 1.3]); }
    d.aim(wheel ? -0.35 : -0.55, true);
    // after posing: move the body so the head sits just under the roof (or the rider sits on the saddle)
    d.root.updateMatrixWorld(true);
    const head = new THREE.Box3().setFromObject(d.root).max.y - v.mesh.position.y;
    const want = wheel ? H * 0.93 : ({ rickshaw: 1.05, bike: 0.85, cycle: 0.95 }[v.type] || 0.9) + 0.88 * sc;
    d.root.position.y += want - head;
    if (P) { // on the saddle: put the hips on it, lean forward, feet on the pedals
      d.turn('Spine', ['x', P.lean]); d.turn('Spine1');
      v.mesh.updateMatrixWorld(true); _m.copy(v.mesh.matrixWorld).invert();
      d.b.LeftUpLeg.b.getWorldPosition(_h); d.b.RightUpLeg.b.getWorldPosition(_k); _h.add(_k).multiplyScalar(0.5).applyMatrix4(_m);
      const k = v.mesh.children[0].scale.x;
      d.root.position.x += P.hip[0] * k - _h.x; d.root.position.y += P.hip[1] * k - _h.y; d.root.position.z += P.hip[2] * k - _h.z;
      d.root.updateMatrixWorld(true);
      for (const [side, sx] of [['Left', 1], ['Right', -1]]) { // each arm straight at its grip
        d.turn(side + 'Arm'); d.turn(side + 'ForeArm', ['x', -0.08]);
        d.b[side + 'Arm'].b.getWorldPosition(_h).applyMatrix4(_m); d.b[side + 'ForeArm'].b.getWorldPosition(_k).applyMatrix4(_m);
        _f.set(sx * P.grip[0] * k, P.grip[1] * k, P.grip[2] * k).sub(_h).normalize();
        d.turn(side + 'Arm', _aq.setFromUnitVectors(_k.sub(_h).normalize(), _f)); d.turn(side + 'ForeArm', ['x', -0.08]);
      }
      this.pedal(v, d, v.crank || 0);
    }
  }
  // feet on the pedals at crank angle a (two-bone IK in the side plane; legs that can't reach stretch toward the pedal)
  pedal(v, d, a) {
    const P = pedalOf(v); if (!P || !d.b.LeftLeg) return;
    _m.copy(v.mesh.matrixWorld).invert();
    const k = v.mesh.children[0].scale.x, cy = P.crank[0] * k, cz = P.crank[1] * k, r = P.r * k;
    for (const [side, ph] of [['Left', 0], ['Right', Math.PI]]) {
      d.turn(side + 'UpLeg'); d.turn(side + 'Leg'); // back to rest to measure
      d.b[side + 'UpLeg'].b.getWorldPosition(_h); d.b[side + 'Leg'].b.getWorldPosition(_k); d.b[side + 'Foot'].b.getWorldPosition(_f);
      const A = _h.distanceTo(_k), B = _k.distanceTo(_f);
      _h.applyMatrix4(_m);
      const ty = cy + Math.cos(a + ph) * r + 0.07, tz = cz + Math.sin(a + ph) * r - 0.04; // ankle sits above the pedal
      const dy = _h.y - ty, dz = tz - _h.z, D = Math.min(A + B - 0.005, Math.hypot(dy, dz));
      const hip = Math.atan2(dz, dy) + Math.acos(Math.min(1, (A * A + D * D - B * B) / (2 * A * D)));
      const knee = Math.PI - Math.acos(Math.max(-1, Math.min(1, (A * A + B * B - D * D) / (2 * A * B))));
      d.turn(side + 'UpLeg', ['x', -hip]); d.turn(side + 'Leg', ['x', knee]);
    }
  }
  seats(type) { return !!SEAT[type]; }
  dropDriver(v) { if (!v.driver) return; v.mesh.remove(v.driver.root); this.driverPool.push(v.driver); v.driver = null; }
  assignDrivers(p) {
    const near = this.vehicles.filter((v) => !v.player && !v.owned && !v.parked && SEAT[v.type] && Math.abs(v.pos.x - p.x) + Math.abs(v.pos.z - p.z) < 170)
      .sort((a, b) => Math.hypot(a.pos.x - p.x, a.pos.z - p.z) - Math.hypot(b.pos.x - p.x, b.pos.z - p.z)).slice(0, 24);
    const keep = new Set(near);
    for (const v of this.vehicles) if (v.driver && !keep.has(v)) this.dropDriver(v);
    for (const v of near) if (!v.driver) this.seatDriver(v);
  }
  // signals: [{ x, z, back, arms: [{ dx, dz, w, ph }] }], state(sig, phase) -> 'r' | 'y' | 'g'
  setSignals(list, state) {
    const grid = new Map(), key = (i, j) => i * 100000 + j;
    for (const S of list) { const k = key(Math.floor(S.x / 100), Math.floor(S.z / 100)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(S); }
    this.signals = {
      state,
      *near(x, z) { const i = Math.floor(x / 100), j = Math.floor(z / 100); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) yield* grid.get(key(i + a, j + b)) || []; },
    };
  }
  update(dt, t, player, peds, gates) {
    const V = this.vehicles;
    if ((this.driverT -= dt) <= 0) { this.driverT = 0.5; this.assignDrivers(player); }
    // keep the bubble around the player full
    for (let i = V.length - 1; i >= 0; i--) {
      const v = V[i];
      if (v.player || v.passenger || v.owned) continue;
      if (Math.hypot(v.pos.x - player.x, v.pos.z - player.z) > this.R + 40) { this.dropDriver(v); this.remove(v); V.splice(i, 1); }
    }
    for (let k = 0; k < 4 && V.length < this.count; k++) this.spawn(player.x, player.z, V.length < this.count * 0.5 ? 15 : this.R * 0.55, this.R);

    const closed = gates.filter((g) => g.closed);
    for (const v of V) {
      if (v.slide) { // shoved by a crash: slide and spin to a stop, then stay as a wreck
        const sl = v.slide, f = Math.min(1, dt * 2.2);
        v.pos.x += sl.vx * dt; v.pos.z += sl.vz * dt; v.yaw += sl.spin * dt;
        sl.vx -= sl.vx * f; sl.vz -= sl.vz * f; sl.spin -= sl.spin * f;
        v.fx = Math.sin(v.yaw); v.fz = Math.cos(v.yaw);
        v.mesh.position.set(v.pos.x, v.mesh.position.y, v.pos.z); v.mesh.rotation.y = v.yaw;
        if (Math.hypot(sl.vx, sl.vz) < 0.05 && Math.abs(sl.spin) < 0.02) v.slide = null;
      }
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
      // traffic signals: stop at the line on red (and on amber unless too close to stop)
      if (this.signals) for (const S of this.signals.near(v.pos.x, v.pos.z)) {
        const rx = v.pos.x - S.x, rz = v.pos.z - S.z, d = Math.hypot(rx, rz);
        if (d < S.back - 0.5 || d > S.back + look + 6 || Math.abs(v.pos.y) > 2) continue; // in the junction: clear it
        let arm = null, best = 0.85;
        for (const a of S.arms) { const c = (rx * a.dx + rz * a.dz) / d; if (c > best) { best = c; arm = a; } }
        if (!arm || fx * arm.dx + fz * arm.dz > -0.5) continue; // not on a signalled arm, or driving away
        const st = this.signals.state(S, arm.ph);
        if (st === 'g' || (st === 'y' && d - S.back < 6 + v.speed * 0.8)) continue;
        check({ x: S.x + arm.dx * (S.back - 1), z: S.z + arm.dz * (S.back - 1), y: 0, signal: true }, arm.w / 2 + 1);
      }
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
      if (v.driver && v.type === 'rickshaw' && v.speed > 0.1) { v.crank = (v.crank || 0) + v.speed * dt * 1.6; v.mesh.updateMatrixWorld(true); this.pedal(v, v.driver, v.crank); }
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
