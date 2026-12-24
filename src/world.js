/** Assemble le monde, tient la boucle et raconte l'histoire : seuil, jeu, révélation, plaque. */
import * as THREE from 'three';
import { Field, HALF, NOTES, SIDE } from './world/field.js';
import { U } from './world/shared.js';
import { Baker } from './world/bake.js';
import { Terrain, makeRippleTexture } from './world/terrain.js';
import { makeSky } from './world/sky.js';
import { Ambiance, HOURS, LAB } from './world/palettes.js';
import { Shadows, castShadow, CASTER_NEAR } from './world/shadows.js';
import { Forks } from './world/forks.js';
import { Specimens } from './world/specimens.js';
import { Grains } from './world/grains.js';
import { Dust, Spray } from './world/particles.js';
import { Lab } from './world/lab.js';
import { Mirror } from './world/mirror.js';
import { Craft } from './craft/craft.js';
import { CraftModel, Pennants } from './craft/model.js';
import { Trail } from './craft/trail.js';
import { Post } from './core/post.js';
import { Input } from './core/input.js';
import { Director } from './core/director.js';
import { Audio } from './audio/engine.js';
import { Hud } from './ui/hud.js';
import { clamp, damp, smooth } from './core/math.js';

const $ = (s) => document.querySelector(s);
const LIGHT_INK = [0, 0, 0, 0, 1, 1, 1, 1]; // encre claire à partir de fa
const TIERS = {
  low: { bake: 512, grid: [200, 150], shadow: 1024, msaa: 0, dust: 900, front: 900, detail: 0, dpr: 1 },
  mid: { bake: 1024, grid: [420, 290], shadow: 2048, msaa: 4, dust: 2400, front: 2200, detail: 1, dpr: 1.5 },
};

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
    this.q = TIERS[new URLSearchParams(location.search).get('q')] || TIERS[phone ? 'low' : 'mid'];
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false }));
    r.autoClear = false; r.setPixelRatio(1);
    U.uRipple.value = makeRippleTexture();

    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(50, 1, 0.3, 5200);
    this.field = new Field(); this.amb = new Ambiance(U); this.baker = new Baker(r, this.q.bake);
    this.terrain = new Terrain(this.q); this.sky = makeSky(); this.shadows = new Shadows(this.q);
    this.forks = new Forks(); this.specimens = new Specimens(this.field); this.grains = new Grains(this.field);
    this.craft = new Craft(this.field); this.craft.colliders = [...this.forks.colliders, ...this.specimens.colliders];
    this.model = new CraftModel(); castShadow(this.model.group, CASTER_NEAR); castShadow(this.model.group);
    this.pennants = new Pennants([0xfff0b0, 0x3f9fe0, 0xf4c23c, 0xff7a50, 0xd8203a, 0x9a5ae0, 0x3fe0c0]); castShadow(this.pennants.mesh, CASTER_NEAR);
    this.trail = new Trail(r, this.terrain); this.spray = new Spray(); this.dust = new Dust(this.q); this.lab = new Lab();
    this.scene.add(this.sky, this.lab.group, this.terrain.mesh, this.forks.group, this.specimens.group, this.grains.mesh, this.model.group, this.pennants.mesh, this.dust.group, this.spray.mesh);
    this.forks.list.forEach((f, i) => this.dust.u.uForks.value[i].set(f.x, f.z, f.H, 1));

    this.mirror = new Mirror(); [this.sky, this.forks.group, this.specimens.group, this.grains.mesh, this.model.group, this.pennants.mesh].forEach((o) => this.mirror.add(o));
    this.post = new Post(r, this.q); this.input = new Input(canvas);
    this.director = new Director(this.camera, this.field, this.craft, this.input, this.calm);
    this.audio = new Audio(); this.hud = new Hud(this.field, this.forks);
    this.state = 'loading'; this.step = 0; this.travel = 0; this.vib = 0; this.veil = 1; this.finale = -1; this.done = false; this.lastFork = null; this.aerialT = 0;
    this.scale = Math.min(devicePixelRatio, this.q.dpr, 1.15); this.perf = { t: 0, n: 0, g: 0, k: 0, ms: 16, gpu: 0 };
    this.ray = new THREE.Raycaster(); this.hit = new THREE.Vector3();
    this.wire(); this.resize(); addEventListener('resize', () => this.resize());
  }

  async boot() {
    this.baker.render(); this.craft.update(0.016); this.model.update(this.craft, 0.016); this.director.update(0.016);
    await Promise.race([Promise.all([this.renderer.compileAsync(this.scene, this.camera), document.fonts.ready]), new Promise((k) => setTimeout(k, 6000))]);
    this.last = performance.now(); this.frame(this.last + 16);
    this.setState('title');
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }
  setState(s) { this.state = s; this.director.telling = s === 'ending' || (s === 'hush' && this.finale >= 0); this.hud.state(s); }

  /* ---------- commandes ---------- */
  wire() {
    const I = this.input.on, blur = (f) => (e) => { e.currentTarget.blur(); f(); };
    I.tap = (p) => { const h = this.pick(p); if (this.state === 'title') this.begin(h); else if (this.input.touch && this.state === 'play' && this.director.mode === 'chase') this.strike(); else if (h) this.strikeAt(h); };
    I.strike = I.enter = () => { if (this.state === 'title') this.begin(null); else if (this.state === 'play') this.strike(); };
    I.enter = () => { if (this.state === 'title') this.begin(null); };
    I.note = (i) => this.playNote(i);
    I.view = () => this.toggleView();
    I.reset = () => this.recall();
    I.escape = () => this.toggleKeys(false);
    I.move = () => { if (this.state === 'play' && this.director.mode === 'aerial' && this.manualAerial) this.toggleView(); };
    this.hud.onNote = (i) => this.playNote(i);
    $('#start').addEventListener('click', blur(() => this.begin(null)));
    $('#map').addEventListener('click', blur(() => this.toggleView()));
    $('#strike').addEventListener('click', blur(() => this.strike()));
    $('#help').addEventListener('click', blur(() => this.toggleKeys()));
    $('#sound').addEventListener('click', blur(() => { const m = !this.audio.muted; this.audio.mute(m); $('#sound').textContent = m ? 'Remettre le son' : 'Couper le son'; $('#sound').setAttribute('aria-pressed', String(!m)); }));
    $('#play-plate').addEventListener('click', blur(() => { this.setState('plate'); this.hud.hint(this.input.touch ? 'Touchez une note ou la plaque' : 'Touches <b>1</b> à <b>7</b>, ou cliquez sur la plaque'); setTimeout(() => this.hud.hint(''), 7000); }));
    $('#go-down').addEventListener('click', blur(() => this.descend())); $('#down').addEventListener('click', blur(() => this.descend()));
    document.addEventListener('visibilitychange', () => { this.last = performance.now(); if (this.audio.ctx) document.hidden ? this.audio.ctx.suspend() : this.audio.ctx.resume(); });
    // libellé des touches selon la disposition réelle du clavier (ZQSD, WASD…)
    this.moveKeys = 'les flèches';
    navigator.keyboard?.getLayoutMap?.().then((m) => { const k = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].map((c) => (m.get(c) || '').toUpperCase()).join(' '); if (k.trim().length > 6) { this.moveKeys = `${k}</b> ou <b>les flèches`; $('[data-k=move]').textContent = `${k}, flèches`; } }).catch(() => {});
  }
  toggleKeys(v) { const k = $('#keys'), on = v ?? k.hidden; k.hidden = !on; $('#help').setAttribute('aria-expanded', String(on)); }

  /** Point du sable visé par le pointeur : marche le long du rayon sur le champ de hauteur. */
  pick(p) {
    this.ray.setFromCamera(p, this.camera); const { origin: o, direction: d } = this.ray.ray; let t = 0, prev = 0;
    for (let i = 0; i < 220; i++) {
      const y = o.y + d.y * t, x = o.x + d.x * t, z = o.z + d.z * t, gap = y - this.field.height(x, z);
      if (gap < 0) { let a = prev, b = t; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (o.y + d.y * m > this.field.height(o.x + d.x * m, o.z + d.z * m)) a = m; else b = m; } const q = this.hit.set(o.x + d.x * b, 0, o.z + d.z * b); return Math.max(Math.abs(q.x), Math.abs(q.z)) < HALF ? q.clone() : null; }
      prev = t; t += Math.max(0.4, gap * 0.55); if (t > 6000) break;
    }
    return null;
  }

  begin(at) {
    if (this.state !== 'title') return;
    this.audio.start(); this.audio.boom(1); this.audio.chime(0, 0, 1); this.audio.chime(4, 0, 0.8);
    const p = at || new THREE.Vector3(0, 0, 40);
    this.field.frontSpeed = 150; this.field.morphTo(-1, p.x, p.z); U.uRing.value = 0.8; U.uRingT.value = 0; this.vib = 1;
    this.setState('play'); this.director.go('chase', 5.2); this.playT = 0;
  }
  strike() { this.strikeAt(this.craft.pos.clone(), true); if (this.craft.grounded) { this.craft.vel.y += 7.5; this.craft.pos.y += 0.45; this.craft.grounded = false; } this.director.kick(0.35); }
  strikeAt(p, own) {
    if (!this.audio.ctx) this.audio.start();
    this.field.pulse(p.x, p.z, own ? 1.7 : 2.2); this.field.pulses.at(-1).own = !!own; this.audio.boom(own ? 0.55 : 0.4); this.struck = true;
    if (this.state === 'plate') this.field.pulses.at(-1).amp = 9;
    const h = this.field.height(p.x, p.z); if (this.state !== 'plate') for (let i = 0; i < 46; i++) { const a = (i / 46) * 6.283, s = 7 + Math.random() * 6; this.spray.emit(p.x + Math.cos(a), h + 0.3, p.z + Math.sin(a), Math.cos(a) * s, 2 + Math.random() * 4, Math.sin(a) * s, 0.7, 1.1, 0.4); }
  }

  /* ---------- diapasons ---------- */
  awaken(f) {
    f.awake = true; this.lastFork = f; this.pennants.on[f.i] = true; this.dust.u.uForks.value[f.i].w = 0; this.audio.addVoice(f.i); this.hud.wake(f.i);
    const v = this.model.sailU.uNote.value; v.set(f.note.n, f.note.m, f.note.sign, 0.9);
    this.sound(f.i, f.x, f.z, true); this.count = this.forks.list.filter((k) => k.awake).length;
    if (this.count === 7) this.finaleIn = 13;
  }
  sound(i, x, z, cinematic) {
    const f = this.forks.list[i]; this.forks.ring(f, 1.15); this.audio.fork(i); this.field.morphTo(i, x, z);
    this.lab.play(); this.vib = 1; U.uRing.value = 1; U.uRingT.value = 0; this.director.kick(0.8); this.post.u.uShock.value = this.calm ? 0 : 1; this.hud.active(i);
    if (this.state !== 'ending' && this.state !== 'plate') { this.amb.go(HOURS[i + 1], 6.5); this.hud.ink(!!LIGHT_INK[i + 1]); }
    if (cinematic) { this.hud.announce(i); this.manualAerial = false; this.director.go('aerial', 3); this.aerialT = 8.2; }
  }
  playNote(i) {
    const f = this.forks.list[i]; if (!f || (this.state !== 'play' && this.state !== 'plate')) return;
    if (!f.awake) { this.hud.hint(`Le diapason de <b>${NOTES[i].key}</b> dort encore`); this.hintHold = 3; return; }
    if (this.state === 'plate') this.sound(i, 0, HALF - 20, false); else this.sound(i, this.craft.pos.x, this.craft.pos.z, false);
  }
  recall() {
    if (this.state !== 'play') return; const f = this.lastFork, c = this.craft;
    if (f) { c.pos.set(f.x + f.sn * 34, 0, f.z + f.cs * 34); c.yaw = f.rot; } else { c.pos.set(0, 0, 205); c.yaw = 0; }
    c.vel.set(0, 0, 0); c.pos.y = this.field.height(c.pos.x, c.pos.z) + 3; c.lastH = null; this.trail.clear(); this.pennants.ready = false; this.director.yaw = c.yaw; this.director.focus.copy(c.pos); this.veil = 1;
  }
  toggleView() {
    if (this.state === 'plate' || this.state === 'ending') return this.descend();
    if (this.state !== 'play' || this.finale >= 0) return;
    if (this.done) return this.ascend(false);
    if (this.director.mode === 'aerial') { this.director.go('chase', 2); this.manualAerial = false; this.aerialT = 0; } else { this.director.go('aerial', 2); this.manualAerial = true; this.aerialT = 1e9; }
  }

  /* ---------- révélation ---------- */
  ascend(first) { this.finale = 0; this.first = first; this.director.go('aerial', 5); this.aerialT = 1e9; this.manualAerial = false; this.hud.hint(''); if (first) this.forks.list.forEach((f, k) => setTimeout(() => { this.forks.ring(f, 1); this.audio.fork(k, 0.42); }, k * 210)); this.cue = 0; this.setState(first ? 'hush' : 'hush'); }
  descend() {
    if (this.finale >= 0 && this.finale < 8 && this.first) return; this.finale = -1; this.leaving = 0; this.setState('hush');
  }
  setLab(on) {
    U.uReveal.value = on ? 1 : 0; this.field.dirty = true; this.lab.group.visible = on; this.dust.fall.visible = on; this.dust.air.visible = this.dust.beacon.visible = !on;
    this.terrain.uniforms.uEdge.value = on ? 1 : 0; this.field.frontSpeed = on ? 420 : 150;
    if (on) { this.amb.go(LAB, 0); this.hud.ink(true); this.director.lab.r = 980; this.director.lab.target = 2450; this.director.lab.pitch = 0.6; this.input.orbit.x = this.input.orbit.y = 0; this.director.go('lab', 0); }
    else { const i = this.field.current; this.amb.go(HOURS[i + 1], 0); this.hud.ink(!!LIGHT_INK[i + 1]); this.input.orbit.x = this.input.orbit.y = 0; this.director.go('chase', 0); this.aerialT = 0; }
  }
  tell(dt) {
    if (this.leaving >= 0) {
      this.leaving += dt; this.veilTo = 1;
      if (this.leaving > 1.1) { this.leaving = -1; document.querySelectorAll('#ending > *').forEach((e) => e.classList.remove('show')); this.setLab(false); this.setState('play'); this.veilTo = 0; }
      return;
    }
    if (this.finale < 0) { this.veilTo = 0; return; }
    const a = this.finale, b = (this.finale += dt), at = (t) => a < t && b >= t;
    if (b < 4.6) this.veilTo = smooth(2.6, 4.2, b); else this.veilTo = 0;
    if (at(4.6)) { this.veil = 1; this.done = true; this.setLab(true); if (!this.first) { this.setState('plate'); this.finale = -1; return; } }
    const seq = [[8.5, 1], [12.5, 3], [16.5, 6]]; seq.forEach(([t, i]) => { if (at(t)) this.sound(i, 0, HALF - 20, false); });
    const lines = document.querySelectorAll('#ending > *'); [10, 14, 18.5, 21.5].forEach((t, i) => { if (at(t)) lines[i].classList.add('show'); });
    if (at(6)) this.setState('ending');
    if (b > 22) this.finale = -1;
  }

  /* ---------- aides et rencontres ---------- */
  guide(dt) {
    this.playT += dt; const c = this.craft; this.travel += c.speed * dt;
    if (this.hintHold > 0) { this.hintHold -= dt; return; }
    const touch = this.input.touch; let h = '';
    if (this.director.mode === 'aerial') h = this.manualAerial ? '' : '';
    else if (this.playT > 4.2 && this.step === 0) { h = touch ? '<b>Déplacez-vous avec vos doigts</b>, à gauche de l’écran' : `<b>${this.moveKeys}</b> pour naviguer`; if (this.travel > 110) { this.step = 1; this.struck = false; this.stepT = 0; } }
    else if (this.step === 1) { h = touch ? '<b>Tapez avec vos doigts</b> pour sauter' : '<b>Espace</b> frappe le sable'; this.stepT += dt; if (this.struck || this.stepT > 14) { this.step = 2; this.stepT = 0; } }
    else if (this.step === 2) { h = this.count ? '' : 'Passez entre les branches du diapason'; if (this.count) { this.step = 3; this.stepT = 0; } }
    else if (this.step === 3) { this.stepT += dt; if (this.stepT > 1 && this.stepT < 9) h = touch ? 'Touchez une note éveillée pour la rejouer' : `<b>${this.lastFork.i + 1}</b> rejoue cette figure, <b>M</b> la montre d’en haut`; if (this.stepT > 9) this.step = 4; }
    this.hud.hint(h);
  }
  encounters() {
    const c = this.craft;
    for (const f of this.forks.list) {
      if (this.forks.crossing(f, c.pos) && this.finale < 0) { if (!f.awake) this.awaken(f); else if (!this.field.morphing) this.sound(f.i, f.x, f.z, false); }
    }
    for (const p of this.field.pulses) {
      for (const o of this.specimens.list) if (!p.hit.has(o) && Math.abs(Math.hypot(o.x - p.x, o.z - p.z) - p.r) < 4) { p.hit.add(o); this.specimens.chime(o, 1.2 - p.r / 150); this.audio.chime(o.pitch, o.oct, 1 - p.r / 150, clamp((o.x - c.pos.x) / 80, -1, 1)); }
      for (const f of this.forks.list) if (!p.hit.has(f) && Math.hypot(f.x - p.x, f.z - p.z) < p.r) { p.hit.add(f); if (p.own && p.r < 42 && !f.awake && this.state === 'play' && this.finale < 0) this.awaken(f); else { f.u.uHint.value = 1 - p.r / 150; this.audio.tone(f.note.freq * 2, 0.05, 2.5); } }
    }
    for (const o of this.specimens.list) {
      const d = Math.hypot(o.x - c.pos.x, o.z - c.pos.z);
      if (d < o.radius + 13 && !this.specimens.found.has(o.name) && this.state === 'play' && this.playT > 6 && this.director.mode === 'chase') { this.specimens.found.add(o.name); this.specimens.chime(o, 1); this.audio.chime(o.pitch, 1, 0.8); this.hud.caption(o, this.specimens.found.size, this.specimens.kinds.length); }
    }
  }
  bindCraft() {
    const c = this.craft;
    c.onLand = (k) => { this.audio.thud(clamp(k / 22)); this.director.kick(clamp(k / 26)); const n = Math.min(70, k * 3.4); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 2 + Math.random() * k * 0.5; this.spray.emit(c.pos.x, c.pos.y + 0.2, c.pos.z, Math.cos(a) * s + c.vel.x * 0.35, Math.random() * k * 0.22, Math.sin(a) * s + c.vel.z * 0.35, 0.9, 1.3, 0.42, 0); } };
    c.onHit = (k, o) => {
      this.audio.thud(clamp(k / 26)); this.director.kick(clamp(k / 22));
      if (o.note) { this.audio.tone(o.note.freq, 0.12, 4); this.audio.tone(o.note.freq * 6.27, 0.05, 0.9); this.forks.ring(o, clamp(k / 60, 0.05, 0.4)); for (let i = 0; i < 16; i++) this.spray.emit(c.pos.x, c.pos.y + 1, c.pos.z, (Math.random() - 0.5) * 14, Math.random() * 8, (Math.random() - 0.5) * 14, 0.13, 0.5, 1, 1); }
      else { this.specimens.chime(o, 1.3); this.audio.chime(o.pitch, o.oct, 1); }
    };
    this.grains.onKnock = (b, v) => this.audio.chime(Math.floor(b.r * 9), 2, clamp(v / 22), 0);
  }
  wake(dt) {
    const c = this.craft; if (!c.grounded || c.speed < 5) return;
    this.sprayAcc = (this.sprayAcc || 0) + dt * (c.speed * 1.5 + Math.abs(c.slip) * 9) * (c.metal > 0.5 ? 0.55 : 1);
    const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), slip = clamp(c.slip / 10, -1, 1);
    while (this.sprayAcc > 1) {
      this.sprayAcc--; const s = Math.random() < 0.5 ? -1 : 1, back = Math.random() * 3 - 0.8, x = c.pos.x + rx * s * 1.75 + Math.sin(c.yaw) * back, z = c.pos.z + rz * s * 1.75 + Math.cos(c.yaw) * back, y = c.pos.y + 0.12;
      if (c.metal > 0.5) { if (Math.random() < 0.6) this.spray.emit(x, y, z, c.vel.x * 0.5 + (Math.random() - 0.5) * 7, 1 + Math.random() * 3, c.vel.z * 0.5 + (Math.random() - 0.5) * 7, 0.07, 0.45, 0.9, 1); }
      else this.spray.emit(x, y, z, c.vel.x * 0.32 + rx * (s * 1.4 + slip * 9) + Math.random() - 0.5, 0.7 + Math.random() * (1 + c.speed * 0.045 + Math.abs(slip) * 4), c.vel.z * 0.32 + rz * (s * 1.4 + slip * 9) + Math.random() - 0.5, 0.3 + Math.random() * 0.35, 0.7 + Math.random() * 0.7, 0.3, 0);
    }
  }

  /* ---------- boucle ---------- */
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w * this.scale, h * this.scale, false);
    const W = this.canvas.width, H = this.canvas.height; this.post.setSize(W, H); this.mirror.setSize(W, H);
    const s = H / (2 * Math.tan((this.camera.fov * Math.PI) / 360)); this.dust.setScale(s); this.spray.scale.value = s;
  }
  /**
   * Ajuste la résolution interne pour tenir la cadence. On se fie au temps GPU mesuré :
   * l'intervalle entre images peut être bridé par l'écran ou l'économie d'énergie.
   */
  adapt(ms) {
    const p = this.perf; if (ms > 120 || document.hidden) return;
    const gpu = this.post.timer.read(); if (gpu > 0) { p.g += gpu; p.k++; }
    p.t += ms; p.n++; if (p.t < 1200) return;
    p.ms = p.t / p.n; p.gpu = p.k ? p.g / p.k : 0; p.t = p.n = p.g = p.k = 0;
    const max = Math.min(devicePixelRatio, this.q.dpr); let s = this.scale;
    if (p.gpu) { if (p.gpu > 13.5) s *= clamp(Math.sqrt(12 / p.gpu), 0.7, 0.95); else if (p.gpu < 9) s *= 1.08;
      if (p.gpu < 5.5 && s >= max && this.q.msaa) this.post.setMsaa(4); else if (p.gpu > 13.5) this.post.setMsaa(0); }
    else if (p.ms > 24 && !p.stuck) { if (p.lastMs && p.ms > p.lastMs * 0.95) { p.stuck = true; s = max; } else { p.lastMs = p.ms; s *= 0.85; } }
    s = clamp(s, Math.min(0.6, max), max);
    if (Math.abs(s - this.scale) > 0.02) { this.scale = s; this.resize(); }
  }
  frame(now) {
    const ms = now - this.last; this.last = now; const dt = clamp(ms / 1000, 0.001, 0.05); this.adapt(ms); this.tick(dt); this.draw();
  }
  tick(dt) {
    this.dtDraw = dt;
    const c = this.craft, far = U.uReveal.value > 0.5; U.uTime.value += dt;
    if (!this.bound) { this.bindCraft(); this.bound = true; }
    const active = this.field.morphing || this.field.pulses.length > 0; this.field.update(dt);
    if (this.amb.update(dt)) this.field.dirty = true;
    if (this.state === 'play') this.input.read(c.input); else c.input.throttle = c.input.steer = 0, c.input.brake = this.state === 'title' ? 1 : 0.25;
    c.update(dt); this.grains.update(dt, c); this.specimens.update(dt, active || this.playT < 14 || far); this.forks.update(dt);
    if (this.state !== 'title') this.encounters(); if (this.state === 'play') this.guide(dt);
    if (this.finaleIn > 0 && (this.finaleIn -= dt) <= 0) this.ascend(true);
    this.tell(dt);
    if (this.aerialT > 0 && this.finale < 0 && (this.aerialT -= dt) <= 0 && this.state === 'play') this.director.go('chase', 2.6);

    this.model.update(c, dt); this.model.group.updateMatrixWorld(true); this.pennants.update(this.model, c, dt); this.wake(dt); this.spray.update(dt);
    this.vib = damp(this.vib, 0, 0.55, dt); this.dust.u.uVib.value = this.vib; this.dust.u.uFocus.value.copy(this.camera.position).lerp(c.pos, 0.6); this.dust.u.uWind.value = 1;
    U.uRing.value *= Math.exp(-0.42 * dt); U.uRingT.value += dt * 0.34; this.post.u.uShock.value *= Math.exp(-3 * dt);
    this.director.update(dt);
    this.veil = damp(this.veil, Math.max(this.veilTo || 0, far ? 0 : c.edge * 0.5), this.veilTo > this.veil ? 5 : 1.5, dt); this.post.u.uVeil.value = this.veil;
    this.lab.update(dt); this.hud.update(dt, c, document.body.classList.contains('light'));
    this.audio.update(c, { edge: far ? 0 : c.edge, rumble: this.field.morphing ? 1 : 0, height: smooth(50, 400, this.camera.position.y), far });
  }
  draw() {
    this.post.timer.begin();
    if (this.field.dirty) { this.baker.render(); this.field.dirty = false; }
    this.terrain.update(this.camera); this.trail.update(this.craft, this.dtDraw || 0.016);
    if (U.uReveal.value > 0.5 || this.field.current >= 0) this.mirror.render(this.renderer, this.scene, this.camera);
    this.shadows.render(this.renderer, this.scene, this.craft.pos, this.camera.position.y); this.post.render(this.scene, this.camera);
    this.post.timer.end();
  }
}
