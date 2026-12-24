import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldMaterial } from '../world/shared.js';
import { damp } from '../core/math.js';

const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const tube = (pts, r, seg = 20, rad = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rad);

/** Coque en croissant, sections elliptiques le long de z. */
function hullGeometry() {
  const L = 36, S = 14, pos = [], idx = [];
  for (let i = 0; i <= L; i++) {
    const t = i / L, k = t * 2 - 1, z = k * 4.3;
    const w = 0.62 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(k), 2.4)), 0.75) + 0.035;
    const y = 0.62 + 1.25 * Math.pow(Math.abs(k), 3.2) + (k < 0 ? 0.9 * Math.pow(-k, 6) : 0);
    for (let j = 0; j <= S; j++) {
      const a = (j / S) * Math.PI * 2, cy = Math.sin(a);
      pos.push(Math.cos(a) * w, y + (cy > 0 ? cy * 0.13 : cy * 0.52) * (w / 0.62 + 0.08), z);
    }
  }
  for (let i = 0; i < L; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

function sailGeometry() {
  const A = 14, B = 22, pos = [], uv = [], idx = [];
  for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
    const v = j / B, u = i / A;
    // guindant courbé vers l'avant, chute en lame de faux
    const luff = -0.15 - 1.5 * Math.sin(Math.PI * Math.min(1, v * 1.02)) * (1 - v * 0.35), chord = 4.9 * Math.pow(1 - v, 0.72) * (1 - 0.16 * Math.sin(Math.PI * v)) + 0.04;
    pos.push(0, 1.75 + v * 8.6 - u * (1 - v) * 0.25, luff + u * chord); uv.push(u, v);
  }
  for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 0 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

export class CraftModel {
  constructor() {
    this.group = new THREE.Group(); this.body = new THREE.Group(); this.group.add(this.body);
    const lacquer = worldMaterial({ surface: `base = mix(vec3(.045,.06,.13), vec3(.93,.86,.74), smoothstep(.79,.82,vL.y - .28*pow(abs(vL.z)/4.3,3.2)*4.4)); spec=.7; gloss=60.;` });
    const brass = worldMaterial({ surface: `base = vec3(1.,.60,.27); metal=.45; spec=.9; gloss=40.; emit = vec3(.07,.03,.0);` });
    const wood = worldMaterial({ surface: `base = vec3(.10,.085,.12); spec=.35;` });
    const cloak = worldMaterial({ surface: `base = mix(vec3(.93,.88,.78), vec3(.05,.07,.15), step(1.52,vL.y)*step(vL.z,-.02)); trans=.3; spec=.02;` });

    this.body.add(new THREE.Mesh(hullGeometry(), lacquer));
    const skis = [-1, 1].map((s) => tube([[s * 1.75, 0.95, -3.4], [s * 1.75, 0.2, -2.5], [s * 1.75, 0.09, -1], [s * 1.75, 0.09, 1.6], [s * 1.75, 0.3, 2.7]], 0.11, 26));
    const beams = [-0.9, 1.3].flatMap((z) => [tube([[-1.75, 0.16, z], [-1.2, 0.95, z], [0, 1.0, z], [1.2, 0.95, z], [1.75, 0.16, z]], 0.07, 20)]);
    this.body.add(new THREE.Mesh(mergeGeometries([...skis, ...beams]), brass));

    // gréement, pivotant au pied de mât
    this.rig = new THREE.Group(); this.rig.position.z = -0.35; this.body.add(this.rig);
    const spar = tube([[0, 0.8, 0.1], [0, 3, -0.75], [0, 6, -1.35], [0, 8.6, -1.0], [0, 10.5, -0.1]], 0.075, 28);
    const boom = tube([[0, 1.72, -0.2], [0, 1.62, 2], [0, 1.52, 4.7]], 0.055, 8);
    this.rig.add(new THREE.Mesh(mergeGeometries([spar, boom]), wood));
    this.sailU = { uBelly: { value: 0.6 }, uFlap: { value: 0 }, uNote: { value: new THREE.Vector4(1, 4, 1, 0) } };
    this.sail = new THREE.Mesh(sailGeometry(), worldMaterial({
      side: THREE.DoubleSide, uniforms: this.sailU,
      vertexPars: `uniform float uBelly, uFlap;
        float bell(vec2 u){ float e = sin(3.1416*pow(u.x,.75))*pow(sin(3.1416*clamp(u.y*.93+.04,0.,1.)),.6);
          return e*uBelly*1.35 + uFlap*u.x*sin(u.x*9. - uTime*19. + u.y*5.)*.16 + e*.05*sin(uTime*4.+u.y*7.); }`,
      vertexDeform: `p.x += bell(uv); float dx = bell(uv+vec2(.02,0.))-bell(uv), dy = bell(uv+vec2(0.,.02))-bell(uv); n = normalize(vec3(1., -dy/.17, -dx/.09));`,
      fragPars: `uniform vec4 uNote;`,
      surface: `
        base = vec3(.86,.105,.045); trans = 1.15; spec=.03;
        vec2 cu = vec2(vUv2.x, vUv2.y*1.5);
        float seam = smoothstep(.018,.0,abs(fract(vUv2.y*7.)-.5)*.2);
        base *= 1.-.22*seam;
        float s = cos(uNote.x*3.1416*cu.x)*cos(uNote.y*3.1416*cu.y)+uNote.z*cos(uNote.y*3.1416*cu.x)*cos(uNote.x*3.1416*cu.y);
        float ln = 1.-smoothstep(.03,.075,abs(s));
        base = mix(base, vec3(.98,.9,.76), ln*uNote.w);`,
    }));
    this.rig.add(this.sail);

    // pilote
    this.pilot = new THREE.Group(); this.pilot.position.set(0, 0.62, 2.0); this.body.add(this.pilot);
    const robe = lathe([[0.02, 0], [0.52, 0.02], [0.46, 0.5], [0.3, 1.05], [0.2, 1.32], [0.27, 1.45], [0.29, 1.66], [0.2, 1.9], [0.03, 2.05]]);
    this.pilot.add(new THREE.Mesh(robe, cloak));
    this.sheet = 0; this.lean = 0;
  }
  get mast() { return this.rig; }

  update(craft, dt) {
    this.group.position.copy(craft.pos); this.group.quaternion.copy(craft.quat);
    const side = Math.abs(craft.yawRate) > 0.15 ? Math.sign(craft.yawRate) : Math.sign(this.sheet || 1);
    this.sheet = damp(this.sheet, side * (0.62 + 0.16 * Math.abs(craft.yawRate)), 2.4, dt);
    this.rig.rotation.y = this.sheet;
    const drive = craft.input.throttle;
    this.sailU.uBelly.value = damp(this.sailU.uBelly.value, Math.sign(this.sheet) * (0.3 + 0.75 * drive), 3.4, dt);
    this.sailU.uFlap.value = damp(this.sailU.uFlap.value, 1 - drive * 0.85, 3, dt);
    this.lean = damp(this.lean, craft.yawRate * 0.28, 5, dt);
    this.pilot.rotation.z = this.lean; this.pilot.rotation.x = damp(this.pilot.rotation.x, craft.grounded ? 0.08 : -0.25, 6, dt);
  }
}

/** Sept flammes de mât, en Verlet : chacune apparaît quand son diapason s'éveille. */
export class Pennants {
  constructor(colors) {
    this.N = 12; this.K = colors.length; this.len = 0.52;
    this.nodes = colors.map(() => Array.from({ length: this.N }, () => ({ p: new THREE.Vector3(), o: new THREE.Vector3() })));
    this.grow = colors.map(() => 0); this.on = colors.map(() => false);
    const V = this.K * this.N * 2, idx = [], col = new Float32Array(V * 3), uv = new Float32Array(V * 2);
    this.pos = new Float32Array(V * 3); this.nor = new Float32Array(V * 3);
    colors.forEach((hex, k) => {
      const c = new THREE.Color(hex);
      for (let i = 0; i < this.N; i++) for (let s = 0; s < 2; s++) { const v = (k * this.N + i) * 2 + s; col.set([c.r, c.g, c.b], v * 3); uv.set([i / (this.N - 1), s], v * 2); }
      for (let i = 0; i < this.N - 1; i++) { const a = (k * this.N + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, worldMaterial({
      side: THREE.DoubleSide, vertexPars: 'attribute vec3 aCol; varying vec3 vC;', vertexDeform: 'vC = aCol;',
      fragPars: 'varying vec3 vC;', surface: 'base = vC; trans=.9; spec=.02; emit = vC*.12;',
    }));
    this.mesh.frustumCulled = false; this.t = 0; this.ready = false;
  }
  update(model, craft, dt) {
    this.t += dt; dt = Math.min(dt, 0.033);
    const rig = model.rig; rig.updateWorldMatrix(true, false);
    const a = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let k = 0; k < this.K; k++) {
      this.grow[k] = damp(this.grow[k], this.on[k] ? 1 : 0, 1.2, dt);
      const v = 0.99 - k * 0.085, y = 0.8 + v * 9.7;
      a.set(0, y, -0.15 - 1.25 * Math.sin(Math.PI * v) * (1 - v * 0.3)).applyMatrix4(rig.matrixWorld);
      const N = this.nodes[k], L = this.len * this.grow[k] * (1 + 0.1 * k);
      if (!this.ready) N.forEach((q, i) => { q.p.copy(a); q.p.z += i * 0.1; q.o.copy(q.p); });
      for (let i = 1; i < this.N; i++) {
        const q = N[i], vx = (q.p.x - q.o.x) * 0.93, vy = (q.p.y - q.o.y) * 0.93, vz = (q.p.z - q.o.z) * 0.93;
        q.o.copy(q.p);
        const w = Math.sin(this.t * 6.1 - i * 0.5 + k * 1.9);
        q.p.x += vx + (3.2 + w * 7) * dt * dt * 3; q.p.y += vy + (-2.2 + Math.cos(this.t * 4.7 - i * 0.42 + k) * 4) * dt * dt * 2; q.p.z += vz + (3 + w * 4) * dt * dt * 3;
      }
      N[0].p.copy(a);
      for (let it = 0; it < 4; it++) for (let i = 1; i < this.N; i++) {
        const p = N[i - 1].p, q = N[i].p; d.subVectors(q, p); const l = d.length() || 1e-4, e = (l - L) / l;
        if (i === 1) q.addScaledVector(d, -e); else { p.addScaledVector(d, e * 0.5); q.addScaledVector(d, -e * 0.5); }
      }
      for (let i = 1; i < this.N - 1; i++) { d.addVectors(N[i - 1].p, N[i + 1].p).multiplyScalar(0.5); N[i].p.lerp(d, 0.22); } // raideur de l'étoffe
      for (let i = 0; i < this.N; i++) {
        const p = N[i].p, q = N[Math.min(i + 1, this.N - 1)].p, o = N[Math.max(i - 1, 0)].p;
        d.subVectors(q, o).normalize(); side.set(0, 1, 0).addScaledVector(d, -d.y).normalize(); nn.crossVectors(d, side);
        const w = 0.17 * this.grow[k] * (1 - (i / (this.N - 1)) * 0.85), j = (k * this.N + i) * 6;
        this.pos.set([p.x + side.x * w, p.y + side.y * w, p.z + side.z * w, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w], j);
        this.nor.set([nn.x, nn.y, nn.z, nn.x, nn.y, nn.z], j);
      }
    }
    this.ready = true;
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}
