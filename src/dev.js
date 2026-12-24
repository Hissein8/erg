/** Outils de vérification, chargés seulement par `npm run dev` (jamais dans la version construite). */
import { wrapAngle } from './core/math.js';

const code = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' };
export function attach(w) {
  window.erg = w;
  const held = {};
  const key = (k, on) => { if (!!held[k] === on) return; held[k] = on; dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: code[k] })); };
  /** Avance la simulation de s secondes sans attendre l'écran ; pilot(craft) renvoie les touches tenues. */
  w.sim = (s, pilot) => {
    w.renderer.setAnimationLoop(null); const n = Math.round(s * 60), log = { maxSpeed: 0, air: 0, maxAir: 0, metal: 0, minGap: 1e9, nan: false };
    for (let i = 0; i < n; i++) {
      const p = pilot ? pilot(w.craft) : {}; for (const k in code) key(k, !!p[k]);
      w.tick(1 / 60); if (w.field.dirty && i % 6 === 0) w.baker.render();
      const c = w.craft; log.maxSpeed = Math.max(log.maxSpeed, c.speed); if (!c.grounded) { log.air += 1 / 60; log.maxAir = Math.max(log.maxAir, c.airTime); } if (c.metal > 0.5) log.metal += 1 / 60;
      log.minGap = Math.min(log.minGap, c.pos.y - w.field.height(c.pos.x, c.pos.z)); if (!Number.isFinite(c.pos.x + c.pos.y + c.speed)) log.nan = true;
    }
    for (const k in code) key(k, false); w.field.dirty = true; w.draw(); return log;
  };
  w.resume = () => { w.last = performance.now(); w.renderer.setAnimationLoop((t) => w.frame(t)); };
  /** Pilote automatique : vise un point, comme un joueur au clavier. */
  w.toward = (x, z) => (c) => { const want = Math.atan2(-(x - c.pos.x), -(z - c.pos.z)), d = wrapAngle(want - c.yaw); return { up: true, left: d > 0.06, right: d < -0.06 }; };
  /** S'aligne sur l'axe d'un diapason, puis passe entre ses branches. */
  w.thread = (i) => { const f = w.forks.list[i]; let sd = 0, phase = 0; return (c) => {
    const dx = c.pos.x - f.x, dz = c.pos.z - f.z, lz = dx * f.sn + dz * f.cs, lx = dx * f.cs - dz * f.sn; if (!sd) sd = Math.sign(lz) || 1;
    if (!phase && Math.abs(lx) < 14 && lz * sd > 40) phase = 1; if (!phase && lz * sd > 70 && lz * sd < 120 && Math.abs(lx) < 25) phase = 1;
    const t = phase ? Math.max(-40, lz * sd - 40) : 95; return w.toward(f.x + f.sn * t * sd, f.z + f.cs * t * sd)(c); }; };
  /** Éveille tout et avance jusqu'à la révélation. */
  w.toFinale = (after = 10) => { w.forks.list.forEach((f) => { if (!f.awake) { w.awaken(f); w.sim(2); } }); w.finaleIn = 0.01; w.sim(after); return [w.state, w.finale]; };
  /** Coût GPU réel (ms) de chaque passe, à une taille donnée, file d'attente vidée entre chaque mesure. */
  w.bench = (W, H, n = 14) => {
    const r = w.renderer, gl = r.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); r.setAnimationLoop(null);
    const size = [w.canvas.width, w.canvas.height]; r.setSize(W, H, false); w.post.setSize(W, H); w.mirror.setSize(W, H);
    const T = (f) => { f(); r.setRenderTarget(null); sync(); const t = performance.now(); for (let i = 0; i < n; i++) f(); r.setRenderTarget(null); sync(); return +((performance.now() - t) / n).toFixed(2); };
    const o = { cpu: T(() => w.tick(0.0005)), relief: T(() => w.baker.render()), traces: T(() => w.trail.update(w.craft, 0.001)), miroir: T(() => w.mirror.render(r, w.scene, w.camera)), ombres: T(() => w.shadows.render(r, w.scene, w.craft.pos, w.camera.position.y)), scene: T(() => w.post.render(w.scene, w.camera)) };
    o.repos = +(o.cpu + o.traces + o.miroir + o.ombres + o.scene).toFixed(1); o.pleinMorph = +(o.repos + o.relief).toFixed(1); r.setSize(...size, false); w.resize(); return o;
  };
}
