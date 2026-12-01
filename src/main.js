import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadMap, MAJOR } from './map.js';
import { buildCity } from './city.js';
import { Traffic, VMAT, LIGHT_MAT } from './traffic.js';
import { People, PMAT } from './people.js';
import { Train } from './train.js';
import { Sound } from './sound.js';
import { Minimap } from './minimap.js';
import { Player } from './player.js';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const status = (t) => { $('loading').textContent = t; return new Promise((r) => setTimeout(r, 0)); };
try { await Promise.race([document.fonts.load('700 64px "Hind Siliguri"'), new Promise((r) => setTimeout(r, 3000))]); } catch { /* fallback font */ }

// ---------- renderer / scene ----------
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, canvas: $('c'), logarithmicDepthBuffer: true }); }
catch (e) { $('loading').innerHTML = 'WebGL is not available in this browser.<br>Open it in Chrome / Firefox / Edge with hardware acceleration on.'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.78;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.15, 1500);
camera.rotation.order = 'YXZ';

// hazy Dhaka afternoon
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(215));
const sky = new Sky(); sky.scale.setScalar(5000);
Object.assign(sky.material.uniforms, {});
sky.material.uniforms.turbidity.value = 14; sky.material.uniforms.rayleigh.value = 0.9;
sky.material.uniforms.mieCoefficient.value = 0.02; sky.material.uniforms.mieDirectionalG.value = 0.85;
sky.material.uniforms.sunPosition.value.copy(sunDir);
scene.add(sky);
{
  const pm = new THREE.PMREMGenerator(renderer), env = new THREE.Scene();
  const s2 = new Sky(); s2.scale.setScalar(5000); s2.material.uniforms.sunPosition.value.copy(sunDir);
  s2.material.uniforms.turbidity.value = 14; s2.material.uniforms.rayleigh.value = 0.9; s2.material.uniforms.mieCoefficient.value = 0.02; env.add(s2);
  scene.environment = pm.fromScene(env).texture;
  }
const HAZE = new THREE.Color('#c8c9c4');
scene.fog = new THREE.Fog(HAZE, 25, 360);
const hemi = new THREE.HemisphereLight('#dfe6ee', '#7d7060', 0.65); scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffe7c4', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 500 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

// ---------- world ----------
await status('Loading Khilgaon map…');
const map = await loadMap('data/khilgaon.json');
await status('Building 9,700 buildings…');
const city = buildCity(scene, renderer, map);
const sound = new Sound();
const train = new Train(scene, map, sound);
// models made in Blender (tools/blender/*.py)
const assets = {};
await status('Loading 3D models…');
// first file found wins; missing models fall back to the built-in ones
for (const [name, files] of [['cng', ['cng_hd', 'cng']], ['rickshaw', ['rickshaw_hd']], ['car', ['car_sport']]]) {
  try {
    let g = null;
    for (const f of files) { try { g = await new GLTFLoader().loadAsync(`assets/models/${f}.glb`); break; } catch { /* try next */ } }
    if (!g) throw new Error('not found');
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (m.name === 'Grille') { m.alphaTest = 0.5; m.transparent = false; m.side = THREE.DoubleSide; }
        if (/glass|tint/i.test(m.name)) { m.color.set('#2c3b42'); m.map = null; m.transparent = true; m.opacity = 0.45; m.metalness = 0.2; m.roughness = 0.05; m.depthWrite = false; }
      }
    });
    const size = new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3());
    g.scene.userData = { len: size.z, wid: size.x };
    assets[name] = g.scene;
  } catch (e) { console.warn('model missing, using built-in', name, e); }
}
const traffic = new Traffic(scene, map, sound, { assets });
const people = new People(scene, map, { count: 110 });
const minimap = new Minimap($('minimap'), map);
const labels = map.pois.filter((p) => /marketplace|place_of_worship|school|college|park|playground|police|hospital|community_centre|bus_station/.test(p.a || ''));
labels.push({ n: 'Khilgaon Flyover', ...flyoverMid() });

