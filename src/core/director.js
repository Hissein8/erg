/** La caméra : quatre points de vue, un fondu continu de l'un à l'autre. */
import * as THREE from 'three';
import { clamp, damp, easeInOut, lerp, smooth, wrapAngle } from './math.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0);
const pose = () => ({ p: new V3(), look: new V3(), fov: 50 });

export class Director {
  constructor(camera, field, craft, input, calm) {
    Object.assign(this, { camera, field, craft, input, calm });
    this.poses = { title: pose(), chase: pose(), aerial: pose(), lab: pose() };
    this.mode = 'title'; this.prev = 'title'; this.t = 1; this.dur = 1;
    this.yaw = craft.yaw; this.focus = craft.pos.clone(); this.dist = 17; this.sideX = 0; this.shake = 0; this.time = 0;
    this.lab = { r: 2300, target: 2300, yaw: 0.5, pitch: 0.62 };
    this.qa = new THREE.Quaternion(); this.qb = new THREE.Quaternion(); this.m = new THREE.Matrix4(); this.v = new V3();
  }
  go(mode, dur = 2.5) { if (mode === this.mode) return; this.prev = this.mode; this.mode = mode; this.dur = this.calm ? Math.min(dur, 0.4) : dur; this.t = dur ? 0 : 1; }
  kick(a) { if (!this.calm) this.shake = Math.min(1.4, this.shake + a); }

