/** Rendu final : bloom en pyramide, étalonnage, grain. Trois matériaux, pas de composer. */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U } from '../world/shared.js';

const V = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }`;
const mat = (uniforms, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: V, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

/** Chronomètre GPU (EXT_disjoint_timer_query_webgl2), muet là où il n'existe pas. */
class GpuTimer {
  constructor(gl) { this.gl = gl; this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = null; this.open = false; }
  begin() { if (!this.x || this.q) return; this.q = this.gl.createQuery(); this.gl.beginQuery(this.x.TIME_ELAPSED_EXT, this.q); this.open = true; }
  end() { if (this.open) { this.gl.endQuery(this.x.TIME_ELAPSED_EXT); this.open = false; } }
  /** Dernière mesure en ms, ou 0 si rien de prêt. */
  read() {
    const { gl, q } = this; if (!q || this.open || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return 0;
    const bad = gl.getParameter(this.x.GPU_DISJOINT_EXT), v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); this.q = null; return bad ? 0 : v;
  }
}

export class Post {
  constructor(renderer, quality) {
    this.r = renderer; this.timer = new GpuTimer(renderer.getContext());
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 }); this.msaa = 0;
    this.ldr = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.levels = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.down = new FullScreenQuad(mat({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `
      uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(t,vUv).rgb*4.;
        c += texture2D(t,vUv+px).rgb + texture2D(t,vUv-px).rgb + texture2D(t,vUv+vec2(px.x,-px.y)).rgb + texture2D(t,vUv+vec2(-px.x,px.y)).rgb;
        c /= 8.;
        if(first>.5){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(.86,1.5,l); c = min(c, vec3(5.)); }
        gl_FragColor = vec4(c,1.);
      }`));
    this.up = new FullScreenQuad(mat({ t: { value: null }, px: { value: new THREE.Vector2() } }, `
      uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      void main(){
        vec3 c = vec3(0.);
        c += texture2D(t,vUv+vec2(px.x*2.,0.)).rgb + texture2D(t,vUv-vec2(px.x*2.,0.)).rgb + texture2D(t,vUv+vec2(0.,px.y*2.)).rgb + texture2D(t,vUv-vec2(0.,px.y*2.)).rgb;
        c += 2.*(texture2D(t,vUv+px).rgb + texture2D(t,vUv-px).rgb + texture2D(t,vUv+vec2(px.x,-px.y)).rgb + texture2D(t,vUv+vec2(-px.x,px.y)).rgb);
        gl_FragColor = vec4(c/12.,1.);
      }`, { blending: THREE.AdditiveBlending, transparent: true }));
    this.final = new FullScreenQuad(mat({
      t: { value: this.rt.texture }, b: { value: this.levels[0].texture }, uTime: U.uTime, uReveal: U.uReveal,
      uVeil: { value: 0 }, uVeilCol: U.uSkyHor, uShock: { value: 0 }, uAspect: { value: 1 },
    }, `
      uniform sampler2D t, b; uniform float uTime, uVeil, uShock, uAspect, uReveal; uniform vec3 uVeilCol; varying vec2 vUv;
      vec3 curve(vec3 c){ vec3 h = max(c-.72,0.); return min(c,vec3(.72)) + .28*(1.-exp(-h/.28)); }
      void main(){
        vec2 q = vUv-.5; float r2 = dot(q*vec2(uAspect,1.),q*vec2(uAspect,1.));
        vec2 o = q*r2*(.004 + uShock*.014);
        vec3 c = vec3(texture2D(t,vUv+o).r, texture2D(t,vUv).g, texture2D(t,vUv-o).b);
        c += texture2D(b,vUv).rgb*.26;
        c = mix(c, uVeilCol, uVeil);
        c *= 1. - r2*mix(.3,.62,uReveal)*(1.-uVeil);
        c = curve(max(c,0.));
        c = mix(vec3(dot(c,vec3(.2126,.7152,.0722))), c, 1.06);
        c = mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c));
        gl_FragColor = vec4(c, dot(c, vec3(.299,.587,.114)));
      }`));
    this.fxaa = new FullScreenQuad(mat({ t: { value: this.ldr.texture }, px: { value: new THREE.Vector2() }, uTime: U.uTime, on: { value: 1 } }, `
      uniform sampler2D t; uniform vec2 px; uniform float uTime, on; varying vec2 vUv;
      void main(){
        vec4 m = texture2D(t,vUv); vec3 c = m.rgb;
        if(on > .5){
          float nw = texture2D(t,vUv+vec2(-1.,-1.)*px).a, ne = texture2D(t,vUv+vec2(1.,-1.)*px).a, sw = texture2D(t,vUv+vec2(-1.,1.)*px).a, se = texture2D(t,vUv+px).a;
          float lo = min(m.a,min(min(nw,ne),min(sw,se))), hi = max(m.a,max(max(nw,ne),max(sw,se)));
          if(hi-lo > max(.03, hi*.09)){
            vec2 d = vec2(-((nw+ne)-(sw+se)), (nw+sw)-(ne+se));
            float k = max((nw+ne+sw+se)*.03125, .0078);
            d = clamp(d/(min(abs(d.x),abs(d.y))+k), -8., 8.)*px;
            vec3 A = .5*(texture2D(t,vUv+d*(1./3.-.5)).rgb + texture2D(t,vUv+d*(2./3.-.5)).rgb);
            vec3 B = A*.5 + .25*(texture2D(t,vUv-d*.5).rgb + texture2D(t,vUv+d*.5).rgb);
            float l = dot(B,vec3(.299,.587,.114)); c = (l<lo || l>hi) ? A : B;
          }
        }
        float n = fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453);
        gl_FragColor = vec4(c + (n-.5)*.028, 1.);
      }`));
  }
  setSize(w, h) {
    this.rt.setSize(w, h); this.ldr.setSize(w, h); this.fxaa.material.uniforms.px.value.set(1 / w, 1 / h);
    let a = w, b = h;
    this.levels.forEach((l) => { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); l.setSize(a, b); });
    this.final.material.uniforms.uAspect.value = w / h;
  }
  /** Le MSAA n'est activé que si le GPU a de la marge ; sinon le FXAA suffit. */
  setMsaa(n) { if (n === this.msaa) return; this.msaa = n; this.rt.samples = n; this.rt.dispose(); this.fxaa.material.uniforms.on.value = n ? 0 : 1; }
  get u() { return this.final.material.uniforms; }
  render(scene, camera) {
    const r = this.r, L = this.levels;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    const pass = (q, src, dst) => { q.material.uniforms.t.value = src.texture; q.material.uniforms.px.value.set(1 / src.width, 1 / src.height); r.setRenderTarget(dst); q.render(r); };
    const auto = r.autoClear; r.autoClear = false;
    L.forEach((l, i) => { this.down.material.uniforms.first.value = i === 0 ? 1 : 0; pass(this.down, i ? L[i - 1] : this.rt, l); });
    for (let i = L.length - 1; i > 0; i--) pass(this.up, L[i], L[i - 1]);
    r.setRenderTarget(this.ldr); this.final.render(r); r.setRenderTarget(null); this.fxaa.render(r); r.autoClear = auto;
  }
}
