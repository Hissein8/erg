/** La plaque est exactement plane : on y rend un vrai reflet miroir du ciel et des objets, en basse définition. */
import * as THREE from 'three';
import { U } from './shared.js';

export const MIRRORED = 3;
const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export class Mirror {
  constructor() {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(MIRRORED);
    this.plane = new THREE.Plane(); this.clip = new THREE.Vector4(); this.q = new THREE.Vector4();
    this.n = new THREE.Vector3(); this.look = new THREE.Vector3();
    U.uMirror.value = this.rt.texture;
  }
  setSize(w, h) { this.rt.setSize(Math.max(4, w >> 1), Math.max(4, h >> 1)); }
  add(obj) { obj.traverse((o) => o.layers.enable(MIRRORED)); }
  render(renderer, scene, cam) {
    const c = this.cam, d = cam.getWorldDirection(this.n), p = cam.position;
    this.look.set(p.x + d.x, -(p.y + d.y), p.z + d.z);
    c.position.set(p.x, -p.y, p.z); c.up.set(0, 1, 0).applyQuaternion(cam.quaternion); c.up.y *= -1; c.lookAt(this.look);
    c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
    U.uMirrorM.value.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // plan de coupe oblique : rien de ce qui est enfoui ne doit apparaître
    this.plane.setFromNormalAndCoplanarPoint(this.n.set(0, 1, 0), this.look.set(0, 0.02, 0)).applyMatrix4(c.matrixWorldInverse);
    const k = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), e = c.projectionMatrix.elements, q = this.q;
    q.set((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null);
  }
}
