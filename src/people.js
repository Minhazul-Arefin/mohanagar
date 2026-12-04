// Pedestrians walking the real street network around the player.
import * as THREE from 'three';
import { GeoBuilder } from './geo.js';
import { outfit, personUpper, legGeo, armGeo } from './models.js';
import { rng, rand, pick } from './util.js';
import { MAJOR } from './map.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Rig } from './rig.js';

export const PMAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
const KINDS = [['man', 0.36], ['man_lungi', 0.2], ['woman', 0.3], ['kid', 0.08], ['panjabi', 0.06]];
const randomKind = () => { let r = rng(); for (const [k, w] of KINDS) if ((r -= w) <= 0) return k; return 'man'; };
const geoCache = new Map();
const cached = (key, f) => { if (!geoCache.has(key)) geoCache.set(key, f()); return geoCache.get(key); };

export function makePerson(kind = randomKind()) {
  const o = outfit(kind);
  const b = new GeoBuilder(); personUpper(b, o);
  const group = new THREE.Group();
  const upper = new THREE.Mesh(b.build(), PMAT); upper.castShadow = true; group.add(upper);
  const leg = cached('l' + o.legs, () => legGeo(o.legs, o.skin));
  const arm = cached('a' + o.top + o.skin, () => armGeo(o.top, o.skin));
  const mk = (geo, x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); const m = new THREE.Mesh(geo, PMAT); m.castShadow = true; p.add(m); group.add(p); return p; };
  const legL = mk(leg, -0.09, 0.9), legR = mk(leg, 0.09, 0.9);
  const armL = mk(arm, -0.24, 1.45), armR = mk(arm, 0.24, 1.45);
  armL.rotation.z = -0.08; armR.rotation.z = 0.08;
  if (kind === 'kid') group.scale.setScalar(0.68);
  return { group, legL, legR, armL, armR, kind };
}

