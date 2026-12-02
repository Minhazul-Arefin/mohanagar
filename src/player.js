// The player: a visible character with a third-person camera who can walk, drive any vehicle (F)
// or ride along as a passenger (G).
import * as THREE from 'three';
import { makePerson } from './people.js';

// per vehicle type: top speed (m/s), acceleration, steering, camera distance, camera height
const DRIVE = {
  car: { max: 26, acc: 7, turn: 1.7, cam: 7.5, h: 1.5 },
  bus: { max: 17, acc: 2.8, turn: 0.9, cam: 13, h: 3.3 },
  cng: { max: 15, acc: 3.6, turn: 1.9, cam: 6.5, h: 1.8 },
  rickshaw: { max: 7.5, acc: 1.6, turn: 1.6, cam: 6, h: 2.0 },
  bike: { max: 24, acc: 6.5, turn: 2.3, cam: 5, h: 1.5 },
};
// Procedural animation for a Mixamo-rigged body (axes measured from the rig; see tools/blender/character.py)
class Rig {
  constructor(src) {
    this.root = new THREE.Group();
    const m = src; m.rotation.x = Math.PI / 2; // the export lies on its back: stand it up
    this.root.add(m);
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const find = (n) => { let r = null; m.traverse((o) => { if (!r && o.isBone && o.name.endsWith(n)) r = o; }); return r; };
    this.b = {};
    for (const n of ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'Spine', 'Spine1', 'Neck', 'Head', 'LeftFoot', 'RightFoot']) {
      const b = find(n); if (b) this.b[n] = { b, rest: b.quaternion.clone() };
    }
    this.ok = !!(this.b.LeftUpLeg && this.b.LeftArm);
  }
  set(n, x = 0, z = 0, pre = 0) { // rest * Rx(pre) * Rx(x) * Rz(z)
    const e = this.b[n]; if (!e) return;
    e.b.quaternion.copy(e.rest); if (pre) e.b.rotateX(pre); if (x) e.b.rotateX(x); if (z) e.b.rotateZ(z);
  }
  // phase: walk cycle angle, amp: 0 idle .. 1 sprint, t: time, air: jumping
  pose(phase, amp, t, air) {
    const s = Math.sin(phase), c = Math.cos(phase), a = amp;
    const hip = air ? 0.5 : 0.6 * a, knee = air ? -0.9 : 0;
    this.set('LeftUpLeg', s * hip + (air ? 0.3 : 0)); this.set('RightUpLeg', -s * hip + (air ? 0.1 : 0));
    this.set('LeftLeg', knee || -(0.06 + a * 1.0 * Math.max(0, c))); this.set('RightLeg', knee || -(0.06 + a * 1.0 * Math.max(0, -c)));
    this.set('LeftFoot', a * 0.25 * Math.max(0, -c)); this.set('RightFoot', a * 0.25 * Math.max(0, c));
    const down = 1.38 - a * 0.12, swing = 0.55 * a + 0.03, breathe = Math.sin(t * 1.6) * 0.025 * (1 - a);
    this.set('LeftArm', down + breathe, -s * swing, 0); this.set('RightArm', down + breathe, -s * swing, 0);
    this.set('LeftForeArm', 0, 0.22 + a * 0.55); this.set('RightForeArm', 0, -(0.22 + a * 0.55));
    this.set('Spine', 0.04 + a * 0.12 + Math.sin(phase * 2) * 0.02 * a);
    this.set('Spine1', breathe * 0.6);
    this.set('Head', -0.04 - a * 0.08, Math.sin(t * 0.37) * 0.06 * (1 - a));
  }
}

