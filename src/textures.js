// All textures are painted on canvases at startup — no image files needed.
import * as THREE from 'three';
const R = Math.random;
const FONT = '"Hind Siliguri","Noto Sans Bengali",sans-serif';

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function speckle(x, w, h, n, a) {
  for (let i = 0; i < n; i++) {
    const v = (R() * 255) | 0; x.fillStyle = `rgba(${v},${v},${v},${a})`;
    const s = 1 + R() * 2; x.fillRect(R() * w, R() * h, s, s);
  }
}
function make(c, renderer, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
function win(x, X, Y, W, H, glass) {
  x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(X - 3, Y - 3, W + 6, H + 6);
  x.fillStyle = glass; x.fillRect(X, Y, W, H);
  if (R() < 0.6) { // curtain
    x.fillStyle = ['#b03a48', '#e0b84a', '#4a78b0', '#6aa06a', '#d8d0c0'][(R() * 5) | 0];
    x.globalAlpha = 0.75; x.fillRect(X + (R() < 0.5 ? 0 : W * 0.55), Y, W * 0.45, H); x.globalAlpha = 1;
  }
  const g = x.createLinearGradient(X, Y, X + W, Y + H);
  g.addColorStop(0, 'rgba(255,255,255,0.2)'); g.addColorStop(0.5, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(X, Y, W, H);
}
function grill(x, X, Y, W, H, c, step = 8) {
  x.strokeStyle = c; x.lineWidth = 2;
  for (let i = X; i <= X + W; i += step) { x.beginPath(); x.moveTo(i, Y); x.lineTo(i, Y + H); x.stroke(); }
  for (let j = Y; j <= Y + H; j += step * 2) { x.beginPath(); x.moveTo(X, j); x.lineTo(X + W, j); x.stroke(); }
}

// One tile = one window bay (3.2 m) x one floor (3.1 m). Wall is near-white so vertex colour tints it.
function wallBase(x, S) {
  x.fillStyle = '#f1eee6'; x.fillRect(0, 0, S, S);
  speckle(x, S, S, S * 10, 0.07);
  for (let i = 0; i < 9; i++) { // blotches of old paint / damp
    x.fillStyle = `rgba(${90 + R() * 40},${80 + R() * 30},${60 + R() * 20},${0.04 + R() * 0.06})`;
    x.beginPath(); x.ellipse(R() * S, R() * S, 10 + R() * 40, 8 + R() * 30, R() * 3, 0, 7); x.fill();
  }
  // RCC frame: beam at the floor line, columns at the bay edges
  x.fillStyle = 'rgba(0,0,0,0.07)'; x.fillRect(0, S * 0.9, S, S * 0.1); x.fillRect(0, 0, S * 0.045, S); x.fillRect(S * 0.955, 0, S * 0.045, S);
  x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(0, S * 0.895, S, 2);
}
function streaks(x, S, X0, X1, Y) { // rain stains running down from a window sill
  for (let i = 0; i < 6; i++) {
    const sx = X0 + R() * (X1 - X0), g = x.createLinearGradient(0, Y, 0, S);
    g.addColorStop(0, 'rgba(45,40,32,0.28)'); g.addColorStop(1, 'rgba(45,40,32,0)');
    x.fillStyle = g; x.fillRect(sx, Y, 2 + R() * 7, S - Y);
  }
}
function slider(x, X, Y, W, H, glass, frame) { // aluminium sliding window with grill
  x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(X - 4, Y - 4, W + 8, H + 8);
  x.fillStyle = glass; x.fillRect(X, Y, W, H);
  if (R() < 0.7) { x.fillStyle = ['#b03a48', '#e0b84a', '#4a78b0', '#6aa06a', '#d8d0c0', '#8a5a9a'][(R() * 6) | 0]; x.globalAlpha = 0.7; x.fillRect(X + (R() < 0.5 ? 0 : W * 0.5), Y, W * 0.5, H); x.globalAlpha = 1; }
  const g = x.createLinearGradient(X, Y, X + W, Y + H); g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(0.45, 'rgba(255,255,255,0.02)'); g.addColorStop(1, 'rgba(255,255,255,0.1)');
  x.fillStyle = g; x.fillRect(X, Y, W, H);
  x.fillStyle = frame; x.fillRect(X + W / 2 - 2, Y, 4, H); x.fillRect(X, Y, W, 3); x.fillRect(X, Y + H - 3, W, 3);
  x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(X - 6, Y + H + 3, W + 12, 5); // sill shadow
}
export function facadeTextures(r) {
  const out = [], S = 256;
  for (let v = 0; v < 4; v++) {
    const [c, x] = cv(S, S);
    wallBase(x, S);
    if (v === 0) {
      slider(x, 50, 52, 156, 128, '#2a353c', '#b9bdbf'); grill(x, 50, 52, 156, 128, '#2f5e45', 13);
      streaks(x, S, 50, 206, 188);
    } else if (v === 1) { // open balcony door with laundry
      x.fillStyle = '#1d2327'; x.fillRect(36, 20, 184, 130);
      x.strokeStyle = '#ddd'; x.lineWidth = 2; x.beginPath(); x.moveTo(40, 46); x.lineTo(216, 50); x.stroke();
      for (let i = 0; i < 6; i++) { x.fillStyle = ['#c0392b', '#2e86c1', '#f1c40f', '#8e44ad', '#27ae60', '#e67e22', '#ecf0f1'][(R() * 7) | 0]; x.fillRect(46 + i * 28, 48, 22, 30 + R() * 40); }
      x.fillStyle = 'rgba(0,0,0,0.08)'; x.fillRect(24, 140, 208, 90);
      grill(x, 24, 140, 208, 90, 'rgba(40,40,40,0.55)', 12);
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(24, 136, 208, 6);
      streaks(x, S, 24, 232, 230);
    } else if (v === 2) { // two windows + split AC
      slider(x, 24, 56, 88, 110, '#323f47', '#c9c9c9'); slider(x, 144, 56, 88, 110, '#323f47', '#c9c9c9');
      grill(x, 24, 56, 88, 110, '#e5e5e5', 11); grill(x, 144, 56, 88, 110, '#e5e5e5', 11);
      x.fillStyle = '#e3e3df'; x.fillRect(150, 182, 70, 34); x.fillStyle = '#a5a5a0'; for (let i = 0; i < 5; i++) x.fillRect(156, 188 + i * 5, 58, 2);
      x.fillStyle = '#555'; x.fillRect(170, 216, 3, 40);
      streaks(x, S, 24, 232, 172);
    } else { // stair core / bathroom vents + small window, pipes
      slider(x, 92, 70, 72, 60, '#36434b', '#bbb');
      x.fillStyle = 'rgba(0,0,0,0.18)'; for (let i = 0; i < 5; i++) x.fillRect(40, 60 + i * 30, 30, 18);
      x.fillStyle = '#8a8a86'; x.fillRect(200, 0, 7, S); x.fillRect(214, 0, 5, S);
      streaks(x, S, 92, 164, 136);
    }
    out.push(make(c, r));
  }
  // exposed brick (unplastered) with a grilled window — not tinted
  {
    const [c, x] = cv(S, S);
    x.fillStyle = '#6e4032'; x.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 12) for (let i = -1; i < 9; i++) {
      const v = 0.8 + R() * 0.35; x.fillStyle = `rgb(${(158 * v) | 0},${(80 * v) | 0},${(56 * v) | 0})`;
      x.fillRect(i * 32 + ((y / 12) % 2 ? 16 : 0) + 2, y + 2, 28, 8);
    }
    x.fillStyle = 'rgba(190,185,175,0.95)'; x.fillRect(0, S * 0.9, S, S * 0.1); x.fillRect(0, 0, 10, S); x.fillRect(S - 10, 0, 10, S);
    slider(x, 62, 56, 132, 116, '#26302a', '#777'); grill(x, 62, 56, 132, 116, '#2d2d2d', 14);
    streaks(x, S, 62, 194, 178); speckle(x, S, S, 2000, 0.08);
    out.push(make(c, r));
  }
  return out;
}

// 16 m x 3.2 m strip of four ground-floor shops
export function shopTexture(r) {
  const [c, x] = cv(2048, 256);
  const goods = ['#b8423c', '#d8b84a', '#4f8a52', '#3f74a8', '#c98034', '#7a5c8c', '#e8e2d6', '#6d4c41', '#2f2f2f', '#a8a090'];
  for (let i = 0; i < 4; i++) {
    const X = i * 512, kind = (R() * 4) | 0;
    x.fillStyle = '#cfc7b6'; x.fillRect(X, 0, 512, 256);
    const ox = X + 22, ow = 468, oy = 14, oh = 242;
    const g = x.createLinearGradient(0, oy, 0, 256); g.addColorStop(0, '#2a2622'); g.addColorStop(1, '#171513');
    x.fillStyle = g; x.fillRect(ox, oy, ow, oh);
    if (kind === 0) { // grocery: shelves + sacks
      for (let y = 70; y < 170; y += 34) { x.fillStyle = '#4a3a2a'; x.fillRect(ox + 10, y, ow - 20, 4); for (let k = 0; k < 40; k++) { x.fillStyle = goods[(R() * goods.length) | 0]; const h = 8 + R() * 16; x.fillRect(ox + 12 + k * 11.3, y - h, 8, h); } }
      for (let k = 0; k < 6; k++) { x.fillStyle = ['#d9c9a0', '#e8dcc0', '#c4a878'][(R() * 3) | 0]; x.beginPath(); x.ellipse(ox + 40 + k * 70, 226, 30, 26, 0, 0, 7); x.fill(); }
    } else if (kind === 1) { // clothes hanging
      for (let k = 0; k < 14; k++) { x.fillStyle = goods[(R() * goods.length) | 0]; x.fillRect(ox + 14 + k * 32, 60 + R() * 10, 26, 70 + R() * 50); }
      x.fillStyle = '#5a4630'; x.fillRect(ox + 10, 56, ow - 20, 3);
    } else if (kind === 2) { // tea stall / restaurant: counter, kettle, tables
      x.fillStyle = '#6b4a2b'; x.fillRect(ox + 20, 170, ow - 40, 86); x.fillStyle = '#8a6a45'; x.fillRect(ox + 16, 166, ow - 32, 8);
      for (let k = 0; k < 5; k++) { x.fillStyle = '#c0c0c0'; x.fillRect(ox + 40 + k * 26, 146, 18, 20); }
      for (let k = 0; k < 8; k++) { x.fillStyle = '#e8d8a0'; x.beginPath(); x.arc(ox + 260 + k * 22, 150, 8, 0, 7); x.fill(); }
    } else { // pharmacy / electronics: glass cabinets
      for (let k = 0; k < 4; k++) { x.fillStyle = 'rgba(180,210,220,0.25)'; x.fillRect(ox + 16 + k * 114, 40, 100, 200); x.strokeStyle = '#999'; x.strokeRect(ox + 16 + k * 114, 40, 100, 200); for (let y = 80; y < 230; y += 40) { x.fillStyle = goods[(R() * goods.length) | 0]; x.fillRect(ox + 24 + k * 114, y, 84, 10); } }
    }
    x.fillStyle = '#f4fff4'; x.fillRect(ox + 110, oy + 14, 200, 5);
    x.fillStyle = 'rgba(255,250,230,0.08)'; x.fillRect(ox, oy, ow, 110);
    const closed = R() < 0.25, sh = closed ? oh : 10 + R() * 50;
    const sc = ['#8f9396', '#6f8796', '#8a7f70', '#5f7a6a'][(R() * 4) | 0];
    x.fillStyle = sc; x.fillRect(ox, oy, ow, sh);
    x.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = oy; y < oy + sh; y += 7) x.fillRect(ox, y, ow, 2);
    if (closed) { x.fillStyle = 'rgba(110,60,40,0.3)'; x.fillRect(ox, oy + oh * 0.55, ow, oh * 0.45); x.fillStyle = ['#c62828', '#1565c0', '#2e7d32'][(R() * 3) | 0]; x.globalAlpha = 0.6; x.fillRect(ox + 60 + R() * 200, oy + 40, 140, 50); x.globalAlpha = 1; }
    x.fillStyle = '#bdb5a3'; x.fillRect(X, 0, 22, 256); x.fillRect(X + 490, 0, 22, 256);
  }
  speckle(x, 2048, 256, 9000, 0.06);
  return make(c, r);
}

