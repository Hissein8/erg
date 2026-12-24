/** Grains de quartz libres : roulent dans les pentes, se font bousculer, sautent quand l'onde passe. */
import * as THREE from 'three';
import { worldMaterial } from './shared.js';
import { castShadow, CASTER_NEAR } from './shadows.js';
import { rng } from '../core/math.js';
import { HALF } from './field.js';

export class Grains {
  constructor(field, count = 64) {
    this.field = field; const R = rng(42);
    const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + 0.09 * Math.sin(v.x * 4 + 1) * Math.sin(v.y * 5) + 0.07 * Math.sin(v.z * 6 + 2)); p.setXYZ(i, v.x, v.y, v.z); }
    this.mesh = new THREE.InstancedMesh(g, worldMaterial({
      vertexPars: 'varying float vK;', vertexDeform: '\n#ifdef USE_INSTANCING\n vK = hash1(float(gl_InstanceID)*1.7);\n#else\n vK=0.;\n#endif\n',
      fragPars: 'varying float vK;',
      surface: `base = mix(vec3(.97,.62,.50), vec3(.72,.90,.90), step(.45,vK)); base = mix(base, vec3(.98,.86,.5), step(.78,vK)); trans = 1.5; spec = 1.2; gloss = 80.; base *= .85+.25*texture2D(uRipple, vL.xy*.3).b;`,
    }), count);
    this.mesh.frustumCulled = false; castShadow(this.mesh); castShadow(this.mesh, CASTER_NEAR);
    this.list = Array.from({ length: count }, (_, i) => {
      const near = i < 14, a = R() * 6.283, d = near ? 24 + R() * 110 : 0;
      const x = near ? Math.cos(a) * d : (R() * 2 - 1) * 600, z = near ? 160 + Math.sin(a) * d : (R() * 2 - 1) * 600, r = 0.6 + R() * R() * 1.5;
      return { p: new THREE.Vector3(x, field.height(x, z) + r, z), v: new THREE.Vector3(), q: new THREE.Quaternion().random(), r, h: null };
    });
    this.m = new THREE.Matrix4(); this.s = new THREE.Vector3(); this.g = { x: 0, y: 0 }; this.ax = new THREE.Vector3(); this.dq = new THREE.Quaternion();
    this.onKnock = null; this.write();
  }
  write() { this.list.forEach((b, i) => this.mesh.setMatrixAt(i, this.m.compose(b.p, b.q, this.s.setScalar(b.r)))); this.mesh.instanceMatrix.needsUpdate = true; }
  update(dt, craft) {
    dt = Math.min(dt, 0.033);
    for (const b of this.list) {
      const h = this.field.height(b.p.x, b.p.z), lift = b.h === null ? 0 : Math.min(16, Math.max(-20, (h - b.h) / Math.max(dt, 0.004)));
      this.field.slope(b.p.x, b.p.z, this.g, 0.9);
      const L = Math.hypot(this.g.x, 1, this.g.y), nx = -this.g.x / L, ny = 1 / L, nz = -this.g.y / L;
      b.v.y -= 19 * dt;
      if (b.p.y <= h + b.r + 0.03) {
        b.p.y = h + b.r; const vn = b.v.x * nx + b.v.y * ny + b.v.z * nz - lift * ny;
        if (vn < 0) { const j = -vn * (vn < -3 ? 1.35 : 1); b.v.x += nx * j; b.v.y += ny * j; b.v.z += nz * j; }
        const sp = Math.hypot(b.v.x, b.v.z), stick = sp < 0.7 && Math.hypot(this.g.x, this.g.y) < 0.16 ? 6 : 0.55, k = Math.exp(-stick * dt); b.v.x *= k; b.v.z *= k;
      }
      // choc avec le char
      const dx = b.p.x - craft.pos.x, dy = b.p.y - craft.pos.y - 0.7, dz = b.p.z - craft.pos.z, d = Math.hypot(dx, dy, dz), min = b.r + 1.55;
      if (d < min && d > 1e-3) {
        const ux = dx / d, uy = Math.max(0.12, dy / d), uz = dz / d, rel = (craft.vel.x - b.v.x) * ux + (craft.vel.z - b.v.z) * uz;
        b.p.x += ux * (min - d); b.p.z += uz * (min - d); b.p.y += Math.max(0, uy * (min - d));
        if (rel > 0) { const mass = 1 / (1 + b.r * b.r * 0.35), j = rel * 1.75 * mass; b.v.x += ux * j; b.v.y += uy * j + rel * 0.12; b.v.z += uz * j; craft.vel.x -= ux * rel * 0.12 * b.r; craft.vel.z -= uz * rel * 0.12 * b.r; if (rel > 2) this.onKnock?.(b, rel); }
      }
      b.p.addScaledVector(b.v, dt); b.h = this.field.height(b.p.x, b.p.z); if (b.p.y < b.h + b.r) b.p.y = b.h + b.r;
      const lim = HALF - 30; if (Math.abs(b.p.x) > lim) { b.p.x = Math.sign(b.p.x) * lim; b.v.x *= -0.5; } if (Math.abs(b.p.z) > lim) { b.p.z = Math.sign(b.p.z) * lim; b.v.z *= -0.5; }
      const sp = Math.hypot(b.v.x, b.v.z); if (sp > 0.05) b.q.premultiply(this.dq.setFromAxisAngle(this.ax.set(b.v.z / sp, 0, -b.v.x / sp), (sp / b.r) * dt));
    }
    this.write();
  }
}
