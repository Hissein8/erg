/** Les sept diapasons. Longueur inversement liée à la note, comme les vrais. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldMaterial } from './shared.js';
import { NOTES } from './field.js';
import { castShadow } from './shadows.js';

// x, z, cap (rad), hauteur au-dessus de la plaque
const PLACES = [
  [0, -115, 0.0, 92], [330, -330, 0.75, 85], [-370, -300, -0.7, 78], [-500, 170, 1.45, 74],
  [470, 130, 1.35, 67], [215, 500, 2.6, 60], [-190, 480, 3.5, 54],
];
export const GAP = 19;
const TH = 5, DEP = 8, DEEP = 24;

/** Un U : deux branches chanfreinées, réunies sous le sable. */
function forkGeometry(H) {
  const prong = (side) => {
    const s = new THREE.Shape(), a = TH / 2, b = DEP / 2, c = 0.9;
    s.moveTo(-a + c, -b); s.lineTo(a - c, -b); s.lineTo(a, -b + c); s.lineTo(a, b - c); s.lineTo(a - c, b); s.lineTo(-a + c, b); s.lineTo(-a, b - c); s.lineTo(-a, -b + c); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: H + DEEP, steps: 30, bevelEnabled: true, bevelThickness: 0.7, bevelSize: 0.5, bevelSegments: 1, bevelOffset: -0.5 });
    g.rotateX(-Math.PI / 2); g.translate(side * (GAP / 2 + TH / 2), -DEEP, 0);
    g.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(side), 1));
    return g;
  };
  return mergeGeometries([prong(-1), prong(1)]);
}

export class Forks {
  constructor() {
    this.group = new THREE.Group();
    this.list = PLACES.map(([x, z, rot, H], i) => {
      const u = { uH: { value: H }, uVib: { value: 0 }, uAwake: { value: 0 }, uIdx: { value: i + 1 }, uHint: { value: 0 } };
      const mesh = new THREE.Mesh(forkGeometry(H), worldMaterial({
        uniforms: u,
        vertexPars: 'attribute float aSide; uniform float uH, uVib; varying float vS;',
        vertexDeform: `vS = aSide; float k = clamp(p.y/uH,0.,1.); p.x += aSide*sin(uTime*47.)*uVib*2.1*pow(k,1.9);`,
        fragPars: 'varying float vS; uniform float uH, uAwake, uIdx, uVib, uHint;',
        surface: /* glsl */ `
          float inner = smoothstep(.6,.9, -vN.x*vS*step(abs(vN.y),.5));
          vec3 ln = normalize(vN);
          float grime = texture2D(uRipple, vec2(vL.z+vL.x, vL.y*.45)*.045).b;
          float drip = texture2D(uRipple, vec2(vL.y*.006, (vL.x+vL.z)*.09)).b;
          vec3 bronze = vec3(.17,.125,.115), verdigris = vec3(.20,.42,.38);
          base = mix(bronze, verdigris, smoothstep(.35,.8, grime*.5+drip*.6)*.7);
          metal = .35; spec = .5; gloss = 26.;
          // anneaux gravés : leur nombre donne le rang de la note
          float y = uH - vL.y; float band = 0.;
          for(float i=0.;i<7.;i++){ if(i>=uIdx) break; band = max(band, smoothstep(.62,.5,abs(y-6.-i*2.6))); }
          float brassy = clamp(band + smoothstep(.0,.2, abs(vL.z) < .55 ? 1. : 0.)*0., 0., 1.);
          base = mix(base, vec3(.95,.68,.32), brassy); metal = mix(metal,.85,brassy);
          // âme lumineuse
          float slot = smoothstep(.5,.3,abs(vL.z))*step(abs(vN.y),.4)*step(9.,y)*step(y,uH);
          float run = .75+.25*sin(vL.y*.35 - uTime*3.);
          base = mix(base, vec3(.03), slot*.8);
          emit = mix(uAccent,uSunCol,.35)*slot*(uAwake*(1.1+2.2*uVib)*run + uHint*1.6) + uSunCol*band*(uAwake*.35+uVib*1.2+uHint*.5);`,
      }));
      mesh.position.set(x, 0, z); mesh.rotation.y = rot; mesh.name = `fork-${NOTES[i].key}`;
      castShadow(mesh); this.group.add(mesh);
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const cols = [-1, 1].map((s) => {
        const o = s * (GAP / 2 + TH / 2), a = [-1, 1].map((e) => new THREE.Vector3(o * cs + e * 1.6 * sn, 0, -o * sn + e * 1.6 * cs));
        return a.map((p) => ({ a: p.clone().setY(-5), b: p.clone().setY(H), r: 2.55, reach: 24 }));
      }).flat();
      const f = { i, note: NOTES[i], x, z, rot, cs, sn, H, u, mesh, awake: false, side: null, colliders: cols, position: mesh.position };
      cols.forEach((c) => (c.owner = f));
      return f;
    });
    this.colliders = this.list.flatMap((f) => f.colliders);
  }
  /** Vrai quand le char vient de franchir l'ouverture entre les deux branches. */
  crossing(f, p) {
    const dx = p.x - f.x, dz = p.z - f.z;
    const lx = dx * f.cs - dz * f.sn, lz = dx * f.sn + dz * f.cs;
    const s = Math.sign(lz) || 1, inside = Math.abs(lx) < GAP / 2 && Math.abs(lz) < 14 && p.y < f.H;
    const hit = inside && f.side !== null && s !== f.side;
    f.side = inside ? s : null;
    return hit;
  }
  ring(f, amp = 1) { f.u.uVib.value = Math.max(f.u.uVib.value, amp); }
  update(dt) {
    for (const f of this.list) {
      f.u.uVib.value *= Math.exp(-0.55 * dt); if (f.u.uVib.value < 0.002) f.u.uVib.value = 0;
      f.u.uHint.value *= Math.exp(-1.6 * dt);
      const t = f.awake ? 1 : 0; f.u.uAwake.value += (t - f.u.uAwake.value) * (1 - Math.exp(-1.4 * dt));
    }
  }
}