// Shop signboards: [bangla, english, background, text colour]
export const GENERIC_SIGNS = [
  ['লাজ ফার্মা', 'Lazz Pharma', '#0a7d3b'],
  ['নিউ স্টার হোটেল ও রেস্টুরেন্ট', 'New Star Hotel & Restaurant', '#b01e23', '#ffe066'],
  ['মায়ের দোয়া স্টোর', 'Mayer Doa Store', '#1d4fa3'],
  ['বিসমিল্লাহ টেলিকম', 'Bismillah Telecom', '#e0a100', '#1a1a1a'],
  ['নিউ ঢাকা টেইলার্স', 'New Dhaka Tailors', '#6b2fa0'],
  ['ভাই ভাই ইলেকট্রিক', 'Bhai Bhai Electric', '#0d7f8c'],
  ['স্বাদ বিরিয়ানি হাউস', 'Shad Biryani House', '#c2410c', '#fff3c4'],
  ['আল-আমিন জেনারেল স্টোর', 'Al-Amin General Store', '#14532d'],
  ['ডিজিটাল ফটোকপি', 'Digital Photocopy & Print', '#1e3a8a'],
  ['চা-নাস্তা', 'Tea & Snacks', '#7c2d12', '#ffe8b0'],
  ['পপুলার ডায়াগনস্টিক সেন্টার', 'Popular Diagnostic Centre', '#0369a1'],
  ['রহমান হার্ডওয়্যার', 'Rahman Hardware', '#3f3f46', '#facc15'],
  ['সোনালী জুয়েলার্স', 'Sonali Jewellers', '#a16207'],
  ['নিউ মডেল কোচিং সেন্টার', 'New Model Coaching Centre', '#be123c'],
  ['মোবাইল সার্ভিসিং', 'Mobile Servicing', '#15803d'],
  ['ফ্রেশ মিষ্টি ঘর', 'Fresh Mishti Ghor', '#db2777'],
  ['বাংলা ফ্যাশন', 'Bangla Fashion', '#7e22ce'],
  ['সিটি বেকারি', 'City Bakery', '#b45309'],
  ['মা ফ্লেক্সিলোড ও বিকাশ', 'Flexiload · bKash', '#e2136e'],
  ['হাজী বিরিয়ানি', 'Haji Biryani', '#7f1d1d', '#ffe8b0'],
  ['আদর্শ লাইব্রেরি', 'Adarsha Library & Stationery', '#1e40af'],
  ['রূপসা মোটরস', 'Rupsha Motors · Servicing', '#334155', '#fde047'],
  ['শাপলা ক্লথ স্টোর', 'Shapla Cloth Store', '#0f766e'],
  ['বাংলাদেশ কৃষি ব্যাংক', 'Bangladesh Krishi Bank', '#166534'],
];
// 4 columns x 40 rows of 512x102 px signs in one 2048x4096 texture
export const ATLAS_COLS = 4, ATLAS_ROWS = 40, ATLAS_CELLS = ATLAS_COLS * ATLAS_ROWS;
export function signUV(k) {
  const u0 = (k % ATLAS_COLS) / ATLAS_COLS, row = Math.floor(k / ATLAS_COLS);
  return [u0, u0 + 1 / ATLAS_COLS, 1 - (row + 1) / ATLAS_ROWS, 1 - row / ATLAS_ROWS];
}
function fit(x, text, weight, size, maxW) {
  let s = size;
  do { x.font = `${weight} ${s}px ${FONT}`; s -= 4; } while (x.measureText(text).width > maxW && s > 16);
}
const BG = ['#0a7d3b', '#b01e23', '#1d4fa3', '#6b2fa0', '#0d7f8c', '#c2410c', '#14532d', '#1e3a8a', '#7c2d12', '#be123c'];
// signs = list of [main text, small text, bg, fg]
export function signAtlas(r, signs) {
  const [c, x] = cv(2048, 4096);
  const cw = 2048 / ATLAS_COLS, ch = 4096 / ATLAS_ROWS;
  signs.slice(0, ATLAS_CELLS).forEach((s, k) => {
    const X = (k % ATLAS_COLS) * cw, Y = Math.floor(k / ATLAS_COLS) * ch;
    x.fillStyle = s[2] || BG[k % BG.length]; x.fillRect(X, Y, cw, ch);
    x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 3; x.strokeRect(X + 6, Y + 6, cw - 12, ch - 12);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = s[3] || '#ffffff'; fit(x, s[0], 700, 50, cw - 44);
    x.fillText(s[0], X + cw / 2, Y + ch * (s[1] ? 0.43 : 0.52));
    if (s[1]) { x.fillStyle = 'rgba(255,255,255,0.85)'; fit(x, s[1], 500, 19, cw - 60); x.fillText(s[1], X + cw / 2, Y + ch * 0.8); }
    const g = x.createLinearGradient(0, Y, 0, Y + ch);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(40,30,20,0.3)');
    x.fillStyle = g; x.fillRect(X, Y, cw, ch);
  });
  speckle(x, 2048, 4096, 30000, 0.05);
  return make(c, r, false);
}

