// Combat: health & armour, weapons (fists, cricket bat, pistol, shotgun), aiming over the shoulder,
// hitscan shots with muzzle flash / tracer / impact, mastaan gangs that fight back, and the hospital.
//   1-4 / mouse wheel: weapon · right mouse: aim · left mouse: fire / swing
//   flying the J-7: left mouse (hold): cannon · right mouse: missile
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Rig } from './rig.js';

export const WEAPONS = {
  fists: { name: 'Fists', melee: 1.4, dmg: 14, cd: 0.45, icon: '👊' },
  bat: { name: 'Cricket bat', melee: 2.0, dmg: 34, cd: 0.65, icon: '🏏' },
  pistol: { name: 'Pistol', range: 70, dmg: 34, cd: 0.28, spread: 0.012, pellets: 1, ammo: 60, icon: '🔫', snd: 'pistol' },
  shotgun: { name: 'Shotgun', range: 28, dmg: 14, cd: 0.95, spread: 0.07, pellets: 7, ammo: 24, two: true, icon: '💥', snd: 'shotgun' },
  ak12: { name: 'AK-12 SK', range: 60, dmg: 22, cd: 0.1, spread: 0.022, pellets: 1, ammo: 90, two: true, auto: true, icon: '🔫', snd: 'pistol' },
  ak47: { name: 'AK-47', range: 70, dmg: 30, cd: 0.13, spread: 0.028, pellets: 1, ammo: 90, two: true, auto: true, icon: '🔫', snd: 'shotgun' },
};
export const ORDER = ['fists', 'bat', 'pistol', 'shotgun', 'ak12', 'ak47'];
const GANG = ['male_47', 'male_50', 'male_53', 'male_54', 'male_55', 'male_49'];
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);

// distance along a ray to a standing person (vertical capsule), or Infinity
function hitPerson(o, d, x, y0, z, r = 0.38, h = 1.75) {
  const ox = o.x - x, oz = o.z - z, a = d.x * d.x + d.z * d.z, b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - r * r;
  const disc = b * b - 4 * a * c; if (disc < 0 || a < 1e-6) return Infinity;
  const t = (-b - Math.sqrt(disc)) / (2 * a); if (t < 0) return Infinity;
  const y = o.y + d.y * t; return y > y0 && y < y0 + h ? t : Infinity;
}

