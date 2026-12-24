/**
 * Le champ de sable : une seule fonction h(x, z, t), écrite deux fois à l'identique.
 *  - en GLSL pour déplacer le terrain, cuire normales et ombres, poser les particules ;
 *  - en JS pour la physique du char, des grains, des spécimens et de la caméra.
 *
 * Le relief est une figure de Chladni : sur une plaque carrée vibrant au mode (n, m),
 * le sable quitte les ventres et s'accumule là où s(x,z) = 0.
 */
import * as THREE from 'three';
import { smooth } from '../core/math.js';

export const SIDE = 1400;
export const HALF = SIDE / 2;
export const MAX_PULSES = 6;

/** Les sept notes. Plus la note est haute, plus la figure est complexe. */
export const NOTES = [
  { key: 'ut', freq: 130.81, n: 1, m: 4, sign: 1 },
  { key: 'ré', freq: 146.83, n: 2, m: 5, sign: -1 },
  { key: 'mi', freq: 164.81, n: 1, m: 6, sign: 1 },
  { key: 'fa', freq: 174.61, n: 3, m: 6, sign: -1 },
  { key: 'sol', freq: 196.0, n: 3, m: 7, sign: 1 },
  { key: 'la', freq: 220.0, n: 5, m: 8, sign: -1 },
  { key: 'si', freq: 246.94, n: 4, m: 9, sign: 1 },
];

const KIND = { natural: 0, chladni: 1, title: 2 };

/** ERG tracé d'un seul trait, comme gravé à la fraise. (x, z) en mètres, z négatif = haut de la lettre. */
function titleSegments() {
  const out = [];
  const line = (...p) => { for (let i = 0; i < p.length - 2; i += 2) out.push(new THREE.Vector4(p[i], p[i + 1], p[i + 2], p[i + 3])); };
  const arc = (cx, cz, rx, rz, a0, a1, n) => {
    const p = [];
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; p.push(cx + Math.cos(a) * rx, cz + Math.sin(a) * rz); }
    line(...p);
  };
  const T = -105, B = 105, P = Math.PI;
  line(-175, T, -290, T, -290, B, -175, B); line(-290, 0, -195, 0);
  line(-70, B, -70, T, 0, T); arc(0, -50, 58, 55, -P / 2, P / 2, 7); line(0, 5, -70, 5); line(0, 5, 62, B);
  arc(228, 0, 92, 105, -0.86, -P * 2 + 0.55, 13); line(306, 55, 306, 8, 240, 8);
  return out;
}
export const SEGMENTS = titleSegments();
const NSEG = SEGMENTS.length;

export const fieldUniforms = {
  uA: { value: new THREE.Vector4(0, 0, 1, KIND.title) },
  uB: { value: new THREE.Vector4(0, 0, 1, KIND.natural) },
  uMorph: { value: new THREE.Vector4(0, 0, 0, 0) }, // épicentre x, z, rayon du front, actif
  uFrontAmp: { value: 0 },
  uPulse: { value: Array.from({ length: MAX_PULSES }, () => new THREE.Vector4(0, 0, 0, 0)) }, // x, z, rayon, amplitude
  uSeg: { value: SEGMENTS },
  uEdge: { value: 0 },
};