// Road surface: u = across the road, v = along (16 m per repeat)
export function roadTexture(r, road) {
  const ppm = 24, W = Math.round(road.w * ppm), H = 16 * ppm;
  const [c, x] = cv(W, H);
  x.fillStyle = road.kind === 'lane' ? '#4b4945' : '#3a3a3c'; x.fillRect(0, 0, W, H);
  speckle(x, W, H, (W * H) / 25, 0.12);
  for (let i = 0; i < 7; i++) {
    x.fillStyle = R() < 0.5 ? 'rgba(15,15,15,0.3)' : 'rgba(125,118,105,0.22)';
    x.fillRect(R() * W, R() * H, 20 + R() * 80, 20 + R() * 90);
  }
  const edge = 1.3 * ppm;
  for (const side of [0, 1]) {
    const g = side ? x.createLinearGradient(W, 0, W - edge, 0) : x.createLinearGradient(0, 0, edge, 0);
    g.addColorStop(0, 'rgba(150,135,110,0.55)'); g.addColorStop(1, 'rgba(150,135,110,0)');
    x.fillStyle = g; x.fillRect(side ? W - edge : 0, 0, edge, H);
  }
  x.globalAlpha = 0.75; x.fillStyle = '#e9e6da';
  const dash = (X) => { for (let y = 0; y < H; y += 8 * ppm) x.fillRect(X - 2, y, 4, 4 * ppm); };
  if (road.kind === 'main') {
    dash(W / 2 - 4 * ppm); dash(W / 2 + 4 * ppm);
    x.fillRect(W / 2 - (road.w / 2 - 0.6) * ppm - 2, 0, 4, H);
    x.fillRect(W / 2 + (road.w / 2 - 0.6) * ppm - 2, 0, 4, H);
  } else if (road.kind === 'road') {
    dash(W / 2);
  }
  x.globalAlpha = 1;
  return make(c, r);
}

