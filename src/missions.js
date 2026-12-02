// Story missions: walk into a yellow beacon and press E. Each mission is a list of checkpoints with a time limit;
// the GPS guides you to the next one. Money (৳) and finished missions are saved in the browser.
import * as THREE from 'three';

// [lat, lon] spots — Sector 1: Motijheel · Ramna · Khilgaon
const P = {
  taltola: [23.7516, 90.4247], kamalapur: [23.7318, 90.4246], shapla: [23.7266, 90.4216], baitul: [23.7295, 90.4131],
  minar: [23.7271, 90.3966], shahbag: [23.7385, 90.3955], ramna: [23.7380, 90.4006], du: [23.7266, 90.4021],
  malibagh: [23.7487, 90.4130], railgate: [23.7450, 90.4290], // railgate: snapped to the nearest level crossing
};
export const MISSIONS = [
  {
    id: 's1-tea', sector: 1, title: 'চায়ের পার্সেল · The Tea Parcel', start: 'taltola', reward: 500, time: 300,
    intro: 'Karim Chacha\'s tea stall ran out of Sylhet tea leaves. A parcel is waiting at Kamalapur Station — bring it back before the evening rush.',
    steps: [
      { at: 'kamalapur', text: 'Collect the tea parcel at Kamalapur Railway Station' },
      { at: 'taltola', text: 'Bring the parcel back to Karim Chacha at Taltola Market' },
    ],
  },
  {
    id: 's1-shapla', sector: 1, title: 'শাপলা রান · Shapla Run', start: 'kamalapur', reward: 1200, time: 240, need: 'drive',
    intro: 'A businessman missed his meeting. Grab any car or CNG and race him through Motijheel: Shapla Chattar, Baitul Mukarram, then the Shaheed Minar.',
    steps: [
      { at: 'shapla', text: 'Drive around Shapla Chattar' },
      { at: 'baitul', text: 'Drop the client at Baitul Mukarram' },
      { at: 'minar', text: 'Pick up his brother at the Central Shaheed Minar' },
    ],
  },
  {
    id: 's1-mastaan', sector: 1, title: 'চাঁদাবাজ · The Chanda Collectors', start: 'malibagh', reward: 2000, time: 420, need: 'foot',
    intro: 'Mastaans are squeezing the Khilgaon shopkeepers for chanda. Karim Chacha begs you to run them off the railgate bazaar. Fists work — a bat or a pistol from Shikari Arms works better.',
    steps: [
      { at: 'railgate', text: 'Get to the Khilgaon railgate bazaar', r: 30 },
      { at: 'railgate', text: 'Beat the mastaans', fight: 5, armed: 0.35, r: 60 },
    ],
  },
  {
    id: 's1-ekushey', sector: 1, title: 'একুশের ফুল · Flowers for Ekushey', start: 'shahbag', reward: 300, time: 240, need: 'foot',
    intro: 'Buy flowers at the Shahbag flower market and walk to the Shaheed Minar — no driving, this is a walk of respect. (Riding a rickshaw is fine.)',
    steps: [
      { at: 'shahbag', text: 'Pick up flowers at the Shahbag flower stalls', r: 25 },
      { at: 'du', text: 'Walk past Dhaka University (Curzon Hall)' },
      { at: 'minar', text: 'Lay the flowers at the Central Shaheed Minar' },
    ],
  },
];

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Missions {
  constructor(scene, map, nav, ui) {
    this.map = map; this.nav = nav; this.ui = ui; this.active = null; this.msgT = 0; this.list = MISSIONS;
    this.pos = Object.fromEntries(Object.entries(P).map(([k, [la, lo]]) => [k, map.toXZ(la, lo)]));
    // snap each spot onto the nearest walkable road so beacons are never inside a building
    for (const k in this.pos) {
      const nr = map.nearestRoad(this.pos[k].x, this.pos[k].z);
      if (nr && nr.d > 2) { const s = nr.seg, dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((this.pos[k].x - s.ax) * dx + (this.pos[k].z - s.az) * dz) / L2)); this.pos[k] = { x: s.ax + dx * t, z: s.az + dz * t }; }
    }
    // the railgate mission happens at the real level crossing nearest that spot
    if (map.crossings && map.crossings.length) { const g = this.pos.railgate, c = map.crossings.reduce((b, q) => (Math.hypot(q.x - g.x, q.z - g.z) < Math.hypot(b.x - g.x, b.z - g.z) ? q : b)); if (Math.hypot(c.x - g.x, c.z - g.z) < 900) this.pos.railgate = { x: c.x + 12, z: c.z + 12 }; }
    let save = {}; try { save = JSON.parse(localStorage.getItem('mohanagar-save') || '{}'); } catch { /* fresh */ }
    this.money = save.money || 0; this.done = new Set(save.done || []);
    // beacons: tall soft light pillars (yellow = start, purple = checkpoint)
    const geo = new THREE.CylinderGeometry(2.2, 2.2, 60, 24, 1, true).translate(0, 30, 0);
    const mk = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    this.startMat = mk('#ffcc33'); this.doneMat = mk('#66dd77'); this.cpMat = mk('#d05cff');
    this.beacons = MISSIONS.map((m) => { const b = new THREE.Mesh(geo, this.done.has(m.id) ? this.doneMat : this.startMat); const p = this.pos[m.start]; b.position.set(p.x, 0, p.z); scene.add(b); return b; });
    this.cp = new THREE.Mesh(geo, this.cpMat); this.cp.visible = false; scene.add(this.cp);
    this.ui.money(this.money);
  }
  saveGame() { try { localStorage.setItem('mohanagar-save', JSON.stringify({ money: this.money, done: [...this.done] })); } catch { /* private mode */ } }
  nearStart(px, pz) {
    if (this.active) return null;
    return MISSIONS.find((m) => { const p = this.pos[m.start]; return Math.hypot(p.x - px, p.z - pz) < 6; }) || null;
  }
  start(m, px, pz) {
    this.active = { m, step: 0, t: m.time };
    this.beacons.forEach((b) => (b.visible = false));
    this.ui.toast(`<b>${m.title}</b><br>${m.intro}`, 7);
    this.goStep(px, pz);
  }
  goStep(px, pz) {
    const a = this.active, s = a.m.steps[a.step], p = this.pos[s.at];
    this.cp.position.set(p.x, 0, p.z); this.cp.visible = true;
    this.nav.setDestination(s.text, p.x, p.z, px, pz);
  }
  end(ok) {
    const m = this.active.m;
    this.active = null; this.cp.visible = false; this.nav.clear();
    if (this.combat) this.combat.clearGang();
    this.beacons.forEach((b, i) => { b.visible = true; b.material = this.done.has(MISSIONS[i].id) ? this.doneMat : this.startMat; });
    if (ok) {
      this.money += m.reward; this.done.add(m.id); this.saveGame(); this.ui.money(this.money);
      this.beacons[MISSIONS.indexOf(m)].material = this.doneMat;
      this.ui.toast(`✅ <b>Mission passed</b> — ${m.title}<br>+৳${m.reward}`, 5);
    } else this.ui.toast(`❌ <b>Mission failed</b> — ${m.title}<br>Go back to the yellow beacon to try again.`, 5);
  }
  key(code, player) {
    if (code === 'KeyE') { const m = this.nearStart(player.pos.x, player.pos.z); if (m) this.start(m, player.pos.x, player.pos.z); }
    if (code === 'Backspace' && this.active) this.end(false);
  }
  update(dt, t, player) {
    const px = player.pos.x, pz = player.pos.z;
    for (const b of this.beacons) b.material.opacity = 0.22 + Math.sin(t * 2.5) * 0.06;
    this.cpMat.opacity = 0.3 + Math.sin(t * 4) * 0.08;
    const a = this.active;
    if (!a) {
      const m = this.nearStart(px, pz);
      this.ui.panel(m ? `🟡 <b>${m.title}</b> · ৳${m.reward}${this.done.has(m.id) ? ' · ✓ done' : ''}<br>Press <kbd>E</kbd> to start` : '');
      return;
    }
    a.t -= dt;
    const s = a.m.steps[a.step], p = this.pos[s.at], mode = player.mode;
    const okMode = a.m.need === 'drive' ? mode === 'drive' : a.m.need === 'foot' ? mode !== 'drive' : true;
    let warn = '';
    if (!okMode) warn = a.m.need === 'drive' ? '<br><span style="color:#ffb74d">Get in a vehicle (F)!</span>' : '<br><span style="color:#ffb74d">No driving on this one — walk or ride (G).</span>';
    const left = s.fight && a.spawned ? ` — <b>${this.combat.gangLeft}</b> left` : '';
    this.ui.panel(`<b>${a.m.title}</b> · ⏱ ${fmt(Math.max(0, a.t))}<br>${a.step + 1}/${a.m.steps.length} · ${s.text}${left}${warn}<br><span style="opacity:.6">Backspace: give up</span>`);
    if (s.fight) { // a fight: the gang shows up when you get close, the step is done when they are all down
      if (!a.spawned && Math.hypot(p.x - px, p.z - pz) < 40) { this.combat.spawnGang(p.x, p.z, s.fight, s.armed); a.spawned = true; this.ui.toast('⚠️ Mastaans! Fight them off.', 2.5); }
      if (a.spawned && this.combat.gangLeft === 0) {
        a.step++; a.spawned = false;
        if (a.step >= a.m.steps.length) { this.end(true); return; }
        this.goStep(px, pz);
      } else if (a.t <= 0) this.end(false);
      return;
    }
    if (!this.nav.dest && Math.hypot(p.x - px, p.z - pz) > 40) this.nav.setDestination(s.text, p.x, p.z, px, pz); // GPS clears itself near the target; keep it on
    if (okMode && Math.hypot(p.x - px, p.z - pz) < (s.r || 14)) {
      a.step++;
      if (a.step >= a.m.steps.length) { this.end(true); return; }
      this.ui.toast(`✔ ${s.text}`, 2.5);
      this.goStep(px, pz);
    } else if (a.t <= 0) this.end(false);
  }
}