export const FIELD_GLSL = /* glsl */ `
#define SIDE ${SIDE.toFixed(1)}
#define HALF ${HALF.toFixed(1)}
uniform vec4 uA, uB, uMorph;
uniform float uFrontAmp, uEdge;
uniform vec4 uPulse[${MAX_PULSES}];
uniform vec4 uSeg[${NSEG}];

float ridgeSoft(float v, float e){ return 1. - sqrt(v*v + e); }

float hNatural(vec2 p){
  vec2 q = p + 38.*vec2(sin(p.y*.011+1.3) + .5*sin(p.x*.017), sin(p.x*.009+.7));
  float ph = q.x*.0125 + q.y*.0065 + .35*sin(q.y*.006);
  float a = max(0., ridgeSoft(sin(ph + .32*sin(ph*2.)), .011));
  float b = max(0., ridgeSoft(sin(q.x*.013 - q.y*.021), .012));
  return 2.5 + 17.*pow(a,1.7)*(.62+.38*sin(q.y*.008+.5)) + 6.*b*b;
}

float modeShape(vec2 p, vec4 M){
  vec2 w = p + 5.*vec2(sin(p.y*.021), sin(p.x*.019+2.));
  vec2 u = (w/SIDE + .5)*3.14159265;
  return cos(M.x*u.x)*cos(M.y*u.y) + M.z*cos(M.y*u.x)*cos(M.x*u.y);
}

float hChladni(vec2 p, vec4 M){
  float s = modeShape(p, M);
  float w = 76. - 4.*M.y;
  float k = SIDE/(w*3.14159265*M.y);
  float r = max(0., 1. - sqrt(s*s + .0065)*k);
  float patchy = max(0., sin(p.x*.052 + p.y*.021 + 1.6*sin(p.y*.011))*sin(p.y*.0105 - p.x*.004 + 1.3*sin(p.x*.007)) - .64);
  return w*.36*pow(r,1.5) + patchy*2.;
}

float hTitle(vec2 p){
  float d = 1e5;
  for(int i=0;i<${NSEG};i++){
    vec2 a = uSeg[i].xy, b = uSeg[i].zw - a, q = p - a;
    vec2 e = q - b*clamp(dot(q,b)/dot(b,b),0.,1.);
    d = min(d, dot(e,e));
  }
  float r = max(0., 1. - sqrt(d + 22.)/27.);
  return 3. + hNatural(p)*.16 + 25.*pow(r,1.25);
}

float hState(vec2 p, vec4 M){
  if(M.w < .5) return hNatural(p);
  if(M.w < 1.5) return hChladni(p, M);
  return hTitle(p);
}

float fieldHeight(vec2 p){
  float h = hState(p, uA);
  if(uMorph.w > .5){
    float d = distance(p, uMorph.xy);
    if(d < uMorph.z) h = mix(hState(p, uB), h, smoothstep(uMorph.z-95., uMorph.z, d));
    float f = (d - uMorph.z)/21.;
    h += uFrontAmp*exp(-f*f);
  }
  for(int i=0;i<${MAX_PULSES};i++){
    if(uPulse[i].w > .001){
      float f = (distance(p, uPulse[i].xy) - uPulse[i].z)/3.4;
      h += uPulse[i].w*(1.-.55*f*f)*exp(-f*f);
    }
  }
  if(uEdge > 0.){
    vec2 e = HALF - abs(p);
    h *= mix(1., smoothstep(0., 24., min(e.x,e.y)), uEdge);
  }
  return h;
}`;

/* ---------- miroir CPU ---------- */
const { sin, cos, sqrt, pow, max, exp, hypot, PI } = Math;

function hNatural(x, z) {
  const qx = x + 38 * (sin(z * 0.011 + 1.3) + 0.5 * sin(x * 0.017));
  const qz = z + 38 * sin(x * 0.009 + 0.7);
  const ph = qx * 0.0125 + qz * 0.0065 + 0.35 * sin(qz * 0.006);
  let v = sin(ph + 0.32 * sin(ph * 2));
  const a = max(0, 1 - sqrt(v * v + 0.011));
  v = sin(qx * 0.013 - qz * 0.021);
  const b = max(0, 1 - sqrt(v * v + 0.012));
  return 2.5 + 17 * pow(a, 1.7) * (0.62 + 0.38 * sin(qz * 0.008 + 0.5)) + 6 * b * b;
}
function hChladni(x, z, M) {
  const ux = ((x + 5 * sin(z * 0.021)) / SIDE + 0.5) * PI;
  const uz = ((z + 5 * sin(x * 0.019 + 2)) / SIDE + 0.5) * PI;
  const s = cos(M.x * ux) * cos(M.y * uz) + M.z * cos(M.y * ux) * cos(M.x * uz);
  const w = 76 - 4 * M.y;
  const k = SIDE / (w * PI * M.y);
  const r = max(0, 1 - sqrt(s * s + 0.0065) * k);
  const patchy = max(0, sin(x * 0.052 + z * 0.021 + 1.6 * sin(z * 0.011)) * sin(z * 0.0105 - x * 0.004 + 1.3 * sin(x * 0.007)) - 0.64);
  return w * 0.36 * pow(r, 1.5) + patchy * 2;
}
function hTitle(x, z) {
  let d = 1e5;
  for (const g of SEGMENTS) {
    const bx = g.z - g.x, bz = g.w - g.y, qx = x - g.x, qz = z - g.y;
    const t = Math.min(1, max(0, (qx * bx + qz * bz) / (bx * bx + bz * bz)));
    const ex = qx - bx * t, ez = qz - bz * t;
    d = Math.min(d, ex * ex + ez * ez);
  }
  return 3 + hNatural(x, z) * 0.16 + 25 * pow(max(0, 1 - sqrt(d + 22.) / 27), 1.25);
}
const hState = (x, z, M) => (M.w < 0.5 ? hNatural(x, z) : M.w < 1.5 ? hChladni(x, z, M) : hTitle(x, z));