function simple(r, base, n, a, extra) {
  const [c, x] = cv(256, 256);
  x.fillStyle = base; x.fillRect(0, 0, 256, 256);
  speckle(x, 256, 256, n, a);
  if (extra) extra(x);
  return make(c, r);
}
export const asphaltTexture = (r) => simple(r, '#b4b4b4', 14000, 0.16, (x) => {
  for (let i = 0; i < 25; i++) { x.fillStyle = R() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,240,220,0.10)'; x.fillRect(R() * 256, R() * 256, 10 + R() * 60, 10 + R() * 60); }
  x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 1;
  for (let i = 0; i < 8; i++) { x.beginPath(); let px = R() * 256, py = R() * 256; x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += R() * 20 - 10; py += R() * 20 - 10; x.lineTo(px, py); } x.stroke(); }
});
export const concreteTexture = (r) => simple(r, '#c8c4bb', 9000, 0.1, (x) => {
  for (let i = 0; i < 10; i++) { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(60,50,40,0.15)'); g.addColorStop(1, 'rgba(60,50,40,0)'); x.fillStyle = g; x.fillRect(R() * 250, 0, 3 + R() * 10, 256); }
});
export const groundTexture = (r) => simple(r, '#6f6656', 8000, 0.12);
export const gravelTexture = (r) => simple(r, '#6d645a', 14000, 0.3);
export const grassTexture = (r) => simple(r, '#6b7f3e', 9000, 0.12, (x) => {
  for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(140,120,80,0.35)'; x.beginPath(); x.arc(R() * 256, R() * 256, 4 + R() * 14, 0, 7); x.fill(); }
});
// 2 m x 2 m of 50 cm pavement tiles
export const sidewalkTexture = (r) => simple(r, '#8d8476', 0, 0, (x) => {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const v = 175 + ((R() * 20) | 0);
    x.fillStyle = `rgb(${v},${v - 10},${v - 25})`; x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
  }
  speckle(x, 256, 256, 3000, 0.1);
  for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(60,50,40,0.15)'; x.beginPath(); x.arc(R() * 256, R() * 256, 6 + R() * 20, 0, 7); x.fill(); }
});

