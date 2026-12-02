// Synthesized sounds (no audio files): city hum, horns, rickshaw bells, train horn. Positional + panned.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.last = 0; this.lx = 0; this.lz = 0; this.fx = 0; this.fz = -1; }
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    // brown-noise city hum
    const len = this.ctx.sampleRate * 4, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const g = this.ctx.createGain(); g.gain.value = 0.18;
    src.connect(lp).connect(g).connect(this.master); src.start();
  }
  toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : 0.5; return this.muted; }
  setListener(x, z, fx, fz) { this.lx = x; this.lz = z; this.fx = fx; this.fz = fz; }
  play(kind, x, z) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dx = x - this.lx, dz = z - this.lz, d = Math.hypot(dx, dz);
    if (d > (kind === 'train' ? 400 : 90)) return;
    const fx = kind === 'pistol' || kind === 'shotgun' || kind === 'punch' || kind === 'hit';
    if (kind !== 'train' && !fx && now - this.last < 0.3) return;
    if (!fx) this.last = now;
    const vol = kind === 'train' ? 0.5 / (1 + d / 60) : 1 / (1 + d / 8);
    const pan = d > 0.1 ? Math.max(-1, Math.min(1, (dx * -this.fz + dz * this.fx) / d)) * 0.8 : 0;
    const out = this.ctx.createStereoPanner(); out.pan.value = pan; out.connect(this.master);
    const tone = (f, type, t0, dur, v, lp = 2000) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), fl = this.ctx.createBiquadFilter();
      o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = lp;
      g.gain.setValueAtTime(0, now + t0); g.gain.linearRampToValueAtTime(v, now + t0 + 0.02);
      g.gain.setValueAtTime(v, now + t0 + dur - 0.05); g.gain.linearRampToValueAtTime(0, now + t0 + dur);
      o.connect(fl).connect(g).connect(out); o.start(now + t0); o.stop(now + t0 + dur + 0.05);
    };
    const ding = (f, t0) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(vol * 0.25, now + t0); g.gain.exponentialRampToValueAtTime(0.001, now + t0 + 0.25);
      o.connect(g).connect(out); o.start(now + t0); o.stop(now + t0 + 0.3);
    };
    const noise = (dur, f, q, v) => {
      const n = Math.floor(this.ctx.sampleRate * dur), b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      const src = this.ctx.createBufferSource(), bp = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      src.buffer = b; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; g.gain.value = v;
      src.connect(bp).connect(g).connect(out); src.start(now);
    };
    switch (kind) {
      case 'pistol': noise(0.18, 1400, 0.7, vol * 1.6); tone(140, 'sine', 0, 0.08, vol * 0.4, 400); break;
      case 'shotgun': noise(0.35, 700, 0.5, vol * 2.2); tone(90, 'sine', 0, 0.15, vol * 0.6, 300); break;
      case 'punch': noise(0.07, 500, 1.2, vol * 0.8); break;
      case 'hit': noise(0.1, 300, 1.0, vol * 1.0); break;
      case 'car': tone(420, 'square', 0, 0.35, vol * 0.08); tone(520, 'square', 0, 0.35, vol * 0.08); break;
      case 'bus': tone(300, 'sawtooth', 0, 0.6, vol * 0.1, 1400); tone(370, 'sawtooth', 0, 0.6, vol * 0.1, 1400); break;
      case 'cng': tone(650, 'square', 0, 0.12, vol * 0.07); tone(650, 'square', 0.18, 0.12, vol * 0.07); break;
      case 'bike': tone(720, 'square', 0, 0.18, vol * 0.06, 2500); break;
      case 'bell': for (let i = 0; i < 3; i++) { ding(2400, i * 0.1); ding(3100, i * 0.1 + 0.02); } break;
      case 'train': tone(233, 'sawtooth', 0, 1.6, vol * 0.12, 1200); tone(277, 'sawtooth', 0, 1.6, vol * 0.12, 1200); tone(311, 'sawtooth', 0, 1.6, vol * 0.1, 1200); break;
    }
  }
}
