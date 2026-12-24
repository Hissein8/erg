import * as THREE from 'three';
import { U, COMMON } from './shared.js';
import { FIELD_GLSL, fieldUniforms } from './field.js';
import { smooth } from '../core/math.js';

/** Texture tuilable de rides éoliennes : RG = pente, B = relief, A = grain. */
export function makeRippleTexture(size = 512) {
  const h = new Float32Array(size * size), T = Math.PI * 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const warp = 0.42 * Math.sin(T * (2 * v + 0.3 * Math.sin(T * u))) + 0.22 * Math.sin(T * (3 * u + 5 * v)) + 0.12 * Math.sin(T * (7 * v - 2 * u));
    const ph = T * (13 * u) + 2.6 * warp;
    const s = Math.sin(ph + 0.45 * Math.sin(ph));
    const fade = 0.62 + 0.38 * Math.sin(T * (u + 2 * v) + 1.7) * Math.sin(T * (2 * u - v));
    h[y * size + x] = (0.5 + 0.5 * s) * fade;
  }
  const d = new Uint8Array(size * size * 4), at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  let s = 7;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    d[i] = 128 + (at(x + 1, y) - at(x - 1, y)) * 340;
    d[i + 1] = 128 + (at(x, y + 1) - at(x, y - 1)) * 340;
    d[i + 2] = at(x, y) * 255;
    s = (s * 16807) % 2147483647; d[i + 3] = s & 255;
  }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Grille polaire centrée sous la caméra : dense à ses pieds, large à l'horizon. */