export class Combat {
  constructor(scene, { player, people, city, map, sound, camera, bodies, ui, guns = {} }) {
    Object.assign(this, { scene, player, people, city, map, sound, camera, bodies, ui });
    this.hp = 100; this.armour = 0; this.weapon = 'fists'; this.cd = 0; this.aiming = false; this.firing = 0; this.strike = 0;
    this.enemies = []; this.fx = []; this.downed = false;
    let save = {}; try { save = JSON.parse(localStorage.getItem('mohanagar-arms') || '{}'); } catch { /* fresh */ }
    this.have = new Set(save.have || ['fists']); this.ammo = save.ammo || { pistol: 0, shotgun: 0 }; this.armour = save.armour || 0;
    // the weapon in the hand (follows the hand bone each frame)
    const M = new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.4, metalness: 0.6 }), W = new THREE.MeshStandardMaterial({ color: '#c8a46a', roughness: 0.7 });
    this.models = {
      bat: new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.85, 8).rotateX(Math.PI / 2).translate(0, 0, 0.38), W),
      pistol: new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.22).translate(0, 0.02, 0.08), M),
      shotgun: new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.95).translate(0, 0.02, 0.32), M),
    };
    for (const [k, g] of Object.entries(guns)) if (g) this.models[k] = g; // real rifle models (assets/models/*.glb)
    for (const m of Object.values(this.models)) { m.visible = false; m.traverse((o) => (o.castShadow = true)); scene.add(m); }
    this.flashMat = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flashGeo = new THREE.SphereGeometry(0.12, 8, 6);
    this.tracerMat = new THREE.LineBasicMaterial({ color: '#fff2b0', transparent: true });
    this.puffMat = new THREE.MeshBasicMaterial({ color: '#cfc8bb', transparent: true, depthWrite: false });
    player.postPose = (rig) => this.pose(rig);
    this.ui.hud(this);
  }
  save() { try { localStorage.setItem('mohanagar-arms', JSON.stringify({ have: [...this.have], ammo: this.ammo, armour: this.armour })); } catch { /* private */ } }
  // from the gun shop
  give(id) {
    if (id === 'armour') { this.armour = 100; }
    else if (WEAPONS[id]) { this.have.add(id); if (WEAPONS[id].ammo) this.ammo[id] = (this.ammo[id] || 0) + WEAPONS[id].ammo; this.weapon = id; }
    this.save(); this.ui.hud(this);
  }
  select(id) { if (this.have.has(id)) { this.weapon = id; this.ui.hud(this); } }
  cycle(dir) { const own = ORDER.filter((w) => this.have.has(w)); this.select(own[(own.indexOf(this.weapon) + dir + own.length) % own.length]); }
  key(code) { const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].indexOf(code); if (i >= 0) { this.select(ORDER[i]); return true; } return false; }

  // ---------- attacking ----------
  aimRay() {
    this.camera.updateMatrixWorld();
    const o = this.camera.position.clone(), d = this.camera.getWorldDirection(new THREE.Vector3());
    const skip = o.distanceTo(this.player.pos) + 0.3; // start past the player
    return { o: o.addScaledVector(d, skip), d };
  }
  fire() {
    if (this.downed || this.player.mode !== 'walk' || this.cd > 0) return;
    const W = WEAPONS[this.weapon], p = this.player.pos;
    this.firing = 0.8; this.cd = W.cd;
    if (W.melee) { // swing: hit whoever is in front, within reach
      this.strike = 1;
      const fx = Math.sin(this.player.face), fz = Math.cos(this.player.face);
      let hit = false;
      for (const t of this.targets()) {
        const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
        if (d < W.melee && (dx * fx + dz * fz) / (d || 1) > 0.4) { this.damage(t, W.dmg, p.x, p.z); hit = true; }
      }
      this.sound.play(hit ? 'hit' : 'punch', p.x, p.z);
      return;
    }
    if (!this.ammo[this.weapon]) { this.ui.toast(`Out of ${W.name} ammo — buy more at Shikari Arms.`, 2); this.select('fists'); return; }
    this.ammo[this.weapon]--; this.save();
    const { o, d } = this.aimRay(), hand = this.muzzle();
    for (let k = 0; k < W.pellets; k++) {
      const dir = d.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2 * W.spread, (Math.random() - 0.5) * 2 * W.spread, (Math.random() - 0.5) * 2 * W.spread)).normalize();
      let best = W.range, who = null;
      for (const t of this.targets()) { const tt = hitPerson(o, dir, t.x, t.y, t.z); if (tt < best) { best = tt; who = t; } }
      // buildings stop bullets
      for (let s = 1; s < best; s += 1) { _v.copy(o).addScaledVector(dir, s); if (_v.y < 0 || this.city.insideBuilding(_v.x, _v.z, _v.y)) { best = s; who = null; break; } }
      const end = o.clone().addScaledVector(dir, best);
      if (who) this.damage(who, W.dmg, p.x, p.z);
      this.tracer(hand, end); if (best < W.range) this.puff(end);
    }
    this.flash(hand);
    this.sound.play(W.snd, p.x, p.z);
    this.people.panic(p.x, p.z, 45);
    this.ui.hud(this);
  }
  // ---------- military aircraft: twin cannon (hold left mouse) and missiles (right mouse); land to rearm ----------
  armed(p) { return !!(p && p.mesh.userData.armed); }
  missilesLeft(p) { return p.mesh.children.filter((c) => c.name === 'missile' && c.visible).length; }
  cannon(p) {
    this.cd = 0.07;
    const m = p.mesh; m.updateMatrixWorld();
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(m.matrixWorld);
    for (const g of m.userData.gun || [[-0.5, 0.75, 2.4], [0.5, 0.75, 2.4]]) {
      const o = new THREE.Vector3(...g).applyMatrix4(m.matrixWorld);
      const d = fwd.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.012, (Math.random() - 0.5) * 0.012, (Math.random() - 0.5) * 0.012)).normalize();
      let best = 700, who = null, car = null;
      for (const t of this.targets()) { const tt = hitPerson(o, d, t.x, t.y, t.z, 0.6); if (tt < best) { best = tt; who = t; } }
      for (const v of this.player.traffic.vehicles) {
        _v.set(v.pos.x, v.pos.y + 1, v.pos.z).sub(o); const t = _v.dot(d);
        if (t > 0 && t < best && _v.addScaledVector(d, -t).length() < Math.max(1.3, v.halfW + 0.3)) { best = t; car = v; who = null; }
      }
      for (let s = 2; s < best; s += 3) { _v.copy(o).addScaledVector(d, s); if (_v.y < 0 || this.city.insideBuilding(_v.x, _v.z, _v.y)) { best = s; who = car = null; break; } }
      const end = o.clone().addScaledVector(d, best);
      if (who) this.damage(who, 60, o.x, o.z);
      if (car && !car.player) car.slide = { vx: d.x * 5, vz: d.z * 5, spin: (Math.random() - 0.5) * 2 };
      this.tracer(o, end); if (best < 700) { this.puff(end); this.people.panic(end.x, end.z, 30); }
      this.flash(o);
    }
    this.sound.play('pistol', m.position.x, m.position.z);
  }
  launch() {
    const p = this.player.plane; if (!this.armed(p)) return;
    const rail = p.mesh.children.find((c) => c.name === 'missile' && c.visible);
    if (!rail) { this.ui.toast('🚀 No missiles left — land and stop to rearm.', 2); return; }
    rail.visible = false; p.mesh.updateMatrixWorld();
    const m = rail.clone(); m.visible = true; rail.getWorldPosition(m.position); p.mesh.getWorldQuaternion(m.quaternion); this.scene.add(m);
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion);
    (this.missiles ||= []).push({ m, dir, speed: p.speed + 20, life: 7, smoke: 0, target: this.lock }); // homes on what the sight had locked
    if (this.lock) this.ui.toast('🎯 Missile locked on', 1.2);
    this.sound.play('shotgun', m.position.x, m.position.z);
  }
  explode(at) {
    const f = new THREE.Mesh(this.flashGeo, new THREE.MeshBasicMaterial({ color: '#ffa040', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    f.position.copy(at); f.scale.setScalar(40); this.scene.add(f); this.fx.push({ m: f, t: 0.35, grow: true });
    for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(this.flashGeo, this.puffMat.clone()); s.material.color.set('#4a4642'); s.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6)); s.scale.setScalar(25); this.scene.add(s); this.fx.push({ m: s, t: 0.4 + Math.random() * 0.4, grow: true }); }
    this.sound.play('shotgun', at.x, at.z); this.sound.play('bus', at.x, at.z);
    for (const t of this.targets()) { const d = Math.hypot(t.x - at.x, t.z - at.z); if (d < 14 && Math.abs(t.y - at.y) < 10) this.damage(t, 200, at.x, at.z); }
    for (const v of this.player.traffic.vehicles) {
      const dx = v.pos.x - at.x, dz = v.pos.z - at.z, d = Math.hypot(dx, dz);
      if (d < 16 && !v.player && Math.abs(v.pos.y - at.y) < 10) { const k = (16 - d) * 1.4 / (d || 1); v.slide = { vx: dx * k, vz: dz * k, spin: (Math.random() - 0.5) * 6 }; v.speed = 0; }
    }
    this.people.panic(at.x, at.z, 90);
    if (this.player.pos.distanceTo(at) < 80) this.player.shake = Math.max(this.player.shake || 0, 0.6);
  }
  updateJet(dt) {
    const P = this.player, p = P.plane;
    this.lock = null;
    if (P.mode === 'fly' && this.armed(p)) {
      if (this.trigger && this.cd <= 0) this.cannon(p);
      // missile lock: the vehicle or person closest to the nose line, within 11° and 1.5 km
      const m = p.mesh; m.updateMatrixWorld(); const f = _v.set(0, 0, 1).transformDirection(m.matrixWorld).clone(), o = m.position;
      let best = 0.19;
      const consider = (t, x, y, z) => { const dx = x - o.x, dy = y - o.y, dz = z - o.z, d = Math.hypot(dx, dy, dz); if (d < 40 || d > 1500) return; const a = Math.acos(Math.min(1, (dx * f.x + dy * f.y + dz * f.z) / d)); if (a < best) { best = a; this.lock = t; } };
      for (const v of P.traffic.vehicles) if (!v.player) consider({ v }, v.pos.x, v.pos.y + 1, v.pos.z);
      for (const t of this.targets()) consider({ t }, t.x, (t.y || 0) + 1, t.z);
      if (p.ground && p.speed < 3) for (const c of p.mesh.children) if (c.name === 'missile') c.visible = true; // rearmed on the ground
    }
    const M = this.missiles || [];
    for (let i = M.length - 1; i >= 0; i--) {
      const s = M[i], pos = s.m.position;
      s.speed = Math.min(s.speed + 160 * dt, 330); s.life -= dt;
      if (s.target) { // steer toward the locked target (up to ~3 rad/s)
        const tp = s.target.v ? s.target.v.pos : s.target.t, tx = tp.x, ty = (tp.y || 0) + 1, tz = tp.z;
        _v.set(tx - pos.x, ty - pos.y, tz - pos.z).normalize();
        s.dir.lerp(_v, Math.min(1, dt * 3)).normalize();
        s.m.quaternion.setFromUnitVectors(_z, s.dir);
      }
      pos.addScaledVector(s.dir, s.speed * dt);
      if ((s.smoke -= dt) <= 0) { s.smoke = 0.025; const q = new THREE.Mesh(this.flashGeo, this.puffMat.clone()); q.position.copy(pos).addScaledVector(s.dir, -1.4); q.scale.setScalar(2.5); this.scene.add(q); this.fx.push({ m: q, t: 0.4, grow: true }); }
      let hit = s.life <= 0 || pos.y <= 0.3 || this.city.insideBuilding(pos.x, pos.z, pos.y);
      if (!hit) for (const t of this.targets()) if (Math.hypot(t.x - pos.x, t.z - pos.z) < 2 && pos.y - t.y < 2.2) { hit = true; break; }
      if (!hit) for (const v of P.traffic.vehicles) if (!v.player && Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z) < v.halfLen + 0.5 && pos.y - v.pos.y < 3) { hit = true; break; }
      if (hit) { this.explode(pos); this.scene.remove(s.m); M.splice(i, 1); }
    }
  }
  // everyone that can be hit: gang members (alive) and pedestrians (standing)
  *targets() {
    for (const e of this.enemies) if (e.hp > 0) yield e;
    for (const n of this.people.list) if (!(n.down > 0)) yield { x: n.x, z: n.z, y: n.group.position.y, ped: n };
  }
  damage(t, dmg, fx, fz) {
    if (t.ped) { this.people.knock(t.ped, fx, fz); this.people.panic(t.x, t.z, 20); return; }
    t.hp -= dmg; t.hurt = 0.25; t.alert = true;
    if (t.hp <= 0) { t.hp = 0; t.downT = 0; this.ui.hud(this); }
  }
  muzzle() {
    const r = this.player.rig;
    if (r && r.hand) { r.hand.getWorldPosition(_v); _v.x += Math.sin(this.player.face) * 0.25; _v.z += Math.cos(this.player.face) * 0.25; return _v.clone(); }
    return this.player.pos.clone().add(new THREE.Vector3(0, 1.4, 0));
  }
  flash(at) { const m = new THREE.Mesh(this.flashGeo, this.flashMat.clone()); m.position.copy(at); this.scene.add(m); this.fx.push({ m, t: 0.06 }); }
  tracer(a, b) { const g = new THREE.BufferGeometry().setFromPoints([a, b]), l = new THREE.Line(g, this.tracerMat.clone()); this.scene.add(l); this.fx.push({ m: l, t: 0.07 }); }
  puff(at) { const m = new THREE.Mesh(this.flashGeo, this.puffMat.clone()); m.position.copy(at); m.scale.setScalar(0.6); this.scene.add(m); this.fx.push({ m, t: 0.4, grow: true }); }
  hurt(dmg) {
    if (this.downed) return;
    const a = Math.min(this.armour, dmg * 0.6); this.armour -= a; this.hp -= dmg - a;
    this.ui.flash();
    if (this.hp <= 0) this.knockedOut();
    this.ui.hud(this); this.save();
  }
  // ---------- the hospital ----------
  knockedOut() {
    this.hp = 0; this.downed = true; this.downT = 2.5;
    this.onDown && this.onDown();
  }
  respawn() {
    const h = this.map.toXZ(23.7255, 90.3975), nr = this.map.nearestRoad(h.x, h.z);
    let x = h.x, z = h.z;
    if (nr) { const s = nr.seg, dx = s.bx - s.ax, dz = s.bz - s.az, L = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (L * L))); x = s.ax + dx * t - (dz / L) * (s.w / 2 + 1.5); z = s.az + dz * t + (dx / L) * (s.w / 2 + 1.5); }
    this.player.pos.set(x, 0.2, z); this.player.vy = 0;
    this.hp = 100; this.armour = 0; this.downed = false; this.clearGang(); this.save(); this.ui.hud(this);
  }

  // ---------- mastaan gangs ----------
  spawnGang(x, z, n, armed = 0.3) {
    const tpl = GANG.map((k) => this.bodies[k]).filter(Boolean);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = 6 + Math.random() * 5;
      let ex = x + Math.cos(a) * r, ez = z + Math.sin(a) * r;
      const q = { x: ex, z: ez, y: 0 }; this.city.collide(q, 0.4); ex = q.x; ez = q.z;
      let rig = tpl.length ? new Rig(cloneSkinned(tpl[i % tpl.length])) : null; if (rig && !rig.ok) rig = null;
      const group = rig ? rig.root : new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.1, 4, 8).translate(0, 0.85, 0), new THREE.MeshStandardMaterial({ color: '#7a2020' }));
      group.rotation.order = 'YXZ'; group.position.set(ex, 0, ez); this.scene.add(group);
      const gun = Math.random() < armed;
      const stick = !gun ? new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6).rotateX(Math.PI / 2).translate(0, 0, 0.35), new THREE.MeshStandardMaterial({ color: '#6b4a2b' })) : this.models.pistol.clone();
      stick.visible = true; this.scene.add(stick);
      this.enemies.push({ x: ex, z: ez, y: 0, hp: gun ? 50 : 60, gun, group, rig, stick, cd: 1 + Math.random(), phase: Math.random() * 6, face: 0, alert: false });
    }
  }
  clearGang() { for (const e of this.enemies) { this.scene.remove(e.group); this.scene.remove(e.stick); } this.enemies = []; }
  get gangLeft() { return this.enemies.filter((e) => e.hp > 0).length; }

  // ---------- per frame ----------
  pose(rig) { // called by the player right after the walk pose
    const W = WEAPONS[this.weapon];
    if (this.strike > 0) rig.aim(this.player.pitch * 0.3, false, 1 - this.strike);
    else if (W.range && (this.aiming || this.firing > 0)) rig.aim(this.player.pitch + 0.15, W.two);
  }
  update(dt, t) {
    const P = this.player, p = P.pos;
    this.cd -= dt; this.firing -= dt; this.strike = Math.max(0, this.strike - dt * 4);
    if (this.trigger && WEAPONS[this.weapon].auto) this.fire(); // hold the mouse: automatic fire
    this.updateJet(dt);
    P.aiming = this.aiming && P.mode === 'walk' && !this.downed;
    P.aimLock = P.mode === 'walk' && (P.aiming || this.firing > 0);
    // the weapon follows the right hand
    for (const [k, m] of Object.entries(this.models)) m.visible = k === this.weapon && P.mode === 'walk' && !P.fp && P.av.group.visible;
    const wm = this.models[this.weapon];
    if (wm && wm.visible && P.rig && P.rig.hand) {
      P.rig.hand.getWorldPosition(wm.position);
      wm.rotation.set(0, P.face, 0); wm.rotation.order = 'YXZ';
      wm.rotation.x = WEAPONS[this.weapon].range && P.aimLock ? -(P.pitch + 0.15) : this.strike > 0 ? -1.2 + (1 - this.strike) * 2.2 : 1.2;
    }
    // effects
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]; f.t -= dt;
      if (f.grow) { f.m.scale.multiplyScalar(1 + dt * 4); f.m.material.opacity = Math.max(0, f.t / 0.4); }
      if (f.t <= 0) { this.scene.remove(f.m); if (f.m.geometry !== this.flashGeo) f.m.geometry.dispose(); f.m.material.dispose(); this.fx.splice(i, 1); }
    }
    if (this.downed) { this.downT -= dt; if (this.downT <= 0) this.respawn(); return; }
    // gang AI: run at the player, hit with sticks up close, shoot from a distance
    for (const e of this.enemies) {
      if (e.hp <= 0) { // fall and stay down
        e.downT += dt; e.group.rotation.x += (-1.45 - e.group.rotation.x) * Math.min(1, dt * 6); e.stick.visible = false;
        continue;
      }
      const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
      if (d < 35 || e.alert) e.alert = true;
      let moving = false;
      if (e.alert) {
        e.face = Math.atan2(dx, dz);
        const want = e.gun ? 9 : 1.2;
        if (d > want) { const sp = (e.gun ? 3.0 : 4.2) * dt; e.x += (dx / d) * sp; e.z += (dz / d) * sp; moving = true; }
        const q = { x: e.x, z: e.z, y: 0 }; this.city.collide(q, 0.35); e.x = q.x; e.z = q.z;
        for (const o of this.enemies) { if (o === e || o.hp <= 0) continue; const ox = e.x - o.x, oz = e.z - o.z, od = Math.hypot(ox, oz); if (od < 0.8 && od > 1e-3) { e.x = o.x + ox / od * 0.8; e.z = o.z + oz / od * 0.8; } }
        e.cd -= dt;
        if (e.cd <= 0 && P.mode === 'walk') {
          if (!e.gun && d < 1.6) { this.hurt(8); this.sound.play('hit', e.x, e.z); e.cd = 1.1; e.swing = 0.3; }
          else if (e.gun && d < 30) {
            e.cd = 1.4 + Math.random();
            const from = new THREE.Vector3(e.x + Math.sin(e.face) * 0.4, 1.4, e.z + Math.cos(e.face) * 0.4);
            const hit = Math.random() < Math.max(0.15, 0.55 - d * 0.015);
            const to = new THREE.Vector3(p.x + (hit ? 0 : (Math.random() - 0.5) * 3), p.y + 1.2, p.z + (hit ? 0 : (Math.random() - 0.5) * 3));
            this.tracer(from, to); this.flash(from); this.sound.play('pistol', e.x, e.z);
            if (hit) this.hurt(7);
          }
        }
      }
      e.group.position.set(e.x, 0, e.z); e.group.rotation.y = e.face;
      if (e.rig) {
        e.phase += dt * (moving ? 7 : 0); e.amp = (e.amp || 0) + ((moving ? 1 : 0) - (e.amp || 0)) * Math.min(1, dt * 8);
        e.rig.pose(e.phase, e.amp, t, false);
        if (e.gun) e.rig.aim(0, false); else if (e.swing > 0) { e.swing -= dt; e.rig.aim(0, false, 1 - e.swing / 0.3); }
        if (e.rig.hand) e.rig.hand.getWorldPosition(e.stick.position);
      } else e.stick.position.set(e.x, 1.1, e.z);
      e.stick.rotation.order = 'YXZ'; e.stick.rotation.set(e.gun ? 0 : 1.1, e.face, 0);
    }
    // remove fallen gang members after a while
    for (let i = this.enemies.length - 1; i >= 0; i--) { const e = this.enemies[i]; if (e.hp <= 0 && e.downT > 12) { this.scene.remove(e.group); this.scene.remove(e.stick); this.enemies.splice(i, 1); } }
  }
}
