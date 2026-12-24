/**
 * Les « ruines » du désert sont ce qu'on trouve vraiment dans du sable vu au microscope :
 * tests de foraminifères, diatomées, squelettes de radiolaires, piquants d'oursin, quartz.
 * Échelle du monde : 1 m = 0,1 mm.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldMaterial } from './shared.js';
import { castShadow } from './shadows.js';
import { rng, damp } from '../core/math.js';

const V3 = THREE.Vector3;
const sph = (p, r) => ({ a: p.clone(), b: p.clone(), r });
const cap = (a, b, r) => ({ a: a.clone(), b: b.clone(), r });
const strip = (g) => { g.deleteAttribute('uv'); return g; };

function displace(detail, fn) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); v.multiplyScalar(fn(v)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}

function star() {
  const arms = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 + [0, 0.12, -0.1, 0.05, 0.14, -0.08][i]; return new V3(Math.cos(a), [0.1, -0.12, 0.05, 0.16, -0.05, 0.02][i], Math.sin(a)).normalize(); });
  const L = [6.4, 5.4, 6.8, 5.8, 6.2, 5];
  const g = displace(18, (d) => {
    let r = 4.3 - 1.5 * Math.pow(Math.abs(d.y), 2) + 0.16 * Math.sin(d.x * 19) * Math.sin(d.y * 21 + 1) * Math.sin(d.z * 20 + 2);
    arms.forEach((a, i) => { const an = Math.acos(Math.min(1, d.dot(a))); r += L[i] * Math.exp(-Math.pow(an / 0.235, 2.4)); });
    return r;
  });
  return { g, col: [sph(new V3(), 3.9), ...arms.map((a, i) => cap(a.clone().multiplyScalar(3), a.clone().multiplyScalar(3.4 + L[i]), 1.1))], name: 'Baclogypsina', what: 'étoile de sable', size: 20 };
}
function spiral() {
  const parts = [], col = [];
  for (let i = 0; i < 17; i++) {
    const a = i * 0.52, r = 0.75 * Math.pow(1.115, i), R = 1.0 * Math.pow(1.137, i) + 0.35, p = new V3(Math.cos(a) * R, Math.sin(a) * R, 0);
    const s = new THREE.SphereGeometry(r, 18, 12); s.scale(1, 1, 0.82); s.translate(p.x, p.y, p.z); parts.push(strip(s)); if (i > 6) col.push(sph(p, r));
  }
  return { g: mergeGeometries(parts), col, name: 'Ammonia', what: 'foraminifère', size: 17 };
}
function spine() {
  const g = new THREE.CylinderGeometry(0.75, 2.15, 40, 60, 34); const p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), t = v.y / 40 + 0.5, c = Math.hypot(v.x, v.z);
    if (c > 0.01) { const k = 1 + 0.11 * Math.pow(Math.abs(Math.cos(a * 7)), 0.7) + 0.32 * Math.exp(-Math.pow((t - 0.035) / 0.022, 2)) - 0.1 * Math.exp(-Math.pow((t - 0.08) / 0.02, 2)); v.x *= k; v.z *= k; }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); strip(g);
  return { g, col: [cap(new V3(0, -19, 0), new V3(0, 0, 0), 2.1), cap(new V3(0, 0, 0), new V3(0, 19, 0), 1.4)], name: 'Heterocentrotus', what: 'piquant d’oursin', size: 40 };
}
function discGeo(R, holes, depth) {
  const s = new THREE.Shape(); s.absarc(0, 0, R, 0, Math.PI * 2);
  holes.forEach(([x, y, r]) => { const h = new THREE.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); s.holes.push(h); });
  const g = new THREE.ExtrudeGeometry(s, { depth, curveSegments: 6, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.2, bevelSegments: 1, bevelOffset: -0.14 });
  g.translate(0, 0, -depth / 2); return strip(g);
}
const ringHoles = (list) => list.flatMap(([R, n, r, o = 0]) => Array.from({ length: n }, (_, i) => { const a = ((i + o) / n) * Math.PI * 2; return [Math.cos(a) * R, Math.sin(a) * R, r]; }));
function diatom() {
  const R = 12.5;
  const body = discGeo(R, [[0, 0, 1.15], ...ringHoles([[2.7, 6, 0.86], [5.0, 12, 0.88, 0.5], [7.3, 18, 0.88], [9.4, 26, 0.74, 0.5], [11.2, 44, 0.42]])], 0.7);
  const rim = strip(new THREE.TorusGeometry(R, 0.62, 10, 90)).toNonIndexed(), hub = strip(new THREE.TorusGeometry(6.15, 0.3, 8, 70)).toNonIndexed();
  const col = []; for (let i = -4; i <= 4; i++) { const x = i * 2.7, y = Math.sqrt(R * R - x * x) - 0.6; col.push(cap(new V3(x, -y, 0), new V3(x, y, 0), 0.75)); }
  return { g: mergeGeometries([body.index ? body.toNonIndexed() : body, rim, hub]), col, name: 'Ethmodiscus', what: 'diatomée', size: 25 };
}
/** Diatomée au centre dissous : une arche assez large pour passer à la voile. */
function arch() {
  const R = 22, r = 13.4;
  const body = discGeo(R, [[0, 0, r], ...ringHoles([[15.4, 34, 1.0], [18.0, 38, 1.1, 0.5], [20.5, 56, 0.72]])], 1.1);
  const rim = strip(new THREE.TorusGeometry(R, 0.95, 10, 110)).toNonIndexed(), inn = strip(new THREE.TorusGeometry(r, 0.7, 10, 90)).toNonIndexed();
  const col = []; for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, b = ((i + 1) / 22) * Math.PI * 2; for (const q of [15.2, 19.4]) col.push(cap(new V3(Math.cos(a) * q, Math.sin(a) * q, 0), new V3(Math.cos(b) * q, Math.sin(b) * q, 0), 1.9)); }
  return { g: mergeGeometries([body.index ? body.toNonIndexed() : body, rim, inn]), col, name: 'Arachnoidiscus', what: 'diatomée dissoute', size: 44 };
}
function lattice() {
  const R = 19, src = new THREE.IcosahedronGeometry(R, 1).attributes.position, seen = new Set(), parts = [], col = [], verts = new Map();
  const v = [new V3(), new V3(), new V3()], up = new V3(0, 1, 0), key = (p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;
  const rod = (a, b, r0, r1) => { const d = b.clone().sub(a), L = d.length(); const g = new THREE.CylinderGeometry(r1, r0, L, 7, 1); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.divideScalar(L))); g.translate(a.x, a.y, a.z); parts.push(strip(g)); };
  for (let i = 0; i < src.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(src, i + k));
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], ka = key(a), kb = key(b), id = ka < kb ? ka + kb : kb + ka;
      if (seen.has(id)) continue; seen.add(id);
      const mid = a.clone().add(b).multiplyScalar(0.5).normalize();
      if (Math.abs(mid.z) > 0.72 && Math.abs(mid.y) < 0.5) continue; // deux portes, avant et arrière
      verts.set(ka, a.clone()); verts.set(kb, b.clone());
      rod(a, b, 0.4, 0.4); col.push(cap(a, b, 0.45));
    }
  }
  verts.forEach((p) => { const s = new THREE.SphereGeometry(0.72, 9, 7); s.translate(p.x, p.y, p.z); parts.push(strip(s)); rod(p, p.clone().multiplyScalar(1.24), 0.3, 0.04); });
  return { g: mergeGeometries(parts), col, name: 'Aulosphaera', what: 'squelette de radiolaire', size: 38 };
}
function quartz(seed) {
  const R = rng(seed), planes = Array.from({ length: 17 }, () => { const z = R() * 2 - 1, a = R() * 6.283, s = Math.sqrt(1 - z * z); return [new V3(s * Math.cos(a), z, s * Math.sin(a)), 0.76 + R() * 0.24]; });
  const g = displace(11, (d) => { let r = 1.35; planes.forEach(([n, o]) => { const c = d.dot(n); if (c > 0.05) { const q = o / c; const h = Math.max(0, 0.07 - Math.abs(r - q)) / 0.07; r = Math.min(r, q) - h * h * 0.0175; } }); return r; });
  return { g, col: [sph(new V3(), 0.86)], name: 'Quartz', what: 'grain roulé', size: 2 };
}

