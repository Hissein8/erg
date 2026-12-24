import { clamp } from './math.js';

const HELD = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };

export class Input {
  constructor(el) {
    this.keys = {}; this.on = {}; this.pointer = { x: 0, y: 0 }; this.orbit = { x: 0, y: 0 }; this.lastDrag = -10; this.zoom = 0;
    this.stick = null; this.touch = matchMedia('(pointer: coarse)').matches; this.dragging = false;
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (HELD[e.code]) { this.keys[HELD[e.code]] = 1; e.preventDefault(); this.emit('move'); }
      if (e.repeat) return;
      const onButton = document.activeElement?.tagName === 'BUTTON';
      if (e.code === 'Space' && !onButton) { e.preventDefault(); this.emit('strike'); }
      if (e.code === 'Enter' && !onButton) this.emit('enter');
      if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') this.emit('view');
      if (e.code === 'KeyR') this.emit('reset');
      if (e.code === 'Escape') this.emit('escape');
      if (/^(Digit|Numpad)[1-7]$/.test(e.code)) this.emit('note', +e.code.slice(-1) - 1);
    });
    addEventListener('keyup', (e) => { if (HELD[e.code]) this.keys[HELD[e.code]] = 0; });
    addEventListener('blur', () => { this.keys = {}; this.stick = null; });
    const drags = new Map();
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return; try { el.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique */ }
      this.touch = e.pointerType === 'touch';
      const d = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, stick: e.pointerType === 'touch' && e.clientX < innerWidth * 0.55 };
      drags.set(e.pointerId, d); if (d.stick) { this.stick = { x: 0, y: 0 }; this.emit('move'); }
    });
    el.addEventListener('pointermove', (e) => {
      this.pointer.x = (e.clientX / innerWidth) * 2 - 1; this.pointer.y = 1 - (e.clientY / innerHeight) * 2;
      const d = drags.get(e.pointerId); if (!d) return;
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > (e.pointerType === 'touch' ? 12 : 7)) { d.moved = true; this.dragging = true; }
      if (d.stick) this.stick = { x: clamp((e.clientX - d.sx) / 60, -1, 1), y: clamp((e.clientY - d.sy) / 60, -1, 1) };
      else if (d.moved) { this.orbit.x += (e.clientX - d.x) * 0.0052; this.orbit.y += (e.clientY - d.y) * 0.0038; this.lastDrag = performance.now() / 1000; }
      d.x = e.clientX; d.y = e.clientY;
    });
    const end = (e) => {
      const d = drags.get(e.pointerId); if (!d) return; drags.delete(e.pointerId); if (d.stick) this.stick = null; this.dragging = false;
      if (e.type === 'pointerup' && !d.moved && performance.now() - d.t < 450) { this.pointer.x = (e.clientX / innerWidth) * 2 - 1; this.pointer.y = 1 - (e.clientY / innerHeight) * 2; this.emit('tap', this.pointer); }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom += Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 60); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  emit(n, v) { this.on[n]?.(v); }
  read(out) {
    const k = this.keys, s = this.stick;
    out.steer = clamp((k.left || 0) - (k.right || 0) - (s ? s.x : 0), -1, 1);
    out.throttle = s ? (s.y > 0.55 ? 0 : 1) : k.up || 0; out.brake = s ? (s.y > 0.55 ? 1 : 0) : k.down || 0;
  }
}
