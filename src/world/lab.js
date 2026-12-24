/** Ce qu'on découvre en s'éloignant : la plaque, sa tige, l'archet et la table. */
import * as THREE from 'three';
import { U, COMMON, worldMaterial } from './shared.js';
import { SIDE, HALF } from './field.js';
import { damp } from '../core/math.js';

export class Lab {
  constructor() {
    this.group = new THREE.Group(); this.group.visible = false;
    const brass = worldMaterial({ surface: `base = vec3(.62,.42,.18)*(.8+.3*texture2D(uRipple, vec2(vL.x+vL.z, vL.y*3.)*.004).b); metal=.6; spec=.6; gloss=22.; emit = vec3(.05,.03,.012);` });
    const iron = worldMaterial({ surface: `base = vec3(.09,.075,.07); metal=.5; spec=.5; emit=vec3(.012,.009,.008);` });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(SIDE, 20, SIDE), brass); plate.position.y = -10.3; this.group.add(plate);
    const lath = new THREE.LatheGeometry([[0, 0], [120, 0], [120, -34], [52, -60], [34, -130], [30, -700], [46, -860], [120, -960], [330, -1020], [360, -1060], [360, -1090]].map(([x, y]) => new THREE.Vector2(x, y)), 48);
    const stand = new THREE.Mesh(lath, iron); stand.material.side = THREE.DoubleSide; stand.position.y = -20; this.group.add(stand);

    const table = new THREE.Mesh(new THREE.CircleGeometry(9000, 64), new THREE.ShaderMaterial({
      uniforms: U, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `${COMMON} varying vec3 vW;
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x), mix(hash2(i+vec2(0.,1.)),hash2(i+1.),f.x), f.y); }
        void main(){ vec2 p = vW.xz; float r = length(p);
        float row = floor(p.y/1700.+.4), o = row*37.7;
        // veinage : anneaux de croissance étirés, propres à chaque planche
        vec2 q = vec2(p.x*.00042+o, p.y*.0032);
        float warp = vn(q*vec2(1.,.7))*1.6 + vn(q*vec2(2.3,1.9)+5.)*.6;
        float ring = .5+.5*sin((q.y*2.1 + warp*2.4)*6.2831);
        float fib = vn(vec2(p.x*.0021+o, p.y*.055))*.6 + vn(vec2(p.x*.006, p.y*.16))*.4;
        vec3 wood = mix(vec3(.10,.042,.02), vec3(.235,.105,.044), .25 + .4*ring*ring + .35*fib) * (.86+.22*hash1(row+3.));
        float plank = smoothstep(10.,2.,abs(fract(p.y/1700.+.4)-.5)*1700.); wood *= 1.-.7*plank;
        vec2 s = p + uSunDir.xz/uSunDir.y*1080.; vec2 e = abs(s)-vec2(HALF_PLATE);
        float sd = length(max(e,0.))+min(max(e.x,e.y),0.); float sh = smoothstep(-160.,240.,sd);
        float pool = exp(-r*r/(3300.*3300.));
        gl_FragColor = vec4(wood*uSunCol*(pool*1.05*mix(.16,1.,sh)) + skyBase(normalize(vW-cameraPosition))*(1.-pool)*.9, 1.); }`,
    }));
    table.rotation.x = -Math.PI / 2; table.position.y = -1110; this.group.add(table);

    // l'archet frotte la tranche, au milieu d'un côté
    this.bow = new THREE.Group(); const L = 3600;
    const hair = new THREE.Mesh(new THREE.BoxGeometry(46, L, 5, 1, 1, 1), worldMaterial({ surface: 'base = vec3(.93,.90,.82)*(.8+.3*texture2D(uRipple, vec2(vL.x*.05, vL.y*.0002)).b); trans=.6; emit=vec3(.05,.045,.035);' }));
    const pts = [[0, -L / 2 - 60, 6], [0, -L / 2 + 10, 78], [0, -L / 4, 118], [0, 0, 96], [0, L / 4, 112], [0, L / 2 - 40, 150], [0, L / 2 + 60, 142]].map((p) => new THREE.Vector3(...p));
    const stick = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 17, 12), worldMaterial({ surface: 'base = mix(vec3(.20,.055,.025),vec3(.42,.14,.05),texture2D(uRipple, vec2(vL.z*.02, vL.y*.0009)).b); spec=.8; gloss=50.; emit=vec3(.02,.006,.002);' }));
    const frog = new THREE.Mesh(new THREE.BoxGeometry(52, 230, 130), worldMaterial({ surface: 'base = mix(vec3(.03),vec3(.9,.86,.8),smoothstep(20.,17.,length(vL.yz))); spec=.9; gloss=70.;' })); frog.position.set(0, L / 2 - 120, 70);
    this.bow.add(hair, stick, frog); this.bow.position.set(0, 0, HALF + 6); this.bow.rotation.set(0.1, 0, 0.16);
    this.group.add(this.bow); this.t = 0; this.energy = 0; this.phase = 0;
  }
  play() { this.energy = 1; }
  update(dt) {
    if (!this.group.visible) return;
    this.energy = damp(this.energy, 0, 0.42, dt); this.phase += dt * (0.12 + this.energy * 1.15);
    this.bow.position.y = Math.sin(this.phase) * 1050; this.bow.position.z = HALF + 6 + (1 - this.energy) * 26;
  }
}
