import * as THREE from 'three';
import { U, COMMON } from './shared.js';

export function makeSky() {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position = p; }`,
      fragmentShader: /* glsl */ `
        ${COMMON}
        varying vec3 vD;
        void main(){
          vec3 d = normalize(vD);
          vec3 c = skyBase(d);
          float th = acos(clamp(dot(d,uSunDir),-1.,1.)), out_ = max(th-uSunSize,0.);
          float world = 1.-uReveal;

          // voiles de poussière étirés
          vec2 cu = d.xz/(d.y+.22)*.42;
          float veil = texture2D(uRipple, cu*vec2(.12,.5)+uTime*.0006).b*texture2D(uRipple, cu*vec2(.05,.31)-uTime*.0004).b;
          c = mix(c, uSkyGlow, veil*.34*smoothstep(.02,.12,d.y)*(1.-smoothstep(.2,.62,d.y))*world);

          // le ciel garde la trace du son : cercles d'onde autour de l'astre
          float rings = .5+.5*cos(out_*115. - uTime*.9);
          c += uSkyGlow*pow(rings,10.)*exp(-out_*3.6)*(.07+.05*uRing)*world;
          float w = out_ - uRingT; 
          c += uSunCol*uRing*(exp(-w*w*900.) + .5*exp(-(w+.09)*(w+.09)*1500.))*.4*world;

          if(uStars > .01){
            vec2 su = vec2(atan(d.x,d.z)*56., asin(clamp(d.y,-1.,1.))*62.);
            vec2 id = floor(su); float h = hash2(id);
            vec2 f = fract(su)-.5 - (vec2(hash2(id+3.),hash2(id+9.))-.5)*.7;
            float tw = .7+.3*sin(uTime*(1.+h*3.)+h*90.);
            c += vec3(.9,.97,1.)*step(.8,h)*smoothstep(.09*(h*h),0.,length(f))*uStars*tw*smoothstep(.03,.3,d.y)*(h*2.-1.)*1.6*world;
          }
          // disque
          float aa = fwidth(th)*1.2;
          float disc = 1.-smoothstep(uSunSize-aa, uSunSize+aa, th);
          c = mix(c, uSunCol*1.55, disc*world);
          c += uSunCol*exp(-out_*16.)*.3*world;
          gl_FragColor = vec4(c,1.);
        }`,
    }),
  );
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}
