// Round minimap (north up = -z). The area around the player is redrawn into an offscreen canvas
// now and then (roads, buildings, water, parks); vehicles, train and the arrow are drawn every frame.
import { MAJOR } from './map.js';

const VCOL = { car: '#ffffff', bus: '#e53935', cng: '#2e9e44', rickshaw: '#f9a825', bike: '#90caf9' };
const AREA = { water: '#8fb8cf', grass: '#a9c98f', pitch: '#b8d49a', military: '#b9c4a2', aerodrome: '#d3d6c0', apron: '#c2bfb8' };

export class Minimap {
  constructor(canvas, map, city) {
    this.cv = canvas; this.x = canvas.getContext('2d'); this.map = map; this.city = city; this.S = 1.3;
    this.off = document.createElement('canvas'); this.off.width = this.off.height = Math.ceil(canvas.width * 1.8);
    this.cx = null; this.cz = null; this.timer = 0;
  }
  refresh(px, pz) {
    const c = this.off.getContext('2d'), W = this.off.width, S = this.S, R = W / 2 / S, map = this.map;
    this.cx = px; this.cz = pz;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#e4dccb'; c.fillRect(0, 0, W, W);
    c.setTransform(S, 0, 0, S, W / 2 - px * S, W / 2 - pz * S);
    const poly = (P, fill) => { c.beginPath(); P.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); c.closePath(); c.fillStyle = fill; c.fill(); };
    for (const a of this.city.bigAreas) {
      if (a.x1 < px - R || a.x0 > px + R || a.z1 < pz - R || a.z0 > pz + R) continue;
      poly(a.P, AREA[a.k] || AREA.grass);
      for (const h of a.holes) poly(h, '#e4dccb');
    }
    for (const p of this.city.polysNear(px, pz, R)) poly(p.P, '#cfc3ad');
    // roads from the segment grid
    const segs = new Set(), C = map.C;
    for (let i = Math.floor((px - R) / C); i <= Math.floor((px + R) / C); i++)
      for (let j = Math.floor((pz - R) / C); j <= Math.floor((pz + R) / C); j++) for (const s of map.segGrid.get(i * 100000 + j) || []) segs.add(s);
    const order = (s) => (s.r.elev ? 3 : MAJOR.has(s.r.t) ? 2 : 1);
    c.lineCap = 'round';
    for (const pass of [1, 2, 3]) for (const s of segs) {
      if (order(s) !== pass || s.r.t === 'footway') continue;
      c.beginPath(); c.moveTo(s.ax, s.az); c.lineTo(s.bx, s.bz);
      if (s.r.elev) { c.lineWidth = s.w + 2; c.strokeStyle = '#8a5a2a'; c.stroke(); c.lineWidth = s.w; c.strokeStyle = s.r.t === 'construction' ? '#c9c2b6' : '#f3b35b'; }
      else { c.lineWidth = s.w; c.strokeStyle = pass === 2 ? '#ffffff' : '#f6f1e6'; }
      c.stroke();
    }
    c.setLineDash([6, 4]); c.strokeStyle = '#8a8078'; c.lineWidth = 2.5;
    for (const r of map.rails) {
      const p = r.pts; if (!p.some((q) => Math.abs(q.x - px) < R && Math.abs(q.z - pz) < R)) continue;
      c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q.x, q.z) : c.moveTo(q.x, q.z))); c.stroke();
    }
    c.setLineDash([]);
  }
  draw(px, pz, yaw, traffic, train, labels, dt = 0.016, nav = null) {
    this.timer -= dt;
    if (this.cx === null || this.timer < 0 || Math.hypot(px - this.cx, pz - this.cz) > 60) { this.refresh(px, pz); this.timer = 1; }
    const x = this.x, W = this.cv.width, H = this.cv.height, S = this.S;
    x.save();
    x.clearRect(0, 0, W, H);
    x.beginPath(); x.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); x.clip();
    x.drawImage(this.off, W / 2 - this.off.width / 2 + (this.cx - px) * S, H / 2 - this.off.height / 2 + (this.cz - pz) * S);
    x.translate(W / 2, H / 2); x.scale(S, S); x.translate(-px, -pz);
    for (const v of traffic.vehicles) { x.fillStyle = VCOL[v.type] || '#fff'; x.fillRect(v.pos.x - 1.8, v.pos.z - 1.8, 3.6, 3.6); }
    if (train.active) for (const c of train.cars) { x.fillStyle = '#1f4e8c'; x.beginPath(); x.arc(c.x, c.z, 2.6, 0, 7); x.fill(); }
    if (nav) {
      nav.drawRoute(x, 5 / S);
      if (nav.dest) { // destination marker, clamped to the rim
        let dx = (nav.dest.x - px) * S, dz = (nav.dest.z - pz) * S; const d = Math.hypot(dx, dz), R = W / 2 - 14;
        if (d > R) { dx *= R / d; dz *= R / d; }
        x.fillStyle = '#d63af9'; x.strokeStyle = '#fff'; x.lineWidth = 2.5 / S; x.beginPath(); x.arc(px + dx / S, pz + dz / S, 7 / S, 0, 7); x.fill(); x.stroke();
      }
    }
    x.restore();
    x.save();
    x.textAlign = 'center';
    let n = 0;
    for (const p of labels) {
      const sx = W / 2 + (p.x - px) * S, sy = H / 2 + (p.z - pz) * S;
      if (Math.hypot(sx - W / 2, sy - H / 2) > W / 2 - 34) continue;
      x.font = p.district ? '800 19px system-ui, sans-serif' : '600 15px system-ui, sans-serif';
      x.lineWidth = 4; x.strokeStyle = 'rgba(255,255,255,0.9)'; x.strokeText(p.n, sx, sy);
      x.fillStyle = p.district ? '#1d3557' : '#3a3026'; x.fillText(p.n, sx, sy);
      if (++n > 7) break;
    }
    x.translate(W / 2, H / 2);
    x.rotate(Math.atan2(-Math.cos(yaw), -Math.sin(yaw)));
    x.fillStyle = '#d62828'; x.strokeStyle = '#fff'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(16, 0); x.lineTo(-10, -10); x.lineTo(-5, 0); x.lineTo(-10, 10); x.closePath(); x.stroke(); x.fill();
    x.restore();
    x.fillStyle = '#3a3026'; x.font = '700 20px system-ui'; x.textAlign = 'center'; x.fillText('N', W / 2, 26);
  }
}