  update(dt) {
    this.time += dt; const { craft: c, input, poses: P, time } = this;
    const asp = innerWidth / innerHeight, tall = Math.max(1, 1.62 / asp);

    // seuil : vue rasante des lettres, qui répond au pointeur
    P.title.p.set(-70 + input.pointer.x * 26 + Math.sin(time * 0.11) * 16, 272 * tall + input.pointer.y * 14, 505 * tall);
    P.title.look.set(4 + input.pointer.x * 8, 0, 34); P.title.fov = 44;

    // poursuite
    const moving = smooth(3, 12, c.speed), idle = time - this.dragAt;
    const heading = c.speed > 4 ? Math.atan2(-c.vel.x, -c.vel.z) : c.yaw;
    const want = c.yaw + wrapAngle(heading - c.yaw) * 0.45;
    this.yaw = wrapAngle(this.yaw + wrapAngle(want - this.yaw) * (1 - Math.exp(-3.1 * dt)));
    if (input.lastDrag !== this.seen) { this.seen = input.lastDrag; this.dragAt = time; }
    if (this.mode === 'chase' && idle > 1.6 && moving > 0.2) { input.orbit.x = damp(wrapAngle(input.orbit.x), 0, 1.6 * moving, dt); input.orbit.y = damp(input.orbit.y, 0, 1.6 * moving, dt); }
    if (this.mode === 'lab') { this.lab.yaw -= input.orbit.x; this.lab.pitch = clamp(this.lab.pitch + input.orbit.y, 0.16, 1.45); input.orbit.x = input.orbit.y = 0; this.lab.target = clamp(this.lab.target * (1 + input.zoom * 0.09), 1000, 4300); }
    else { input.orbit.y = clamp(input.orbit.y, -0.35, 1.05); this.dist = clamp(this.dist * (1 + input.zoom * 0.09), 9, 46); }
    input.zoom = 0;

    this.focus.x = damp(this.focus.x, c.pos.x, 16, dt); this.focus.z = damp(this.focus.z, c.pos.z, 16, dt); this.focus.y = damp(this.focus.y, c.pos.y, 7, dt);
    const yaw = this.yaw - input.orbit.x, pit = 0.225 + input.orbit.y, D = this.dist * lerp(1, 1.16, smooth(12, 45, c.speed)) * Math.max(1, 1.02 / asp);
    const ch = P.chase; ch.p.set(this.focus.x + Math.sin(yaw) * Math.cos(pit) * D, this.focus.y + 2.6 + Math.sin(pit) * D, this.focus.z + Math.cos(yaw) * Math.cos(pit) * D);
    // rester au-dessus du sable, y compris entre la caméra et le char
    let need = this.field.height(ch.p.x, ch.p.z) + 1.7;
    for (const k of [0.35, 0.65]) { const x = lerp(ch.p.x, c.pos.x, k), z = lerp(ch.p.z, c.pos.z, k), h = this.field.height(x, z) + 1.1; need = Math.max(need, (h - (c.pos.y + 2) * k) / (1 - k)); }
    this.lift = damp(this.lift || 0, Math.max(0, need - ch.p.y), need > ch.p.y + (this.lift || 0) ? 14 : 2.5, dt); ch.p.y = Math.max(ch.p.y + this.lift, this.field.height(ch.p.x, ch.p.z) + 0.9);
    ch.look.set(this.focus.x - Math.sin(yaw) * 9, this.focus.y + 4.6 - input.orbit.y * 5, this.focus.z - Math.cos(yaw) * 9);
    // le char se tient un peu à gauche : la voile ne masque pas le cap
    this.sideX = damp(this.sideX, asp > 1 ? 3.6 : 1.4, 2, dt); const ox = Math.cos(yaw) * this.sideX, oz = -Math.sin(yaw) * this.sideX;
    ch.p.x += ox; ch.p.z += oz; ch.look.x += ox * 1.25; ch.look.z += oz * 1.25;
    ch.fov = lerp(54, 74, smooth(10, 50, c.speed));

    // survol : au-dessus du char, tourné vers le centre de la plaque
    const a = P.aerial, r = Math.hypot(c.pos.x, c.pos.z) || 1, k = 1 - smooth(420, 700, r) * 0.2;
    a.p.set(c.pos.x * k + Math.sin(this.yaw) * 330, 400 * Math.sqrt(tall), c.pos.z * k + Math.cos(this.yaw) * 330);
    a.look.set(c.pos.x * k - Math.sin(this.yaw) * 95, 0, c.pos.z * k - Math.cos(this.yaw) * 95); a.fov = 52;

    // au-dessus de la plaque
    const L = this.lab; L.r = damp(L.r, L.target, 0.42, dt); const ly = L.yaw + time * 0.018, R = L.r * Math.max(1, 1.25 / asp);
    P.lab.p.set(Math.sin(ly) * Math.cos(L.pitch) * R, Math.sin(L.pitch) * R, Math.cos(ly) * Math.cos(L.pitch) * R); // pendant le texte, la plaque se décale pour lui laisser la place
    this.aside = damp(this.aside || 0, this.telling ? 1 : 0, 0.9, dt); const sx = -Math.cos(ly) * R * (asp > 1 ? 0.15 : 0) * this.aside, sz = Math.sin(ly) * R * (asp > 1 ? 0.15 : 0) * this.aside;
    P.lab.look.set(sx, -40 - R * (asp > 1 ? 0.07 : 0.17) * this.aside, sz); P.lab.fov = 42;

    const cam = this.camera, to = P[this.mode], from = P[this.prev];
    const orient = (q, s) => q.setFromRotationMatrix(this.m.lookAt(s.p, s.look, UP));
    this.t = Math.min(1, this.t + dt / Math.max(this.dur, 1e-3)); const e = easeInOut(this.t);
    orient(this.qb, to);
    if (e < 1) { orient(this.qa, from); cam.position.lerpVectors(from.p, to.p, e); cam.quaternion.slerpQuaternions(this.qa, this.qb, e); cam.fov = lerp(from.fov, to.fov, e); const g = this.field.height(cam.position.x, cam.position.z) + 2; if (cam.position.y < g) cam.position.y = g; }
    else { cam.position.copy(to.p); cam.quaternion.copy(this.qb); cam.fov = to.fov; }

    this.shake = damp(this.shake, 0, 5, dt);
    if (this.shake > 0.002) { const s = this.shake * 0.22; cam.position.x += Math.sin(time * 71) * s; cam.position.y += Math.sin(time * 83 + 1) * s; cam.rotateZ(Math.sin(time * 59) * s * 0.03); }
    cam.near = cam.position.y > 200 ? 5 : 0.3; cam.far = cam.position.y > 700 ? 16000 : 5200; cam.aspect = asp;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
