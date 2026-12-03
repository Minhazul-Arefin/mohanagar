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
      // naval jetty downstream
      { const p = at(sT + 700), n = { x: p.dz, z: -p.dx }, side = 1, m = navyShip(), off = side * (p.w / 2 - 14);
        add(m, p.x + n.x * off, p.z + n.z * off, Math.atan2(p.dx, p.dz), null);
        const m2 = navyShip(); const p2 = at(sT + 760); add(m2, p2.x + n.x * off, p2.z + n.z * off, Math.atan2(p2.dx, p2.dz), null); }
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
  for (const a of city.bigAreas.filter((x) => x.k === 'apron')) {
    const area = (a.x1 - a.x0) * (a.z1 - a.z0); if (area < 8000) continue;
    const lat = map.origin[0] - ((a.z0 + a.z1) / 2) / 110540, military = lat < 23.8; // Tejgaon air base: military · Shahjalal airport: airliners only
    const pool = (military ? [['j7', 3], ['mig33', 2], ['c17', 1], ['c18', 1], ['scifijet', 0.5]] : [['a310', 2], ['dc9', 1], ['bizjet', 1]]).filter(([k]) => AC[k]);
    // hangars along a military apron
    if (military && AC.hangar && area > 20000) for (let h = 0, tr = 0; h < 2 && tr < 30; tr++) {
      const x = rand(a.x0 + 40, a.x1 - 40), z = rand(a.z0 + 40, a.z1 - 40); if (!pointIn(a.P, x, z)) continue;
      const o = AC.hangar.clone(true), yaw = rand(0, 6.28); o.position.set(x, 0, z); o.rotation.y = yaw; o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); scene.add(o); h++;
      const c = Math.cos(yaw), sn = Math.sin(yaw); city.addCollider([[-16, -30], [16, -30], [16, 30], [-16, 30]].map(([px, pz]) => [x + px * c + pz * sn, z - px * sn + pz * c]), 10.5);
    }
    const n = Math.min(6, Math.floor(area / 15000) + 1);
    for (let k = 0, tries = 0; k < n && tries < 60; tries++) {
      const x = rand(a.x0 + 25, a.x1 - 25), z = rand(a.z0 + 25, a.z1 - 25);
      if (!pointIn(a.P, x, z)) continue;
      let mesh, kind = 'airliner';
      if (pool.length) { let r = rng() * pool.reduce((s2, p) => s2 + p[1], 0); kind = pool.find((p) => (r -= p[1]) <= 0)?.[0] || pool[0][0]; mesh = AC[kind].clone(true); }
      else { const m = airliner(); mesh = new THREE.Mesh(m.geo, MAT); }
      mesh.position.set(x, 0, z); mesh.rotation.y = rand(0, 6.28); mesh.rotation.order = 'YXZ'; mesh.traverse((o) => (o.castShadow = true)); scene.add(mesh); k++;
      out.planes.push({ mesh, home: mesh.position.clone(), kind, thrust: kind === 'scifijet' ? 48 : kind === 'j7' || kind === 'mig33' ? 34 : kind === 'bizjet' ? 22 : kind === 'c17' || kind === 'c18' ? 18 : 16 });
    }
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