const SKIN = {
  star: ['vec3(.96,.88,.74)', 0.5, 0.12, 20], spiral: ['vec3(.97,.90,.84)', 0.65, 0.4, 40], spine: ['mix(vec3(.62,.40,.52),vec3(.90,.82,.78),smoothstep(-.4,.4,sin(vL.y*.62)))', 0.35, 0.3, 30],
  diatom: ['vec3(.90,.95,.90)', 0.9, 0.6, 50], arch: ['vec3(.90,.94,.88)', 0.8, 0.5, 50], lattice: ['vec3(.95,.93,.88)', 0.45, 0.5, 45], quartz: ['mix(vec3(.93,.80,.78),vec3(.80,.90,.92),smoothstep(-.7,.7,vL.y))', 1.3, 1.1, 90],
};

// type, x, z, enfouissement, rotation xyz, échelle
const PLACES = [
  ['diatom', -128, 172, 4, 0.22, 0.5, 0.1, 1], ['star', 52, 150, 1.5, 0.2, 0.4, 0.15, 0.62], ['quartz', 34, 74, 1.5, 0, 1, 0, 3.6],
  ['spine', 88, 20, 5, 0.3, 0.6, 1.0, 1], ['arch', 96, -205, 5, -0.08, -0.5, 0.05, 1], ['star', -105, -60, 2, 0.5, 1, 0.3, 1.05],
  ['lattice', -190, -190, 5, 0, 0.75, 0, 1], ['spiral', 200, -90, 2, 0.35, -0.6, 0.6, 1.25], ['quartz', 235, -240, 2, 0.4, 2, 0, 6],
  ['diatom', 430, -430, 5, -0.25, 1.1, 0, 1.25], ['spine', 400, -210, 9, 0.12, 0, 0.35, 1.1], ['star', 160, -480, 2, 0.1, 0, -0.35, 1.35],
  ['quartz', -20, -400, 2.5, 0, 0.3, 0.4, 7.5], ['arch', -110, -540, 6, 0.1, 0.15, 0, 1.1], ['spiral', -300, -480, 3, -0.3, 0.9, 1.4, 1.6],
  ['diatom', -520, -210, 5, 0.3, 1.9, 0, 1.1], ['spine', -300, -60, 6, 0.9, 0.2, 0.9, 1.2], ['quartz', -400, 20, 2, 1, 0, 0, 5.2],
  ['arch', -330, 210, 6, 0.06, 1.35, -0.06, 1], ['star', -560, 380, 2, -0.3, 0.5, 0.2, 1.2], ['lattice', -400, 420, 7, 0, 2.2, 0, 1.15],
  ['quartz', -60, 420, 2, 0, 0, 1, 5.8], ['spiral', 60, 340, 2, 0.2, 2.4, 0.2, 1], ['spine', 20, 580, 7, -0.2, 0, -0.5, 1],
  ['diatom', 330, 330, 5, 0.2, -0.8, 0.1, 1.15], ['lattice', 330, -30, 6, 0, 1.4, 0, 0.95], ['star', 560, 330, 2, 0.6, 0, 0.1, 1.3],
  ['arch', 380, 560, 6, -0.07, 0.6, 0.04, 1.05], ['quartz', 560, -120, 2, 0, 0, 0, 8], ['spiral', 590, 540, 3, 0, 1, 0.5, 1.4],
];

