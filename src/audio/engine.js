/** Tout le son est synthétisé : vent, crissement, laiton, diapasons, et une musique faite des notes éveillées. */
import { NOTES } from '../world/field.js';
import { clamp } from '../core/math.js';

export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.awake = []; this.next = 0; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const x = (this.ctx = new C());
    this.out = x.createGain(); this.out.gain.value = 0;
    const comp = x.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.out.connect(comp).connect(x.destination);
    this.out.gain.linearRampToValueAtTime(this.muted ? 0 : 0.85, x.currentTime + 1.5);

    // réverbération : bruit décroissant, assombri avec le temps
    const len = x.sampleRate * 4.5, ir = x.createBuffer(2, len, x.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += ((Math.random() * 2 - 1) - lp) * (0.75 * (1 - t) + 0.04); d[i] = lp * Math.pow(1 - t, 2.6); } }
    const rv = x.createConvolver(); rv.buffer = ir; this.verb = x.createGain(); this.verb.gain.value = 0.9; this.verb.connect(rv).connect(this.out);

    const nb = x.createBuffer(1, x.sampleRate * 3, x.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    const loop = (type, f, q) => { const s = x.createBufferSource(); s.buffer = nb; s.loop = true; const b = x.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = x.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(0, Math.random() * 2); return { b, g }; };
    this.wind = loop('bandpass', 260, 0.7); this.wind2 = loop('bandpass', 720, 5);
    this.sand = loop('highpass', 2600, 0.4); this.brass = loop('bandpass', 1850, 9); this.brass2 = loop('bandpass', 3120, 14);
    this.rumble = loop('lowpass', 95, 1.2);
    this.brass.g.connect(this.verb); this.brass2.g.connect(this.verb);
  }
  get t() { return this.ctx.currentTime; }
  mute(m) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.85, this.t, 0.08); }

  tone(f, amp, decay, { type = 'sine', when = 0, attack = 0.004, wet = 0.6, pan = 0 } = {}) {
    if (!this.ctx) return;
    const x = this.ctx, t = this.t + when, o = x.createOscillator(), g = x.createGain(), p = x.createStereoPanner();
    o.type = type; o.frequency.value = f; p.pan.value = clamp(pan, -1, 1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    const w = x.createGain(); w.gain.value = wet; o.connect(g).connect(p); p.connect(this.out); p.connect(w).connect(this.verb);
    o.start(t); o.stop(t + attack + decay + 0.05);
  }
  /** Diapason : fondamentale presque pure, partiel de « clang » à 6,27 f, battement lent. */
  fork(i, amp = 1) {
    const f = NOTES[i].freq;
    this.tone(f, 0.2 * amp, 11, { attack: 0.012 }); this.tone(f * 1.0035, 0.16 * amp, 10, { attack: 0.012 });
    this.tone(f / 2, 0.2 * amp, 9, { attack: 0.05 }); this.tone(f * 2, 0.045 * amp, 5); this.tone(f * 6.27, 0.05 * amp, 1.5); this.tone(f * 17.55, 0.014 * amp, 0.35);
    this.boom(amp);
  }
  boom(amp = 1) {
    if (!this.ctx) return; const x = this.ctx, t = this.t, o = x.createOscillator(), g = x.createGain();
    o.frequency.setValueAtTime(96, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.7);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * amp, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 1.6);
  }
  chime(p, oct = 1, amp = 1, pan = 0) {
    const f = NOTES[p % 7].freq * 2 ** (oct + 1);
    this.tone(f, 0.07 * amp, 2.6, { pan, wet: 1.2 }); this.tone(f * 2.76, 0.026 * amp, 1.1, { pan, wet: 1.2 }); this.tone(f * 5.4, 0.01 * amp, 0.4, { pan });
  }
  thud(k) {
    if (!this.ctx) return; const x = this.ctx, t = this.t, s = x.createBufferSource(), f = x.createBiquadFilter(), g = x.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(120, t + 0.3);
    g.gain.setValueAtTime(0.5 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.5);
  }
  addVoice(i) { if (!this.awake.includes(i)) this.awake.push(i); this.voice(i); }
  voice(i) {
    if (!this.ctx) return; const x = this.ctx, f = NOTES[i].freq / (i > 3 ? 2 : 1), g = x.createGain(), lp = x.createBiquadFilter(), lfo = x.createOscillator(), lg = x.createGain();
    lp.type = 'lowpass'; lp.frequency.value = f * 2.4; g.gain.value = 0; g.gain.linearRampToValueAtTime(0.017, this.t + 6);
    lfo.frequency.value = 0.05 + i * 0.013; lg.gain.value = 0.011; lfo.connect(lg).connect(g.gain); lfo.start();
    for (const d of [-3, 4]) { const o = x.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(); }
    lp.connect(g); g.connect(this.out); g.connect(this.verb);
  }
  update(craft, s) {
    if (!this.ctx) return; const t = this.t, set = (p, v) => p.setTargetAtTime(v, t, 0.09), sp = clamp(craft.speed / 45);
    set(this.wind.g.gain, 0.1 + sp * 0.2 + (craft.grounded ? 0 : 0.07) + s.edge * 0.4 + s.height * 0.08); set(this.wind.b.frequency, 220 + sp * 520);
    set(this.wind2.g.gain, sp * sp * 0.05 + s.edge * 0.12); set(this.wind2.b.frequency, 560 + sp * 700 + Math.sin(t * 0.7) * 90);
    const on = craft.grounded && !s.far ? 1 : 0, slip = clamp(Math.abs(craft.slip) / 9);
    set(this.sand.g.gain, on * (1 - craft.metal) * (sp * 0.05 + slip * 0.085)); set(this.sand.b.frequency, 2100 + sp * 2400);
    set(this.brass.g.gain, on * craft.metal * sp * 0.2); set(this.brass2.g.gain, on * craft.metal * (sp * 0.07 + slip * 0.12)); set(this.brass.b.frequency, 1300 + sp * 1100);
    set(this.rumble.g.gain, s.rumble * 0.75);
    if (this.awake.length && t > this.next) {
      const i = this.awake[Math.floor(Math.random() * this.awake.length)]; this.chime(i, Math.random() < 0.3 ? 1 : 0, 0.42, Math.random() * 1.4 - 0.7);
      this.next = t + (1.1 + Math.random() * 4.2) * (1.5 - this.awake.length * 0.1);
    }
  }
}