// Night: which windows are lit. 4x4 bays per tile (use repeat 0.25) so the pattern doesn't repeat every bay.
const WIN_RECTS = [
  [[50, 52, 156, 128]], [[36, 20, 184, 130]], [[24, 56, 88, 110], [144, 56, 88, 110]], [[92, 70, 72, 60]], [[62, 56, 132, 116]],
];
export function facadeNightTextures(r) {
  return WIN_RECTS.map((rects) => {
    const S = 256, [c, x] = cv(S * 4, S * 4);
    x.fillStyle = '#000'; x.fillRect(0, 0, S * 4, S * 4);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const [X, Y, W, H] of rects) {
      if (R() > 0.5) continue;
      const warm = R() < 0.65;
      const g = x.createLinearGradient(0, j * S + Y, 0, j * S + Y + H);
      g.addColorStop(0, warm ? '#ffcf86' : '#d8ecff'); g.addColorStop(1, warm ? '#c78a3c' : '#9fc0e0');
      x.fillStyle = g; x.globalAlpha = 0.55 + R() * 0.45; x.fillRect(i * S + X, j * S + Y, W, H); x.globalAlpha = 1;
      if (R() < 0.5) { x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(i * S + X + (R() < 0.5 ? 0 : W / 2), j * S + Y, W / 2, H); } // curtain
    }
    const t = make(c, r); t.repeat.set(0.25, 0.25);
    return t;
  });
}
