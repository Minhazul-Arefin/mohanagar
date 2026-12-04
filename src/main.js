import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadMap, MAJOR } from './map.js';
import { createCity } from './city.js';
import { Traffic, VMAT, LIGHT_MAT } from './traffic.js';
import { People, PMAT } from './people.js';
import { Train } from './train.js';
import { Metro } from './metro.js';
import { Sound } from './sound.js';
import { Minimap } from './minimap.js';
import { Player } from './player.js';
import { createLandmarks } from './landmarks.js';
import { Nav, BigMap } from './nav.js';
import { makeSectors, sectorAt } from './sectors.js';
import { sector1Plan, createSector1 } from './sector1.js';
import { Missions } from './missions.js';
import { Shops } from './shops.js';
import { Combat, WEAPONS } from './combat.js';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
// if anything breaks while loading, show it instead of hanging on the loading screen
const showErr = (m) => { const el = document.getElementById('loading'); if (el) { el.style.color = '#b00020'; el.textContent = '⚠️ Error while loading: ' + m + ' — please send this message to the developer.'; } };
addEventListener('error', (e) => showErr(e.message)); addEventListener('unhandledrejection', (e) => showErr(e.reason?.message || e.reason));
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

// ---------- cinematic post-processing (High quality only) ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.3, 0.6, 0.85);
composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSat: { value: 1.08 }, uContrast: { value: 1.06 }, uTint: { value: new THREE.Color(1.03, 1.0, 0.94) }, uVig: { value: 0.32 }, uGrain: { value: 0.025 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uSat, uContrast, uVig, uGrain; uniform vec3 uTint; varying vec2 vUv;
    void main(){
      vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);                      // saturation
      c = max(vec3(0.0), (c - 0.18) * uContrast + 0.18); // contrast around mid-grey (linear)
      c *= uTint;                                     // warm dusty tint
      float d = distance(vUv, vec2(0.5));
      c *= 1.0 - uVig * smoothstep(0.35, 0.85, d);    // vignette
      float n = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * uGrain * (0.4 + l);            // film grain
      gl_FragColor = vec4(c, t.a);
    }`,
});
composer.addPass(grade);
composer.addPass(new OutputPass());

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
// headlights of whatever you drive: one real spotlight (lights the road and walls ahead), dark by day.
// It always stays in the scene, so switching it on doesn't change the light count and recompile every shader.
const head = new THREE.SpotLight('#fff1d6', 0, 80, 0.55, 0.45, 2); scene.add(head, head.target);
let nightK = 0;
const HEAD_I = { cycle: 40, rickshaw: 60, bike: 150, cng: 150 }; // weaker lamps on the small ones; cars, buses, trucks 240

// ---------- world ----------
await status('Loading Dhaka map…');
const map = await loadMap('data/world/');
await status('Preparing the city…');
// vehicle models per traffic type, with how often each appears (see CREDITS.md for the authors)
// weight 0 = showroom only (premium); fit = turn / length / paint fixes for models that need them
const VEHICLE_MODELS = [
  ['cng', 'cng', ['cng_hd', 'cng'], 1], ['cng', 'chennai', ['vehicles/chennai_auto'], 0.3, { rotY: -Math.PI / 2, len: 2.65, paint: '#f2c200' }],
  ['rickshaw', 'rickshaw', ['rickshaw_hd'], 1, { len: 2.45 }], // the model is ~12% oversized: real 28" wheels, a saddle a puller can pedal from
  ['car', 'cubara', ['vehicles/cubara'], 1],
  ['car', 'van', ['vehicles/van'], 0.45, { rotY: Math.PI, len: 5.34, body: ['carpaint', '#efefec'] }], ['car', 'van_blue', ['vehicles/van'], 0.3, { rotY: Math.PI, len: 5.34, body: ['carpaint', '#2f5f8f'] }], ['car', 'van_maroon', ['vehicles/van'], 0.25, { rotY: Math.PI, len: 5.34, body: ['carpaint', '#7e2630'] }], ['car', 'sport', ['car_sport'], 0, { mirror: true }], ['car', 'liga', ['vehicles/liga'], 0],
  ['bus', 'citybus', ['vehicles/citybus'], 0.7], ['bus', 'schoolbus', ['vehicles/bus'], 0.3],
  ['bike', 'yz450f', ['vehicles/yz450f'], 0, { paint: '#1f4fd1' }], ['bike', 'motorcycle', ['vehicles/motorcycle'], 1], ['bike', 'scooter', ['vehicles/scooter'], 0.5, { rotY: Math.PI, len: 1.9 }],
  ['cycle', 'cycle', ['vehicles/cycle'], 1, { paint: '#2b2b2b' }],
  ['truck', 'decorated', ['vehicles/decotruck'], 1.2], ['truck', 'garbage', ['vehicles/garbagetruck'], 0.3], ['truck', 'service', ['vehicles/rdservtruck'], 0.35], ['truck', 'postvan', ['vehicles/postvan'], 0.35],
  ['ambulance', 'ambulance', ['vehicles/ambulance'], 1], ['police', 'police', ['vehicles/policesedan'], 0.6],
  ['police', 'crownvic', ['vehicles/police_crownvic'], 1], ['police', 'explorer', ['vehicles/police_explorer'], 1], ['police', 'raptor', ['vehicles/police_raptor'], 0.7], ['police', 'peugeot', ['vehicles/police_peugeot'], 1],
  ['police', 'sesto', ['vehicles/police_sesto'], 0], // the special police car: kept out of traffic, for later
];
const vehicles = {};
await Promise.all(VEHICLE_MODELS.map(async ([type, name, files, w, o = {}]) => {
  let g = null;
  for (const f of files) { try { g = await new GLTFLoader().loadAsync(`assets/models/${f}.glb`); break; } catch { /* try next */ } }
  if (!g) { console.warn('model missing, using built-in', name); return; }
  g.scene.traverse((m) => {
    if (!m.isMesh) return;
    for (const mt of [].concat(m.material)) {
      if (o.body && new RegExp(o.body[0]).test(mt.name)) mt.color.set(o.body[1]); // body colour for this variant
      if (mt.name === 'Grille') { mt.alphaTest = 0.5; mt.transparent = false; mt.side = THREE.DoubleSide; continue; }
      // solid bodies: some exported materials came out blended / one-sided, which made cars see-through
      if (/decal|optics|graphic/i.test(mt.name)) { mt.transparent = false; mt.alphaTest = 0.5; mt.depthWrite = true; mt.side = THREE.DoubleSide; mt.needsUpdate = true; continue; } // stickers / lights: cut-out
      if (!/glass|tint|vitre|window|lens/i.test(mt.name)) { mt.transparent = false; mt.opacity = 1; mt.alphaTest = 0; mt.depthWrite = true; mt.side = THREE.DoubleSide; mt.needsUpdate = true; continue; }
      if (/glass|tint|vitre|window/i.test(mt.name)) { mt.color.set('#2c3b42'); mt.map = null; mt.transparent = true; mt.opacity = 0.45; mt.metalness = 0.2; mt.roughness = 0.05; mt.depthWrite = false; }
    }
  });
  // the sports car is a left-hand-drive (US) model: mirror it so the steering wheel is on the right, as in Bangladesh
  if (o.mirror) g.scene.scale.x = -1;
  // models whose textures were lost: one body colour
  if (o.paint) g.scene.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) if (!mt.transparent && !mt.map) mt.color.set(o.paint); });
  let root = g.scene;
  if (o.rotY || o.len) { // turn to face +Z and scale to the real length
    root = new THREE.Group(); g.scene.rotation.y = o.rotY || 0; root.add(g.scene);
    if (o.len) { const s0 = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()); root.scale.setScalar(o.len / s0.z); }
    const bb = new THREE.Box3().setFromObject(root); g.scene.position.y -= bb.min.y / root.scale.x;
  }
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  (vehicles[type] ||= []).push({ scene: root, len: size.z, wid: size.x, w, name });
}));
// street and park trees (tools/blender/trees_pack.py): each has light 'name_lo' / 'name_far' versions for distance; base = scale
const TREE_BASE = { palm_a: 0.95 };
const trees = await new GLTFLoader().loadAsync('assets/models/nature/trees.glb').then((g) => {
  const o = {};
  for (const n of [...g.scene.children]) {
    n.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) { if (/leaves/.test(mt.name)) Object.assign(mt, { alphaTest: 0.5, transparent: false, side: THREE.DoubleSide }); else mt.side = THREE.FrontSide; } });
    o[n.name] = { scene: n, base: TREE_BASE[n.name] || 1 };
  }
  for (const k in o) { if (o[k + '_lo']) o[k].lo = o[k + '_lo']; if (o[k + '_far']) o[k].far = o[k + '_far']; }
  return o;
}).catch(() => null);
const city = createCity(scene, renderer, map, { ...sector1Plan(map), parked: vehicles, trees });
const st = startSpot();
const SX = +(Q.get('x') ?? st.x), SZ = +(Q.get('z') ?? st.z);
await city.preload(SX, SZ, 480, (n, total) => status(`Building Dhaka… ${n} / ${total} blocks`));
const sound = new Sound();
const train = new Train(scene, map, sound);
// models made in Blender (tools/blender/*.py)
const assets = {};
await status('Loading 3D models…');
// first file found wins; missing models fall back to the built-in ones
// player body (Mixamo-rigged character, animated in code)
for (const f of ['tony', 'jack']) { try { assets.jack = (await new GLTFLoader().loadAsync(`assets/models/${f}.glb`)).scene; break; } catch { /* next */ } }
// pedestrians: rigged character pack (animated in code)
await status('Loading people…');
const PEOPLE = ["47_female", "48_female", "49_female", "50_female", "51_female", "52_female", "53_female", "54_female", "55_female", "57_female", "male_46", "male_47", "male_48", "male_49", "male_50", "male_51", "male_52", "male_53", "male_54", "male_55", "male_57"];
const bodies = {}; // name -> rigged character (also the outfits sold in the clothes shop)
await Promise.all(PEOPLE.map((n) => new GLTFLoader().loadAsync(`assets/models/people/${n}.glb`).then((g) => { bodies[n] = g.scene; }).catch(() => null)));
const peopleTemplates = PEOPLE.map((n) => bodies[n]).filter(Boolean);
const traffic = new Traffic(scene, map, sound, { assets: vehicles, drivers: peopleTemplates });
traffic.setSignals(city.signals, city.signalAt);
// props: shop displays, rifles (see CREDITS.md)
const props = {};
await Promise.all([['ak47', 'props/ak47'], ['ak12', 'props/ak12sk', Math.PI], ['mannequinA', 'props/mannequin_winter'], ['mannequinB', 'props/mannequin_oracle'], ['mannequinC', 'props/mannequin_sari'], ['atelier', 'props/atelier'], ['minar', 'landmarks/shaheed_minar'], ['plants', 'nature/plants']].map(async ([k, f, rotY]) => {
  try { const g = (await new GLTFLoader().loadAsync(`assets/models/${f}.glb`)).scene; if (rotY) { const w = new THREE.Group(); g.rotation.y = rotY; w.add(g); props[k] = w; } else props[k] = g; } catch { /* missing: skip */ }
}));
await status('Launching boats at Sadarghat…');
const aircraft = {};
await Promise.all([['a310', Math.PI], ['j7'], ['c17'], ['dc9'], ['mig33'], ['c18'], ['bizjet'], ['scifijet'], ['hangar', 0, 'props/hangar'], ['coach', Math.PI / 2, 'props/coach'], ['fort', 0, 'landmarks/hajiganj_fort'], ['frigate', 0, 'vehicles/frigate'], ['s350', 0, 'military/s350'], ['flak88', 0, 'military/flak88'], ['footbridge', 0, 'props/footbridge'], ['archbridge', 0, 'props/archbridge'],
  // more aircraft (Su-57, Sol-74 and Chernovan Nemesis jets; Merlin and MH-6 helicopters), army kit, naval dock containers
  ['su57'], ['sol74'], ['nemesis'], ['merlin', Math.PI / 2], ['mh6', -Math.PI / 4],
  ['tank', 0, 'military/tank'], ['soldier', -Math.PI / 2, 'military/soldier'], ['checkpoint', 0, 'military/checkpoint'], ['basekit', 0, 'military/basekit'],
  ['barricades', 0, 'military/barricades'], ['sandbags', 0, 'military/sandbags'], ['containers', 0, 'props/containers']].map(async ([k, rotY, path]) => {
  try { const g = (await new GLTFLoader().loadAsync(`assets/models/${path || 'aircraft/' + k}.glb`)).scene; if (k === 'hangar') g.traverse((m) => { if (m.isMesh) [].concat(m.material).forEach((mt) => { if (mt.color && mt.color.getHSL({}).l < 0.25) mt.color.set('#8b939b'); }); });
  if (rotY) { const w = new THREE.Group(); g.rotation.y = rotY; w.add(g); aircraft[k] = w; } else aircraft[k] = g; } catch { /* missing */ }
}));
if (aircraft.coach) train.setCoach(aircraft.coach); // Bangladesh Railway LHB coaches
// the S-350 launcher's camouflage material came in as see-through: solid paint, only its glass stays clear
aircraft.barricades?.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) if (!mt.map) mt.color.set('#b7b3a8'); }); // plain concrete
aircraft.s350?.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) if (!/vitre/i.test(mt.name)) Object.assign(mt, { transparent: false, opacity: 1, depthWrite: true, alphaTest: 0 }); });
// Dhaka Metro Rail (MRT Line 6): stations on the viaduct and three trains (tools/blender/metro.py)
const metro = new Metro(scene, map, await new GLTFLoader().loadAsync('assets/models/vehicles/metro.glb').then((g) => g.scene).catch(() => null));
// Bangladesh Air Force colours (looked up: BAF fighters fly in blue schemes, the MiG-29 in multi-tone blue, the F-7 in
// light blue; transports in medium grey). The MiG gets a tiling multi-tone blue camouflage; the J-7 its own texture
// tinted blue. The other models have their own UV layouts, so the pattern is projected from each one's shape (uv1).
const CAMO = (() => {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
  let sd = 9; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  x.fillStyle = '#8ea3b9'; x.fillRect(0, 0, N, N);
  const blob = (cx, cy, R, rgb, a) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { // drawn 9 times so it tiles
    const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, R); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.6, `rgba(${rgb},${a * 0.6})`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(cx + ox - R, cy + oy - R, 2 * R, 2 * R); } };
  for (let i = 0; i < 70; i++) blob(r() * N, r() * N, 30 + r() * 70, '108,131,158', 0.55); // mid blue clouds
  for (let i = 0; i < 40; i++) blob(r() * N, r() * N, 18 + r() * 45, '82,102,130', 0.5);   // dark blue mottles
  for (let i = 0; i < 45; i++) blob(r() * N, r() * N, 15 + r() * 40, '178,194,210', 0.4); // light blue-grey patches
  x.strokeStyle = 'rgba(40,50,62,0.28)'; x.lineWidth = 1; // panel lines
  for (let k = 0; k < N; k += 64) { x.beginPath(); x.moveTo(k + 0.5, 0); x.lineTo(k + 0.5, N); x.stroke(); }
  for (let k = 32; k < N; k += 128) { x.beginPath(); x.moveTo(0, k + 0.5); x.lineTo(N, k + 0.5); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.channel = 1; t.anisotropy = 4; return t;
})();
function camoUV(mesh) { // uv1 from position: each vertex projected along its normal's main axis, one texture tile per 10 m
  const g = mesh.geometry; if (g.attributes.uv1) return; if (!g.attributes.normal) g.computeVertexNormals();
  mesh.updateWorldMatrix(true, false);
  const P = g.attributes.position, Nm = g.attributes.normal, uv = new Float32Array(P.count * 2), v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); n.fromBufferAttribute(Nm, i).applyMatrix3(nm);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const [u, w] = ay >= ax && ay >= az ? [v.x, v.z] : ax >= az ? [v.z, v.y] : [v.x, v.y];
    uv[i * 2] = u / 10; uv[i * 2 + 1] = w / 10;
  }
  g.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
}
const GLASS = /glass|canopy|window|vitre|windscreen|screen|lens/i;
const MILITARY_AC = ['j7', 'mig33', 'su57', 'sol74', 'nemesis', 'scifijet', 'c17', 'c18', 'merlin', 'mh6'];
// solid aircraft: several models came with their bodies set to blend (see-through, e.g. the Su-57 and C-17) or one-sided
for (const k of [...MILITARY_AC, 'a310', 'dc9', 'bizjet']) aircraft[k]?.traverse((m) => {
  if (m.isMesh) for (const mt of [].concat(m.material)) {
    if (GLASS.test(mt.name)) continue;
    Object.assign(mt, { transparent: false, opacity: 1, depthWrite: true, alphaTest: 0, alphaMap: null, side: THREE.DoubleSide }); mt.needsUpdate = true;
  }
});
// paint: MiG in BAF multi-tone blue camouflage, J-7 tinted BAF light blue, transports in medium grey
const paintable = (mt) => mt.color && !GLASS.test(mt.name) && !/flag|pilot|seat|exhaust|wheel|tyre|tire|roundel/i.test(mt.name) && (mt.map || mt.color.getHSL({}, THREE.SRGBColorSpace).l >= 0.15);
aircraft.mig33?.traverse((m) => {
  if (!m.isMesh) return; let painted = false;
  for (const mt of [].concat(m.material)) if (paintable(mt)) { mt.map = CAMO; mt.color.set('#ffffff'); mt.metalness = 0.05; mt.roughness = 0.8; mt.needsUpdate = true; painted = true; }
  if (painted) camoUV(m);
});
aircraft.j7?.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) if (paintable(mt)) mt.color.set(mt.map ? '#a9c0d8' : '#7f9ab6'); });
for (const k of ['c17', 'c18']) aircraft[k]?.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) if (paintable(mt)) { mt.map = null; mt.color.set('#8d9396'); mt.metalness = 0.1; mt.roughness = 0.75; mt.needsUpdate = true; } });
// the BAF roundel (a red disc on a green one, half its size) on both sides of the tail fin of every military aircraft.
// The fin is found by casting rays from each side at the rear upper part: the side-facing hits that line up with the
// highest one are the fin; the roundel goes at their middle, sized to the fin.
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(128, 128, 127, 0, 6.2832); g.fill();
  g.fillStyle = '#006a4e'; g.beginPath(); g.arc(128, 128, 118, 0, 6.2832); g.fill();
  g.fillStyle = '#f42a41'; g.beginPath(); g.arc(128, 128, 59, 0, 6.2832); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const RM = new THREE.MeshStandardMaterial({ name: 'roundel', map: tex, transparent: true, alphaTest: 0.5, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4 });
  const ray = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (const k of MILITARY_AC) {
    const model = aircraft[k]; if (!model) continue;
    model.updateMatrixWorld(true);
    const spins = (m) => { for (let q = m; q && q !== model; q = q.parent) if (/rotor/.test(q.name)) return true; return false; }; // rotors aren't fins
    const meshes = []; model.traverse((m) => { if (m.isMesh && !m.name.includes('missile') && !spins(m)) meshes.push(m); });
    const box = new THREE.Box3().setFromObject(model), L = box.max.z - box.min.z, H = box.max.y - box.min.y;
    for (const sd of [1, -1]) {
      const hits = [];
      for (let z = box.min.z; z < box.min.z + L * 0.38; z += L / 70) for (let y = box.max.y; y > box.min.y + H * 0.3; y -= H / 50) {
        ray.set(o.set(sd * (Math.abs(box.max.x) + Math.abs(box.min.x) + 5), y, z), d.set(-sd, 0, 0));
        const h = ray.intersectObjects(meshes, false)[0]; if (!h || !h.face) continue;
        nrm.copy(h.face.normal).transformDirection(h.object.matrixWorld); if (Math.abs(nrm.x) < 0.6) continue;
        hits.push(h.point.clone());
      }
      if (!hits.length) continue;
      const top = hits.reduce((a, b) => (b.y > a.y ? b : a));
      const fin = hits.filter((p) => Math.abs(p.x - top.x) < Math.max(0.35, L * 0.02));
      const span = Math.max(...fin.map((p) => p.y)) - Math.min(...fin.map((p) => p.y));
      const cnt = fin.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(fin.length);
      const heli = k === 'merlin' || k === 'mh6'; // helicopters: a small roundel that fits the tail
      const r = heli ? Math.min(k === 'mh6' ? 0.18 : 0.32, Math.max(0.12, span * 0.25)) : Math.max(0.22, L * 0.025, Math.min(1.4, span * 0.3));
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32), RM); disc.name = 'roundel';
      disc.position.copy(cnt).add(d.set(sd * 0.04, 0, 0)); disc.rotation.y = sd * Math.PI / 2;
      model.worldToLocal(disc.position); model.add(disc);
    }
  }
}
// weapons for every military aircraft: air-to-air missiles on pylons under the wings (right mouse) and a twin cannon
// in the nose (left mouse), see combat.js. The J-7's points are hand-placed; the others are found by casting rays
// at each model's underside, since every model is shaped differently.
{
  const MW = new THREE.MeshStandardMaterial({ color: '#e4e6e1', roughness: 0.5, metalness: 0.2 }), MD = new THREE.MeshStandardMaterial({ color: '#4a4f52', roughness: 0.6 });
  const missile = new THREE.Group();
  missile.add(new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 2.4, 10).rotateX(Math.PI / 2), MW));
  missile.add(new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.35, 10).rotateX(Math.PI / 2).translate(0, 0, 1.375), MD));
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.32, 0.3), MW); f.position.set(0, 0, -1.0); f.rotation.z = i * Math.PI / 4 * 2 + Math.PI / 4; f.geometry.translate(0, 0.15, 0); missile.add(f); }
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.16, 0.18), MW); f.position.set(0, 0, 0.75); f.rotation.z = i * Math.PI / 2 + Math.PI / 4; f.geometry.translate(0, 0.08, 0); missile.add(f); }
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 1.1), MD);
  const hang = (model, pts, gun) => {
    for (const [x, y, z] of pts) {
      const p = pylon.clone(); p.position.set(x, y + 0.13, z); model.add(p);
      const m = missile.clone(); m.name = 'missile'; m.position.set(x, y, z); model.add(m);
    }
    model.userData.gun = gun; model.userData.armed = true;
  };
  if (aircraft.j7) hang(aircraft.j7, [[-2.55, 0.72, -2.4], [2.55, 0.72, -2.4], [-1.75, 0.46, -2.2], [1.75, 0.46, -2.2]], [[-0.5, 0.75, 2.4], [0.5, 0.75, 2.4]]);
  const ray = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0), down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  for (const k of ['mig33', 'scifijet', 'c17', 'c18', 'su57', 'sol74', 'nemesis', 'merlin', 'mh6']) {
    const heli = k === 'merlin' || k === 'mh6'; // helicopters: a nose gun, no wings to hang missiles from
    const model = aircraft[k]; if (!model) continue;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), hx = (box.max.x - box.min.x) / 2, cx = (box.max.x + box.min.x) / 2;
    const under = (x, z) => { ray.set(o.set(x, box.min.y - 5, z), up); const h = ray.intersectObject(model, true)[0]; return h ? h.point.y : null; };
    const pts = [];
    if (!heli) for (const f of [0.3, 0.55]) for (const sd of [-1, 1]) {
      const x = cx + sd * f * hx, hits = [];
      for (let z = box.min.z; z <= box.max.z; z += 0.25) { const y = under(x, z); if (y !== null) hits.push([z, y]); }
      if (hits.length < 3) continue;
      const [z, y] = hits[hits.length >> 1]; // the middle of the wing's chord there
      pts.push([x, y - 0.22, z]);
    }
    // cannon muzzles: either side of the nose, a fifth of the length back from the tip
    const zg = box.max.z - (box.max.z - box.min.z) * 0.2;
    ray.set(o.set(cx, box.max.y + 5, zg), down); const top = ray.intersectObject(model, true)[0];
    const yb = under(cx, zg), yg = top && yb !== null ? (top.point.y + yb) / 2 : (box.max.y + box.min.y) / 2;
    hang(model, pts, [[cx - 0.6, yg, zg], [cx + 0.6, yg, zg]]);
    console.log('armed', k, pts.length, 'missiles');
  }
}
// the navy frigate (tools/blender/ship.py): a 76 mm gun on the foredeck, four anti-ship missile canisters behind it,
// and the Bangladesh flag at the stern. Deck heights are found by casting rays down onto the model.
if (aircraft.frigate) {
  const F = aircraft.frigate, ray = new THREE.Raycaster(), o = new THREE.Vector3(), dn = new THREE.Vector3(0, -1, 0);
  F.updateMatrixWorld(true);
  const deckAt = (x, z) => { ray.set(o.set(x, 80, z), dn); const h = ray.intersectObject(F, true)[0]; return h ? h.point.y : null; };
  const G = new THREE.MeshStandardMaterial({ color: '#8c9399', roughness: 0.6, metalness: 0.3 }), GD = new THREE.MeshStandardMaterial({ color: '#4b5359', roughness: 0.6 });
  const yg = deckAt(0, 50);
  if (yg !== null) {
    const gun = new THREE.Group(); gun.position.set(0, yg, 50);
    gun.add(new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 1.0, 20).translate(0, 0.5, 0), G));
    gun.add(new THREE.Mesh(new THREE.SphereGeometry(1.75, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1.15).translate(0, 1.0, 0), G));
    gun.add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 4.8, 10).rotateX(Math.PI / 2).translate(0, 1.6, 3.6), GD));
    gun.name = 'gun'; F.add(gun);
  }
  const ym = deckAt(0, 33);
  if (ym !== null) for (const sx of [-1, 1]) for (const k of [0, 1]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 6), GD); c.position.set(sx * (1.2 + k * 0.85), ym + 1.3 + k * 0.15, 33); c.rotation.x = -0.2; c.rotation.y = sx * 0.35; F.add(c);
  }
  const ys = deckAt(0, -66);
  if (ys !== null) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5, 6).translate(0, 2.5, 0), GD); pole.position.set(0, ys, -68); F.add(pole);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.44), new THREE.MeshStandardMaterial({ color: '#006a4e', side: THREE.DoubleSide, roughness: 0.9 }));
    fl.position.set(0, ys + 4.2, -69.25); fl.rotation.y = Math.PI / 2; F.add(fl);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.44, 20), new THREE.MeshStandardMaterial({ color: '#f42a41', side: THREE.DoubleSide }));
    disc.position.set(0.01, ys + 4.2, -69.15); disc.rotation.y = Math.PI / 2; F.add(disc);
  }
}
const landmarks = createLandmarks(scene, map, city, { aircraft });
const sector1 = await createSector1(scene, map, city, { ...props, trees });
const people = new People(scene, map, { count: 110, templates: peopleTemplates });
const minimap = new Minimap($('minimap'), map, city);
const labels = map.pois.filter((p) => /marketplace|place_of_worship|school|college|park|playground|police|hospital|community_centre|bus_station/.test(p.a || ''));
labels.push({ n: 'Khilgaon Flyover', ...flyoverMid() });
// neighbourhoods (shown on the HUD and minimap)
const DISTRICTS = [
  ['Hazrat Shahjalal Airport', 23.8433, 90.3978], ['Dhaka Cantonment', 23.8223, 90.3958], ['BNS Haji Mohsin (Navy)', 23.6882, 90.4296], ['BAF Base Bashar (Tejgaon)', 23.7789, 90.3841], ['Bashundhara', 23.8135, 90.4320],
  ['Baridhara', 23.8005, 90.4219], ['Gulshan 2', 23.7949, 90.4143], ['Banani', 23.7937, 90.4044], ['Gulshan 1', 23.7806, 90.4167],
  ['Badda', 23.7805, 90.4265], ['Mohakhali', 23.7781, 90.3990], ['Tejgaon', 23.7610, 90.3930], ['Hatirjheel', 23.7570, 90.4060],
  ['Rampura', 23.7612, 90.4210], ['Moghbazar', 23.7490, 90.4040], ['Malibagh', 23.7480, 90.4140], ['Khilgaon', 23.7506, 90.4233],
  ['Shantinagar', 23.7390, 90.4130], ['Shahbag', 23.7385, 90.3955], ['Motijheel', 23.7330, 90.4180], ['Kamalapur', 23.7320, 90.4260],
  ['Gulistan', 23.7255, 90.4120], ['Lalbagh', 23.7190, 90.3880], ['Puran Dhaka', 23.7160, 90.4040], ['Sadarghat', 23.7060, 90.4095],
  ['Uttara', 23.8740, 90.3990], ['Tongi', 23.8930, 90.4050], ['Khilkhet', 23.8300, 90.4200], ['Kuril', 23.8160, 90.4210],
  ['Mirpur 10', 23.8069, 90.3687], ['Mirpur 1', 23.7957, 90.3537], ['Pallabi', 23.8250, 90.3650], ['Gabtoli', 23.7830, 90.3430],
  ['Mohammadpur', 23.7650, 90.3580], ['Dhanmondi', 23.7461, 90.3742], ['Hazaribagh', 23.7330, 90.3640], ['Kamrangirchar', 23.7150, 90.3700],
  ['Azimpur', 23.7270, 90.3850], ['Jatrabari', 23.7104, 90.4340], ['Gendaria', 23.7050, 90.4240], ['Demra', 23.7230, 90.4800],
  ['Aftabnagar', 23.7660, 90.4440], ['Bashundhara R/A', 23.8190, 90.4440],
].map(([n, lat, lon]) => ({ n, district: true, ...map.toXZ(lat, lon) }));
labels.unshift(...DISTRICTS);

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


// ---------- time of day: a running clock (1 game hour = 1 real minute), and quality (Q) ----------
const LOOK = {
  day: { bloom: 0.25, tint: [1.03, 1.0, 0.94], sun: '#ffe7c4', sunI: 2.6, hemi: 0.65, hemiSky: '#dfe6ee', env: 0.4, fog: '#c8c9c4', near: 25, far: 360, exp: 0.78, night: 0, turb: 14 },
  dawn: { bloom: 0.4, tint: [1.06, 0.98, 0.92], sun: '#ffb27a', sunI: 1.6, hemi: 0.45, hemiSky: '#d8c4c8', env: 0.25, fog: '#c4b0a4', near: 20, far: 320, exp: 0.85, night: 0.35, turb: 16 },
  dusk: { bloom: 0.45, tint: [1.08, 0.97, 0.86], sun: '#ffa860', sunI: 1.7, hemi: 0.45, hemiSky: '#e8c8b0', env: 0.25, fog: '#c9a98e', near: 20, far: 320, exp: 0.85, night: 0.45, turb: 18 },
  night: { bloom: 0.95, tint: [0.95, 0.98, 1.08], sun: '#8fa6d8', sunI: 0.12, hemi: 0.32, hemiSky: '#4a5a80', env: 0.05, fog: '#1b2030', near: 15, far: 260, exp: 1.0, night: 1, turb: 10 },
};
const KEYS = [[0, 'night'], [4.8, 'night'], [6.2, 'dawn'], [8, 'day'], [16.3, 'day'], [18, 'dusk'], [19.4, 'night'], [24, 'night']];
const _ca = new THREE.Color(), _cb = new THREE.Color();
function lookAt(h) {
  let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
  const [h0, a] = KEYS[i], [h1, b] = KEYS[i + 1], t = Math.min(1, Math.max(0, (h - h0) / (h1 - h0 || 1))), A = LOOK[a], B = LOOK[b], o = {};
  for (const k in A) {
    if (typeof A[k] === 'number') o[k] = A[k] + (B[k] - A[k]) * t;
    else if (Array.isArray(A[k])) o[k] = A[k].map((v, j) => v + (B[k][j] - v) * t);
    else o[k] = '#' + _ca.set(A[k]).lerp(_cb.set(B[k]), t).getHexString();
  }
  // the sun crosses the sky from east (6:00) through south to west (18:00)
  o.elev = h > 6 && h < 18 ? 62 * Math.sin((Math.PI * (h - 6)) / 12) : -12;
  o.az = 90 + ((Math.min(18, Math.max(6, h)) - 6) / 12) * 180;
  return o;
}
let lastEnv = -1;
function setTime(T) {
  sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - Math.max(T.elev, -12)), THREE.MathUtils.degToRad(T.az));
  sky.material.uniforms.sunPosition.value.copy(sunDir); sky.material.uniforms.turbidity.value = T.turb;
  sun.color.set(T.sun); sun.intensity = T.sunI; if (T.elev < 0) sunDir.set(0.3, 1, 0.2).normalize();
  hemi.intensity = T.hemi; hemi.color.set(T.hemiSky);
  if (Math.abs(T.env - lastEnv) > 0.03) { // reflections: walk the materials only when it changed enough
    lastEnv = T.env;
    const mats = new Set([VMAT, PMAT]);
    for (const a of [...Object.values(assets), ...Object.values(vehicles).flat().map((v) => v.scene)]) if (a) a.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => mats.add(m)); });
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => mats.add(m)); });
    mats.forEach((m) => { if ('envMapIntensity' in m) m.envMapIntensity = T.env; });
  }
  scene.fog.color.set(T.fog); scene.fog.near = T.near; scene.fog.far = T.far;
  renderer.toneMappingExposure = T.exp;
  sky.visible = T.elev > -5; if (!sky.visible) (scene.background ||= new THREE.Color()).set(T.fog); else scene.background = null;
  city.setNight(T.night);
  bloom.strength = T.bloom; grade.uniforms.uTint.value.setRGB(...T.tint);
  LIGHT_MAT.visible = T.night > 0.3; LIGHT_MAT.opacity = T.night; nightK = T.night;
}
// ?time=night / evening / morning / 21.5 still works for testing; otherwise the day starts at 9:30
const START = { morning: 7, day: 10, evening: 17.6, night: 21 };
let hour = Q.has('time') ? (START[Q.get('time').toLowerCase()] ?? (+Q.get('time') || 9.5)) : 9.5, clockT = 0;
const clockText = () => { const h = Math.floor(hour), m = Math.floor((hour - h) * 60); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
function tickClock(dt) {
  hour = (hour + dt / 60) % 24;
  if ((clockT -= dt) <= 0) { clockT = 0.5; setTime(lookAt(hour)); $('tod').textContent = clockText(); }
}
let low = false;
try { low = localStorage.getItem('khilgaon-low') === '1'; } catch {}
function setQuality(l) {
  low = l;
  renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, 1.75)); composer.setPixelRatio(renderer.getPixelRatio());
  renderer.shadowMap.enabled = !low; sun.castShadow = !low;
  scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
  traffic.count = low ? 90 : 150; people.count = low ? 60 : 110;
  camera.far = low ? 500 : 1500; camera.updateProjectionMatrix();
  $('qual').textContent = low ? 'Low' : 'High';
  try { localStorage.setItem('khilgaon-low', low ? '1' : '0'); } catch {}
}
addEventListener('keydown', (e) => {
  if (e.code === 'KeyQ') setQuality(!low);
});
tickClock(0); setQuality(low || Q.get('quality') === 'low');

// ---------- player ----------
const keys = {};
let started = false, dragging = false;
let bigmap = { open: false, toggle() {}, draw() {} }; // replaced once the map UI is ready
const player = new Player({
  scene, camera, city, map, traffic, people, train, sound, keys, inWater: landmarks.inWater, body: assets.jack,
  x: SX, z: SZ, y: +(Q.get('y') ?? 0.2),
  yaw: Q.has('yaw') ? +Q.get('yaw') : Math.atan2(-(st.look.x - st.x), -(st.look.z - st.z)),
});
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyN') $('mute').textContent = sound.toggleMute() ? '🔇 muted' : '';
  if (e.code === 'KeyM' && started) bigmap.toggle();
  if (bigmap.open) return;
  if (e.code === 'Space') e.preventDefault();
  if (started && !e.repeat && !bigmap.open) player.key(e.code);
});
addEventListener('keyup', (e) => (keys[e.code] = false));

// ---------- navigation: GPS route + full map + taxi ----------
const nav = new Nav(map);
const sectors = makeSectors(map);
let travelling = false;
async function taxi(x, z, name) {
  if (travelling) return;
  travelling = true;
  if (player.mode !== 'walk') player.leave(player.mode === 'drive');
  const n = nav.nearestNode(x, z), p = n != null ? map.nodes[n] : { x, z };
  const nr = map.nearestRoad(p.x, p.z), w = nr ? nr.seg.w / 2 + 1.5 : 0;
  const tx = p.x + w, tz = p.z;
  const ld = document.createElement('div'); ld.id = 'loading'; ld.textContent = `🚕 Taking a taxi to ${name}…`; document.body.appendChild(ld);
  await city.preload(tx, tz, 380, (k, total) => { ld.textContent = `🚕 Taking a taxi to ${name}… ${k}/${total}`; return new Promise((r) => setTimeout(r, 0)); });
  player.pos.set(tx, 0.2, tz); player.vy = 0;
  ld.remove(); travelling = false;
  if (Math.hypot(nav.dest?.x - x, nav.dest?.z - z) < 1) nav.setDestination(name, x, z, tx, tz);
}
// ---------- missions (yellow beacons, E to start) ----------
let toastT = 0;
const missions = new Missions(scene, map, nav, {
  panel: (h) => { const el = $('mission'); if (el.innerHTML !== h) el.innerHTML = h; el.style.display = h ? 'block' : 'none'; },
  toast: (h, sec) => { $('toast').innerHTML = h; $('toast').style.display = 'block'; toastT = sec; },
  money: (m) => { $('money').textContent = m ? '৳ ' + m.toLocaleString('en-IN') : ''; },
});
player.planes = landmarks.planes;
// the plane parked closest to each airfield, for the map legend
const nearestPlane = (la, lo) => { const c = map.toXZ(la, lo); let b = null, bd = 3000; for (const p of landmarks.planes) { const d = Math.hypot(p.home.x - c.x, p.home.z - c.z); if (d < bd) { bd = d; b = p.home; } } return b; };
const airfields = [['Shahjalal Airport — planes', 23.8402, 90.3972], ['Tejgaon air base — planes', 23.7765, 90.3870]].map(([n, la, lo]) => ({ n, p: nearestPlane(la, lo) })).filter((a) => a.p);
const shops = new Shops(scene, map, {
  player, traffic, missions, bodies: { ...bodies, tony: assets.jack },
  display: { mannequinA: props.mannequinA, mannequinB: props.mannequinB, mannequinC: props.mannequinC, ak47: props.ak47, ak12: props.ak12,
    bike: vehicles.bike?.[0]?.scene, auto: vehicles.cng?.find((v) => v.name === 'chennai')?.scene },
  ui: {
    shop: (h) => { const el = $('shop'); if (el.innerHTML !== h) el.innerHTML = h; el.style.display = h ? 'block' : 'none'; },
    toast: (h, sec) => { $('toast').innerHTML = h; $('toast').style.display = 'block'; toastT = sec; },
    money: (m) => { $('money').textContent = m ? '৳ ' + m.toLocaleString('en-IN') : ''; },
  },
});
// ---------- combat ----------
let hurtT = 0;
const combat = new Combat(scene, {
  player, people, city, map, sound, camera, bodies, guns: { ak12: props.ak12, ak47: props.ak47 },
  ui: {
    hud: (c) => { $('hpbar').style.width = Math.max(0, c.hp) + '%'; $('arbar').style.width = c.armour + '%'; const W = WEAPONS[c.weapon]; $('weapon').textContent = `${W.icon} ${W.name}${W.ammo ? ' · ' + (c.ammo[c.weapon] || 0) : ''}`; },
    toast: (h, sec) => { $('toast').innerHTML = h; $('toast').style.display = 'block'; toastT = sec; },
    flash: () => { $('hurt').style.opacity = 1; hurtT = 0.15; },
  },
});
shops.combat = combat; missions.combat = combat;
// map legend: where to buy things, where to fly, where the missions start
const ICON = { cars: ['🚗', 'buy cars, bikes, autos'], guns: ['🔫', 'weapons, ammo, armour'], clothes: ['👕', 'outfits'] };
const mapPois = [
  ...shops.list.map((s) => ({ n: s.name[1].split(' · ')[0], x: s.door.x, z: s.door.z, color: s.color, icon: ICON[s.id][0], sub: ICON[s.id][1] })),
  ...airfields.map((a) => ({ n: a.n, x: a.p.x, z: a.p.z, color: '#455a64', icon: '✈', sub: 'F to board' })),
  ...missions.list.map((m) => ({ n: m.title.split(' · ')[1] || m.title, x: missions.pos[m.start].x, z: missions.pos[m.start].z, color: '#e0a800', icon: '!', sub: `mission · ৳${m.reward}` })),
];
combat.onDown = () => {
  if (missions.active) missions.end(false);
  const fee = Math.min(missions.money, 300); missions.money -= fee; missions.saveGame(); missions.ui.money(missions.money);
  $('toast').innerHTML = `🏥 <b>Knocked out</b><br>You wake up at Dhaka Medical College. Treatment: ৳${fee}.`; $('toast').style.display = 'block'; toastT = 4;
};
renderer.domElement.addEventListener('mousedown', (e) => {
  if (!started || bigmap.open || document.pointerLockElement !== renderer.domElement) return;
  if (e.button === 0) { combat.trigger = true; combat.fire(); }
  if (e.button === 2) { combat.aiming = true; if (player.mode === 'fly') combat.launch(); }
});
addEventListener('mouseup', (e) => { if (e.button === 2) combat.aiming = false; if (e.button === 0) combat.trigger = false; });
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (started && !bigmap.open && player.mode === 'walk') combat.cycle(e.deltaY > 0 ? 1 : -1); }, { passive: true });
addEventListener('keydown', (e) => {
  if (!started || bigmap.open || e.repeat) return;
  if (shops.key(e.code)) return;
  if (combat.key(e.code)) return;
  if (e.code === 'KeyE' || e.code === 'Backspace') missions.key(e.code, player);
});
bigmap = new BigMap($('bigmap'), map, city, nav, {
  pois: mapPois,
  sectors,
  onTaxi: taxi,
  getPlayer: () => ({ x: player.pos.x, z: player.pos.z, yaw: player.yaw }),
});
if (Q.get('goto')) { const l = nav.landmarks.find((l) => l.n.toLowerCase().includes(Q.get('goto').toLowerCase())); if (l) nav.setDestination(l.n, l.x, l.z, player.pos.x, player.pos.z); }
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
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

function whereAmI(x, z, y) {
  let dist = null, bd = 1e9;
  for (const d of DISTRICTS) { const k = Math.hypot(d.x - x, d.z - z); if (k < bd) { bd = k; dist = d.n; } }
  const deck = map.deckAt(x, z, y);
  if (deck && y > 1) return dist + ' · on ' + (deck.s.r.n || 'the flyover');
  const nr = map.nearestRoad(x, z);
  const road = nr && nr.d < 4 && nr.seg.r.n ? nr.seg.r.n : null;
  let place = null, best = 90;
  for (const pl of labels) { if (pl.district) continue; const d = Math.hypot(pl.x - x, pl.z - z); if (d < best) { best = d; place = pl.n; } }
  return [dist, road, place && 'near ' + place].filter(Boolean).join(' · ');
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
  metro.update(dt);
  city.update(dt, train);
  traffic.update(dt, t, player.pos, [player.pos, ...people.list.map((n) => ({ x: n.x, z: n.z, y: n.group.position.y }))], city.gates);
  people.update(dt, t, player.pos, traffic, city.gates);
  landmarks.update(dt, t);
}
// flying: put the gunsight where the nose (and cannon) points 600 m ahead, the aim dot where the mouse steers,
// and a red box on whatever a missile would lock onto
const _fv = new THREE.Vector3(), _fp = new THREE.Vector3();
function onScreen(el, p3) {
  _fp.copy(p3).project(camera);
  const vis = _fp.z < 1 && Math.abs(_fp.x) < 1.2 && Math.abs(_fp.y) < 1.2;
  el.style.display = vis ? 'block' : 'none';
  if (vis) { el.style.left = ((_fp.x + 1) / 2) * innerWidth + 'px'; el.style.top = ((1 - _fp.y) / 2) * innerHeight + 'px'; }
}
function flightHud() {
  const fly = player.mode === 'fly' && started, pip = $('pipper'), dot = $('aimdot'), box = $('lockbox');
  if (!fly) { pip.style.display = dot.style.display = box.style.display = 'none'; return; }
  const m = player.plane.mesh; m.updateMatrixWorld();
  onScreen(pip, _fv.set(0, 0, 1).transformDirection(m.matrixWorld).multiplyScalar(600).add(m.position));
  const cp = Math.cos(player.pitch);
  onScreen(dot, _fv.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp).multiplyScalar(600).add(m.position));
  const L = player.plane.mesh.userData.armed && combat.lock;
  if (L) { const t = L.v ? L.v.pos : L.t; onScreen(box, _fv.set(t.x, (t.y || 0) + 1, t.z)); } else box.style.display = 'none';
}
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  step(dt);
  player.update(dt, started && !bigmap.open && !travelling && !shops.open && !combat.downed);
  combat.update(dt, t);
  sky.position.copy(camera.position); // the sky box is 5 km across: keep it around the camera, or away from the map's middle you see past it
  if (hurtT > 0 && (hurtT -= dt) <= 0) $('hurt').style.opacity = 0;
  $('cross').style.display = combat.aiming && WEAPONS[combat.weapon].range && player.mode === 'walk' ? 'block' : 'none';
  flightHud();
  city.stream(player.pos.x, player.pos.z, low ? 3 : 5);
  sound.setListener(player.pos.x, player.pos.z, -Math.sin(player.yaw), -Math.cos(player.yaw));
  sun.position.copy(player.pos).addScaledVector(sunDir, 200); sun.target.position.copy(player.pos);
  const hv = player.mode === 'drive' && nightK > 0.3 ? player.veh : null;
  head.intensity = hv ? (HEAD_I[hv.type] ?? 240) * nightK : 0;
  if (hv) { const p = hv.mesh.position; head.position.set(p.x + hv.fx * hv.halfLen, p.y + 1.1, p.z + hv.fz * hv.halfLen); head.target.position.set(p.x + hv.fx * (hv.halfLen + 22), p.y, p.z + hv.fz * (hv.halfLen + 22)); }
  minimap.draw(player.pos.x, player.pos.z, player.yaw, traffic, train, labels, dt, nav);
  tickClock(dt);
  if (player.mode === 'fly') scene.fog.far = Math.min(camera.far * 0.95, Math.max(scene.fog.far, 360 + player.pos.y * 8)); // see further from the air, fading out before the view ends
  missions.update(dt, t, player);
  shops.update(t);
  sector1.update(player.pos.x, player.pos.z);
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').style.display = 'none';
  const g = nav.update(dt, player.pos.x, player.pos.z), gps = $('gps');
  if (g && g.arrived) { gps.style.display = 'flex'; gps.querySelector('.txt').textContent = `✅ Arrived: ${g.arrived}`; gps.querySelector('.arrow').style.display = 'none'; setTimeout(() => { if (!nav.dest) gps.style.display = 'none'; }, 4000); }
  else if (g) {
    gps.style.display = 'flex'; const ar = gps.querySelector('.arrow'); ar.style.display = 'inline-block';
    const dx = g.tx - player.pos.x, dz = g.tz - player.pos.z, fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
    ar.style.transform = `rotate(${ang}rad)`;
    gps.querySelector('.txt').textContent = `${g.name} · ${g.dist > 1000 ? (g.dist / 1000).toFixed(1) + ' km' : Math.round(g.dist) + ' m'}`;
  } else if (!gps.textContent.includes('Arrived')) gps.style.display = 'none';
  if (bigmap.open && (hudT <= 0.05)) bigmap.draw();
  if ((hudT -= dt) <= 0) {
    hudT = 0.3;
    const sec = sectorAt(sectors, player.pos.x, player.pos.z);
    // Sector 1 is the polished, crowded one: more traffic and people there
    { const busy = sec && sec.n === 1; traffic.count = (low ? 90 : 150) + (busy && !low ? 40 : 0); people.count = (low ? 60 : 110) + (busy && !low ? 40 : 0); }
    $('where').textContent = (sec ? `Sector ${sec.n} · ` : '') + '📍 ' + whereAmI(player.pos.x, player.pos.z, player.pos.y) + (train.active ? ' · 🚆 train coming' : '');
    const h = player.hint(); $('action').textContent = h; $('action').style.display = h ? 'block' : 'none';
  }
  if (low) renderer.render(scene, camera);
  else { grade.uniforms.uTime.value = t % 100; composer.render(dt); }
}
frame();
window.__game = { combat, shops, missions, sector1, scene, camera, player, traffic, people, train, metro, city, map, renderer, setView: (y, p) => { player.yaw = y; player.pitch = p; } };
