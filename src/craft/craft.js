/**
 * Physique du char à voile : une masse qui glisse sur le champ h(x, z, t).
 * Le sol peut bouger sous les patins (front d'onde, impulsions) et la lance alors en l'air.
 */
import * as THREE from 'three';
import { clamp, damp, smooth, wrapAngle } from '../core/math.js';
import { HALF } from '../world/field.js';

const G = 19, R = 1.5, STEP = 1 / 100;
const n = new THREE.Vector3(), f = new THREE.Vector3(), r = new THREE.Vector3(), g2 = { x: 0, y: 0 };
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Vector3(), d = new THREE.Vector3();

export class Craft {
  constructor(field) {
    this.field = field;
    this.pos = new THREE.Vector3(0, 0, 205); this.vel = new THREE.Vector3();
    this.yaw = 0; this.yawRate = 0; this.quat = new THREE.Quaternion();
    this.normal = new THREE.Vector3(0, 1, 0);
    this.input = { throttle: 0, steer: 0, brake: 0 };
    this.grounded = true; this.airTime = 0; this.metal = 0; this.slip = 0; this.speed = 0; this.edge = 0;
    this.colliders = []; // { a, b, r, owner } en repère de l'objet
    this.onLand = null; this.onHit = null;
    this.acc = 0; this.lastH = null;
    this.pos.y = field.height(this.pos.x, this.pos.z);
  }

  update(dt) {
    this.acc = Math.min(this.acc + dt, 0.06);
    // la hauteur du sol au point du char a pu changer depuis la dernière image
    const h0 = this.field.height(this.pos.x, this.pos.z);
    const lift = this.lastH === null ? 0 : clamp((h0 - this.lastH) / Math.max(dt, 1e-3), -30, 15);
    while (this.acc >= STEP) { this.step(STEP, lift); this.acc -= STEP; }
    this.lastH = this.field.height(this.pos.x, this.pos.z);

    // assiette
    const up = c.copy(this.grounded ? this.normal : d.set(0, 1, 0)).lerp(d.set(0, 1, 0), this.grounded ? 0.08 : 0.5).normalize();
    f.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    if (!this.grounded) f.y = clamp(this.vel.y / Math.max(this.speed, 8), -0.7, 0.5) * 0.7;
    r.crossVectors(f, up).normalize(); f.crossVectors(up, r).normalize();
    m4.makeBasis(r, up, f.negate());
    q.setFromRotationMatrix(m4).multiply(new THREE.Quaternion().setFromAxisAngle(d.set(0, 0, 1), this.yawRate * 0.13));
    this.quat.slerp(q, 1 - Math.exp(-(this.grounded ? 13 : 3.2) * dt));
  }

  step(dt, lift) {
    const { pos, vel, input, field } = this;
    const h = field.height(pos.x, pos.z);
    field.slope(pos.x, pos.z, g2, 0.8);
    n.set(-g2.x, 1, -g2.y).normalize();
    const vn = vel.dot(n) - lift * n.y;
    const gap = pos.y - h;
    const was = this.grounded;
    this.grounded = gap <= 0.02 || (was && gap < 0.42 && vn < 2.6);

    this.metal = damp(this.metal, this.grounded && h < 0.24 ? 1 : 0, 10, dt);
    f.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    vel.y -= G * dt;

    if (this.grounded) {
      if (!was) { if (vn < -5) this.onLand?.(-vn); this.airTime = 0; }
      this.normal.lerp(n, 1 - Math.exp(-14 * dt)).normalize();
      pos.y = h;
      const into = vel.dot(n) - lift * n.y; vel.addScaledVector(n, -into * (into < 0 ? 1 : 0.9));

      f.addScaledVector(n, -f.dot(n)).normalize(); r.crossVectors(f, n).normalize();
      let vf = vel.dot(f), vr = vel.dot(r);
      const keep = c.copy(vel).addScaledVector(f, -vf).addScaledVector(r, -vr);
      const grip = this.metal > 0.5 ? 1.15 : 4.2, roll = this.metal > 0.5 ? 0.05 : 0.17;
      this.slip = vr;
      vf += input.throttle * (vf < 0 ? 16 : 11.5) * dt;
      vf -= vf * (roll + input.brake * 1.5) * dt + vf * Math.abs(vf) * 0.0058 * dt;
      const kill = vr * (1 - Math.exp(-grip * dt)); vr -= kill;
      vf += Math.abs(kill) * 0.35 * Math.sign(vf || 1); // une partie de la dérive repart en vitesse
      vel.copy(keep).addScaledVector(f, vf).addScaledVector(r, vr);
      const auth = smooth(0, 9, Math.abs(vf)) * (1 - 0.42 * smooth(18, 46, Math.abs(vf))) + 0.28;
      this.yawRate = damp(this.yawRate, input.steer * 1.75 * auth * (vf < -1 ? -1 : 1), 6.5, dt);
    } else {
      this.airTime += dt; this.slip = 0;
      vel.x -= vel.x * 0.05 * dt; vel.z -= vel.z * 0.05 * dt;
      this.yawRate = damp(this.yawRate, input.steer * 1.25, 3.5, dt);
    }
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);

    // le bord du monde : le vent refoule
    const ex = Math.abs(pos.x) - (HALF - 70), ez = Math.abs(pos.z) - (HALF - 70);
    this.edge = clamp(Math.max(ex, ez) / 55);
    if (ex > 0) vel.x -= Math.sign(pos.x) * ex * 1.5 * dt;
    if (ez > 0) vel.z -= Math.sign(pos.z) * ez * 1.5 * dt;
    const lim = HALF - 6;
    if (Math.abs(pos.x) > lim) { pos.x = Math.sign(pos.x) * lim; vel.x *= -0.3; }
    if (Math.abs(pos.z) > lim) { pos.z = Math.sign(pos.z) * lim; vel.z *= -0.3; }

    pos.addScaledVector(vel, dt);
    const h1 = field.height(pos.x, pos.z); if (pos.y < h1) pos.y = h1;
    this.collide();
    this.speed = vel.length();
  }

  collide() {
    const px = this.pos.x, py = this.pos.y + 1.4, pz = this.pos.z;
    for (const k of this.colliders) {
      const o = k.owner.position;
      if (Math.abs(px - o.x) > k.reach || Math.abs(pz - o.z) > k.reach) continue;
      const ax = o.x + k.a.x, ay = o.y + k.a.y, az = o.z + k.a.z;
      const bx = k.b.x - k.a.x, by = k.b.y - k.a.y, bz = k.b.z - k.a.z, L = bx * bx + by * by + bz * bz;
      const t = L ? clamp(((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / L) : 0;
      c.set(px - ax - bx * t, py - ay - by * t, pz - az - bz * t);
      const dist = c.length(), min = k.r + R;
      if (dist >= min || dist < 1e-4) continue;
      c.multiplyScalar(1 / dist);
      if (c.y < 0.75) { c.y = Math.min(c.y, 0); c.y = 0; if (c.lengthSq() < 1e-4) c.set(1, 0, 0); c.normalize(); }
      this.pos.addScaledVector(c, min - dist);
      const into = this.vel.dot(c);
      if (into < 0) { this.vel.addScaledVector(c, -into * 1.32); if (into < -3) this.onHit?.(-into, k.owner); }
    }
  }
}
