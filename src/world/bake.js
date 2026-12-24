/** Cuit le champ de sable en deux passes : hauteur, puis pente + ombre portée des dunes. */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FIELD_GLSL, fieldUniforms, SIDE } from './field.js';
import { U } from './shared.js';

const vert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }`;

export class Baker {
  constructor(renderer, size) {
    this.renderer = renderer;
    const floatLinear = !!renderer.extensions.get('OES_texture_float_linear') && !!renderer.extensions.get('EXT_color_buffer_float');
    const base = { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, depthBuffer: false };
    this.hRT = new THREE.WebGLRenderTarget(size, size, {
      ...base, type: floatLinear ? THREE.FloatType : THREE.HalfFloatType, format: floatLinear ? THREE.RedFormat : THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.outRT = new THREE.WebGLRenderTarget(size, size, {
      ...base, type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      generateMipmaps: true, anisotropy: 4,
    });
    U.uBake.value = this.outRT.texture;

    this.hPass = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: fieldUniforms, vertexShader: vert, depthTest: false,
      fragmentShader: `${FIELD_GLSL} varying vec2 vUv; void main(){ gl_FragColor = vec4(fieldHeight((vUv-.5)*SIDE),0.,0.,1.); }`,
    }));
    this.sPass = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tH: { value: this.hRT.texture }, uSunDir: U.uSunDir, uPx: { value: 1 / size } },
      vertexShader: vert, depthTest: false,
      fragmentShader: /* glsl */ `
        uniform sampler2D tH; uniform vec3 uSunDir; uniform float uPx; varying vec2 vUv;
        float H(vec2 uv){ return textureLod(tH, uv, 0.).r; }
        void main(){
          float h = H(vUv), m = 2.*uPx*${SIDE.toFixed(1)};
          vec2 g = vec2(H(vUv+vec2(uPx,0.))-H(vUv-vec2(uPx,0.)), H(vUv+vec2(0.,uPx))-H(vUv-vec2(0.,uPx)))/m;
          vec2 dir = normalize(uSunDir.xz); float tanE = uSunDir.y/max(length(uSunDir.xz),1e-3);
          float occ = 0., d = 2.2;
          for(int i=0;i<26;i++){
            float hh = H(vUv + dir*d/${SIDE.toFixed(1)});
            occ = max(occ, (hh - h - tanE*d)/(d*.055 + .5));
            d *= 1.19; if(tanE*d > 42.) break;
          }
          gl_FragColor = vec4(h, g, 1.-smoothstep(0.,1.,occ));
        }`,
    }));
  }

  render() {
    const r = this.renderer;
    r.setRenderTarget(this.hRT); this.hPass.render(r);
    r.setRenderTarget(this.outRT); this.sPass.render(r);
    r.setRenderTarget(null);
  }
}
