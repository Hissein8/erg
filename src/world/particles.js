import * as THREE from 'three';
import { U, COMMON } from './shared.js';
import { FIELD_GLSL, fieldUniforms, HALF } from './field.js';

const FRAG = /* glsl */ `
  varying float vA; varying vec3 vCol;
  void main(){ vec2 q = gl_PointCoord-.5; float a = vA*smoothstep(.5,.08,length(q)); if(a<.004) discard; gl_FragColor = vec4(vCol,a); }`;

/** Embruns de sable et étincelles : petit bassin simulé côté CPU. */
export class Spray {
  constructor(max = 900) {
    this.max = max; this.i = 0; this.p = Array.from({ length: max }, () => ({ life: 0 }));
    this.pos = new Float32Array(max * 3); this.dat = new Float32Array(max * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aDat', new THREE.BufferAttribute(this.dat, 3).setUsage(THREE.DynamicDrawUsage));
    this.scale = { value: 800 };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...U, uScale: this.scale }, transparent: true, depthWrite: false,
      vertexShader: `${COMMON} attribute vec3 aDat; uniform float uScale; varying float vA; varying vec3 vCol;
        void main(){ vec4 mv = viewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = min(aDat.x*uScale/-mv.z, 260.);
          vA = aDat.y*smoothstep(1.5,5.,-mv.z); vec3 s = mix(uSandShade,uSandLit,.8)*mix(vec3(1.),uSunCol,.3);
          vec3 v = normalize(position-cameraPosition); s += uSkyGlow*pow(max(dot(v,uSunDir),0.),4.)*.5;
          vCol = mix(applyFog(s,position), uSunCol*3., aDat.z); }`,
      fragmentShader: FRAG,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  emit(x, y, z, vx, vy, vz, size, life, alpha = 0.5, spark = 0) {
    const p = this.p[this.i]; this.i = (this.i + 1) % this.max;
    Object.assign(p, { x, y, z, vx, vy, vz, size, life, max: life, alpha, spark });
  }
  update(dt, field) {
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i], j = i * 3;
      if (p.life <= 0) { this.dat[j + 1] = 0; continue; }
      p.life -= dt; const k = 1 - p.life / p.max, drag = Math.exp(-(p.spark ? 0.6 : 1.7) * dt);
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag - (p.spark ? 12 : 3.4) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      this.pos[j] = p.x; this.pos[j + 1] = p.y; this.pos[j + 2] = p.z;
      this.dat[j] = p.size * (p.spark ? 1 : 1 + 3 * k); this.dat[j + 1] = p.alpha * (1 - k) * (1 - k) * Math.min(1, k * 12); this.dat[j + 2] = p.spark;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.aDat.needsUpdate = true;
  }
}

const rand = (n, k) => { const a = new Float32Array(n * k); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return a; };
function points(n, uniforms, vertex) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aR', new THREE.BufferAttribute(rand(n, 4), 4));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: FRAG, transparent: true, depthWrite: false }));
  m.frustumCulled = false; m.renderOrder = 4; return m;
}

/** Particules sans état, entièrement calculées dans le vertex shader. */
export class Dust {
  constructor(quality) {
    this.u = { ...U, ...fieldUniforms, uScale: { value: 800 }, uVib: { value: 0 }, uWind: { value: 1 }, uFocus: { value: new THREE.Vector3() }, uForks: { value: Array.from({ length: 7 }, () => new THREE.Vector4()) } };
    const n = quality.dust;
    const head = `${COMMON} ${FIELD_GLSL} attribute vec4 aR; uniform float uScale, uVib, uWind; uniform vec3 uFocus; uniform vec4 uForks[7]; varying float vA; varying vec3 vCol;
      vec3 sandAir(vec3 p){ vec3 v = normalize(p-cameraPosition); return mix(uSandShade,uSandLit,.85)*mix(vec3(1.),uSunCol,.3) + uSkyGlow*pow(max(dot(v,uSunDir),0.),5.)*.55; }
      void put(vec3 p, float size, float a){ vec4 mv = viewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(size*uScale/-mv.z, 1.2, 220.); vA = a*smoothstep(1.5,6.,-mv.z); vCol = applyFog(sandAir(p),p); }`;

    // grains en suspension : filent au vent, et dansent quand la plaque sonne
    this.air = points(n, this.u, `${head}
      void main(){
        vec2 box = vec2(110.);
        vec2 w = vec2(9.,5.)*uTime*uWind*(.6+aR.w);
        vec2 p = mod(aR.xy*box + w - uFocus.xz + box*.5, box) - box*.5 + uFocus.xz;
        float g = bakeAt(p).x;
        float hop = abs(sin(uTime*(3.5+aR.z*5.)+aR.w*40.))*uVib*(1.+7.*aR.z*aR.z);
        float y = g + .08 + aR.z*aR.z*3.2*(.6+.4*sin(uTime*.8+aR.w*20.)) + hop;
        float e = smoothstep(1.,.75, length((p-uFocus.xz)/(box*.5)));
        put(vec3(p.x,y,p.y), .05+.07*aR.w+uVib*.05, e*(.34+.5*uVib));
      }`);
    // rideau soulevé par le front
    this.front = points(quality.front, this.u, `${head}
      void main(){
        if(uMorph.w < .5){ gl_Position = vec4(2.); gl_PointSize = 0.; vA = 0.; vCol = vec3(0.); return; }
        float a = aR.x*6.28318, back = aR.y*aR.y*75.;
        vec2 p = uMorph.xy + vec2(cos(a),sin(a))*max(uMorph.z - back, 0.);
        float t = back/75.;
        float y = bakeAt(p).x + (1.-exp(-t*5.))*22.*aR.z*(1.-t*.55);
        float in_ = step(max(abs(p.x),abs(p.y)), HALF);
        put(vec3(p.x,y,p.y), 1.6+6.5*t*(.5+aR.w), in_*(1.-t)*.24*clamp(uFrontAmp/6.,0.,1.));
      }`);
    // fil de sable dansant au-dessus des diapasons endormis
    this.beacon = points(980, this.u, `${head}
      void main(){
        vec4 F = uForks[int(floor(aR.x*6.999))];
        float t = fract(aR.y + uTime*(.035+.02*aR.w));
        float a = aR.z*6.28 + t*9., rad = (1.-t)*3.2*aR.w + .5 + 2.5*t*t;
        vec2 p = F.xy + vec2(cos(a),sin(a))*rad;
        float g = bakeAt(F.xy).x;
        put(vec3(p.x, g + t*F.z*1.25, p.y), .28+.25*aR.w, F.w*.75*smoothstep(0.,.06,t)*(1.-smoothstep(.55,1.,t)));
        vCol = mix(vCol, uSunCol*1.5, .55);
      }`);
    // sable qui tombe des bords de la plaque, à la révélation
    this.fall = points(quality.front, this.u, `${head}
      void main(){
        float t = fract(aR.y+uTime*(.05+.05*aR.w)); float e = floor(aR.x*4.), k = fract(aR.x*4.)*2.-1.;
        float clump = pow(.5+.5*sin(k*23.+e*2.)*sin(k*9.1+e), 1.5);
        vec2 p = vec2(k*HALF, HALF + 1. + t*26.*aR.z); if(mod(e,2.)>.5) p = p.yx; if(e>1.5) p = -p;
        put(vec3(p.x, -900.*t*t, p.y), 1.6+5.*t, uReveal*.5*clump*(1.-t));
      }`);
    this.group = new THREE.Group(); this.group.add(this.air, this.front, this.beacon, this.fall);
    this.fall.visible = false;
  }
  setScale(s) { this.u.uScale.value = s; }
}
