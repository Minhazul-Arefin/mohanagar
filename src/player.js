// The player: a visible character with a third-person camera who can walk, drive any vehicle (F)
// or ride along as a passenger (G).
import * as THREE from 'three';
import { makePerson } from './people.js';
import { Rig } from './rig.js';

// per vehicle type: top speed (m/s), acceleration, steering, camera distance, camera height
// per vehicle type: top speed (m/s), acceleration, braking, steering, tyre grip, mass (kg), body roll, camera
export const DRIVE = {
  car: { max: 42, acc: 7.5, brake: 15, turn: 1.7, grip: 7, mass: 1300, roll: 0.07, cam: 7.5, h: 1.5 },
  bus: { max: 23, acc: 2.8, brake: 9, turn: 0.9, grip: 5, mass: 9000, roll: 0.06, cam: 13, h: 3.3 },
  truck: { max: 24, acc: 2.6, brake: 9, turn: 0.95, grip: 5, mass: 8000, roll: 0.06, cam: 12, h: 3.0 },
  ambulance: { max: 33, acc: 5, brake: 13, turn: 1.3, grip: 6, mass: 3000, roll: 0.08, cam: 9, h: 2.4 },
  police: { max: 45, acc: 8.5, brake: 16, turn: 1.8, grip: 7.5, mass: 1500, roll: 0.06, cam: 7.5, h: 1.5 },
  cycle: { max: 6.5, acc: 1.6, brake: 6, turn: 2.0, grip: 7, mass: 90, roll: 0.4, cam: 4.5, h: 1.4 },
  cng: { max: 15, acc: 3.6, brake: 10, turn: 1.9, grip: 6, mass: 450, roll: 0.1, cam: 6.5, h: 1.8 },
  rickshaw: { max: 7.5, acc: 1.6, brake: 6, turn: 1.6, grip: 5, mass: 180, roll: 0.08, cam: 6, h: 2.0 },
  bike: { max: 33, acc: 7, brake: 14, turn: 2.3, grip: 8, mass: 200, roll: 0.5, cam: 5, h: 1.5 },
};
const NAME = { car: 'car', bus: 'bus', truck: 'truck', ambulance: 'ambulance', police: 'police car', cng: 'CNG', rickshaw: 'rickshaw', bike: 'motorbike', cycle: 'bicycle' };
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

  // change clothes: swap to another rigged character body
  setBody(src) {
    const rig = new Rig(src); if (!rig.ok) return false;
    this.scene.remove(this.av.group); this.rig = rig; this.av = { group: rig.root }; this.scene.add(rig.root);
    rig.root.visible = this.mode === 'walk';
    return true;
  }
  look(dx, dy) {
    this.yaw -= dx * 0.0022; this.pitch -= dy * 0.0022;
    const fly = this.mode === 'fly'; // flying: the camera is the aim the nose follows, so it may look up as far as down
    this.pitch = Math.max(this.fp ? -1.4 : fly ? -0.7 : -1.2, Math.min(this.fp ? 1.4 : fly ? 0.7 : 0.45, this.pitch));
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
    if (code === 'KeyF' && this.mode === 'walk' && !this.veh) { const p = this.nearPlane(); if (p) { this.board(p); return; } }
    if (code === 'KeyF' && this.mode === 'fly' && this.plane.ground && this.plane.speed < 6) { this.unboard(); return; }
    if (code === 'KeyR' && this.mode === 'fly' && !this.plane.heli && this.plane.ground) { this.lineUp(); return; }
    if (code === 'KeyH' && this.mode === 'drive') this.sound.play(this.veh.horn, this.veh.pos.x, this.veh.pos.z);
  }

  enter(v) {
    v.player = true; v.parked = false; v.passenger = false; v.slide = null;
    if (v.driver) this.traffic.dropDriver(v); // the driver gets out
    v.vx = v.fx * v.speed; v.vz = v.fz * v.speed; v.yawRate = 0;
    const crew = v.mesh.getObjectByName('crew'); if (crew && !v.crewOff) { crew.visible = false; v.crewOff = true; } // driver steps out (cars have none: their children[1] is the lights)
    this.veh = v; this.mode = 'drive'; this.av.group.visible = false;
    if (this.rig && this.traffic.seats(v.type)) { this.traffic.placeRig(v, this.rig); this.av.group.visible = true; this.seated = v; } // you sit on bikes, CNGs, rickshaws
    this.yaw = v.yaw + Math.PI; this.pitch = -0.18; this.mouseIdle = 9;
  }
  ride(v) {
    v.passenger = true; this.veh = v; this.mode = 'ride'; this.av.group.visible = false;
    this.yaw = v.yaw + Math.PI; this.mouseIdle = 9;
  }
  leave(park) {
    const v = this.veh;
    if (this.seated) { // get off: back on your feet
      const r = this.rig.root; this.seated.mesh.remove(r); r.scale.setScalar(1); r.rotation.set(0, 0, 0); this.scene.add(r); this.seated = null;
    }
    if (park) { v.player = false; v.parked = true; v.speed = 0; const sp = Math.hypot(v.vx || 0, v.vz || 0); if (sp > 1) v.slide = { vx: v.vx, vz: v.vz, spin: 0 }; v.vx = v.vz = 0; } else v.passenger = false;
    // step out on the left (kerb) side
    const lx = v.fz, lz = -v.fx;
    this.pos.set(v.pos.x + lx * (v.halfW + 0.7), v.pos.y, v.pos.z + lz * (v.halfW + 0.7));
    this.city.collide(this.pos, 0.3);
    this.face = v.yaw; this.mode = 'walk'; this.veh = null; this.av.group.visible = true;
  }

  update(dt, started) {
    this.mouseIdle += dt;
    if (this.mode === 'fly') { this.fly(dt, started); this.updateCamera(dt); return; }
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
    const sp = this.aimLock ? 2.6 : k.ShiftLeft || k.ShiftRight ? 7.5 : 3.2;
    if (len > 0) { p.x += (mx / len) * sp * dt; p.z += (mz / len) * sp * dt; }
    if (this.aimLock) this.face += wrap(Math.atan2(fx, fz) - this.face) * Math.min(1, dt * 18); // face where you aim, strafe
    else if (len > 0) this.face += wrap(Math.atan2(mx, mz) - this.face) * Math.min(1, dt * 10);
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
      if (this.postPose) this.postPose(this.rig);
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
    const thr = k.KeyW || k.ArrowUp, brk = k.KeyS || k.ArrowDown, hb = !!k.Space;
    const st = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0);
    if (v.vx === undefined) { v.vx = v.fx * v.speed; v.vz = v.fz * v.speed; v.yawRate = 0; }
    // velocity in the car's frame: forward / sideways (r = the car's left)
    let fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    let vf = v.vx * fx + v.vz * fz, vl = v.vx * fz - v.vz * fx;
    const vf0 = vf;
    // engine, brakes, drag, rolling resistance
    // engine pulls strongly in low gears and fades toward top speed (≈150 km/h for cars)
    if (thr) vf += (vf < -0.5 ? 14 : P.acc * Math.max(0, 1 - 0.85 * Math.pow(Math.max(0, vf) / P.max, 2))) * dt;
    else if (brk) vf -= (vf > 0.5 ? P.brake : P.acc * 0.6) * dt;
    vf -= vf * (0.01 + Math.abs(vf) * 0.0006) * dt + Math.sign(vf) * Math.min(Math.abs(vf), (thr || brk ? 0.15 : 0.7) * dt);
    if (hb) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 5 * dt);
    vf = Math.max(-P.max * 0.35, Math.min(P.max, vf));
    // steering: yaw rate builds up, weaker at high speed; the handbrake lets the tail swing out
    const sp = Math.abs(vf), steerK = Math.min(1, sp / 4) * (1 - Math.min(0.5, (sp / P.max) * 0.5));
    const want = st * P.turn * steerK * Math.sign(vf || 1) * (hb ? 1.6 : 1);
    v.yawRate += (want - v.yawRate) * Math.min(1, dt * (hb ? 3.5 : 7));
    v.yaw += v.yawRate * dt;
    // the momentum mostly follows the nose; fast corners and handbrake turns slide outward
    vl -= v.yawRate * vf * (hb ? 0.55 : 0.08 * Math.max(0, sp / P.max - 0.35)) * dt;
    vl -= vl * Math.min(1, (hb ? 1.4 : P.grip) * dt);           // tyre grip kills the slide
    fx = Math.sin(v.yaw); fz = Math.cos(v.yaw);
    v.vx = fx * vf + fz * vl; v.vz = fz * vf - fx * vl;
    v.fx = fx; v.fz = fz; v.speed = vf;
    if (this.seated === v && v.type === 'rickshaw' && vf > 0.1) { v.crank = (v.crank || 0) + vf * dt * 1.6; v.mesh.updateMatrixWorld(true); this.traffic.pedal(v, this.rig, v.crank); }
    const ox = v.pos.x, oz = v.pos.z;
    v.pos.x += v.vx * dt; v.pos.z += v.vz * dt;
    // walls / pillars: push out, bounce off, lose speed, spin on glancing hits
    let impact = 0, nX = 0, nZ = 0;
    const reach = Math.max(0, v.halfLen - v.halfW);
    for (const s of [-1, 0, 1]) {
      const q = { x: v.pos.x + fx * s * reach, z: v.pos.z + fz * s * reach, y: v.pos.y + 0.5 }, bx = q.x, bz = q.z;
      this.city.collide(q, v.halfW);
      if (q.x !== bx || q.z !== bz) { v.pos.x += q.x - bx; v.pos.z += q.z - bz; nX += q.x - bx; nZ += q.z - bz; v.yawRate += s * Math.sign((q.x - bx) * fz - (q.z - bz) * fx) * 0.15; }
    }
    if (nX || nZ) {
      const L = Math.hypot(nX, nZ); nX /= L; nZ /= L;
      const into = v.vx * nX + v.vz * nZ;
      if (into < 0) { v.vx -= 1.3 * into * nX; v.vz -= 1.3 * into * nZ; v.vx *= 0.85; v.vz *= 0.85; impact = Math.max(impact, -into); }
    }
    // other vehicles: momentum exchange by mass; hit cars get shoved and slide (and stay put)
    for (const o of this.traffic.vehicles) {
      if (o === v || Math.abs(o.pos.x - v.pos.x) > 12 || Math.abs(o.pos.z - v.pos.z) > 12 || Math.abs(o.pos.y - v.pos.y) > 2) continue;
      for (const s of [-1, 0, 1]) {
        const cx = v.pos.x + fx * s * reach, cz = v.pos.z + fz * s * reach;
        const dx = cx - o.pos.x, dz = cz - o.pos.z, a = dx * o.fx + dz * o.fz, b = dx * o.fz - dz * o.fx;
        const ea = o.halfLen + v.halfW, eb = o.halfW + v.halfW;
        if (Math.abs(a) >= ea || Math.abs(b) >= eb) continue;
        const pa = ea - Math.abs(a), pb = eb - Math.abs(b);
        let mx, mz, pen;
        if (pa < pb) { const sg = Math.sign(a) || 1; mx = o.fx * sg; mz = o.fz * sg; pen = pa; } else { const sg = Math.sign(b) || 1; mx = o.fz * sg; mz = -o.fx * sg; pen = pb; }
        const m1 = P.mass, m2 = (DRIVE[o.type] || DRIVE.car).mass;
        v.pos.x += mx * pen * (m2 / (m1 + m2)); v.pos.z += mz * pen * (m2 / (m1 + m2));
        o.pos.x -= mx * pen * (m1 / (m1 + m2)); o.pos.z -= mz * pen * (m1 / (m1 + m2));
        const ovx = o.slide ? o.slide.vx : o.parked ? 0 : o.fx * o.speed, ovz = o.slide ? o.slide.vz : o.parked ? 0 : o.fz * o.speed;
        const rel = (v.vx - ovx) * mx + (v.vz - ovz) * mz;
        if (rel < 0) {
          const J = (-(1 + 0.25) * rel) / (1 / m1 + 1 / m2);
          v.vx += (J / m1) * mx; v.vz += (J / m1) * mz;
          if (!o.owned || o.parked) {
            o.slide = { vx: ovx - (J / m2) * mx, vz: ovz - (J / m2) * mz, spin: (Math.random() - 0.5) * Math.min(3, -rel * 0.3) };
            o.parked = true; o.speed = 0; // it's a wreck now: stays where it ends up (you can take it with F)
          }
          impact = Math.max(impact, -rel);
        }
        break;
      }
    }
    // people: knocked over at speed, otherwise they step aside
    for (const n of this.people.list) {
      const dx = n.x - v.pos.x, dz = n.z - v.pos.z;
      if (Math.abs(dx) > 8 || Math.abs(dz) > 8 || n.down > 0) continue;
      const a = dx * fx + dz * fz, b = dx * fz - dz * fx;
      if (Math.abs(a) < v.halfLen + 0.5 && Math.abs(b) < v.halfW + 0.4) {
        const s = Math.sign(b) || 1;
        if (Math.abs(vf) > 3.5 && this.people.knock) { this.people.knock(n, v.pos.x, v.pos.z); n.x += fz * s * 1.2 + fx * 0.8; n.z -= fx * s * 1.2 - fz * 0.8; v.vx *= 0.93; v.vz *= 0.93; this.sound.play('hit', n.x, n.z); }
        else if (Math.abs(vf) > 0.5) { const push = v.halfW + 0.9 - Math.abs(b); n.x += fz * s * push; n.z -= fx * s * push; n.wait = 1.2; }
      }
    }
    // flyover parapets, rivers, map edge
    if ((v.pos.y > 1.2 && !this.map.deckAt(v.pos.x, v.pos.z, v.pos.y)) || (v.pos.y < 1 && this.inWater && this.inWater(v.pos.x + fx * v.halfLen, v.pos.z + fz * v.halfLen))) {
      v.pos.x = ox; v.pos.z = oz; impact = Math.max(impact, Math.hypot(v.vx, v.vz)); v.vx *= -0.2; v.vz *= -0.2;
    }
    if (this.softEdge(v.pos, dt)) { v.vx *= 1 - Math.min(1, dt * 3); v.vz *= 1 - Math.min(1, dt * 3); }
    if (impact > 2.5) { this.sound.play('hit', v.pos.x, v.pos.z); this.shake = Math.min(0.6, (this.shake || 0) + impact * 0.04); if (impact > 9) this.sound.play('bus', v.pos.x, v.pos.z); }
    // follow the ground (and the flyover ramps)
    const g = this.city.groundAt(v.pos.x, v.pos.z, v.pos.y).y;
    v.pos.y += (g - v.pos.y) * Math.min(1, dt * 12);
    const gf = this.city.groundAt(v.pos.x + fx * v.halfLen, v.pos.z + fz * v.halfLen, v.pos.y).y;
    const gb = this.city.groundAt(v.pos.x - fx * v.halfLen, v.pos.z - fz * v.halfLen, v.pos.y).y;
    // suspension feel: lean out of corners (bikes lean in), squat when accelerating, dive when braking
    const latA = v.yawRate * vf, lonA = (vf - vf0) / Math.max(dt, 1e-3);
    const rollT = v.type === 'bike' || v.type === 'cycle' ? Math.max(-0.5, Math.min(0.5, -latA * 0.035)) : Math.max(-P.roll, Math.min(P.roll, latA * 0.012));
    const pitchT = Math.max(-0.05, Math.min(0.05, -lonA * 0.006));
    v.roll = (v.roll || 0) + (rollT - (v.roll || 0)) * Math.min(1, dt * 6);
    v.pitchA = (v.pitchA || 0) + (pitchT - (v.pitchA || 0)) * Math.min(1, dt * 5);
    v.mesh.position.set(v.pos.x, v.pos.y + (v.pos.y < 0.3 ? 0.1 : 0.03), v.pos.z);
    v.mesh.rotation.order = 'YXZ'; v.mesh.rotation.y = v.yaw;
    v.mesh.rotation.x = -Math.atan2(gf - gb, 2 * v.halfLen) + v.pitchA; v.mesh.rotation.z = v.roll;
    this.pos.copy(v.pos);
  }

  // ---------- flying: walk up to an aircraft at the airport and press F ----------
  nearPlane() { return (this.planes || []).find((p) => Math.hypot(p.mesh.position.x - this.pos.x, p.mesh.position.z - this.pos.z) < 14) || null; }
  board(p) { this.plane = p; p.speed = 0; p.thr = 0; p.pitch = 0; p.roll = 0; p.vf = 0; p.vy = 0; p.ground = true; p.yaw = p.mesh.rotation.y; this.mode = 'fly'; this.av.group.visible = false; this.yaw = p.yaw + Math.PI; this.pitch = 0; }
  unboard() { const p = this.plane; p.active = false; this.mode = 'walk'; this.av.group.visible = true; this.pos.set(p.mesh.position.x + Math.cos(p.yaw) * 7, 0.2, p.mesh.position.z - Math.sin(p.yaw) * 7); this.plane = null; }
  // arcade flight: W/S throttle; the nose follows the mouse (where the camera looks); or A/D bank & turn, ↑/↓ nose
  // up/down (the keys win while held, and the camera follows the plane). Lift off above ~160 km/h
  // R on the ground: taxi straight to the nearest runway end, lined up along the runway with nothing ahead, full throttle
  lineUp() {
    const p = this.plane, m = p.mesh, x = m.position.x, z = m.position.z; let best = null;
    for (const r of (this.map.aero || []).filter((a) => a.k === 'runway')) {
      const P = r.pts, L = P.length;
      for (const [a, b] of [[P[0], P[Math.min(L - 1, 3)]], [P[L - 1], P[Math.max(0, L - 4)]]]) {
        const d = Math.hypot(a.x - x, a.z - z); if (best && d >= best.d) continue;
        const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; best = { d, x: a.x + (dx / l) * 60, z: a.z + (dz / l) * 60, yaw: Math.atan2(dx / l, dz / l) };
      }
    }
    if (!best || best.d > 3000) { this.flyMsg = 'No runway nearby'; this.flyMsgT = 2; return; }
    m.position.set(best.x, 0, best.z); p.yaw = best.yaw; p.speed = 0; p.pitch = 0; p.roll = 0; p.ground = true; p.thr = 1;
    m.rotation.set(0, p.yaw, 0); this.pos.copy(m.position); this.yaw = p.yaw + Math.PI; this.pitch = 0;
    this.flyMsg = '🛫 Lined up on the runway · full throttle · move the mouse up (or ↑) to lift off'; this.flyMsgT = 4;
  }
  // helicopters: W/S fly forward/back, mouse (or A/D) turns, Space / Shift (or ↑/↓) climb and descend
  flyHeli(dt, started) {
    const p = this.plane, m = p.mesh, k = started ? this.keys : {}, clamp1 = (x) => Math.max(-1, Math.min(1, x));
    const VMAX = p.kind === 'merlin' ? 72 : 60;
    p.active = true; p.rpm = Math.min(1, (p.rpm || 0) + dt * 0.5); // rotors spin up (and lift only once they're going)
    p.vf = p.vf || 0; p.vy = p.vy || 0;
    const fwd = (k.KeyW ? 1 : 0) - (k.KeyS ? 0.4 : 0), up = (k.Space || k.ArrowUp ? (p.rpm > 0.8 ? 1 : 0) : 0) - (k.ShiftLeft || k.ShiftRight || k.ArrowDown ? 1 : 0);
    const onPad = p.ground && up <= 0; // sits on its skids until you lift off
    p.vf += ((onPad ? 0 : fwd * VMAX) - p.vf) * Math.min(1, dt * (onPad ? 4 : fwd ? 0.5 : 0.8));
    // descending: eases off close to the ground (a gentle flare), so holding Shift lands softly
    const vyWant = up < 0 && m.position.y < 15 ? -Math.max(1.5, m.position.y * 0.4) : up * 9;
    p.vy += (vyWant - p.vy) * Math.min(1, dt * 2.5);
    if (onPad) p.vy = Math.max(0, p.vy);
    const keysTurn = k.KeyA || k.KeyD, aimYaw = wrap(this.yaw + Math.PI - p.yaw);
    const turn = keysTurn ? (k.KeyA ? 1 : 0) - (k.KeyD ? 1 : 0) : clamp1(aimYaw * 2.5);
    if (!p.ground || p.vy > 0) p.yaw += turn * 1.1 * dt;
    m.position.x += Math.sin(p.yaw) * p.vf * dt; m.position.z += Math.cos(p.yaw) * p.vf * dt; m.position.y += p.vy * dt;
    if (m.position.y <= 0) {
      const hard = !p.ground && (p.vy < -7 || Math.abs(p.vf) > 25);
      m.position.y = 0; p.vy = 0; p.ground = true;
      if (hard) { this.crashPlane('💥 Hard landing!'); return; }
    } else if (m.position.y > 0.5) p.ground = false;
    if (!p.ground && this.city.insideBuilding(m.position.x, m.position.z, m.position.y)) { this.crashPlane('💥 You flew into a building!'); return; }
    // tilt: nose down with speed, bank into turns (looks only)
    p.pitch += (-(p.vf / VMAX) * 0.22 - p.pitch) * Math.min(1, dt * 3); p.roll += ((p.ground ? 0 : turn * 0.3) - p.roll) * Math.min(1, dt * 3);
    m.rotation.y = p.yaw; m.rotation.x = -p.pitch; m.rotation.z = -p.roll;
    p.speed = Math.abs(p.vf); this.pos.copy(m.position);
    if (keysTurn) this.yaw += wrap(p.yaw + Math.PI - this.yaw) * Math.min(1, dt * 2); // keys: the camera follows
  }
  fly(dt, started) {
    if (this.plane.heli) return this.flyHeli(dt, started);
    const p = this.plane, m = p.mesh, k = started ? this.keys : {};
    p.thr = Math.max(0, Math.min(1, p.thr + ((k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0)) * dt * 0.6));
    p.speed += (p.thr * (p.thrust || 16) - p.speed * p.speed * 0.0018 - (p.ground && k.KeyS ? 8 : 0)) * dt; p.speed = Math.max(0, p.speed);
    if (!p.ground && m.position.y > 5) p.speed = Math.max(p.speed, 60); // once up, it keeps flying speed (60 m/s, about 220 km/h)
    const lift = Math.min(1, Math.max(0, (p.speed - 38) / 20));
    const keys = k.KeyA || k.KeyD || k.ArrowUp || k.ArrowDown, clamp1 = (x) => Math.max(-1, Math.min(1, x));
    const aimYaw = wrap(this.yaw + Math.PI - p.yaw), aimPitch = this.pitch - p.pitch; // mouse aim vs. the nose
    // the nose swings toward the aim at a rate set by how far off it is, so it stops on the aim instead of
    // overshooting; the bank only shows the turn. Control grows with speed.
    const auth = Math.min(1, p.speed / 60);
    const pin = keys ? (k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0) : clamp1(aimPitch * 3);
    p.pitch += (pin * 0.8 * lift - (p.ground ? p.pitch * 3 : keys && !pin ? p.pitch * 0.6 : 0)) * dt; // keys let go: eases level
    p.pitch = Math.max(-0.7, Math.min(0.7, p.pitch));
    if (!lift) p.pitch = Math.min(p.pitch, 0) * 0.9;
    const turn = keys ? (k.KeyA ? 1 : 0) - (k.KeyD ? 1 : 0) : clamp1(aimYaw * 2.5);
    p.roll += ((p.ground ? 0 : turn * 0.75) - p.roll) * Math.min(1, dt * 3);
    p.yaw += (p.ground ? turn * 0.5 * Math.min(1, p.speed / 10) : turn * 0.9 * auth) * dt;
    const sink = p.ground ? 0 : (1 - lift) * 9; // too slow: it drops
    m.position.x += Math.sin(p.yaw) * Math.cos(p.pitch) * p.speed * dt;
    m.position.z += Math.cos(p.yaw) * Math.cos(p.pitch) * p.speed * dt;
    m.position.y += (Math.sin(p.pitch) * p.speed - sink) * dt;
    if (m.position.y <= 0) {
      const hard = !p.ground && (p.pitch < -0.25 || sink > 6 || Math.abs(p.roll) > 0.55);
      m.position.y = 0; p.ground = true; p.pitch = Math.max(0, p.pitch);
      if (hard) this.crashPlane('💥 Hard landing!');
    } else if (m.position.y > 1) p.ground = false;
    if (!p.ground && this.city.insideBuilding(m.position.x, m.position.z, m.position.y)) this.crashPlane('💥 You flew into a building!');
    m.rotation.y = p.yaw; m.rotation.x = -p.pitch; m.rotation.z = -p.roll;
    this.pos.copy(m.position);
    if (keys) { this.yaw += wrap(p.yaw + Math.PI - this.yaw) * Math.min(1, dt * 2); this.pitch += (p.pitch - this.pitch) * Math.min(1, dt * 2); } // keys: the aim rides along
  }
  crashPlane(msg) { const p = this.plane; p.speed = 0; p.thr = 0; this.shake = 0.8; this.sound.play('shotgun', this.pos.x, this.pos.z); this.flyMsg = msg; this.flyMsgT = 3; p.mesh.position.y = 0; p.ground = true; this.unboard(); }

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
    if (this.mode === 'fly') { const m = this.plane.mesh; T.set(m.position.x, m.position.y + 4, m.position.z); }
    else if (this.mode === 'walk') { T.set(this.pos.x, this.pos.y + 1.55, this.pos.z); }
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
    this.aimK = (this.aimK || 0) + ((this.aiming && this.mode === 'walk' ? 1 : 0) - (this.aimK || 0)) * Math.min(1, dt * 10);
    const dist = this.mode === 'fly' ? 48 : this.mode === 'walk' ? 3.8 - 1.7 * this.aimK : (DRIVE[this.veh.type] || DRIVE.car).cam;
    if (this.aimK > 0.01) { T.x += Math.cos(this.yaw) * 0.6 * this.aimK; T.z -= Math.sin(this.yaw) * 0.6 * this.aimK; T.y += 0.1 * this.aimK; } // over the right shoulder
    const cp = Math.cos(this.pitch), fx = -Math.sin(this.yaw) * cp, fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * cp;
    // pull the camera in if a building is in the way
    let d = dist;
    for (let i = 1; i <= 14; i++) {
      const s = (dist * i) / 14, x = T.x - fx * s, y = T.y - fy * s, z = T.z - fz * s;
      if (this.city.insideBuilding(x, z, y)) { d = Math.max(0.8, s - dist / 14); break; }
    }
    let cx = T.x - fx * d, cy = T.y - fy * d, cz = T.z - fz * d;
    cy = Math.max(cy, this.city.groundAt(cx, cz, T.y - 1.5).y + 0.35);
    if (this.shake > 0) { const k = this.shake; cx += (Math.random() - 0.5) * k; cy += (Math.random() - 0.5) * k * 0.6; cz += (Math.random() - 0.5) * k; this.shake = Math.max(0, k - dt * 1.5); }
    cam.position.set(cx, cy, cz);
    cam.lookAt(T);
  }

  hint() {
    if (this.flyMsgT > 0) { this.flyMsgT -= 0.3; return this.flyMsg; }
    if (this.mode === 'fly' && this.plane.heli) { const p = this.plane; return `🚁 ${p.kind === 'merlin' ? 'Merlin' : 'MH-6 Little Bird'} ${Math.round(p.speed * 3.6)} km/h · altitude ${Math.round(p.mesh.position.y)} m · W/S forward/back · mouse (or A/D) turn · Space / Shift up/down${p.mesh.userData.armed ? ' · left mouse gun' : ''}${p.ground && p.speed < 6 ? ' · F get out' : ''}`; }
    if (this.mode === 'fly') { const p = this.plane; return `${{ j7: '🛩️ J-7', mig33: '🛩️ MiG-33', c17: '✈️ C-17', c18: '✈️ C-18A', bizjet: '✈️ Business jet', scifijet: '🚀 SciFi jet', su57: '🛩️ Su-57', sol74: '🚀 Sol-74', nemesis: '🚀 Nemesis', a310: '✈️ A310', dc9: '✈️ DC-9' }[p.kind] || '✈️'} ${Math.round(p.speed * 3.6)} km/h · altitude ${Math.round(p.mesh.position.y)} m · throttle ${Math.round(p.thr * 100)}% · W/S throttle · mouse: steer the nose (or A/D, ↑/↓)${p.mesh.userData.armed ? ` · left mouse cannon · right mouse missile (${p.mesh.children.filter((c) => c.name === 'missile' && c.visible).length}/${p.mesh.children.filter((c) => c.name === 'missile').length})` : ''}${p.ground ? ' · R line up on the runway' : ''}${p.ground && p.speed < 6 ? ' · F get out' : ''}`; }
    if (this.mode === 'walk' && this.nearPlane()) return '✈️ F board the aircraft';
    if (this.edgeT > 0) return '🌊 You have reached the edge of Mohanagar — the rivers ring the city. Turn back!';
    if (this.mode === 'drive') {
      const kmh = Math.round(Math.abs(this.veh.speed) * 3.6);
      const gear = this.veh.speed < -0.3 ? 'R' : 1 + Math.min(4, Math.floor((Math.max(0, this.veh.speed) / (DRIVE[this.veh.type] || DRIVE.car).max) * 5));
      return `🚗 Driving ${NAME[this.veh.type] || 'vehicle'} · ${kmh} km/h · gear ${gear} · F get out · H horn · Space handbrake / drift`;
    }
    if (this.mode === 'ride') return `🪑 Riding a ${NAME[this.veh.type] || 'vehicle'} · G get off`;
    const d = this.canDrive(), r = this.canRide();
    if (d || r) return [d && `F drive ${NAME[d.type]}`, r && `G ride ${NAME[r.type]} as passenger`].filter(Boolean).join(' · ');
    return '';
  }
}