export class Specimens {
  constructor(field) {
    this.field = field; this.group = new THREE.Group();
    const lib = { star: star(), spiral: spiral(), spine: spine(), diatom: diatom(), arch: arch(), lattice: lattice(), quartz: quartz(5) };
    this.kinds = Object.values(lib).map((k) => k.name); this.found = new Set();
    this.list = PLACES.map(([type, x, z, bury, rx, ry, rz, s], i) => {
      const L = lib[type], [base, trans, spec, gloss] = SKIN[type], u = { uGlow: { value: 0 } };
      const mesh = new THREE.Mesh(L.g, worldMaterial({
        uniforms: u, side: THREE.FrontSide, fragPars: 'uniform float uGlow;',
        surface: `base = ${base}; trans=${trans.toFixed(2)}; spec=${spec.toFixed(2)}; gloss=${gloss.toFixed(1)};
          float pore = texture2D(uRipple, vL.xy*.09+vL.z*.05).b*.6 + texture2D(uRipple, vL.zy*.23).b*.4; base *= .80+.3*pore;
          emit = mix(uAccent,uSunCol,.5)*uGlow*(.25 + 1.1*pow(1.-max(dot(N,V),0.),2.));`,
      }));
      mesh.rotation.set(rx, ry, rz); mesh.scale.setScalar(s);
      const radius = L.g.boundingSphere?.radius ?? (L.g.computeBoundingSphere(), L.g.boundingSphere.radius);
      const o = { type, mesh, u, x, z, position: mesh.position, name: L.name, what: L.what, mm: (L.size * s) / 10, radius: radius * s, lift: (type === 'spine' ? 11 : type === 'quartz' ? 0.75 * s : type === 'star' || type === 'spiral' ? 3 * s : L.size * s * 0.34) - bury * 0.5, pitch: i % 7, oct: s > 1.1 ? 1 : 2 };
      const m = new THREE.Matrix4().compose(new V3(), mesh.quaternion, mesh.scale);
      o.colliders = L.col.map((c) => { const a = c.a.clone().applyMatrix4(m), b = c.b.clone().applyMatrix4(m), r = c.r * s; return { a, b, r, owner: o, reach: Math.max(Math.hypot(a.x, a.z), Math.hypot(b.x, b.z)) + r + 2 }; });
      mesh.position.set(x, field.height(x, z) + o.lift, z); mesh.userData.spec = o;
      castShadow(mesh); this.group.add(mesh); return o;
    });
    this.colliders = this.list.flatMap((o) => o.colliders);
  }
  chime(o, amp = 1) { o.u.uGlow.value = Math.max(o.u.uGlow.value, amp); }
  update(dt, active) {
    for (const o of this.list) {
      if (active) o.position.y = damp(o.position.y, this.field.height(o.x, o.z) * 0.92 + o.lift, 5, dt);
      o.u.uGlow.value *= Math.exp(-1.3 * dt);
    }
  }
}
