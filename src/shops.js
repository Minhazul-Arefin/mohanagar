// Shops in Sector 1: walk up to the glowing doorway and press E. Pay with the money (৳) earned in missions.
//  - Jamdani Fashion House (clothes): change your character's outfit
//  - Motijheel Motors (vehicles): your new ride is parked outside, yours to keep
//  - Shikari Arms (weapons): stocked for the coming combat missions
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const OUTFITS = [
  ['tony', 'Tony\'s black suit', 0],
  ['male_46', 'Olive shirt & jeans', 250],
  ['male_48', 'Blue work shirt', 300],
  ['male_49', 'White tee & cargo', 350],
  ['male_52', 'Red polo', 400],
  ['male_57', 'Full denim', 600],
  ['male_51', 'Navy jacket', 800],
];
const CARS = [ // id = type:model (premium ones are only sold here, never seen in traffic)
  ['car:liga', 'Liga supercar ★', 15000],
  ['car:sport', 'Sports coupé ★', 12000],
  ['bike:yz450f', 'Yamaha YZ450F dirt bike ★', 4000],
  ['car:cubara', 'Cubara sedan', 6000],
  ['cng:chennai', 'Yellow auto-rickshaw', 2200],
  ['cng:cng', 'CNG auto-rickshaw', 2500],
  ['rickshaw:rickshaw', 'Rickshaw', 400],
  ['ambulance:ambulance', 'Ambulance', 9000],
  ['bus:citybus', 'City bus', 10000],
];
const GUNS = [
  ['bat', 'Cricket bat', 150],
  ['pistol', 'Pistol', 2000],
  ['shotgun', 'Shotgun', 4500],
  ['armour', 'Body armour', 1200],
  ['ak12', 'AK-12 SK carbine', 7000],
  ['ak47', 'AK-47 rifle', 9000],
];
export const SHOPS = [
  { id: 'clothes', name: ['জামদানি ফ্যাশন হাউস', 'Jamdani Fashion House'], at: { x: 150, z: 6655 }, color: '#e91e63', bg: '#7b1240', items: OUTFITS, verb: 'Wear' },
  { id: 'cars', name: ['মতিঝিল মোটরস', 'Motijheel Motors · Showroom'], ll: [23.7372, 90.4080], color: '#2196f3', bg: '#0d3c74', items: CARS, verb: 'Buy' },
  { id: 'guns', name: ['শিকারি আর্মস', 'Shikari Arms & Sports'], at: { x: -110, z: 6560 }, color: '#f44336', bg: '#4a1010', items: GUNS, verb: 'Buy' },
];

function sign(lines, bg) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 220;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 1024, 220);
  x.strokeStyle = '#ffd54f'; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 200);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff';
  x.font = '700 78px "Hind Siliguri", sans-serif'; x.fillText(lines[0], 512, 80);
  x.font = '600 44px "Hind Siliguri", sans-serif'; x.fillStyle = '#ffd54f'; x.fillText(lines[1], 512, 168);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(9, 9 * 220 / 1024), new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.5 }));
}

