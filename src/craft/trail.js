/** Deux rainures de patins, dessinées chaque image dans une texture vue de dessus qui suit le char. */
import * as THREE from 'three';

const N = 520, EXT = 120, SIZE = 1024;

export class Trail {
  constructor(renderer, terrain) {
    this.r = renderer; this.t = terrain;
    this.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, minFilter: THREE.LinearFilter, generateMipmaps: false });
    this.pts = []; // { x, z, nx, nz, w, t }
    this.pos = new Float32Array(N * 4 * 3); this.uv = new Float32Array(N * 4 * 2);
    const idx = [];
    for (let i = 0; i < N - 1; i++) for (let s = 0; s < 2; s++) { const a = i * 4 + s * 2; idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Vector2() } }, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `uniform vec2 uC; varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4((position.xz-uC)/${(EXT / 2).toFixed(1)}, 0., 1.); }`,
      fragmentShader: `varying vec2 vUv; void main(){ float d = exp(-vUv.x*vUv.x*5.)*vUv.y; gl_FragColor = vec4(d,d,0.,1.); }`,
    });
    this.scene = new THREE.Scene(); const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; this.scene.add(m);
    this.cam = new THREE.Camera(); this.geo = g;
    terrain.uniforms.uTrail.value = this.rt.texture; this.time = 0;
  }
  clear() { this.pts.length = 0; }
  update(craft, dt) {
    this.time += dt;
    const last = this.pts[this.pts.length - 1], x = craft.pos.x, z = craft.pos.z;
    if (!last || Math.hypot(last.x - x, last.z - z) > 0.55) {
      this.pts.push({ x, z, nx: Math.cos(craft.yaw), nz: -Math.sin(craft.yaw), w: craft.grounded ? 1 - craft.metal : 0, t: this.time });
      if (this.pts.length > N - 1) this.pts.shift();
    }
    const n = this.pts.length;
    for (let i = 0; i < n; i++) {
      const p = i === n - 1 ? { ...this.pts[i], x, z } : this.pts[i];
      const a = p.w * Math.max(0, 1 - (this.time - p.t) / 16), W = 0.42;
      for (let s = 0; s < 2; s++) for (let e = 0; e < 2; e++) {
        const o = (s ? 1.75 : -1.75) + (e ? W : -W), k = i * 4 + s * 2 + e;
        this.pos[k * 3] = p.x + p.nx * o; this.pos[k * 3 + 2] = p.z + p.nz * o;
        this.uv[k * 2] = e ? 1 : -1; this.uv[k * 2 + 1] = a;
      }
    }
    this.geo.setDrawRange(0, Math.max(0, (n - 1) * 12));
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.uv.needsUpdate = true;
    const px = EXT / SIZE, cx = Math.round(x / px) * px, cz = Math.round(z / px) * px;
    this.mat.uniforms.uC.value.set(cx, cz); this.t.uniforms.uTrailC.value.set(cx, cz, EXT);
    const col = this.r.getClearColor(new THREE.Color()), al = this.r.getClearAlpha();
    this.r.setRenderTarget(this.rt); this.r.setClearColor(0, 1); this.r.clear(); this.r.render(this.scene, this.cam);
    this.r.setRenderTarget(null); this.r.setClearColor(col, al);
  }
}
