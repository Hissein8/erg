/** Deux cartes d'ombre maison : une serrée autour du char, une large pour les géants. */
import * as THREE from 'three';
import { U } from './shared.js';

export const CASTER = 1, CASTER_NEAR = 2;
const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

class Cascade {
  constructor(size, layer, tex, mat) {
    this.size = size; this.tex = tex; this.mat = mat;
    const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    depth.minFilter = depth.magFilter = THREE.LinearFilter; depth.compareFunction = THREE.LessEqualCompare;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: depth, generateMipmaps: false });
    tex.value = depth;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2);
    this.cam.layers.set(layer);
  }
  render(renderer, scene, over, center, extent) {
    const c = this.cam, d = U.uSunDir.value, half = extent / 2, back = extent * 0.7 + 260;
    c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = back * 2;
    c.position.copy(center).addScaledVector(d, back); c.up.set(0, 1, 0); c.lookAt(center); c.updateMatrixWorld();
    // calage au texel pour éviter le scintillement
    const t = extent / this.size, v = new THREE.Vector3().copy(center).applyQuaternion(c.quaternion.clone().invert());
    const sx = v.x - Math.round(v.x / t) * t, sy = v.y - Math.round(v.y / t) * t;
    c.position.add(new THREE.Vector3(-sx, -sy, 0).applyQuaternion(c.quaternion));
    c.updateMatrixWorld(); c.updateProjectionMatrix();
    this.mat.value.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const prev = scene.overrideMaterial; scene.overrideMaterial = over;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c);
    scene.overrideMaterial = prev; renderer.setRenderTarget(null);
  }
}

export class Shadows {
  constructor(quality) {
    this.over = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
    this.near = new Cascade(1024, CASTER_NEAR, U.uShN, U.uShNM);
    this.far = new Cascade(quality.shadow, CASTER, U.uShF, U.uShFM);
  }
  render(renderer, scene, focus, camHeight) {
    this.near.render(renderer, scene, this.over, focus, 46);
    const k = Math.min(1, Math.max(0, (camHeight - 60) / 260));
    const c = new THREE.Vector3().copy(focus).multiplyScalar(1 - k);
    this.far.render(renderer, scene, this.over, c, 460 + (2000 - 460) * k);
  }
}
export function castShadow(obj, layer = CASTER) { obj.traverse((o) => { if (o.isMesh) o.layers.enable(layer); }); return obj; }
