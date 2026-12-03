// Dhaka Metro Rail, MRT Line 6 (Uttara North - Motijheel): trains on the elevated viaduct that stop at every
// station, and the stations themselves (platforms, roof, concourse under the deck, name boards).
import * as THREE from 'three';
import { GeoBuilder } from './geo.js';

// [English, Bangla, lat, lon] - snapped onto the line
const STATIONS = [
  ['Uttara North', 'উত্তরা উত্তর', 23.8693, 90.3673], ['Uttara Center', 'উত্তরা সেন্টার', 23.8597, 90.3656],
  ['Uttara South', 'উত্তরা দক্ষিণ', 23.8459, 90.3633], ['Pallabi', 'পল্লবী', 23.8263, 90.3642],
  ['Mirpur 11', 'মিরপুর ১১', 23.8188, 90.3653], ['Mirpur 10', 'মিরপুর ১০', 23.8075, 90.368],
  ['Kazipara', 'কাজীপাড়া', 23.7981, 90.3726], ['Shewrapara', 'শেওড়াপাড়া', 23.7904, 90.3757],
  ['Agargaon', 'আগারগাঁও', 23.7781, 90.38], ['Bijoy Sarani', 'বিজয় সরণি', 23.7651, 90.3834],
  ['Farmgate', 'ফার্মগেট', 23.758, 90.39], ['Karwan Bazar', 'কারওয়ান বাজার', 23.7515, 90.3929],
  ['Shahbag', 'শাহবাগ', 23.7383, 90.3958], ['Dhaka University', 'ঢাকা বিশ্ববিদ্যালয়', 23.732, 90.3965],
  ['Bangladesh Secretariat', 'বাংলাদেশ সচিবালয়', 23.73, 90.408], ['Motijheel', 'মতিঝিল', 23.7277, 90.4183],
];
const VMAX = 22, ACC = 1.0, DEC = 1.1, DWELL = 20, TURN = 45, SIDE = 2, GAP = 0.35, PLAT = 92;
const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });

