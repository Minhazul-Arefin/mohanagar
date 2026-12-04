// Sadarghat river port (launches, boats, a naval patrol ship) and airliners parked at the airport.
import * as THREE from 'three';
import { GeoBuilder, UNIT_SPHERE, unitCyl, halfCyl } from './geo.js';
import { rng, rand, pick, seed } from './util.js';
import { pointIn } from './city.js';

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 });

// plan-view hull: pointed bow at +z, extruded upward
function hull(b, len, wid, hgt, color, y0 = -1.2, bowFrac = 0.22) {
  const s = new THREE.Shape();
  const h = len / 2, w = wid / 2, bow = len * bowFrac;
  s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h - bow); s.quadraticCurveTo(w, h - bow * 0.2, 0, h);
  s.quadraticCurveTo(-w, h - bow * 0.2, -w, h - bow); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: hgt, bevelEnabled: false, curveSegments: 8 });
  g.rotateX(-Math.PI / 2); // shape y (forward) -> -z, depth -> +y
  g.rotateY(Math.PI);      // forward -> +z
  b.geom(g, color, 0, y0, 0);
}

function launch() {
  const b = new GeoBuilder(), len = rand(48, 62), wid = rand(10, 12.5);
  const stripe = pick(['#c62828', '#1565c0', '#2e7d32', '#f9a825', '#6a1b9a']), stripe2 = pick(['#1565c0', '#c62828', '#f9a825']);
  hull(b, len, wid, 2.8, '#2b2f35', -1.6);
  hull(b, len * 0.995, wid * 1.01, 0.5, stripe, 0.9);
  const decks = rng() < 0.5 ? 3 : 2, dl = len * 0.72, dz = -len * 0.08;
  for (let d = 0; d < decks; d++) {
    const y = 1.4 + d * 2.7, w = wid - 0.6 - d * 0.6, l = dl - d * 4;
    b.box(w, 2.6, l, '#f1efe8', 0, y + 1.3, dz);
    b.box(w + 0.04, 0.9, l * 0.96, '#24313a', 0, y + 1.5, dz);          // window band
    b.box(w + 0.06, 0.18, l, d % 2 ? stripe2 : stripe, 0, y + 0.35, dz);
    b.box(w + 0.6, 0.12, l + 1.5, '#e8e4da', 0, y + 2.62, dz);          // deck overhang
    for (const s of [-1, 1]) b.box(0.06, 0.9, l + 1.5, '#d0ccc2', s * (w / 2 + 0.3), y + 3.1, dz); // railing
    for (let k = 0; k < 6; k++) b.geom(UNIT_SPHERE, '#ff6d00', (rng() < 0.5 ? -1 : 1) * (w / 2 + 0.05), y + 1.6, dz - l / 2 + 3 + k * (l - 6) / 5, 0, 0, 0, 0.05, 0.3, 0.3);
  }
  const top = 1.4 + decks * 2.7;
  b.box(5, 2.2, 4, '#f5f3ec', 0, top + 1.1, dz + dl / 2 - 3);           // wheelhouse
  b.box(5.05, 0.8, 4.05, '#24313a', 0, top + 1.4, dz + dl / 2 - 3);
  b.geom(unitCyl(10), '#333', 0, top + 2.8, dz + dl / 2 - 4, 0, 0, 0, 0.08, 2.5, 0.08);
  b.box(1.2, 0.6, 0.02, '#e53935', 0.6, top + 3.6, dz + dl / 2 - 4);
  b.box(2.2, 3, 2.2, stripe, 0, top + 1.5, dz - dl / 2 + 4);              // funnel
  b.box(4, 0.8, 0.05, '#ffffff', 0, top - 0.7, dz + dl / 2 + 0.9);        // name board
  // passengers on deck
  return { geo: b.build(), len, wid };
}
function nouka() {
  const b = new GeoBuilder(), len = rand(7, 10), wid = rand(1.7, 2.2);
  hull(b, len, wid, 0.9, pick(['#6b4a2b', '#5a3e24', '#7a5634']), -0.4, 0.35);
  b.geom(halfCyl(), pick(['#3a2a1a', '#2b3a4a', '#5a4630']), 0, 0.5, -0.5, 0, 0, Math.PI / 2, wid * 0.45, 2.6, wid * 0.42);
  b.geom(unitCyl(6), '#8a6a45', 0.3, 0.6, -len / 2 + 0.4, 0.6, 0, 0, 0.04, 3, 0.04);
  return { geo: b.build(), len, wid };
}
function navyShip() {
  const b = new GeoBuilder(), len = 46, wid = 7.5, G = '#7d858c', D = '#5d656c';
  hull(b, len, wid, 3.4, G, -1.8, 0.3);
  b.box(wid - 1.2, 2.6, 14, G, 0, 2.9, -3);
  b.box(wid - 2, 2.2, 7, D, 0, 5.3, -1);
  b.box(wid - 1.9, 0.6, 7.05, '#2b333a', 0, 5.8, -1);
  b.geom(unitCyl(10), '#3c444b', 0, 9, -1.5, 0, 0, 0, 0.15, 5, 0.15);
  b.box(2.6, 0.08, 0.08, '#3c444b', 0, 10.5, -1.5);
  b.geom(unitCyl(16), D, 0, 2.1, 12, 0, 0, 0, 1.1, 1.0, 1.1);              // gun turret
  b.geom(unitCyl(8), '#2b333a', 0, 2.3, 14.2, Math.PI / 2, 0, 0, 0.12, 3.2, 0.12);
  b.box(1.5, 0.9, 0.02, '#006a4e', 0.8, 12, -1.5);                         // green flag with red disc
  b.geom(unitCyl(16), '#f42a41', 0.8, 12, -1.48, Math.PI / 2, 0, 0, 0.3, 0.03, 0.3);
  b.box(wid + 0.1, 0.25, len * 0.75, '#b0b6bb', 0, 1.4, -2);
  return { geo: b.build(), len, wid };
}
function airliner() {
  const b = new GeoBuilder(), tail = pick(['#006a4e', '#c62828', '#1565c0', '#00897b']);
  b.geom(unitCyl(20), '#f4f4f2', 0, 4, 0, Math.PI / 2, 0, 0, 2.0, 34, 2.0);
  b.geom(UNIT_SPHERE, '#f4f4f2', 0, 4, 17, 0, 0, 0, 2.0, 2.0, 3.2);
  b.geom(unitCyl(16, 0.4), '#f4f4f2', 0, 4.5, -19.5, -Math.PI / 2, 0, 0, 2.0, 6, 2.0);
  b.box(4.1, 0.5, 30, tail, 0, 3.0, 0);
  for (let k = 0; k < 24; k++) for (const s of [-1, 1]) b.box(0.05, 0.35, 0.3, '#24313a', s * 1.98, 4.6, -13 + k * 1.15);
  b.box(3.2, 0.9, 0.06, '#24313a', 0, 5.0, 18.6, 0.6, 0, 0);
  for (const s of [-1, 1]) {
    b.box(17, 0.45, 5.5, '#e6e6e2', s * 9.5, 3.4, 0, 0, s * 0.35, 0);       // wings
    b.geom(unitCyl(14), '#cfd3d6', s * 6.5, 2.2, 1.5, Math.PI / 2, 0, 0, 1.1, 4, 1.1); // engines
    b.box(6, 0.3, 2.4, '#e6e6e2', s * 3.5, 5.5, -19, 0, s * 0.35, 0);       // stabilisers
    b.geom(unitCyl(10), '#222', s * 2.6, 0.6, -1, 0, 0, Math.PI / 2, 0.6, 0.5, 0.6);
  }
  b.box(0.4, 6, 5.5, tail, 0, 8.5, -19.5, 0.25, 0, 0);                     // tail fin
  b.geom(unitCyl(10), '#222', 0, 0.5, 14, 0, 0, Math.PI / 2, 0.45, 0.4, 0.45);
  return { geo: b.build(), len: 40, wid: 36 };
}

