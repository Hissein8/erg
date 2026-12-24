/** Uniforms et GLSL communs : tout le monde partage la même lumière, la même brume et les mêmes ombres. */
import * as THREE from 'three';

const c = () => ({ value: new THREE.Color() });
export const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSkyTop: c(), uSkyMid: c(), uSkyHor: c(), uSkyGlow: c(), uSunCol: c(),
  uSandLit: c(), uSandShade: c(), uAccent: c(), uMetal: c(),
  uSunSize: { value: 0.1 }, uFog: { value: 0.001 }, uStars: { value: 0 }, uCrest: { value: 0 },
  uReveal: { value: 0 }, uRing: { value: 0 }, uRingT: { value: 0 },
  uBake: { value: null }, uRipple: { value: null },
  uMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() },
  uShN: { value: null }, uShNM: { value: new THREE.Matrix4() },
  uShF: { value: null }, uShFM: { value: new THREE.Matrix4() },
};

export const COMMON = /* glsl */ `
uniform float uTime, uSunSize, uFog, uStars, uCrest, uReveal, uRing, uRingT;
uniform vec3 uSunDir, uSkyTop, uSkyMid, uSkyHor, uSkyGlow, uSunCol, uSandLit, uSandShade, uAccent, uMetal;
uniform sampler2D uBake, uRipple;
uniform highp sampler2DShadow uShN, uShF;
uniform mat4 uShNM, uShFM;

#define HALF_PLATE 700.
float hash1(float n){ return fract(sin(n)*43758.5453); }
float hash2(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }

vec3 skyBase(vec3 d){
  float y = d.y, s = max(dot(d,uSunDir),0.);
  vec3 c = mix(uSkyHor, uSkyMid, smoothstep(-.01,.26,y));
  c = mix(c, uSkyTop, smoothstep(.14,.8,y));
  float low = 1.-smoothstep(0.,.5,y);
  c = mix(c, uSkyGlow, clamp(pow(s,5.)*.7*low + pow(s,40.)*.45, 0., 1.));
  vec3 room = mix(uSkyHor, uSkyTop, smoothstep(-.6,.5,y)) + uSkyGlow*pow(s,3.)*.35;
  return mix(c, room, uReveal);
}

vec3 applyFog(vec3 col, vec3 wp){
  vec3 v = wp - cameraPosition; float dist = length(v); v /= max(dist,.001);
  float low = exp(-max(cameraPosition.y,0.)*.007);
  vec2 off = max(abs(wp.xz)-HALF_PLATE, 0.);
  float f = 1.-exp(-pow(dist*uFog*mix(.2,1.35,low),1.35));
  return mix(col, skyBase(vec3(v.x,max(v.y,.012),v.z)), max(f, smoothstep(0.,300.,max(off.x,off.y))*smoothstep(60.,420.,dist))*(1.-uReveal));
}

float shTap(sampler2DShadow t, vec3 c, float px){
  vec4 o = vec4(-.9,.35,.9,-.35)*px;
  return (texture(t, c+vec3(o.xy,0.)) + texture(t, c+vec3(o.zw,0.)) + texture(t, c+vec3(-o.y,o.x,0.)) + texture(t, c+vec3(o.y,o.z,0.)))*.25;
}
float objShadow(vec3 wp, float bias){
  float s = 1.;
  vec3 f = (uShFM*vec4(wp,1.)).xyz;
  vec2 e = abs(f.xy-.5); float m = max(e.x,e.y);
  if(m < .495 && f.z < 1.) s = mix(1., shTap(uShF, vec3(f.xy,f.z-bias), 1./float(textureSize(uShF,0).x)), 1.-smoothstep(.42,.495,m));
  vec3 n = (uShNM*vec4(wp,1.)).xyz; e = abs(n.xy-.5);
  if(max(e.x,e.y) < .49) s = min(s, shTap(uShN, vec3(n.xy,n.z-bias*.6), 1./float(textureSize(uShN,0).x)));
  return s;
}
/** Reflet métallique : le ciel perd sa teinte et prend celle du métal. */
vec3 metalEnv(vec3 env, vec3 tint){ float l = dot(env, vec3(.25,.6,.15)); return tint*mix(vec3(l), env, .22); }
/** Hauteur, pente et ombre cuites ; la figure se prolonge en miroir au-delà du bord. */
vec4 bakeAt(vec2 xz){
  vec2 uv = xz/${(1400).toFixed(1)} + .5;
  vec4 b = texture2D(uBake, uv);
  b.yz *= 1. - 2.*mod(floor(uv),2.);
  return b;
}
`;

/** Matière d'objet : même éclairage peint que le sable, avec spéculaire et translucidité. */
export function worldMaterial({ uniforms = {}, vertexPars = '', vertexDeform = '', fragPars = '', surface = '', side = THREE.FrontSide, defines = {}, transparent = false }) {
  return new THREE.ShaderMaterial({
    side, defines, transparent,
    uniforms: { ...U, ...uniforms },
    vertexShader: /* glsl */ `
      ${COMMON}
      varying vec3 vW, vN, vL; varying vec2 vUv2;
      ${vertexPars}
      void main(){
        vec3 p = position, n = normal; vUv2 = uv;
        ${vertexDeform}
        vL = p;
        vec4 w = vec4(p,1.);
        #ifdef USE_INSTANCING
          w = instanceMatrix*w; n = mat3(instanceMatrix)*n;
        #endif
        w = modelMatrix*w; vW = w.xyz; vN = normalize(mat3(modelMatrix)*n);
        gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON}
      varying vec3 vW, vN, vL; varying vec2 vUv2;
      ${fragPars}
      void main(){
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
        if(!gl_FrontFacing) N = -N;
        vec3 base = vec3(.7); float gloss = 30., spec = .2, trans = 0., metal = 0.; vec3 emit = vec3(0.);
        ${surface}
        float sh = objShadow(vW + N*.12, .0009)*mix(1., bakeAt(vW.xz).w, smoothstep(6.,0.,vW.y - bakeAt(vW.xz).x));
        float nl = dot(N,uSunDir), diff = smoothstep(-.12,.85,nl)*sh;
        float back = pow(max(dot(-V,uSunDir),0.),3.)*trans*mix(.35,1.,sh);
        float sky = .5+.5*N.y;
        vec3 ambient = mix(uSandShade*.95 + uSandLit*.12, mix(uSkyMid,uSkyTop,.35), sky*.62);
        vec3 light = mix(ambient, uSunCol*1.12, diff);
        vec3 col = base*light + base*uSunCol*(trans*.55*smoothstep(-1.,.4,-nl)*mix(.3,1.,sh) + back);
        vec3 R = reflect(-V,N);
        float fr = pow(1.-max(dot(N,V),0.),4.);
        col = mix(col, metalEnv(skyBase(vec3(R.x,abs(R.y)*.9+.05,R.z)), base)*1.6, metal*.75);
        col += uSunCol*pow(max(dot(R,uSunDir),0.),gloss)*spec*sh*(1.+metal*2.);
        col += skyBase(vec3(R.x,abs(R.y),R.z))*fr*.28;
        float ground = vW.y - bakeAt(vW.xz).x;
        col *= mix(.62,1.,smoothstep(0.,5.,ground));
        col += emit;
        gl_FragColor = vec4(applyFog(col, vW), 1.);
      }`,
  });
}
