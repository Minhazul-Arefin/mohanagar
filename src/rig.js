import * as THREE from 'three';

// Procedural animation for any rigged human (Mixamo bone names). Bones are turned about the
// character's own axes (left = X, up = Y, forward = Z), so it works whatever the bone rolls are.
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _r = new THREE.Quaternion(), _v = new THREE.Vector3();
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
export class Rig {
  constructor(src) {
    this.root = new THREE.Group();
    const m = src;
    this.root.add(m);
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const bone = (n) => { let r = null; m.traverse((o) => { if (!r && o.isBone && o.name.endsWith(n)) r = o; }); return r; };
    // stand the model up: up = head above hips, left = left hip minus right hip
    const H = bone('Head'), Hp = bone('Hips'), L = bone('LeftUpLeg'), R = bone('RightUpLeg');
    this.ok = !!(H && Hp && L && R && bone('LeftArm') && bone('LeftForeArm'));
    if (!this.ok) return;
    m.quaternion.identity(); m.position.set(0, 0, 0); this.root.updateMatrixWorld(true);
    const w = (o) => o.getWorldPosition(new THREE.Vector3());
    const snap = (v) => { const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)], i = a.indexOf(Math.max(...a)), o = new THREE.Vector3(); o.setComponent(i, Math.sign(v.getComponent(i))); return o; };
    const up = snap(w(H).sub(w(Hp))), left = snap(w(L).sub(w(R))), fwd = new THREE.Vector3().crossVectors(left, up);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, up, fwd).transpose());
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m); if (isFinite(box.min.y)) m.position.y -= box.min.y;
    this.root.updateMatrixWorld(true);
    this.b = {};
    for (const n of ['Spine', 'Spine1', 'Neck', 'Head', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm']) {
      const b = bone(n); if (b) this.b[n] = { b, rest: b.quaternion.clone() };
    }
    // arms: rotation that takes the resting arm (T-pose, A-pose or down) to hanging beside the body
    this.hang = {};
    for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
      const a = w(this.b[side + 'Arm'].b), f = w(this.b[side + 'ForeArm'].b);
      const rest = f.sub(a).normalize(), target = new THREE.Vector3(sx * 0.16, -1, 0.04).normalize();
      this.hang[side] = new THREE.Quaternion().setFromUnitVectors(rest, target); // in character space
      (this.restArm ||= {})[side] = rest.clone();
    }
    this.hand = bone('RightHand') || this.b.RightForeArm.b;
  }
  // arms forward: right arm points along the aim (pitch up/down); two = both hands (shotgun);
  // strike 0..1 = a punch / bat swing through
  aim(pitch, two = false, strike = 0) {
    if (!this.ok) return;
    this.root.updateMatrixWorld(true);
    const dirR = new THREE.Vector3(-0.08 + strike * 0.35, Math.sin(pitch) - strike * 0.25, Math.cos(pitch)).normalize();
    this.turn('Spine1', ['y', strike ? -0.5 + strike * 1.0 : (two ? -0.25 : -0.1)]);
    this.turn('RightArm', new THREE.Quaternion().setFromUnitVectors(this.restArm.Right, dirR));
    this.turn('RightForeArm', ['x', strike ? -0.9 * (1 - strike) : 0]);
    if (two) {
      const dirL = new THREE.Vector3(-0.45, Math.sin(pitch) - 0.05, Math.cos(pitch)).normalize();
      this.turn('LeftArm', new THREE.Quaternion().setFromUnitVectors(this.restArm.Left, dirL));
      this.turn('LeftForeArm', ['x', -0.35]);
    }
  }
  // set bone = (rotations about character axes, applied in order) * its rest orientation
  turn(name, ...rots) {
    const e = this.b[name]; if (!e) return;
    const bn = e.b, par = bn.parent;
    par.getWorldQuaternion(_p);                          // parent's current world rotation
    this.root.getWorldQuaternion(_r);                    // character facing
    _q.copy(_p).multiply(e.rest);                        // rest pose in world
    for (const r of rots) {
      if (!r) continue;
      let d;
      if (r.isQuaternion) d = r.clone();
      else { const [ax, ang] = r; if (!ang) continue; d = new THREE.Quaternion().setFromAxisAngle(AX[ax], ang); }
      d.premultiply(_r).multiply(_r.clone().invert()); // character space -> world: R * d * R^-1
      _q.premultiply(d);
    }
    bn.quaternion.copy(_p.invert().multiply(_q));
    bn.updateMatrixWorld(true);
  }
  // phase: walk cycle angle, amp: 0 idle .. 1 sprint, t: time, air: jumping
  pose(phase, amp, t, air) {
    if (!this.ok) return;
    this.root.updateMatrixWorld(true);
    const s = Math.sin(phase), c = Math.cos(phase), a = amp;
    const hip = air ? 0.5 : 0.6 * a, breathe = Math.sin(t * 1.6) * 0.025 * (1 - a);
    this.turn('Spine', ['x', 0.04 + a * 0.12 + Math.sin(phase * 2) * 0.02 * a]);
    this.turn('Spine1', ['x', breathe * 0.6]);
    this.turn('Head', ['x', -0.04 - a * 0.08], ['y', Math.sin(t * 0.37) * 0.06 * (1 - a)]);
    // legs: forward swing is -X, knee bend (shin back) is +X
    this.turn('LeftUpLeg', ['x', -(s * hip + (air ? 0.3 : 0))]);
    this.turn('RightUpLeg', ['x', -(-s * hip + (air ? 0.1 : 0))]);
    this.turn('LeftLeg', ['x', air ? 0.9 : 0.06 + a * 1.0 * Math.max(0, c)]);
    this.turn('RightLeg', ['x', air ? 0.9 : 0.06 + a * 1.0 * Math.max(0, -c)]);
    this.turn('LeftFoot', ['x', -a * 0.25 * Math.max(0, -c)]);
    this.turn('RightFoot', ['x', -a * 0.25 * Math.max(0, c)]);
    // arms hang, swing opposite to the legs, elbows bend a little forward
    const swing = 0.55 * a + 0.03;
    this.turn('LeftArm', this.hang.Left, ['z', -breathe], ['x', s * swing]);
    this.turn('RightArm', this.hang.Right, ['z', breathe], ['x', -s * swing]);
    this.turn('LeftForeArm', ['x', -(0.22 + a * 0.55)]);
    this.turn('RightForeArm', ['x', -(0.22 + a * 0.55)]);
  }
}