export class Metro {
  // model: the metro.glb scene (car0..car5, car0 = a cab, each car's +Z toward car0)
  constructor(scene, map, model) {
    this.scene = scene; this.L = map.metroLine; this.trains = []; this.stations = [];
    if (!this.L || this.L.len < 1000) return;
    const L = this.L;
    for (const [n, bn, lat, lon] of STATIONS) {
      const x = (lon - 90.41) * 101863, z = -(lat - 23.789) * 110540, p = this.project(x, z);
      if (p.d < 400 && p.s > PLAT / 2 && p.s < L.len - PLAT / 2) this.stations.push({ n, bn, s: p.s });
    }
    this.stations.sort((a, b) => a.s - b.s);
    for (const st of this.stations) this.buildStation(st);
    if (!model) return;
    const cars = ['car0', 'car1', 'car2', 'car3', 'car4', 'car5'].map((k) => model.getObjectByName(k)).filter(Boolean);
    const spec = cars.map((c) => ({ obj: c, len: new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3()).z }));
    const TL = spec.reduce((s, c) => s + c.len, 0) + GAP * (spec.length - 1);
    // three trains spread along the line: car0 always at the +s end
    const stops = this.stations.map((s) => s.s);
    [[0.15, 1], [0.55, -1], [0.85, 1]].forEach(([f, dir], k) => {
      const meshes = spec.map((c) => { const m = c.obj.clone(true); m.traverse((o) => { o.castShadow = true; }); scene.add(m); return m; });
      const at = stops.length ? stops[Math.min(stops.length - 1, Math.floor(f * stops.length))] : L.len * f;
      this.trains.push({ id: k, meshes, spec, TL, mid: at, dir, v: 0, wait: 6 + k * 7, stop: at });
    });
  }
  // nearest point on the line: { s, d }
  project(x, z) {
    const P = this.L.pts, C = this.L.cum; let best = { s: 0, d: 1e9 };
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
      const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d < best.d) best = { s: C[i - 1] + t * (C[i] - C[i - 1]), d };
    }
    return best;
  }
  // point at arc length s, offset sideways by `off` (to the left of +s), with the tangent
  at(s, off, o = {}) {
    const P = this.L.pts, C = this.L.cum; s = Math.max(0, Math.min(this.L.len, s));
    let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m] <= s) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], seg = C[hi] - C[lo] || 1, t = (s - C[lo]) / seg, tx = (b.x - a.x) / seg, tz = (b.z - a.z) / seg;
    o.x = a.x + (b.x - a.x) * t + tz * off; o.z = a.z + (b.z - a.z) * t - tx * off; o.tx = tx; o.tz = tz;
    return o;
  }
  nextStop(T) {
    const ahead = this.stations.map((s) => s.s).filter((s) => (s - T.mid) * T.dir > 1);
    return ahead.length ? (T.dir > 0 ? Math.min(...ahead) : Math.max(...ahead)) : null;
  }
  update(dt) {
    const f = {}, r = {};
    for (const T of this.trains) {
      if (T.wait > 0) {
        T.wait -= dt;
        if (T.wait <= 0) { const nx = this.nextStop(T); if (nx === null) { T.dir = -T.dir; T.wait = TURN; } else T.stop = nx; } // terminus: change ends
      } else {
        const togo = (T.stop - T.mid) * T.dir;
        const vt = Math.min(VMAX, Math.sqrt(Math.max(0, 2 * DEC * togo)));
        T.v = T.v < vt ? Math.min(vt, T.v + ACC * dt) : Math.max(vt, T.v - DEC * 2 * dt);
        T.mid += T.dir * T.v * dt;
        if (togo < 0.3 && T.v < 0.5) { T.mid = T.stop; T.v = 0; T.wait = DWELL; }
      }
      // cars from the car0 end (+s): keep left of the direction of travel
      const off = SIDE * T.dir;
      let u = T.mid + T.TL / 2;
      T.spec.forEach((c, i) => {
        const front = u, rear = u - c.len;
        this.at(front, off, f); this.at(rear, off, r);
        const m = T.meshes[i];
        m.position.set((f.x + r.x) / 2, this.L.y + 0.18, (f.z + r.z) / 2);
        m.rotation.set(0, Math.atan2(f.x - r.x, f.z - r.z), 0);
        u = rear - GAP;
      });
    }
  }

  buildStation(st) {
    const L = this.L, c = this.at(st.s, 0), yaw = Math.atan2(c.tx, c.tz), nx = c.tz, nz = -c.tx, Y = L.y;
    const b = new GeoBuilder(), P = (o) => [c.x + nx * o, c.z + nz * o];
    for (const sd of [-1, 1]) {
      const [px, pz] = P(sd * 5.3);
      b.box(3.3, 1.05, PLAT, '#b9b4aa', px, Y + 0.52, pz, 0, yaw, 0); // platform
      const [ex, ez] = P(sd * 3.72); b.box(0.12, 0.02, PLAT, '#f2c200', ex, Y + 1.06, ez, 0, yaw, 0); // yellow line
      const [gx, gz] = P(sd * 3.75); b.box(0.06, 1.5, PLAT - 4, '#6f8a93', gx, Y + 1.8, gz, 0, yaw, 0); // platform screen fence
      for (let k = -PLAT / 2 + 4; k <= PLAT / 2 - 4; k += 11) {
        const [qx, qz] = P(sd * 6.9); b.box(0.35, 7, 0.35, '#e6e2da', qx + c.tx * k, Y + 3.5, qz + c.tz * k); // roof columns
      }
      const [wx, wz] = P(sd * 7.05); b.box(0.1, 1.2, PLAT, '#8d9aa0', wx, Y + 1.65, wz, 0, yaw, 0); // parapet
    }
    b.box(16, 0.45, PLAT + 6, '#dcd7cc', c.x, Y + 7.2, c.z, 0, yaw, 0); // roof
    b.box(15.4, 0.25, PLAT + 6, '#2f6b4f', c.x, Y + 7.5, c.z, 0, yaw, 0);
    b.box(17, 3.6, 56, '#cfc9bd', c.x, Y - 3.4, c.z, 0, yaw, 0); // concourse under the deck
    for (const sd of [-1, 1]) { const [qx, qz] = P(sd * 8.55); b.box(0.05, 1.3, 50, '#30383c', qx, Y - 3.2, qz, 0, yaw, 0); } // concourse windows
    const mesh = new THREE.Mesh(b.build(), MAT); mesh.castShadow = true; mesh.receiveShadow = true; this.scene.add(mesh);
    // name boards on both roof edges
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 96;
    const g = cv.getContext('2d'); g.fillStyle = '#0b5d3b'; g.fillRect(0, 0, 1024, 96); g.fillStyle = '#d32f2f'; g.fillRect(0, 86, 1024, 10);
    g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`Ⓜ ${st.bn}  ·  ${st.n}`, 512, 44);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const bm = new THREE.MeshBasicMaterial({ map: tex, fog: true }), geo = new THREE.PlaneGeometry(34, 3.2);
    for (const sd of [-1, 1]) {
      const [qx, qz] = P(sd * 8.06), m = new THREE.Mesh(geo, bm);
      m.position.set(qx, Y + 8.6, qz); m.rotation.y = Math.atan2(sd * nx, sd * nz); this.scene.add(m); // facing out
    }
  }
}