function flyoverMid() {
  const r = map.roads.filter((r) => r.n === 'Khilgaon Flyover');
  const p = r.flatMap((x) => x.pts).filter((p) => p.y > 7);
  const m = p[p.length >> 1] || { x: 0, z: 0 };
  return { x: m.x, z: m.z };
}
// start on the footpath right beside the flyover, looking along it
function startSpot() {
  const deck = map.roads.filter((r) => r.n === 'Khilgaon Flyover').flatMap((r) => r.pts).filter((p) => p.y >= 7.4);
  for (const r of map.roads) {
    if (r.elev || !MAJOR.has(r.t) || r.w < 8) continue;
    for (const p of r.pts) {
      const near = deck.find((d) => { const h = Math.hypot(d.x - p.x, d.z - p.z); return h > 14 && h < 26; });
      if (!near) continue;
      const nr = map.nearestRoad(p.x, p.z), s = nr.seg, L = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
      const nx = (s.bz - s.az) / L, nz = -(s.bx - s.ax) / L, sgn = (near.x - p.x) * nx + (near.z - p.z) * nz > 0 ? -1 : 1;
      const x = p.x + nx * sgn * (r.w / 2 + 1.2), z = p.z + nz * sgn * (r.w / 2 + 1.2);
      let look = near, bd = 0;
      for (const d of deck) { const h = Math.hypot(d.x - x, d.z - z); if (h < 130 && h > bd) { bd = h; look = d; } }
      return { x, z, look };
    }
  }
  return { x: 0, z: 0, look: { x: 0, z: -10 } };
}


// ---------- time of day (T) and quality (Q) ----------
const TIMES = [
  { name: 'Day', elev: 38, az: 215, sun: '#ffe7c4', sunI: 2.6, hemi: 0.65, hemiSky: '#dfe6ee', env: 0.4, fog: '#c8c9c4', near: 25, far: 360, exp: 0.78, night: 0, turb: 14 },
  { name: 'Evening', elev: 7, az: 250, sun: '#ffa860', sunI: 1.7, hemi: 0.45, hemiSky: '#e8c8b0', env: 0.25, fog: '#c9a98e', near: 20, far: 320, exp: 0.85, night: 0.45, turb: 18 },
  { name: 'Night', elev: -12, az: 250, sun: '#8fa6d8', sunI: 0.12, hemi: 0.32, hemiSky: '#4a5a80', env: 0.05, fog: '#1b2030', near: 15, far: 260, exp: 1.0, night: 1, turb: 10 },
];
let tod = Math.max(0, TIMES.findIndex((x) => x.name.toLowerCase() === (Q.get('time') || '').toLowerCase()));
function setTime(i) {
  const T = TIMES[i];
  sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - T.elev), THREE.MathUtils.degToRad(T.az));
  sky.material.uniforms.sunPosition.value.copy(sunDir); sky.material.uniforms.turbidity.value = T.turb;
  sun.color.set(T.sun); sun.intensity = T.sunI; if (T.elev < 0) sunDir.set(0.3, 1, 0.2).normalize();
  hemi.intensity = T.hemi; hemi.color.set(T.hemiSky);
  const mats = new Set([VMAT, PMAT]);
  for (const a of Object.values(assets)) a.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => mats.add(m)); });
  scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => mats.add(m)); });
  mats.forEach((m) => { if ('envMapIntensity' in m) m.envMapIntensity = T.env; });
  scene.fog.color.set(T.fog); scene.fog.near = T.near; scene.fog.far = T.far;
  renderer.toneMappingExposure = T.exp;
  sky.visible = T.elev > -5; scene.background = sky.visible ? null : new THREE.Color(T.fog);
  city.setNight(T.night);
  LIGHT_MAT.visible = T.night > 0.3; LIGHT_MAT.opacity = T.night;
  $('tod').textContent = T.name;
}
let low = false;
try { low = localStorage.getItem('khilgaon-low') === '1'; } catch {}
function setQuality(l) {
  low = l;
  renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = !low; sun.castShadow = !low;
  scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
  traffic.count = low ? 90 : 150; people.count = low ? 60 : 110;
  camera.far = low ? 500 : 1500; camera.updateProjectionMatrix();
  $('qual').textContent = low ? 'Low' : 'High';
  try { localStorage.setItem('khilgaon-low', low ? '1' : '0'); } catch {}
}
addEventListener('keydown', (e) => {
  if (e.code === 'KeyT') setTime((tod = (tod + 1) % TIMES.length));
  if (e.code === 'KeyQ') setQuality(!low);
});
setTime(tod); setQuality(low || Q.get('quality') === 'low');