const NAME = { car: 'car', bus: 'bus', cng: 'CNG', rickshaw: 'rickshaw', bike: 'motorbike' };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Player {
  constructor(o) {
    Object.assign(this, o); // scene, camera, city, map, traffic, people, train, sound, keys, x, z, yaw
    this.pos = new THREE.Vector3(o.x, o.y ?? 0.2, o.z);
    this.vy = 0; this.onGround = true;
    this.pitch = o.pitch ?? -0.22; this.face = o.yaw + Math.PI;
    this.rig = o.body ? new Rig(o.body) : null;
    if (this.rig && this.rig.ok) this.av = { group: this.rig.root };
    else { this.rig = null; this.av = makePerson('man'); }
    this.scene.add(this.av.group);
    this.phase = 0; this.mode = 'walk'; this.veh = null; this.fp = false; this.mouseIdle = 9;
    this.bound = [this.map.half[0] + 40, this.map.half[1] + 40]; this.edgeT = 0;
    this.camPos = new THREE.Vector3(); this.camTarget = new THREE.Vector3();
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0022; this.pitch -= dy * 0.0022;
    this.pitch = Math.max(this.fp ? -1.4 : -1.2, Math.min(this.fp ? 1.4 : 0.45, this.pitch));
    this.mouseIdle = 0;
  }

  nearest(ok) {
    let best = null, bd = 1e9;
    for (const v of this.traffic.vehicles) {
      if (!ok(v)) continue;
      const d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z) - v.halfLen * 0.6;
      if (d < 2.6 && Math.abs(v.pos.y - this.pos.y) < 2 && d < bd) { bd = d; best = v; }
    }
    return best;
  }
  canDrive() { return this.mode === 'walk' ? this.nearest((v) => !v.passenger) : null; }
  canRide() { return this.mode === 'walk' ? this.nearest((v) => !v.player && !v.parked && !v.passenger && v.type !== 'bike') : null; }

  key(code) {
    if (code === 'KeyV') { this.fp = !this.fp; this.pitch = Math.max(-1.2, Math.min(0.45, this.pitch)); }
    if (code === 'KeyF') {
      if (this.mode === 'drive') this.leave(true);
      else if (this.mode === 'ride') this.leave(false);
      else { const v = this.canDrive(); if (v) this.enter(v); }
    }
    if (code === 'KeyG') {
      if (this.mode === 'ride') this.leave(false);
      else if (this.mode === 'walk') { const v = this.canRide(); if (v) this.ride(v); }
    }
    if (code === 'KeyH' && this.mode === 'drive') this.sound.play(this.veh.horn, this.veh.pos.x, this.veh.pos.z);
  }

  enter(v) {
    v.player = true; v.parked = false; v.passenger = false;
    if (v.mesh.isGroup && v.mesh.children[1] && !v.crewOff) { v.mesh.children[1].visible = false; v.crewOff = true; } // driver steps out
    this.veh = v; this.mode = 'drive'; this.av.group.visible = false;
    this.yaw = v.yaw + Math.PI; this.pitch = -0.18; this.mouseIdle = 9;
  }
  ride(v) {
    v.passenger = true; this.veh = v; this.mode = 'ride'; this.av.group.visible = false;
    this.yaw = v.yaw + Math.PI; this.mouseIdle = 9;
  }
  leave(park) {
    const v = this.veh;
    if (park) { v.player = false; v.parked = true; v.speed = 0; } else v.passenger = false;
    // step out on the left (kerb) side
    const lx = v.fz, lz = -v.fx;
    this.pos.set(v.pos.x + lx * (v.halfW + 0.7), v.pos.y, v.pos.z + lz * (v.halfW + 0.7));
    this.city.collide(this.pos, 0.3);
    this.face = v.yaw; this.mode = 'walk'; this.veh = null; this.av.group.visible = true;
  }

  update(dt, started) {
    this.mouseIdle += dt;
    if (this.mode === 'walk') this.walk(dt, started);
    else if (this.mode === 'drive') this.drive(dt, started);
    else { if (!this.traffic.vehicles.includes(this.veh)) { this.mode = 'walk'; this.av.group.visible = true; } else this.pos.copy(this.veh.pos); }
    this.updateCamera(dt);
  }

  walk(dt, started) {
    const k = this.keys, p = this.pos;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let mx = 0, mz = 0;
    if (started) {
      const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
      const r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
      mx = fx * f + rx * r; mz = fz * f + rz * r;
    }
    const len = Math.hypot(mx, mz), ox = p.x, oz = p.z;
    const sp = k.ShiftLeft || k.ShiftRight ? 7.5 : 3.2;
    if (len > 0) {
      p.x += (mx / len) * sp * dt; p.z += (mz / len) * sp * dt;
      this.face += wrap(Math.atan2(mx, mz) - this.face) * Math.min(1, dt * 10);
    }
    this.city.collide(p, 0.3);
    this.traffic.pushOut(p, 0.3);
    this.train.pushOut(p);
    for (const n of this.people.list) {
      const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz);
      if (d < 0.55 && d > 0.001 && Math.abs(p.y - n.group.position.y) < 1.5) { p.x = n.x + (dx / d) * 0.55; p.z = n.z + (dz / d) * 0.55; }
    }
    if (p.y > 1.2 && this.onGround && !this.map.deckAt(p.x, p.z, p.y)) { p.x = ox; p.z = oz; } // flyover parapet
    if (p.y < 1 && this.inWater && this.inWater(p.x, p.z)) { p.x = ox; p.z = oz; } // river / lakes
    this.softEdge(p, dt);
    const g = this.city.groundAt(p.x, p.z, p.y).y;
    if (k.Space && this.onGround && started) { this.vy = 5; this.onGround = false; }
    if (this.onGround) p.y += (g - p.y) * Math.min(1, dt * 15);
    else { this.vy -= 14 * dt; p.y += this.vy * dt; if (p.y <= g) { p.y = g; this.vy = 0; this.onGround = true; } }
    // character animation
    const a = this.av, moving = len > 0 && this.onGround;
    if (moving) this.phase += dt * sp * (this.rig ? 2.1 : 2.6);
    if (this.rig) {
      this.amp = (this.amp || 0) + ((moving ? (sp > 5 ? 1 : 0.55) : 0) - (this.amp || 0)) * Math.min(1, dt * 8);
      this.t = (this.t || 0) + dt;
      this.rig.pose(this.phase, this.amp, this.t, !this.onGround);
      a.group.position.set(p.x, p.y + (moving ? Math.abs(Math.cos(this.phase)) * 0.035 * this.amp : 0), p.z);
      a.group.rotation.y = this.face; a.group.visible = !this.fp;
      return;
    }
    const sw = moving ? Math.sin(this.phase) * (sp > 5 ? 0.85 : 0.5) : 0;
    a.legL.rotation.x += (sw - a.legL.rotation.x) * Math.min(1, dt * 12); a.legR.rotation.x += (-sw - a.legR.rotation.x) * Math.min(1, dt * 12);
    a.armL.rotation.x += (-sw * 0.8 - a.armL.rotation.x) * Math.min(1, dt * 12); a.armR.rotation.x += (sw * 0.8 - a.armR.rotation.x) * Math.min(1, dt * 12);
    a.group.position.set(p.x, p.y + (moving ? Math.abs(Math.cos(this.phase)) * 0.04 : 0), p.z);
    a.group.rotation.y = this.face;
    a.group.visible = !this.fp;
  }

  drive(dt, started) {
    const v = this.veh, P = DRIVE[v.type] || DRIVE.car, k = started ? this.keys : {};
    const thr = k.KeyW || k.ArrowUp, brk = k.KeyS || k.ArrowDown;
    const st = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0);
    if (thr) v.speed += (v.speed < 0 ? 12 : P.acc * (1 - Math.max(0, v.speed) / P.max * 0.6)) * dt;
    else if (brk) v.speed -= (v.speed > 0.3 ? 14 : P.acc * 0.6) * dt;
    else v.speed -= v.speed * Math.min(1, 0.35 * dt) + Math.sign(v.speed) * Math.min(Math.abs(v.speed), 0.4 * dt);
    if (k.Space) v.speed *= Math.max(0, 1 - 3 * dt);
    v.speed = Math.max(-P.max * 0.3, Math.min(P.max, v.speed));
    const grip = Math.min(1, Math.abs(v.speed) / 4) * (1 - Math.min(0.55, Math.abs(v.speed) / P.max * 0.55));
    v.yaw += st * P.turn * grip * Math.sign(v.speed || 1) * dt;
    v.fx = Math.sin(v.yaw); v.fz = Math.cos(v.yaw);
    const ox = v.pos.x, oz = v.pos.z;
    v.pos.x += v.fx * v.speed * dt; v.pos.z += v.fz * v.speed * dt;
    // crash into buildings / pillars: three circles along the body
    let hit = false;
    const reach = Math.max(0, v.halfLen - v.halfW);
    for (const s of [-1, 0, 1]) {
      const q = { x: v.pos.x + v.fx * s * reach, z: v.pos.z + v.fz * s * reach, y: v.pos.y + 0.5 }, bx = q.x, bz = q.z;
      this.city.collide(q, v.halfW);
      if (q.x !== bx || q.z !== bz) { v.pos.x += q.x - bx; v.pos.z += q.z - bz; hit = true; }
    }
    // bump other vehicles
    for (const o of this.traffic.vehicles) {
      if (o === v || Math.abs(o.pos.x - v.pos.x) > 12 || Math.abs(o.pos.z - v.pos.z) > 12 || Math.abs(o.pos.y - v.pos.y) > 2) continue;
      for (const s of [-1, 0, 1]) {
        const cx = v.pos.x + v.fx * s * reach, cz = v.pos.z + v.fz * s * reach;
        const dx = cx - o.pos.x, dz = cz - o.pos.z, a = dx * o.fx + dz * o.fz, b = dx * o.fz - dz * o.fx;
        const ea = o.halfLen + v.halfW, eb = o.halfW + v.halfW;
        if (Math.abs(a) < ea && Math.abs(b) < eb) {
          const pa = ea - Math.abs(a), pb = eb - Math.abs(b);
          if (pa < pb) { const sg = Math.sign(a) || 1; v.pos.x += o.fx * sg * pa; v.pos.z += o.fz * sg * pa; }
          else { const sg = Math.sign(b) || 1; v.pos.x += o.fz * sg * pb; v.pos.z -= o.fx * sg * pb; }
          hit = true;
        }
      }
    }
    // people jump out of the way
    for (const n of this.people.list) {
      const dx = n.x - v.pos.x, dz = n.z - v.pos.z;
      if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
      const a = dx * v.fx + dz * v.fz, b = dx * v.fz - dz * v.fx;
      if (Math.abs(a) < v.halfLen + 1.2 && Math.abs(b) < v.halfW + 0.6 && Math.abs(v.speed) > 0.5) {
        const s = Math.sign(b) || 1, push = v.halfW + 0.9 - Math.abs(b);
        n.x += v.fz * s * push; n.z -= v.fx * s * push; n.wait = 1.2;
      }
    }
    // flyover parapets / map edge
    if (v.pos.y > 1.2 && !this.map.deckAt(v.pos.x, v.pos.z, v.pos.y)) { v.pos.x = ox; v.pos.z = oz; hit = true; }
    if (v.pos.y < 1 && this.inWater && this.inWater(v.pos.x + v.fx * v.halfLen, v.pos.z + v.fz * v.halfLen)) { v.pos.x = ox; v.pos.z = oz; hit = true; }
    if (this.softEdge(v.pos, dt)) v.speed *= 1 - Math.min(1, dt * 3);
    if (hit) { if (Math.abs(v.speed) > 6) this.sound.play('bus', v.pos.x, v.pos.z); v.speed *= 0.35; }
    // follow the ground (and the flyover ramps)
    const g = this.city.groundAt(v.pos.x, v.pos.z, v.pos.y).y;
    v.pos.y += (g - v.pos.y) * Math.min(1, dt * 12);
    const gf = this.city.groundAt(v.pos.x + v.fx * v.halfLen, v.pos.z + v.fz * v.halfLen, v.pos.y).y;
    const gb = this.city.groundAt(v.pos.x - v.fx * v.halfLen, v.pos.z - v.fz * v.halfLen, v.pos.y).y;
    v.mesh.position.set(v.pos.x, v.pos.y + (v.pos.y < 0.3 ? 0.1 : 0.03), v.pos.z);
    v.mesh.rotation.y = v.yaw; v.mesh.rotation.x = -Math.atan2(gf - gb, 2 * v.halfLen);
    this.pos.copy(v.pos);
  }

  // past the rivers: ease back toward the city instead of hitting an invisible wall
  softEdge(p, dt) {
    const [bx, bz] = this.bound, ox = Math.abs(p.x) - bx, oz = Math.abs(p.z) - bz;
    this.edgeT = Math.max(0, this.edgeT - dt);
    if (ox <= 0 && oz <= 0) return false;
    if (ox > 0) p.x -= Math.sign(p.x) * Math.min(ox, ox * dt * 4 + 0.05);
    if (oz > 0) p.z -= Math.sign(p.z) * Math.min(oz, oz * dt * 4 + 0.05);
    this.edgeT = 3;
    return true;
  }

  updateCamera(dt) {
    const cam = this.camera, T = this.camTarget;
    if (this.mode === 'walk') { T.set(this.pos.x, this.pos.y + 1.55, this.pos.z); }
    else {
      const v = this.veh, P = DRIVE[v.type] || DRIVE.car;
      T.set(v.mesh.position.x, v.mesh.position.y + P.h * 0.75, v.mesh.position.z);
      // swing back behind the vehicle when the mouse is left alone
      if (this.mouseIdle > 1.2 && Math.abs(v.speed) > 1.5) this.yaw += wrap(v.yaw + Math.PI - this.yaw) * Math.min(1, dt * 2.2);
    }
    if (this.fp) {
      if (this.mode === 'walk') cam.position.set(this.pos.x, this.pos.y + 1.62, this.pos.z);
      else { const v = this.veh, P = DRIVE[v.type] || DRIVE.car; cam.position.set(v.mesh.position.x + v.fx * v.halfLen * 0.15, v.mesh.position.y + P.h * 0.72, v.mesh.position.z + v.fz * v.halfLen * 0.15); }
      cam.rotation.set(this.pitch, this.yaw, 0);
      return;
    }
    const dist = this.mode === 'walk' ? 3.8 : (DRIVE[this.veh.type] || DRIVE.car).cam;
    const cp = Math.cos(this.pitch), fx = -Math.sin(this.yaw) * cp, fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * cp;
    // pull the camera in if a building is in the way
    let d = dist;
    for (let i = 1; i <= 14; i++) {
      const s = (dist * i) / 14, x = T.x - fx * s, y = T.y - fy * s, z = T.z - fz * s;
      if (this.city.insideBuilding(x, z, y)) { d = Math.max(0.8, s - dist / 14); break; }
    }
    let cx = T.x - fx * d, cy = T.y - fy * d, cz = T.z - fz * d;
    cy = Math.max(cy, this.city.groundAt(cx, cz, T.y - 1.5).y + 0.35);
    cam.position.set(cx, cy, cz);
    cam.lookAt(T);
  }

  hint() {
    if (this.edgeT > 0) return '🌊 You have reached the edge of Mohanagar — the rivers ring the city. Turn back!';
    if (this.mode === 'drive') {
      const kmh = Math.round(Math.abs(this.veh.speed) * 3.6);
      return `🚗 Driving ${NAME[this.veh.type] || 'vehicle'} · ${kmh} km/h · F get out · H horn · Space handbrake`;
    }
    if (this.mode === 'ride') return `🪑 Riding a ${NAME[this.veh.type] || 'vehicle'} · G get off`;
    const d = this.canDrive(), r = this.canRide();
    if (d || r) return [d && `F drive ${NAME[d.type]}`, r && `G ride ${NAME[r.type]} as passenger`].filter(Boolean).join(' · ');
    return '';
  }
}