const U = fieldUniforms;

export class Field {
  constructor() {
    this.dirty = true;
    this.frontSpeed = 150;
    this.queue = null;
    this.pulses = [];
    this.current = -1; // -1 : dunes naturelles, sinon index de la note
    this.onArrive = null;
  }

  get morphing() { return U.uMorph.value.w > 0.5; }
  get front() { return U.uMorph.value; }

  height(x, z) {
    let h = hState(x, z, U.uA.value);
    const mo = U.uMorph.value;
    if (mo.w > 0.5) {
      const d = hypot(x - mo.x, z - mo.y);
      if (d < mo.z) { const t = smooth(mo.z - 95, mo.z, d); h = hState(x, z, U.uB.value) * (1 - t) + h * t; }
      const f = (d - mo.z) / 21;
      h += U.uFrontAmp.value * exp(-f * f);
    }
    for (const p of U.uPulse.value) {
      if (p.w > 0.001) {
        const f = (hypot(x - p.x, z - p.y) - p.z) / 3.4;
        if (f * f < 12) h += p.w * (1 - 0.55 * f * f) * exp(-f * f);
      }
    }
    if (U.uEdge.value > 0) {
      const e = Math.min(HALF - Math.abs(x), HALF - Math.abs(z));
      h *= 1 + (smooth(0, 24, e) - 1) * U.uEdge.value;
    }
    return h;
  }

  /** Pente (dh/dx, dh/dz) dans out.x / out.y. */
  slope(x, z, out, e = 0.45) {
    out.x = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e);
    out.y = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    return out;
  }

  /** Lance un front d'onde qui remplace le relief par une nouvelle figure. */
  morphTo(index, x, z) {
    if (this.morphing) { this.queue = [index, x, z]; return false; }
    const b = U.uB.value;
    if (index < 0) b.set(0, 0, 1, KIND.natural);
    else { const N = NOTES[index]; b.set(N.n, N.m, N.sign, KIND.chladni); }
    U.uMorph.value.set(x, z, 0, 1);
    this.reach = hypot(Math.abs(x) + HALF, Math.abs(z) + HALF) + 100;
    this.current = index;
    return true;
  }

  pulse(x, z, amp = 1.5) {
    if (this.pulses.length >= MAX_PULSES) this.pulses.shift();
    this.pulses.push({ x, z, r: 0, amp, hit: new Set() });
  }

  update(dt) {
    const mo = U.uMorph.value;
    if (mo.w > 0.5) {
      mo.z += this.frontSpeed * (this.queue ? 2.6 : 1) * dt;
      U.uFrontAmp.value = 8.5 * smooth(0, 60, mo.z) * (1 - smooth(this.reach * 0.55, this.reach, mo.z));
      if (mo.z > this.reach) {
        U.uA.value.copy(U.uB.value); mo.w = 0; U.uFrontAmp.value = 0;
        const q = this.queue; this.queue = null;
        if (q) this.morphTo(...q); else this.onArrive?.();
      }
      this.dirty = true;
    }
    if (this.pulses.length) this.dirty = true;
    for (const p of this.pulses) p.r += 46 * dt;
    this.pulses = this.pulses.filter((p) => p.r < 130);
    U.uPulse.value.forEach((v, i) => {
      const p = this.pulses[i];
      if (p) v.set(p.x, p.z, p.r, p.amp * smooth(0, 5, p.r) * (1 - smooth(45, 130, p.r))); else v.w = 0;
    });
  }
}