export class People {
  constructor(scene, map, opts = {}) {
    this.scene = scene; this.map = map; this.list = [];
    this.count = opts.count ?? 90; this.R = opts.radius ?? 140; this.o = {};
    this.templates = opts.templates || []; this.frame = 0;
  }
  offsetFor(e) {
    if (e.r.t === 'footway' || e.r.t === 'pedestrian') return { off: rand(-0.5, 0.5), y: 0.05 };
    if (MAJOR.has(e.r.t) && e.w >= 7) return { off: e.w / 2 + rand(0.7, 1.8), y: 0.17 };
    return { off: e.w / 2 - rand(0.3, 0.7), y: 0.07 };
  }
  spawn(px, pz, minR, maxR) {
    const W = this.map.edgesNear(px, pz, maxR, this.map.walk);
    if (!W.length) return;
    for (let t = 0; t < 30; t++) {
      const e = W[Math.floor(rng() * W.length)];
      const dir = rng() < 0.5 ? 1 : -1, s = rand(0, e.len), side = rng() < 0.5 ? 1 : -1;
      const o = this.map.sample(e, s, dir, this.o);
      const d = Math.hypot(o.x - px, o.z - pz);
      if (d < minR || d > maxR || this.map.restricted(o.x, o.z)) continue; // the bases are closed to the public
      let p;
      if (this.templates.length) { // rigged character from the model pack
        const rig = new Rig(cloneSkinned(pick(this.templates)));
        p = rig.ok ? { group: rig.root, rig, kind: 'npc' } : makePerson();
      } else p = makePerson();
      const { off, y } = this.offsetFor(e);
      const n = { ...p, e, dir, s, side, off, y, speed: p.kind === 'kid' ? rand(1.3, 1.7) : rand(1.0, 1.45), phase: rng() * 6, wait: 0, x: 0, z: 0 };
      this.track(n); n.x = n.tx; n.z = n.tz; n.group.position.set(n.x, y, n.z);
      this.scene.add(p.group); this.list.push(n);
      return n;
    }
  }
  // run away from (x, z) along the footpaths for a while
  scare(n, x, z, secs = 8) {
    n.baseSpeed ||= n.speed; n.speed = n.baseSpeed * 3.6; n.flee = secs; n.wait = 0;
    if ((x - n.x) * n.fx + (z - n.z) * n.fz > 0) { n.dir = -n.dir; n.s = n.e.len - n.s; this.track(n); } // heading toward it: turn round
  }
  panic(x, z, r) { for (const n of this.list) if (!n.down && Math.hypot(n.x - x, n.z - z) < r) this.scare(n, x, z, rand(6, 10)); }
  knock(n, x, z) { n.down = 3.5; n.fromX = x; n.fromZ = z; n.wait = 0; }
  track(n) {
    const o = this.map.sample(n.e, n.s, n.dir, this.o);
    const lx = o.dz, lz = -o.dx; // left of travel
    n.tx = o.x + lx * n.side * n.off; n.tz = o.z + lz * n.side * n.off;
    n.fx = o.dx; n.fz = o.dz;
  }
  next(n, traffic) {
    const node = n.dir > 0 ? n.e.b : n.e.a;
    let opts = (this.map.walk.out.get(node) || []).slice();
    const back = this.backOpts(node); // one-way streets are two-way on foot
    opts = opts.concat(back).filter((o) => o.e !== n.e);
    if (!opts.length) { n.dir = -n.dir; n.s = 0; n.side = -n.side; return; }
    const o = pick(opts);
    n.e = o.e; n.dir = o.dir; n.s = 0;
    const f = this.offsetFor(n.e); n.off = f.off; n.y = f.y;
    if (rng() < 0.25 && this.safe(n, traffic)) n.side = -n.side; // cross the street
    if (rng() < 0.08) n.wait = rand(1, 4);
  }
  backOpts(node) {
    if (!this.inbound) {
      this.inbound = new Map();
      for (const e of this.map.walk.edges) if (e.oneway) { if (!this.inbound.has(e.b)) this.inbound.set(e.b, []); this.inbound.get(e.b).push({ e, dir: -1 }); }
    }
    return this.inbound.get(node) || [];
  }
  safe(n, traffic) {
    for (const v of traffic.vehicles) {
      const dx = n.x - v.pos.x, dz = n.z - v.pos.z, d2 = dx * dx + dz * dz;
      if (d2 > 30 * 30 || v.pos.y > 2) continue;
      if (dx * v.fx + dz * v.fz > -3 && v.speed > 0.5) return false;
    }
    return true;
  }
  update(dt, t, player, traffic, gates) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const n = L[i];
      if (Math.hypot(n.x - player.x, n.z - player.z) > this.R + 30) { this.scene.remove(n.group); L.splice(i, 1); }
    }
    for (let k = 0; k < 3 && L.length < this.count; k++) this.spawn(player.x, player.z, L.length < this.count * 0.6 ? 6 : this.R * 0.6, this.R);
    const closed = gates.filter((g) => g.closed);
    this.frame++;
    for (const n of L) {
      // nearby people animate every frame, far ones every 3rd frame
      const near = Math.abs(n.x - player.x) + Math.abs(n.z - player.z) < 45, animate = near || (this.frame + (n.phase * 10 | 0)) % 4 === 0;
      const still = () => {
        if (n.rig) { n.amp = (n.amp || 0) * 0.85; if (animate) n.rig.pose(n.phase, n.amp, t + n.phase, false); return; }
        n.legL.rotation.x *= 0.8; n.legR.rotation.x *= 0.8; n.armL.rotation.x *= 0.8; n.armR.rotation.x *= 0.8;
      };
      if (n.down > 0) { // knocked over: lie, then get up and run
        n.down -= dt; n.group.rotation.order = 'YXZ';
        n.group.rotation.x += ((n.down > 0.6 ? -1.45 : 0) - n.group.rotation.x) * Math.min(1, dt * 7);
        if (n.down <= 0) { n.group.rotation.x = 0; this.scare(n, n.fromX, n.fromZ, 10); }
        continue;
      }
      if (n.flee > 0) { n.flee -= dt; if (n.flee <= 0) n.speed = n.baseSpeed; }
      if (n.wait > 0) { n.wait -= dt; still(); continue; }
      // stop for player and closed rail gates
      const px = player.x - n.x, pz = player.z - n.z;
      let blocked = px * n.fx + pz * n.fz > 0 && px * px + pz * pz < 1.0;
      for (const g of closed) {
        const gx = g.x - n.x, gz = g.z - n.z, d = Math.hypot(gx, gz);
        if (d < 9 && d > 2.5 && gx * n.fx + gz * n.fz > 0) blocked = true;
      }
      if (blocked) { still(); continue; }
      const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz);
      if (d < 1.2) {
        n.s += n.speed * dt;
        if (n.s > n.e.len) this.next(n, traffic);
        this.track(n);
      }
      const ddx = n.tx - n.x, ddz = n.tz - n.z, dd = Math.hypot(ddx, ddz);
      if (dd > 0.01) {
        const step = Math.min(dd, n.speed * dt * (dd > 2 ? 1.3 : 1));
        n.x += (ddx / dd) * step; n.z += (ddz / dd) * step;
        const want = Math.atan2(ddx, ddz);
        let diff = want - n.group.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        n.group.rotation.y += diff * Math.min(1, dt * 8);
      }
      if (n.rig) {
        n.phase += dt * n.speed * (n.flee > 0 ? 2.1 : 3.4);
        n.amp = (n.amp || 0) + ((n.flee > 0 ? 1 : 0.5) - (n.amp || 0)) * Math.min(1, dt * 6);
        if (animate) n.rig.pose(n.phase, n.amp, t + n.phase, false);
      } else {
        n.phase += dt * n.speed * 4.4;
        const sw = Math.sin(n.phase);
        n.legL.rotation.x = sw * 0.5; n.legR.rotation.x = -sw * 0.5;
        n.armL.rotation.x = -sw * 0.4; n.armR.rotation.x = sw * 0.4;
      }
      // footpath height only when actually on it
      const nr = this.map.nearestRoad(n.x, n.z);
      const y = nr && MAJOR.has(nr.seg.r.t) && nr.seg.r.w >= 7 && nr.d > 0.05 && nr.d < 2.4 ? 0.17 : nr && nr.d < 0 ? 0.07 : 0.02;
      n.group.position.set(n.x, n.group.position.y + (y - n.group.position.y) * Math.min(1, dt * 10), n.z);
    }
  }
}
