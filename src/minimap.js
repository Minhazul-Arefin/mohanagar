// Round minimap from the real map (north up = -z). Base layer is pre-rendered once.
import { MAJOR } from './map.js';

const VCOL = { car: '#ffffff', bus: '#e53935', cng: '#2e9e44', rickshaw: '#f9a825', bike: '#90caf9' };
const PPM = 1; // base pixels per metre

export class Minimap {
  constructor(canvas, map) {
    this.cv = canvas; this.x = canvas.getContext('2d'); this.map = map; this.S = 1.3;
    const [hx, hz] = map.half, pad = 200;
    this.ox = -hx - pad; this.oz = -hz - pad;
    const W = Math.ceil((2 * hx + 2 * pad) * PPM), H = Math.ceil((2 * hz + 2 * pad) * PPM);
    const base = document.createElement('canvas'); base.width = W; base.height = H;
    const c = base.getContext('2d');
    c.fillStyle = '#e4dccb'; c.fillRect(0, 0, W, H);
    const tx = (x) => (x - this.ox) * PPM, tz = (z) => (z - this.oz) * PPM;
    const poly = (p, fill) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, tx(p[i]), tz(p[i + 1])); c.closePath(); c.fillStyle = fill; c.fill(); };
    for (const a of map.areas) poly(a.p, a.k === 'water' ? '#8fb8cf' : '#a9c98f');
    for (const b of map.buildings) poly(b.p, b.k === 'mosque' ? '#9fd3b0' : '#cfc3ad');
    const line = (pts, w, col, dash) => {
      c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(tx(p.x), tz(p.z)) : c.moveTo(tx(p.x), tz(p.z))));
      c.lineWidth = w * PPM; c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round'; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]);
    };
    for (const r of map.rails) line(r.pts, 2.5, '#8a8078', [6, 4]);
    const order = (r) => (r.elev ? 3 : MAJOR.has(r.t) ? 2 : 1);
    for (const r of [...map.roads].sort((a, b) => order(a) - order(b))) {
      if (r.t === 'footway') continue;
      if (r.elev) { line(r.pts, r.w + 2, '#8a5a2a'); line(r.pts, r.w, r.t === 'construction' ? '#c9c2b6' : '#f3b35b'); }
      else line(r.pts, r.w, MAJOR.has(r.t) ? '#ffffff' : '#f6f1e6');
    }
    this.base = base;
  }
  draw(px, pz, yaw, traffic, train, labels) {
    const x = this.x, W = this.cv.width, H = this.cv.height, S = this.S;
    x.save();
    x.clearRect(0, 0, W, H);
    x.beginPath(); x.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); x.clip();
    x.fillStyle = '#e4dccb'; x.fillRect(0, 0, W, H);
    x.translate(W / 2, H / 2); x.scale(S, S); x.translate(-px, -pz);
    x.drawImage(this.base, this.ox, this.oz, this.base.width / PPM, this.base.height / PPM);
    for (const v of traffic.vehicles) { x.fillStyle = VCOL[v.type]; x.fillRect(v.pos.x - 1.8, v.pos.z - 1.8, 3.6, 3.6); }
    if (train.active) for (const c of train.cars) { x.fillStyle = '#1f4e8c'; x.beginPath(); x.arc(c.x, c.z, 2.6, 0, 7); x.fill(); }
    x.restore();
    x.save();
    x.font = '600 16px system-ui, sans-serif'; x.textAlign = 'center';
    let n = 0;
    for (const p of labels) {
      const sx = W / 2 + (p.x - px) * S, sy = H / 2 + (p.z - pz) * S;
      if (Math.hypot(sx - W / 2, sy - H / 2) > W / 2 - 34) continue;
      x.lineWidth = 4; x.strokeStyle = 'rgba(255,255,255,0.9)'; x.strokeText(p.n, sx, sy);
      x.fillStyle = '#3a3026'; x.fillText(p.n, sx, sy);
      if (++n > 6) break;
    }
    x.translate(W / 2, H / 2);
    x.rotate(Math.atan2(-Math.cos(yaw), -Math.sin(yaw)));
    x.fillStyle = '#d62828'; x.strokeStyle = '#fff'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(16, 0); x.lineTo(-10, -10); x.lineTo(-5, 0); x.lineTo(-10, 10); x.closePath(); x.stroke(); x.fill();
    x.restore();
    x.fillStyle = '#3a3026'; x.font = '700 20px system-ui'; x.textAlign = 'center'; x.fillText('N', W / 2, 26);
  }
}