export class Terrain {
  constructor(quality) {
    const [A, R] = quality.grid;
    const pos = new Float32Array((A + 1) * (R + 1) * 3), idx = new Uint32Array(A * R * 12);
    let k = 0;
    for (let r = 0; r <= R; r++) for (let a = 0; a <= A; a++) {
      const an = ((a + (r & 1) * 0.5) / A) * Math.PI * 2;
      pos[k++] = Math.cos(an); pos[k++] = r / R; pos[k++] = Math.sin(an);
    }
    k = 0;
    // index rangé par secteurs angulaires, deux tours complets : une seule plage couvre toujours le champ de vision
    for (let t = 0; t < 2; t++) for (let a = 0; a < A; a++) for (let r = 0; r < R; r++) {
      const i = r * (A + 1) + a, j = i + A + 1;
      idx[k++] = i; idx[k++] = i + 1; idx[k++] = j; idx[k++] = i + 1; idx[k++] = j + 1; idx[k++] = j;
    }
    this.A = A; this.R = R;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));

    this.uniforms = {
      ...U, ...fieldUniforms,
      uCenter: { value: new THREE.Vector2() }, uHigh: { value: 0 },
      uTrail: { value: null }, uTrailC: { value: new THREE.Vector3(0, 0, 1) },
      uDetail: { value: quality.detail },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        ${COMMON}
        ${FIELD_GLSL}
        uniform vec2 uCenter; uniform float uHigh; varying vec3 vW;
        void main(){
          float t = position.y, r = mix(2900.*(exp(5.4*t)-1.)/(exp(5.4)-1.), 760.*t + 2140.*t*t*t*t*t, uHigh);
          vec2 xz = uCenter + position.xz*r;
          vW = vec3(xz.x, r > 1500. && uReveal < .5 ? bakeAt(xz).x : fieldHeight(uReveal > .5 ? xz : abs(mod(xz+HALF,2.*SIDE)-SIDE)*-1.+HALF), xz.y);
          gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.);
        }`,
      fragmentShader: /* glsl */ `
        ${COMMON}
        ${FIELD_GLSL}
        uniform vec3 uTrailC; uniform sampler2D uTrail; uniform float uDetail;
        uniform sampler2D uMirror; uniform mat4 uMirrorM; varying vec3 vW;
        void main(){
          vec2 p = vW.xz;
          if(uReveal > .5 && max(abs(p.x),abs(p.y)) > 700.) discard;
          vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam/dist;
          vec4 b = bakeAt(p);
          float near = 1.-smoothstep(25.,170.,dist);

          // rides : deux échelles, alignées sur le vent et couchées par la pente
          vec2 wind = p + b.yz*9.;
          vec4 r1 = texture2D(uRipple, wind/15.), r2 = texture2D(uRipple, mat2(.93,.37,-.37,.93)*wind/71.);
          vec2 g = b.yz + (r1.rg-.502)*.62*(1.-smoothstep(50.,260.,dist)) + (r2.rg-.502)*.34*(1.-smoothstep(300.,1200.,dist));

          // sillage du char
          float track = 0.;
          vec2 tuv = (p-uTrailC.xy)/uTrailC.z + .5;
          if(all(greaterThan(tuv,vec2(.01))) && all(lessThan(tuv,vec2(.99)))){
            float px = 1./1024.;
            vec2 t0 = texture2D(uTrail,tuv).rg;
            float tx = texture2D(uTrail,tuv+vec2(px,0.)).r - t0.r, ty = texture2D(uTrail,tuv+vec2(0.,px)).r - t0.r;
            float fade = 1.-smoothstep(60.,150.,dist);
            g += vec2(tx,ty)*2.6*fade; track = t0.r*fade;
          }

          // là où le sable s'est retiré, la plaque affleure
          float sand = smoothstep(.02,.34, b.x + (r2.b-.5)*.42*(1.-smoothstep(160.,420.,dist)*.92) + (r1.b-.5)*.1*near);
          vec3 N = normalize(vec3(-g.x,1.,-g.y));

          float sh = b.w*objShadow(vW+vec3(0.,.05,0.), .0007);
          float nl = dot(N,uSunDir);
          float lit = smoothstep(-.06, uSunDir.y*1.22+.1, nl)*sh;
          vec3 shade = mix(uSandShade, uSkyMid, .05+.09*N.y);
          vec3 col = mix(shade, uSandLit*mix(vec3(1.),uSunCol,.35), lit);
          col = mix(col, uAccent, .52*smoothstep(.02,.3,lit)*(1.-smoothstep(.3,.78,lit)));     // terminateur saturé
          col *= .93 + .14*r2.b;
          col *= 1. - .16*track;
          float graze = pow(1.-max(dot(N,V),0.),3.);
          float towards = pow(max(dot(-V,uSunDir),0.),4.);
          col += uSkyGlow*graze*(.1 + .5*towards)*mix(.35,1.,lit);
          col += uAccent*uCrest*smoothstep(8.,21.,b.x)*(.55+.45*sin(uTime*.7+b.x*.5));          // crêtes phosphorescentes, la nuit

          // paillettes de quartz
          if(uDetail > .5 && near > 0.){
            vec2 cell = floor(p*9.); float rnd = hash2(cell);
            vec3 gN = normalize(vec3(hash2(cell+7.)-.5, .55, hash2(cell+19.)-.5));
            float glint = pow(max(dot(reflect(-V,gN),uSunDir),0.),90.)*step(.9,rnd);
            vec2 f = fract(p*9.)-.5; glint *= smoothstep(.4,.05,length(f));
            col += uSunCol*glint*5.*sh*near*smoothstep(55.,18.,dist);
          }

          // laiton : brossé, gravé d'un quadrillage au pas de la plaque
          vec3 N0 = vec3(0.,1.,0.); vec2 brush = (texture2D(uRipple, p*vec2(.004,.31)).rg-.502);
          vec3 mN = normalize(vec3(brush.x*.05 + (r1.b-.5)*.006, 1., brush.y*.09));
          vec3 R = reflect(-V,mN); R.y = abs(R.y);
          float fres = pow(1.-max(dot(N0,V),0.),2.5);
          vec4 mc = uMirrorM*vec4(p.x, 0., p.y, 1.); vec2 muv = mc.xy/mc.w + vec2(brush.x*.012, brush.y*.05)*(1.-uReveal);
          float smear = .006 + .004*r2.b;
          vec3 env = texture2D(uMirror, muv).rgb*.4 + (texture2D(uMirror, muv+vec2(0.,smear)).rgb + texture2D(uMirror, muv-vec2(0.,smear)).rgb)*.3;
          env = min(env, vec3(2.4));
          float patina = .72 + .5*texture2D(uRipple, p*.0021).b*texture2D(uRipple, p.yx*.0007+.2).b*2.;
          vec3 tint = mix(uMetal, vec3(1.,.9,.74), .12+.5*fres);
          vec3 brass = uMetal*vec3(.06,.04,.035) + tint*mix(vec3(dot(env,vec3(.25,.6,.15))), env, .25+.5*fres)*patina*mix(1.12 + .75*smoothstep(80.,420.,cameraPosition.y)*(1.-uReveal), 1.3, fres);
          brass += uSunCol*uMetal*pow(max(dot(R,uSunDir),0.),18.)*.5*sh;
          brass *= mix(.74,1.,sh);
          // lignes d'égale amplitude : la plaque montre où elle vibre
          vec4 M = uMorph.w > .5 && distance(p,uMorph.xy) < uMorph.z ? uB : uA;
          if(M.w > .5 && M.w < 1.5 && sand < .99){
            float amp = abs(modeShape(p, M)), v = amp*8., fw = fwidth(v);
            float iso = 1.-smoothstep(.0, 1., abs(fract(v)-.5)/max(fw*1.1,.001) - .35);
            iso *= 1.-smoothstep(.25,.6,fw);
            float puls = .55 + .45*sin(amp*14. - uTime*2.2);
            brass += mix(uSunCol, uMetal, .5)*iso*(.05 + .30*smoothstep(60.,360.,cameraPosition.y) + .5*uRing*puls)*smoothstep(.25,.6,amp);
          }
          vec2 q = abs(fract(p/70.+.5)-.5)*70., aa = fwidth(p)*.75 + .09;
          float line = max(1.-smoothstep(0.,aa.x+.16,q.x), 1.-smoothstep(0.,aa.y+.16,q.y));
          vec2 q2 = abs(fract(p/14.+.5)-.5)*14.; float tick = max((1.-smoothstep(0.,aa.x+.05,q2.x))*step(q.y,2.4), (1.-smoothstep(0.,aa.y+.05,q2.y))*step(q.x,2.4));
          brass *= 1.-.6*max(line,tick)*(1.-smoothstep(250.,900.,dist)*(1.-uReveal));
          brass *= mix(.8,1.,smoothstep(.5,-.25,b.x - .1 + (r1.b-.5)*.3));
          col = mix(brass, col, sand);

          // le front : une ligne de lumière qui court
          if(uMorph.w > .5){
            float f = distance(p,uMorph.xy) - uMorph.z;
            float k = exp(-f*f/60.) + .28*exp(-abs(f+34.)/30.)*step(f,0.);
            col += mix(uSunCol,uAccent,.45)*k*.95*clamp(uFrontAmp/8.,0.,1.);
          }
          gl_FragColor = vec4(applyFog(col, vW), 1.);
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.name = 'terrain';
  }
  update(cam) {
    // en altitude, la grille glisse vers ce que l'on regarde et devient régulière
    const y = cam.position.y, e = cam.matrixWorld.elements, k = smooth(40, 260, y), far = Math.min(620, (y / Math.max(0.2, e[9])) * 1.0);
    const lab = smooth(700, 1100, y), d = far * k;
    this.uniforms.uCenter.value.set((cam.position.x - e[8] * d) * (1 - lab), (cam.position.z - e[10] * d) * (1 - lab));
    this.uniforms.uHigh.value = k;
    const g = this.mesh.geometry, col = this.R * 6, T = Math.PI * 2;
    if (k > 0 || e[9] > 0.5) g.setDrawRange(0, this.A * col);
    else {
      const half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect * (1 + e[9])) + 0.28, dir = Math.atan2(-e[10], -e[8]);
      const from = Math.floor((((dir - half + T * 2) % T) / T) * this.A), n = Math.min(this.A, Math.ceil(((half * 2) / T) * this.A) + 2);
      g.setDrawRange(from * col, n * col);
    }
  }
}