// ---------- player ----------
const st = startSpot();
const keys = {};
let started = false, dragging = false;
const player = new Player({
  scene, camera, city, map, traffic, people, train, sound, keys,
  x: +(Q.get('x') ?? st.x), z: +(Q.get('z') ?? st.z), y: +(Q.get('y') ?? 0.2),
  yaw: Q.has('yaw') ? +Q.get('yaw') : Math.atan2(-(st.look.x - st.x), -(st.look.z - st.z)),
});
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyM') $('mute').textContent = sound.toggleMute() ? '🔇 muted' : '';
  if (e.code === 'Space') e.preventDefault();
  if (started && !e.repeat) player.key(e.code);
});
addEventListener('keyup', (e) => (keys[e.code] = false));
const canvas = renderer.domElement;
$('overlay').addEventListener('click', () => {
  started = true; $('overlay').classList.add('hidden'); sound.init();
  canvas.requestPointerLock?.()?.catch?.(() => {});
});
canvas.addEventListener('mousedown', () => { dragging = true; if (started && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {}); });
addEventListener('mouseup', () => (dragging = false));
addEventListener('mousemove', (e) => {
  if (started && (document.pointerLockElement === canvas || dragging)) player.look(e.movementX, e.movementY);
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

function whereAmI(x, z, y) {
  const deck = map.deckAt(x, z, y);
  if (deck && y > 1) return 'on ' + (deck.s.r.n || 'the flyover');
  const nr = map.nearestRoad(x, z);
  const road = nr && nr.d < 4 && nr.seg.r.n ? nr.seg.r.n : null;
  let place = null, best = 120;
  for (const pl of labels) { const d = Math.hypot(pl.x - x, pl.z - z); if (d < best) { best = d; place = pl.n; } }
  return [road, place && 'near ' + place].filter(Boolean).join(' · ') || 'Khilgaon backstreets';
}

// ---------- loop ----------
const clock = new THREE.Clock();
let t = 0, hudT = 0;
$('loading').remove();
if (Q.has('shot')) {
  started = false; $('overlay').classList.add('hidden');
  for (let i = 0; i < +(Q.get('warm') || 120); i++) step(1 / 30);
  const f = Q.get('follow');
  if (f) { // test camera: stand next to something
    let tgt = null;
    if (f === 'train') { const c = train.cars[1]; if (train.active) { tgt = { x: c.x, z: c.z, fx: c.fx, fz: c.fz, y: 0 }; train.speed = 0; } }
    else if (f === 'person') { const n = people.list.find((n) => Math.hypot(n.x - player.pos.x, n.z - player.pos.z) < 60) || people.list[0]; if (n) { tgt = { x: n.x, z: n.z, fx: n.fx, fz: n.fz, y: n.group.position.y }; n.wait = 1e9; } }
    else { const v = traffic.vehicles.filter((v) => v.type === f && v.pos.y < 1).sort((a, b) => Math.hypot(a.pos.x - player.pos.x, a.pos.z - player.pos.z) - Math.hypot(b.pos.x - player.pos.x, b.pos.z - player.pos.z))[0]; if (v) { tgt = { x: v.pos.x, z: v.pos.z, fx: v.fx, fz: v.fz, y: 0 }; v.max = 0; v.speed = 0; } }
    if (tgt) {
      const d = +(Q.get('dist') || 5), sx = tgt.fz, sz = -tgt.fx, a = 0.6;
      player.pos.set(tgt.x + (sx * Math.cos(a) + tgt.fx * Math.sin(a)) * d, tgt.y, tgt.z + (sz * Math.cos(a) + tgt.fz * Math.sin(a)) * d);
      player.yaw = Math.atan2(-(tgt.x - player.pos.x), -(tgt.z - player.pos.z)); player.pitch = -0.12;
    }
  }
}
else $('overlay').classList.remove('hidden');
function step(dt) {
  t += dt;
  train.update(dt);
  city.update(dt, train);
  traffic.update(dt, t, player.pos, [player.pos, ...people.list.map((n) => ({ x: n.x, z: n.z, y: n.group.position.y }))], city.gates);
  people.update(dt, t, player.pos, traffic, city.gates);
}
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  step(dt);
  player.update(dt, started);
  sound.setListener(player.pos.x, player.pos.z, -Math.sin(player.yaw), -Math.cos(player.yaw));
  sun.position.copy(player.pos).addScaledVector(sunDir, 200); sun.target.position.copy(player.pos);
  minimap.draw(player.pos.x, player.pos.z, player.yaw, traffic, train, labels);
  if ((hudT -= dt) <= 0) {
    hudT = 0.3;
    $('where').textContent = '📍 ' + whereAmI(player.pos.x, player.pos.z, player.pos.y) + (train.active ? ' · 🚆 train coming' : '');
    const h = player.hint(); $('action').textContent = h; $('action').style.display = h ? 'block' : 'none';
  }
  renderer.render(scene, camera);
}
frame();
window.__game = { scene, camera, player, traffic, people, train, city, map, renderer, setView: (y, p) => { player.yaw = y; player.pitch = p; } };