export function createLandmarks(scene, map, city, opts = {}) {
  seed(4242);
  const out = { boats: [], planes: [], update() {} };
  const water = city.bigAreas.filter((a) => a.k === 'water');
  const sadar = map.toXZ(23.7058, 90.4093);
  out.inWater = (x, z) => water.some((a) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1 && pointIn(a.P, x, z) && !a.holes.some((h) => pointIn(h, x, z)));

  // ---- the Buriganga: largest water body near Sadarghat ----
  const river = water.filter((a) => sadar.x > a.x0 - 500 && sadar.x < a.x1 + 500 && sadar.z > a.z0 - 600 && sadar.z < a.z1 + 600)
    .sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0))[0];
  // centre line of a river polygon, sweeping along its long axis
  const centre = (area, axis, start) => {
    const across = (v) => {
      const out2 = [], P = area.P;
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], ka = axis === 'x' ? a[0] : a[1], kb = axis === 'x' ? b[0] : b[1];
        if ((ka <= v && kb > v) || (kb <= v && ka > v)) { const t = (v - ka) / (kb - ka); out2.push(axis === 'x' ? a[1] + t * (b[1] - a[1]) : a[0] + t * (b[0] - a[0])); }
      }
      out2.sort((p, q) => p - q); const iv = []; for (let i = 0; i + 1 < out2.length; i += 2) iv.push([out2[i], out2[i + 1]]); return iv;
    };
    const lo = axis === 'x' ? area.x0 : area.z0, hi = axis === 'x' ? area.x1 : area.z1, pts = [];
    let prev = start;
    for (let v = lo + 20; v < hi - 20; v += 40) {
      const iv = across(v).filter(([a, b]) => b - a > 45); if (!iv.length) continue;
      const best = prev == null ? iv.sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0] : iv.sort((a, b) => Math.abs((a[0] + a[1]) / 2 - prev) - Math.abs((b[0] + b[1]) / 2 - prev))[0];
      const m = (best[0] + best[1]) / 2;
      if (prev != null && Math.abs(m - prev) > 150) continue; // jumped to another channel
      prev = m; pts.push(axis === 'x' ? { x: v, z: m, w: best[1] - best[0] } : { x: m, z: v, w: best[1] - best[0] });
    }
    return pts;
  };
  const pathTools = (path) => {
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
    const L = cum[cum.length - 1];
    const at = (s) => { s = Math.max(0, Math.min(L, s)); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const a = path[i - 1], b = path[i], seg = (cum[i] - cum[i - 1]) || 1, t = (s - cum[i - 1]) / seg; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, w: a.w + (b.w - a.w) * t, dx: (b.x - a.x) / seg, dz: (b.z - a.z) / seg }; };
    return { L, at };
  };
  const addBoat = (m, opts) => {
    const mesh = new THREE.Mesh(m.geo, MAT); mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.rotation.order = 'YXZ'; scene.add(mesh);
    const o = { mesh, m, phase: rng() * 6, ...opts }; out.boats.push(o); return o;
  };
  // other big rivers (Turag, Tongi Khal, Balu, more of the Buriganga): boats travelling along them
  out.rivers = [];
  for (const a of water) {
    if (a === river) continue;
    const sx = a.x1 - a.x0, sz = a.z1 - a.z0; if (Math.max(sx, sz) < 1500) continue;
    const path = centre(a, sx > sz ? 'x' : 'z', null); if (path.length < 10) continue;
    const { L, at } = pathTools(path); if (L < 1200) continue;
    out.rivers.push(path);
    const n = Math.min(6, Math.floor(L / 900));
    for (let k = 0; k < n; k++) { const big = rng() < 0.25, m = big ? launch() : nouka(); addBoat(m, { s: rand(0, L), dir: rng() < 0.5 ? 1 : -1, speed: big ? rand(3, 4.5) : rand(1, 2), lat: rand(-0.25, 0.25), L, at }); }
  }
  if (river) {
    // centre line: at each x, the stretch of water closest to the previous one
    const span = (x) => {
      const zs = [];
      for (let i = 0; i < river.P.length; i++) {
        const [x0, z0] = river.P[i], [x1, z1] = river.P[(i + 1) % river.P.length];
        if ((x0 <= x && x1 > x) || (x1 <= x && x0 > x)) zs.push(z0 + ((x - x0) / (x1 - x0)) * (z1 - z0));
      }
      zs.sort((a, b) => a - b);
      const out2 = []; for (let i = 0; i + 1 < zs.length; i += 2) out2.push([zs[i], zs[i + 1]]);
      return out2;
    };
    const path = [];
    for (const dir of [-1, 1]) {
      let prev = sadar.z + 80, seq = [];
      for (let x = sadar.x; x > river.x0 + 20 && x < river.x1 - 20; x += dir * 40) {
        const sp = span(x); if (!sp.length) break;
        const best = sp.sort((a, b) => Math.abs((a[0] + a[1]) / 2 - prev) - Math.abs((b[0] + b[1]) / 2 - prev))[0];
        if (best[1] - best[0] < 70) break;
        prev = (best[0] + best[1]) / 2; seq.push({ x, z: prev, w: best[1] - best[0] });
      }
      if (dir < 0) path.push(...seq.reverse()); else path.push(...seq.slice(1));
    }
    if (path.length > 4) {
      const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
      const L = cum[cum.length - 1];
      const at = (s) => { s = Math.max(0, Math.min(L, s)); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const a = path[i - 1], b = path[i], t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, w: a.w + (b.w - a.w) * t, dx: (b.x - a.x) / ((cum[i] - cum[i - 1]) || 1), dz: (b.z - a.z) / ((cum[i] - cum[i - 1]) || 1) }; };
      // docked launches at the Sadarghat terminal (north bank)
      let sT = 0, bd = 1e9; for (let s = 0; s < L; s += 10) { const p = at(s), d = Math.hypot(p.x - sadar.x, p.z - sadar.z); if (d < bd) { bd = d; sT = s; } }
      const add = (m, x, z, yaw, moving) => {
        const mesh = new THREE.Mesh(m.geo, MAT); mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.position.set(x, 0.05, z); mesh.rotation.order = 'YXZ'; mesh.rotation.y = yaw; scene.add(mesh);
        const o = { mesh, m, phase: rng() * 6, ...moving }; out.boats.push(o); return o;
      };
      for (let k = 0; k < 7; k++) {
        const p = at(sT - 120 + k * 40), n = { x: p.dz, z: -p.dx }; // left of the path
        const side = (sadar.x - p.x) * n.x + (sadar.z - p.z) * n.z > 0 ? 1 : -1;
        const m = launch(), off = side * (p.w / 2 - m.wid / 2 - 6);
        add(m, p.x + n.x * off, p.z + n.z * off, Math.atan2(p.dx, p.dz) + (k % 2 ? Math.PI : 0), null);
      }
      // BNS Haji Mohsin, the navy's Dhaka base: the frigate and two patrol ships alongside its bank
      const nb = (map.bases || []).find((b) => b.kind === 'navy');
      if (nb) {
        // the berth: open water near the base where the whole hull fits (with 8 m to spare), closest to the base
        const W = water.filter((w) => w.x1 > nb.x0 - 700 && w.x0 < nb.x1 + 700 && w.z1 > nb.z0 - 700 && w.z0 < nb.z1 + 700); // only the water around the base
        const wet = (x, z) => W.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && pointIn(w.P, x, z) && !w.holes.some((h) => pointIn(h, x, z)));
        const fitsAt = (x, z, yaw, len, beam) => { const fx = Math.sin(yaw), fz = Math.cos(yaw); for (let a = -len / 2 - 8; a <= len / 2 + 8; a += 12) for (const b of [-beam / 2 - 8, 0, beam / 2 + 8]) if (!wet(x + fx * a + fz * b, z + fz * a - fx * b)) return false; return true; };
        const distBase = (x, z) => { let d = 1e9; const P = nb.P; for (let i = 0; i < P.length; i++) { const [ax, az] = P[i], [cx2, cz2] = P[(i + 1) % P.length], ex = cx2 - ax, ez = cz2 - az, L2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2)); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); } return d; };
        const cand = [];
        for (let x = nb.x0 - 500; x <= nb.x1 + 500; x += 20) for (let z = nb.z0 - 500; z <= nb.z1 + 500; z += 20) if (wet(x, z)) cand.push([distBase(x, z), x, z]);
        cand.sort((p, q) => p[0] - q[0]);
        let berth = null;
        for (const [d, x, z] of cand) { for (let yaw = 0; yaw < Math.PI && !berth; yaw += Math.PI / 18) if (fitsAt(x, z, yaw, 142, 21)) berth = { x, z, yaw, d }; if (berth) break; }
        const FR = opts.aircraft?.frigate; // (loaded with the aircraft models, see main.js)
        if (FR && berth) {
          const q = berth, mesh = FR.clone(true);
          mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          mesh.position.set(q.x, 0.05, q.z); mesh.rotation.order = 'YXZ'; mesh.rotation.y = q.yaw; scene.add(mesh);
          out.boats.push({ mesh, m: { len: 142, wid: 21 }, phase: rng() * 6 });
          out.frigate = mesh;
        }
        // the two patrol ships: the next closest berths, clear of the frigate and of each other
        const taken = berth ? [{ x: berth.x, z: berth.z, r: 80 }] : [];
        for (let k = 0; k < 2; k++) {
          let q = null;
          for (const [, x, z] of cand) { if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 26)) continue; for (let yaw = 0; yaw < Math.PI && !q; yaw += Math.PI / 18) if (fitsAt(x, z, yaw, 46, 8)) q = { x, z, yaw }; if (q) break; }
          if (!q) break; add(navyShip(), q.x, q.z, q.yaw, null); taken.push({ x: q.x, z: q.z, r: 26 });
        }
      }
      // traffic on the river
      for (let k = 0; k < 14; k++) {
        const big = k < 5, m = big ? launch() : nouka(), s = rand(0, L), dir = rng() < 0.5 ? 1 : -1;
        add(m, 0, 0, 0, { s, dir, speed: big ? rand(3, 5) : rand(1, 2), lat: rand(-0.3, 0.3), L, at });
      }
      out.riverPath = path;
    }
  }
  // ---- aircraft on the aprons: your models (Biman A310, DC-9 at the airport; J-7s and C-17s at the air bases) ----
  const AC = opts.aircraft || {};
  // stands in rows: along the apron's longest edges, nose out toward the taxiway, with yellow lead-in lines
  const mark = new GeoBuilder(), Y = '#e8c21a';
  const size = {}; // footprint of each model: w across (x), d along the nose (z)
  for (const [k, o] of Object.entries(AC)) { const b = new THREE.Box3().setFromObject(o); size[k] = { w: b.max.x - b.min.x, d: b.max.z - b.min.z }; }
  size.hangar = { w: 32, d: 60 }; size.airliner = { w: 36, d: 40 };
  const THRUST = { scifijet: 48, sol74: 46, su57: 38, nemesis: 30, j7: 34, mig33: 34, bizjet: 22, c17: 18, c18: 18 };
  for (const a of city.bigAreas.filter((x) => x.k === 'apron')) {
    const area = (a.x1 - a.x0) * (a.z1 - a.z0); if (area < 8000) continue;
    const lat = map.origin[0] - ((a.z0 + a.z1) / 2) / 110540, military = lat < 23.8; // Tejgaon air base: military · Shahjalal airport: airliners only
    const pool = (military ? [['j7', 3], ['mig33', 2], ['su57', 2], ['c17', 1], ['c18', 1], ['scifijet', 0.5], ['sol74', 0.5], ['nemesis', 0.5]] : [['a310', 2], ['dc9', 1], ['bizjet', 1]]).filter(([k]) => AC[k]);
    const choose = () => { if (!pool.length) return 'airliner'; let r = rng() * pool.reduce((s2, p) => s2 + p[1], 0); return pool.find((p) => (r -= p[1]) <= 0)?.[0] || pool[0][0]; };
    const P = a.P, used = [];
    const fits = (x, z, yaw, w, d) => { const c = Math.cos(yaw), sn = Math.sin(yaw); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [0, 0]].every(([px, pz]) => pointIn(P, x + px * c + pz * sn, z - px * sn + pz * c)) && used.every((u) => Math.hypot(u.x - x, u.z - z) > u.r + Math.hypot(w, d) / 2); };
    // edges, each with its inward normal; best first: long ones whose rows face the runway (the airfield's middle)
    const cx = (a.x0 + a.x1) / 2, cz = (a.z0 + a.z1) / 2, field = city.bigAreas.find((f) => f.k === 'aerodrome' && pointIn(f.P, cx, cz));
    const fx = field ? (field.x0 + field.x1) / 2 : cx, fz = field ? (field.z0 + field.z1) / 2 : cz;
    const edges = P.map((p, i) => {
      const q = P[(i + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L; let nx = -dz, nz = dx;
      const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; if (!pointIn(P, mx + nx * 3, mz + nz * 3)) { nx = -nx; nz = -nz; }
      const tl = Math.hypot(fx - mx, fz - mz) || 1, facing = (nx * (fx - mx) + nz * (fz - mz)) / tl;
      return { p, L, dx, dz, nx, nz, facing, score: L * (facing + 0.3) };
    }).filter((e) => e.L > 30 && e.facing > -0.2).sort((e1, e2) => e2.score - e1.score); // no rows facing away from the runway
    // walk an edge, placing one stand after another (kind() picks what stands there; null = stop)
    const row = (e, kind, place) => {
      for (let s = 6, k = kind(); k && s < e.L - 6;) {
        const { w, d } = size[k], yaw = Math.atan2(e.nx, e.nz), off = d / 2 + 10;
        const x = e.p[0] + e.dx * (s + w / 2) + e.nx * off, z = e.p[1] + e.dz * (s + w / 2) + e.nz * off;
        if (fits(x, z, yaw, w, d)) { used.push({ x, z, r: Math.hypot(w, d) / 2 }); place(k, x, z, yaw, e); k = kind(); s += w + 8; } else s += 6;
      }
    };
    if (military && AC.hangar && area > 20000 && edges[1]) { let h = 0; row(edges[1], () => (h++ < 2 ? 'hangar' : null), (k, x, z, yaw) => {
      const o = AC.hangar.clone(true); o.position.set(x, 0, z); o.rotation.y = yaw; o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); scene.add(o);
      const c = Math.cos(yaw), sn = Math.sin(yaw); city.addCollider([[-16, -30], [16, -30], [16, 30], [-16, 30]].map(([px, pz]) => [x + px * c + pz * sn, z - px * sn + pz * c]), 10.5);
    }); }
    let left = Math.min(military ? 14 : 10, Math.floor(area / 9000) + 1);
    for (const e of edges) {
      if (left <= 0) break;
      row(e, () => (left > 0 ? choose() : null), (kind, x, z, yaw) => {
        left--;
        const mesh = kind === 'airliner' ? new THREE.Mesh(airliner().geo, MAT) : AC[kind].clone(true);
        mesh.position.set(x, 0, z); mesh.rotation.y = yaw; mesh.rotation.order = 'YXZ'; mesh.traverse((o) => (o.castShadow = true)); scene.add(mesh);
        out.planes.push({ mesh, home: mesh.position.clone(), kind, thrust: THRUST[kind] || 16 });
        const { d } = size[kind], L = d + 22; // lead-in line from the taxiway to the nose wheel, and a stop bar
        mark.box(0.3, 0.02, L, Y, x + e.nx * (L / 2 - d / 2 - 2), 0.07, z + e.nz * (L / 2 - d / 2 - 2), 0, yaw, 0);
        mark.box(4, 0.02, 0.4, Y, x + e.nx * (d / 2 - 1), 0.07, z + e.nz * (d / 2 - 1), 0, yaw, 0);
      });
    }
    // helicopters on their own pads: Merlins and MH-6 Little Birds, each on a painted H (fly them: walk up, F)
    if (military && !out.helis) { // one helicopter line, on the first military apron
      const H = ['merlin', 'mh6', 'mh6', 'merlin'].filter((k) => AC[k]); let hk = 0;
      for (const e of edges) {
        if (hk >= H.length) break;
        row(e, () => (hk < H.length ? H[hk] : null), (kind, x, z, yaw) => {
          hk++; out.helis = (out.helis || 0) + 1;
          const mesh = AC[kind].clone(true); mesh.position.set(x, 0, z); mesh.rotation.y = yaw; mesh.rotation.order = 'YXZ'; mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(mesh);
          out.planes.push({ mesh, home: mesh.position.clone(), kind, heli: true, thrust: 0, rotor: mesh.getObjectByName('rotor'), tail: mesh.getObjectByName('tailrotor'), rpm: 0 }); // flyable: walk up and press F
          const c = Math.cos(yaw), sn = Math.sin(yaw), W2 = '#f4f4f0', at = (px, pz) => [x + px * c + pz * sn, z - px * sn + pz * c];
          for (const px of [-1.6, 1.6]) { const [qx, qz] = at(px, 0); mark.box(0.5, 0.02, 4.5, W2, qx, 0.08, qz, 0, yaw, 0); }
          { const [qx, qz] = at(0, 0); mark.box(3.2, 0.02, 0.5, W2, qx, 0.08, qz, 0, yaw, 0); }
        });
      }
    }
  }
  const marks = new THREE.Mesh(mark.build(), MAT); marks.receiveShadow = true; scene.add(marks);
  // ---- foot overbridges over the main roads (sites chosen by the city: city.footBridges) ----
  if (AC.footbridge && city.footBridges?.length) {
    const SY = 0.62, SZ = 0.55, parts = []; // deck beams 4.8 m up: double-deckers pass under
    AC.footbridge.updateMatrixWorld(true);
    AC.footbridge.traverse((m) => { if (m.isMesh) parts.push(m); });
    const mats = city.footBridges.map((f) => {
      const yaw = Math.atan2(f.dx, f.dz);
      return new THREE.Matrix4().compose(new THREE.Vector3(f.x, 0, f.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(f.kx, SY, SZ));
    });
    for (const m of parts) {
      const im = new THREE.InstancedMesh(m.geometry, m.material, mats.length);
      mats.forEach((M, i) => im.setMatrixAt(i, M.clone().multiply(m.matrixWorld)));
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
    }
    // the two staircases (model metres: outer stair edges at |x| 8.3-11.7, 23.75 m long, one each way)
    for (const f of city.footBridges) {
      const yaw = Math.atan2(f.dx, f.dz), c = Math.cos(yaw), sn = Math.sin(yaw);
      const w = ([lx, lz]) => [f.x + lx * f.kx * c + lz * SZ * sn, f.z - lx * f.kx * sn + lz * SZ * c];
      city.addCollider([[-11.7, 0], [-8.3, 0], [-8.3, 23.75], [-11.7, 23.75]].map(w), 6);
      city.addCollider([[8.3, -23.75], [11.7, -23.75], [11.7, 0], [8.3, 0]].map(w), 6);
    }
    out.footBridges = city.footBridges.length;
  }
  // ---- arch footbridges over the lakes (Hatirjheel and others), stretched to each crossing's length ----
  if (AC.archbridge && city.archBridges?.length) {
    const parts = []; AC.archbridge.updateMatrixWorld(true); AC.archbridge.traverse((m) => { if (m.isMesh) parts.push(m); });
    const mats = city.archBridges.map((f) => new THREE.Matrix4().compose(new THREE.Vector3(f.x, 0, f.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-f.uz, f.ux)), new THREE.Vector3((f.L + 6) / 83, 1.3, 1.3)));
    for (const m of parts) {
      const im = new THREE.InstancedMesh(m.geometry, m.material, mats.length);
      mats.forEach((M, i) => im.setMatrixAt(i, M.clone().multiply(m.matrixWorld)));
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
    }
    out.archBridges = city.archBridges.length;
  }
  // ---- Dhaka Cantonment: a battery of S-350 air-defence launchers and two Flak 88s on open ground, clear of roads and buildings ----
  (async () => {
    const ab = (map.bases || []).find((b) => b.kind === 'army'), M = AC.s350; if (!ab || !M) return;
    const tiles = new Map(), TS = map.TILE;
    const blds = async (x, z) => { const k = Math.floor(x / TS) + ',' + Math.floor(z / TS); if (!tiles.has(k)) tiles.set(k, (await map.loadTile(Math.floor(x / TS), Math.floor(z / TS)).catch(() => null))?.b || []); return tiles.get(k); };
    const inB = (B, x, z) => B.some((bd) => { const f = bd.p, P = []; for (let i = 0; i < f.length; i += 2) P.push([f[i], f[i + 1]]); return Math.abs(P[0][0] - x) < 120 && Math.abs(P[0][1] - z) < 120 && pointIn(P, x, z); });
    const clear = async (x, z) => { if (!pointIn(ab.P, x, z)) return false; const nr = map.nearestRoad(x, z); if (nr && nr.d < 12) return false; const B = await blds(x, z); for (const [dx, dz] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) if (inB(B, x + dx, z + dz)) return false; return true; };
    const cx = (ab.x0 + ab.x1) / 2, cz = (ab.z0 + ab.z1) / 2;
    for (let r = 0; r < 2500; r += 60) for (let a = 0; a < 6.283; a += r ? 60 / r : 7) {
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, yaw = 0.6;
      const row = [-1, 0, 1].map((k) => [x + Math.sin(yaw) * k * 6.5, z + Math.cos(yaw) * k * 6.5]); // side by side (each truck is 13 m long along its local x)
      let ok = true; for (const [px, pz] of row) if (!(await clear(px, pz))) { ok = false; break; }
      if (!ok) continue;
      for (const [px, pz] of row) {
        const m = M.clone(true); m.position.set(px, 0, pz); m.rotation.y = yaw; m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(m);
        const c = Math.cos(yaw), sn = Math.sin(yaw); city.addCollider([[-6.6, -1.6], [6.6, -1.6], [6.6, 1.6], [-6.6, 1.6]].map(([qx, qz]) => [px + qx * c + qz * sn, pz - qx * sn + qz * c]), 3.5);
      }
      // two Flak 88 anti-aircraft guns guarding the battery, one each side of the row
      let guns = 0;
      if (AC.flak88) for (const [k, px, pz] of [[-1, x - Math.sin(yaw) * 17, z - Math.cos(yaw) * 17], [1, x + Math.sin(yaw) * 17, z + Math.cos(yaw) * 17], [-1, x - Math.cos(yaw) * 16, z + Math.sin(yaw) * 16], [1, x + Math.cos(yaw) * 16, z - Math.sin(yaw) * 16]]) {
        if (guns >= 2 || !(await clear(px, pz))) continue; guns++;
        const g = AC.flak88.clone(true); g.position.set(px, 0, pz); g.rotation.y = yaw + k * 0.9; g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(g);
        city.addColumn(px, pz, 2.6);
      }
      out.battery = { x, z, yaw, row }; return;
    }
  })();
  // ---- the army camp (huts, tents, watchtowers) and a row of tanks at the Cantonment; containers on the naval dock ----
  (async () => {
    const TS = map.TILE, tiles = new Map();
    const blds = async (x, z) => { const k = Math.floor(x / TS) + ',' + Math.floor(z / TS); if (!tiles.has(k)) tiles.set(k, (await map.loadTile(Math.floor(x / TS), Math.floor(z / TS)).catch(() => null))?.b || []); return tiles.get(k); };
    const inB = (B, x, z) => B.some((bd) => { const f = bd.p; if (Math.abs(f[0] - x) > 150 || Math.abs(f[1] - z) > 150) return false; const P = []; for (let i = 0; i < f.length; i += 2) P.push([f[i], f[i + 1]]); return pointIn(P, x, z); });
    const ok = async (base, x, z) => { if (!pointIn(base.P, x, z) || out.inWater(x, z)) return false; const nr = map.nearestRoad(x, z); if (nr && nr.d < 6) return false; return !inB(await blds(x, z), x, z); };
    const taken = [];
    // the nearest spot to `from` where every footprint point (local x, z; turned by yaw) is clear
    const find = async (base, foot, yaw, from, r) => {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      for (let d = 0; d < 1500; d += 15) for (let a = 0; a < 6.283; a += d ? 15 / d : 7) {
        const x = from.x + Math.cos(a) * d, z = from.z + Math.sin(a) * d;
        if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r)) continue;
        let good = true; for (const [lx, lz] of foot) if (!(await ok(base, x + lx * c + lz * sn, z - lx * sn + lz * c))) { good = false; break; }
        if (good) { taken.push({ x, z, r }); return { x, z, yaw }; }
      }
      return null;
    };
    const grid = (w, d, st) => { const L = []; for (let x = -w / 2; x <= w / 2 + 0.01; x += st) for (let z = -d / 2; z <= d / 2 + 0.01; z += st) L.push([x, z]); return L; };
    const put = (model, q) => { const m = model.clone(true); m.position.set(q.x, 0, q.z); m.rotation.y = q.yaw; m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(m); return m; };
    const box = (q, w, d, h) => { const c = Math.cos(q.yaw), sn = Math.sin(q.yaw); city.addCollider([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([lx, lz]) => [q.x + lx * c + lz * sn, q.z - lx * sn + lz * c]), h); };
    const army = (map.bases || []).find((b) => b.kind === 'army');
    if (army) {
      for (let k = 0; k < 40 && !out.battery; k++) await new Promise((r) => setTimeout(r, 100)); // next to the S-350 battery
      const from = out.battery || { x: (army.x0 + army.x1) / 2, z: (army.z0 + army.z1) / 2 };
      if (out.battery) taken.push({ x: from.x, z: from.z, r: 30 });
      const camp = AC.basekit && await find(army, grid(74, 14, 6), 0.6, from, 40);
      if (camp) { put(AC.basekit, camp); box(camp, 72, 12, 7); out.camp = camp; }
      const tanks = AC.tank && await find(army, grid(20, 11, 4), 0.6, from, 14);
      if (tanks) for (const k of [-1, 0, 1]) { const q = { x: tanks.x + Math.cos(0.6) * k * 7, z: tanks.z - Math.sin(0.6) * k * 7, yaw: 0.6 }; put(AC.tank, q); box(q, 3.8, 8, 2.6); }
      if (tanks) out.tanks = tanks;
    }
    const navy = (map.bases || []).find((b) => b.kind === 'navy');
    if (navy && AC.containers) {
      for (let k = 0; k < 20 && !out.frigate; k++) await new Promise((r) => setTimeout(r, 100));
      const from = out.frigate ? { x: out.frigate.position.x, z: out.frigate.position.z } : { x: (navy.x0 + navy.x1) / 2, z: (navy.z0 + navy.z1) / 2 };
      out.dock = [];
      for (let k = 0; k < 3; k++) { const q = await find(navy, grid(9, 11, 3), out.frigate ? out.frigate.rotation.y : 0, from, 9); if (!q) break; put(AC.containers, q); box(q, 7, 9.2, 5.2); out.dock.push(q); }
    }
  })();
  // ---- perimeter fence around the airports and the army and naval bases: chain link with barbed wire, gates where roads enter ----
  {
    const fence = new GeoBuilder(), net = new GeoBuilder(), F = '#8d949a';
    const onRoad = (x, z) => { for (const s of map.segsNear(x, z)) if (s.ay < 2 && s.by < 2 && s.r.t !== 'footway') { const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2)); if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.w / 2 + 1.2) return s; } return null; };
    let gatesMade = 0; const guardPosts = []; // gates of the three military bases get guards and sandbags
    for (const a of [...city.bigAreas.filter((x) => x.k === 'aerodrome'), ...(map.bases || []).filter((b) => b.kind !== 'air')]) {
      const P = a.P;
      const mil = !!a.kind || (map.bases || []).some((b) => b.kind === 'air' && pointIn(b.P, (a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2));
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = P[(i + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.5) continue;
        const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L, yaw = Math.atan2(dx, dz);
        // 2 m samples: fence where there is no road; a run of road samples across the line is a gate
        let run = null, gap = null;
        const flush = () => { // a stretch of fence from run.s0 to run.s1
          if (!run || run.s1 - run.s0 < 0.5) { run = null; return; }
          for (let s = run.s0; s < run.s1 - 0.01; s += 6) {
            const e = Math.min(run.s1, s + 6), l = e - s, mx = p[0] + dx * (s + l / 2), mz = p[1] + dz * (s + l / 2);
            net.box(0.02, 2.1, l, '#9aa3a8', mx, 1.15, mz, 0, yaw, 0);
            fence.box(0.06, 0.06, l, F, mx, 2.2, mz, 0, yaw, 0);
            fence.box(0.03, 0.03, l, '#555', mx - dz * 0.25, 2.55, mz + dx * 0.25, 0, yaw, 0); // barbed wire on the outrigger
            fence.box(0.1, 2.6, 0.1, F, p[0] + dx * s, 1.3, p[1] + dz * s);
            city.addCollider([[p[0] + dx * s - dz * 0.15, p[1] + dz * s + dx * 0.15], [p[0] + dx * e - dz * 0.15, p[1] + dz * e + dx * 0.15], [p[0] + dx * e + dz * 0.15, p[1] + dz * e - dx * 0.15], [p[0] + dx * s + dz * 0.15, p[1] + dz * s - dx * 0.15]], 2.6);
          }
          fence.box(0.1, 2.6, 0.1, F, p[0] + dx * run.s1, 1.3, p[1] + dz * run.s1);
          run = null;
        };
        const gate = () => { // a road crosses here: pillars, a raised boom and a guard post
          if (!gap) return; const s = gap.seg, rl = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
          if (Math.abs(((s.bx - s.ax) * dx + (s.bz - s.az) * dz) / rl) < 0.75) { // across the fence, not running along it
            const g0 = gap.s0 - 1, g1 = gap.s1 + 1, nx = -dz, nz = dx;
            for (const g of [g0, g1]) fence.box(0.6, 3, 0.6, '#d8d2c4', p[0] + dx * g, 1.5, p[1] + dz * g);
            const bx = p[0] + dx * g0, bz = p[1] + dz * g0, bl = g1 - g0 - 0.6;
            for (let k = 0; k < bl; k += 1) fence.box(0.12, 0.12, Math.min(1, bl - k), k % 2 ? '#f5f5f5' : '#d92020', bx + dx * (0.3 + k + 0.5) * 0.7, 1.2 + (0.3 + k + 0.5) * 0.7, bz + dz * (0.3 + k + 0.5) * 0.7, -0.79, yaw, 0, 'YXZ'); // boom raised 45°
            const hx = bx - dx * 3 + nx * 4, hz = bz - dz * 3 + nz * 4;
            fence.box(2.4, 2.6, 2.4, '#e8e0c8', hx, 1.3, hz); fence.box(2.9, 0.15, 2.9, '#2e5e3a', hx, 2.68, hz); fence.box(1.6, 0.7, 0.05, '#2c3b42', hx, 1.6, hz + 1.21);
            city.addCollider([[hx - 1.2, hz - 1.2], [hx + 1.2, hz - 1.2], [hx + 1.2, hz + 1.2], [hx - 1.2, hz + 1.2]], 2.6);
            if (mil) guardPosts.push({ hx, hz, nx, nz, dx, dz, yaw, a: [bx - dx * 1.4 + nx * 2.2, bz - dz * 1.4 + nz * 2.2], b: [p[0] + dx * (g1 + 1.4) + nx * 2.2, p[1] + dz * (g1 + 1.4) + nz * 2.2] });
            gatesMade++;
          }
          gap = null;
        };
        for (let s = 0; s <= L; s += 2) {
          const x = p[0] + dx * s, z = p[1] + dz * s, seg = onRoad(x, z);
          if (seg) { flush(); if (gap) gap.s1 = s; else gap = { s0: s, s1: s, seg }; }
          else { gate(); if (run) run.s1 = s; else run = { s0: s, s1: s }; }
        }
        if (run) { run.s1 = L; flush(); } gate();
      }
    }
    const fm = new THREE.Mesh(fence.build(), MAT), nm = new THREE.Mesh(net.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.3, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    scene.add(fm, nm); out.gates = gatesMade;
    // the guards: two soldiers at each military gate, facing the road, and a sandbag wall by the guard post
    const inst = (model, list) => {
      if (!model || !list.length) return;
      model.updateMatrixWorld(true); const parts = []; model.traverse((m) => { if (m.isMesh) parts.push(m); });
      for (const m of parts) {
        const im = new THREE.InstancedMesh(m.geometry, m.material, list.length);
        list.forEach((M, i) => im.setMatrixAt(i, M.clone().multiply(m.matrixWorld)));
        im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
      }
    };
    const at = (x, z, yaw) => new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
    const sold = [], bags = [];
    for (const g of guardPosts) {
      const face = Math.atan2(g.nx, g.nz);
      for (const [x, z] of [g.a, g.b]) { sold.push(at(x, z, face)); city.addColumn(x, z, 0.35); }
      const sx = g.hx - g.nx * 3.6 - g.dx * 1.5, sz = g.hz - g.nz * 3.6 - g.dz * 1.5; bags.push(at(sx, sz, g.yaw)); city.addColumn(sx, sz, 1.6);
    }
    inst(AC.soldier, sold); inst(AC.sandbags, bags); out.guards = sold.length;
  }
  // ---- Hajiganj Fort: the real one is in Narayanganj, outside the map; this copy guards the Balu at Demra ----
  if (AC.fort) {
    const x = 8452, z = 6008, yaw = -0.723; // open bank, gate turned away from the river
    const o = AC.fort; o.position.set(x, 0, z); o.rotation.y = yaw; o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); scene.add(o);
    // courtyard outline (model metres); each wall is a 1.8 m strip outside it, with a gap at the gate
    const C = [[-35.4, -18.2], [-8.1, -25.8], [20.7, -13.8], [33, 11.9], [32.3, 14.3], [3.6, 21.3], [1.5, 21], [-24.4, 12.8], [-27, 11]];
    const gate = [6, -19.8], c = Math.cos(yaw), s = Math.sin(yaw), w = ([px, pz]) => [x + px * c + pz * s, z - px * s + pz * c];
    const wall = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L * 1.8, nz = -(b[0] - a[0]) / L * 1.8; city.addCollider([a, b, [b[0] + nx, b[1] + nz], [a[0] + nx, a[1] + nz]].map(w), 4.5); };
    C.forEach((a, i) => {
      const b = C[(i + 1) % C.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = ((gate[0] - a[0]) * (b[0] - a[0]) + (gate[1] - a[1]) * (b[1] - a[1])) / (L * L);
      if (t > 0 && t < 1 && Math.hypot(a[0] + t * (b[0] - a[0]) - gate[0], a[1] + t * (b[1] - a[1]) - gate[1]) < 2) {
        const at = (u) => [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])], g = 3.5 / L;
        wall(a, at(t - g)); wall(at(t + g), b);
      } else wall(a, b);
    });
  }
  out.update = (dt, t) => {
    for (const p of out.planes) if (p.heli && p.rpm > 0) { // rotors: spin while flown, wind down after
      if (!p.active) p.rpm = Math.max(0, p.rpm - dt * 0.25);
      if (p.rotor) p.rotor.rotation.y += p.rpm * 26 * dt;
      if (p.tail) p.tail.rotation.z += p.rpm * 70 * dt;
    }
    for (const b of out.boats) {
      if (b.at) {
        b.s += b.dir * b.speed * dt;
        if (b.s > b.L - 20 || b.s < 20) b.dir *= -1;
        const p = b.at(b.s), lx = p.dz, lz = -p.dx, off = b.lat * p.w * 0.6 + (b.dir > 0 ? -1 : 1) * p.w * 0.12;
        b.mesh.position.x = p.x + lx * off; b.mesh.position.z = p.z + lz * off;
        b.mesh.rotation.y = Math.atan2(p.dx * b.dir, p.dz * b.dir);
      }
      b.mesh.rotation.z = Math.sin(t * 0.7 + b.phase) * 0.012;
      b.mesh.position.y = 0.05 + Math.sin(t * 0.9 + b.phase) * 0.05;
    }
  };
  return out;
}
