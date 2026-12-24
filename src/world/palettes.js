/** Chaque diapason tient une heure du jour. L'éveiller, c'est la faire tomber sur tout le désert. */
import * as THREE from 'three';

const P = (top, mid, hor, glow, sun, lit, shade, accent, metal, elev, azim, sunSize, fog, stars, crest) => ({
  top, mid, hor, glow, sun, lit, shade, accent, metal, elev, azim, sunSize, fog, stars, crest,
});

//            ciel haut   milieu    horizon   côté sol. astre     sable lum. sable ombre terminateur métal    élév. azim. taille brume étoiles crête
export const HOURS = [
  /* seuil */ P(0x4f9a92, 0x9cc9b4, 0xf2dcc0, 0xffe6b0, 0xfff3d2, 0xf6c6b4, 0x4a3578, 0xee6a62, 0xe8a85c, 15, 200, 0.085, 0.00115, 0, 0),
  /* ut    */ P(0x3f8fa0, 0x9fd6c8, 0xf6efcf, 0xfff2b8, 0xfffbe6, 0xf6d3ae, 0x64609a, 0xf08f7a, 0xe8b060, 27, 218, 0.07, 0.00095, 0, 0),
  /* ré    */ P(0x2f6fb0, 0x7fc0dc, 0xe4efe0, 0xfff6d0, 0xffffff, 0xf9e2a0, 0x4b7fa8, 0xf2a25c, 0xe2b468, 44, 160, 0.05, 0.0008, 0, 0),
  /* mi    */ P(0x1c8a86, 0x86cfae, 0xeef0b8, 0xffe98a, 0xfff7c8, 0xf4c23c, 0x2f6f66, 0xe8782c, 0xe0aa48, 32, 128, 0.075, 0.00105, 0, 0),
  /* fa    */ P(0x3c4a8c, 0xc17a94, 0xffb27a, 0xffd27a, 0xfff0b4, 0xff9468, 0x54285c, 0xff4f3a, 0xe09858, 13, 250, 0.12, 0.00125, 0, 0),
  /* sol   */ P(0x4a1430, 0xb82c34, 0xff7a3c, 0xffb545, 0xffe49a, 0xf26a3a, 0x3a1138, 0xffa24a, 0xdc8848, 9, 285, 0.17, 0.0014, 0, 0),
  /* la    */ P(0x171a4c, 0x5a3c8c, 0xe088a4, 0xffb8a0, 0xffe0d0, 0xb98ac8, 0x241c52, 0xf27aa0, 0xb09ac0, 11, 110, 0.1, 0.0012, 0.55, 0.12),
  /* si    */ P(0x040a22, 0x0c2a50, 0x2a7488, 0x8fd8c8, 0xe9fff6, 0x6fb4c0, 0x0c1a3e, 0x3fe0c0, 0x86b4b4, 24, 60, 0.06, 0.001, 1, 0.5),
];
/** Vue d'en haut : sable crème sur laiton sombre, sous la lampe. */
export const LAB = P(0x120d0c, 0x1d1512, 0x2a1d17, 0x3a2818, 0xffe2b0, 0xf6e6cc, 0x4a3a38, 0xe8a26a, 0xc08a48, 34, 230, 0.05, 0.00001, 0, 0);

const COLORS = ['top', 'mid', 'hor', 'glow', 'sun', 'lit', 'shade', 'accent', 'metal'];
const NUMS = ['elev', 'azim', 'sunSize', 'fog', 'stars', 'crest'];
const MAP = { top: 'uSkyTop', mid: 'uSkyMid', hor: 'uSkyHor', glow: 'uSkyGlow', sun: 'uSunCol', lit: 'uSandLit', shade: 'uSandShade', accent: 'uAccent', metal: 'uMetal' };

export class Ambiance {
  constructor(U) {
    this.U = U;
    this.cur = this.parse(HOURS[0]); this.from = this.cur; this.to = this.cur; this.t = 1; this.dur = 1;
    this.apply(this.cur);
  }
  parse(p) {
    const o = {};
    COLORS.forEach((k) => (o[k] = new THREE.Color(p[k])));
    NUMS.forEach((k) => (o[k] = p[k]));
    return o;
  }
  snapshot() { const o = {}; COLORS.forEach((k) => (o[k] = this.cur[k].clone())); NUMS.forEach((k) => (o[k] = this.cur[k])); return o; }
  go(p, dur = 7) {
    this.from = this.snapshot(); this.to = this.parse(p); this.t = 0; this.dur = dur;
    // l'astre prend toujours le chemin le plus court
    let d = ((this.to.azim - this.from.azim + 540) % 360) - 180; this.to.azim = this.from.azim + d;
  }
  /** @returns {boolean} vrai si la lumière a changé (il faut recuire les ombres) */
  update(dt) {
    if (this.t >= 1) return false;
    this.t = this.dur <= 0 ? 1 : Math.min(1, this.t + dt / this.dur);
    const k = this.t * this.t * (3 - 2 * this.t);
    this.cur = this.snapshot();
    COLORS.forEach((c) => this.cur[c].copy(this.from[c]).lerp(this.to[c], k));
    NUMS.forEach((c) => (this.cur[c] = this.from[c] + (this.to[c] - this.from[c]) * k));
    this.apply(this.cur);
    return true;
  }
  apply(p) {
    const U = this.U;
    COLORS.forEach((c) => U[MAP[c]].value.copy(p[c]));
    const e = (p.elev * Math.PI) / 180, a = (p.azim * Math.PI) / 180;
    U.uSunDir.value.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
    U.uSunSize.value = p.sunSize; U.uFog.value = p.fog; U.uStars.value = p.stars; U.uCrest.value = p.crest;
  }
}