export class Shops {
  constructor(scene, map, { player, traffic, missions, bodies, ui, display = {} }) {
    Object.assign(this, { scene, map, player, traffic, missions, bodies, ui });
    this.open = null; this.list = [];
    let save = {}; try { save = JSON.parse(localStorage.getItem('mohanagar-shop') || '{}'); } catch { /* fresh */ }
    this.owned = new Set(save.owned || ['tony']); this.outfit = save.outfit || 'tony';
    for (const s of SHOPS) {
      const p = s.at || map.toXZ(...s.ll);
      // stand on the footpath of the nearest road, facing it
      const nr = map.nearestRoad(p.x, p.z); if (!nr) continue;
      const g = nr.seg, gl = Math.hypot(g.bx - g.ax, g.bz - g.az) || 1, dx = (g.bx - g.ax) / gl, dz = (g.bz - g.az) / gl;
      const t = Math.max(0, Math.min(1, ((p.x - g.ax) * dx + (p.z - g.az) * dz) / gl)), qx = g.ax + dx * gl * t, qz = g.az + dz * gl * t;
      let nx = -dz, nz = dx; if ((p.x - qx) * nx + (p.z - qz) * nz < 0) { nx = -nx; nz = -nz; }
      const door = { x: qx + nx * (g.w / 2 + 1.6), z: qz + nz * (g.w / 2 + 1.6) };
      const face = Math.atan2(-nx, -nz); // the sign looks at the road
      const sg = sign(s.name, s.bg); sg.position.set(qx + nx * (g.w / 2 + 2.5), 4.4, qz + nz * (g.w / 2 + 2.5)); sg.rotation.y = face; scene.add(sg);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 20, 1, true).translate(0, 1.3, 0),
        new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      glow.position.set(door.x, 0.17, door.z); scene.add(glow);
      // where a bought vehicle appears: at the kerb, along the road
      const park = { x: qx + nx * (g.w / 2 - 1.6) + dx * 6, z: qz + nz * (g.w / 2 - 1.6) + dz * 6, yaw: Math.atan2(dx, dz) };
      this.list.push({ ...s, door, glow, park });
      // shop-front displays: mannequins outside the clothes shop, a rifle rack at the gun shop, bikes / autos at the showroom
      const put = (obj, along, out, y = 0, yaw = face) => { if (!obj) return; const o = obj.clone(true); o.position.set(qx + dx * along + nx * (g.w / 2 + out), y, qz + dz * along + nz * (g.w / 2 + out)); o.rotation.y = yaw; o.traverse((m) => (m.castShadow = true)); scene.add(o); };
      if (s.id === 'clothes') { put(display.mannequinA, -2.4, 1.9, 0.17, face + Math.PI); put(display.mannequinB, 2.4, 1.9, 0.17, face + Math.PI); put(display.mannequinC, -4.8, 1.9, 0.17, face + Math.PI); }
      if (s.id === 'guns') { for (const [k, along] of [['ak47', -1.6], ['ak12', 1.6]]) { const gm = display[k]; if (gm) { const o = gm.clone(true); o.position.set(qx + dx * along + nx * (g.w / 2 + 2.45), 2.0, qz + dz * along + nz * (g.w / 2 + 2.45)); o.rotation.set(0, Math.atan2(dx, dz), 0.25); scene.add(o); } } }
      if (s.id === 'cars') { put(display.bike, -4, 1.4, 0.17, Math.atan2(dx, dz) + 0.5); put(display.auto, 4, 1.3, 0.17, Math.atan2(dx, dz) - 0.4); }
    }
    if (this.outfit !== 'tony' && bodies[this.outfit]) player.setBody(cloneSkinned(bodies[this.outfit]));
  }
  save() { try { localStorage.setItem('mohanagar-shop', JSON.stringify({ owned: [...this.owned], outfit: this.outfit })); } catch { /* private mode */ } }
  near() { return this.list.find((s) => Math.hypot(s.door.x - this.player.pos.x, s.door.z - this.player.pos.z) < 2.4) || null; }
  menu() {
    const s = this.open, money = this.missions.money;
    const rows = s.items.map(([id, label, price], i) => {
      const have = s.id !== 'cars' && id !== 'armour' && this.owned.has(s.id + ':' + id) || (s.id === 'clothes' && id === 'tony');
      const wearing = s.id === 'clothes' && this.outfit === id;
      const refill = s.id === 'guns' && have && id !== 'bat' ? Math.ceil(price / 4) : 0;
      const extra = s.id === 'guns' && this.combat && this.combat.ammo[id] !== undefined && have ? ` (${this.combat.ammo[id]} rounds)` : id === 'armour' && this.combat ? ` (now ${Math.round(this.combat.armour)})` : '';
      const tag = wearing ? ' ✓ wearing' : refill ? `${extra} · ammo ৳${refill.toLocaleString('en-IN')}` : have ? ' · owned' : `${extra} — ৳${price.toLocaleString('en-IN')}`;
      const poor = !have && price > money ? ' style="opacity:.45"' : '';
      return `<div${poor}><kbd>${i + 1}</kbd> ${label}${tag}</div>`;
    }).join('');
    this.ui.shop(`<div style="font-size:18px;font-weight:700;margin-bottom:6px">${s.name[1]}</div>${rows}<div style="margin-top:8px;opacity:.7">Wallet ৳${money.toLocaleString('en-IN')} · <kbd>E</kbd> leave</div>`);
  }
  buy(i) {
    const s = this.open, it = s.items[i]; if (!it) return;
    const [id, label, price] = it, key = s.id + ':' + id;
    const have = s.id !== 'cars' && id !== 'armour' && (this.owned.has(key) || (s.id === 'clothes' && id === 'tony'));
    const cost = !have ? price : s.id === 'guns' && id !== 'bat' ? Math.ceil(price / 4) : 0; // owned guns: buy ammo
    if (cost) {
      if (this.missions.money < cost) { this.ui.toast(`Not enough money for the ${label} — do some missions (yellow beacons).`, 3); return; }
      this.missions.money -= cost; this.missions.saveGame(); this.ui.money(this.missions.money);
      if (s.id !== 'cars' && id !== 'armour') this.owned.add(key);
    }
    if (s.id === 'clothes') {
      const src = id === 'tony' ? this.bodies.tony : this.bodies[id];
      if (src && this.player.setBody(cloneSkinned(src))) { this.outfit = id; this.ui.toast(`👕 You're wearing: ${label}`, 2.5); }
    } else if (s.id === 'cars') {
      const [type, model] = id.split(':');
      this.traffic.spawnParked(type, s.park.x, s.park.z, s.park.yaw, model);
      this.ui.toast(`🔑 Your ${label} is parked outside. Press F next to it to drive.`, 4);
    } else {
      if (this.combat) this.combat.give(id);
      this.ui.toast(id === 'armour' ? '🦺 Body armour on (100).' : have && id !== 'bat' ? `🔫 More ${label} ammo.` : `🛒 ${label} — press ${['fists', 'bat', 'pistol', 'shotgun', 'ak12', 'ak47'].indexOf(id) + 1} to hold it, right mouse to aim, left mouse to ${id === 'bat' ? 'swing' : 'fire'}${id.startsWith('ak') ? ' (hold for automatic)' : ''}.`, 3.5);
    }
    this.save(); this.menu();
  }
  key(code) {
    if (code === 'KeyE') {
      if (this.open) { this.open = null; this.ui.shop(''); return true; }
      if (this.player.mode === 'walk') { const s = this.near(); if (s) { this.open = s; this.menu(); return true; } }
    }
    if (this.open && /^Digit[1-9]$/.test(code)) { this.buy(+code.slice(5) - 1); return true; }
    if (this.open && code === 'Escape') { this.open = null; this.ui.shop(''); return true; }
    return false;
  }
  update(t) {
    for (const s of this.list) s.glow.material.opacity = 0.22 + Math.sin(t * 3) * 0.08;
    if (this.open && (this.player.mode !== 'walk' || !this.near())) { this.open = null; this.ui.shop(''); }
    if (!this.open) { const s = this.near(); this.ui.shop(s && this.player.mode === 'walk' ? `🛍️ <b>${s.name[1]}</b><br>Press <kbd>E</kbd> to go in` : ''); }
  }
}
