import { NOTES, HALF, SIDE } from '../world/field.js';

const $ = (s) => document.querySelector(s);
const fr = (n, d = 1) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

export class Hud {
  constructor(field, forks) {
    this.field = field; this.forks = forks; this.root = $('#ui');
    this.scale = $('#scale'); this.hintEl = $('#hint'); this.capEl = $('#caption'); this.noteEl = $('#note');
    this.btns = NOTES.map((n, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.disabled = true; b.innerHTML = `<span>${n.key}</span><kbd>${i + 1}</kbd>`;
      b.setAttribute('aria-label', `${n.key}, endormi`); b.addEventListener('click', () => { this.onNote?.(i); b.blur(); }); this.scale.append(b); return b;
    });
    this.map = $('#map canvas'); this.g = this.map.getContext('2d'); this.S = 84; this.img = new ImageData(this.S, this.S);
    this.buf = document.createElement('canvas'); this.buf.width = this.buf.height = this.S; this.bg = this.buf.getContext('2d'); this.mapT = 0; this.stale = true;
  }
  state(s) { document.body.dataset.state = s; }
  ink(light) { document.body.classList.toggle('light', light); }
  wake(i) { const b = this.btns[i]; b.disabled = false; b.classList.add('on'); b.setAttribute('aria-label', `Rejouer la figure de ${NOTES[i].key}`); }
  active(i) { this.btns.forEach((b, k) => b.classList.toggle('now', k === i)); }
  announce(i) {
    const n = NOTES[i]; this.noteEl.innerHTML = `<b>${n.key}</b><p>${fr(n.freq)} Hz. La plaque vibre en mode (${n.n} ; ${n.m}).</p>`;
    this.noteEl.classList.remove('show'); void this.noteEl.offsetWidth; this.noteEl.classList.add('show'); clearTimeout(this.nt); this.nt = setTimeout(() => this.noteEl.classList.remove('show'), 6500);
  }
  hint(html) { if (html === this.lastHint) return; this.lastHint = html; this.hintEl.classList.toggle('show', !!html); if (html) this.hintEl.innerHTML = html; }
  caption(o, n, total) {
    this.capEl.innerHTML = `<b>${o.name}</b> <span>${o.what}, ${fr(o.mm)} mm</span>${n ? `<i>${n} sur ${total}</i>` : ''}`; this.capEl.classList.add('show'); clearTimeout(this.ct); this.ct = setTimeout(() => this.capEl.classList.remove('show'), 5200);
  }
  update(dt, craft, light) {
    this.mapT -= dt; if (this.field.dirty) this.stale = true;
    if (this.mapT > 0) return; this.mapT = 0.09;
    const S = this.S, d = this.img.data, W = this.map.width, g = this.g, ink = light ? [255, 244, 226] : [43, 24, 52];
    if (this.stale || this.wasLight !== light) {
      this.stale = this.field.morphing || this.field.pulses.length > 0; this.wasLight = light;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const h = this.field.height(((i + 0.5) / S - 0.5) * SIDE, ((j + 0.5) / S - 0.5) * SIDE), a = Math.min(1, Math.max(0, h / 15)), k = (j * S + i) * 4;
        d[k] = ink[0]; d[k + 1] = ink[1]; d[k + 2] = ink[2]; d[k + 3] = 18 + 225 * a * a * (3 - 2 * a) * 0.8;
      }
      this.bg.putImageData(this.img, 0, 0);
    }
    const T = (v) => ((v + HALF) / SIDE) * W, css = `rgb(${ink})`, inv = light ? '#23122c' : '#fff6e6';
    g.clearRect(0, 0, W, W); g.imageSmoothingEnabled = true; g.drawImage(this.buf, 0, 0, W, W);
    for (const f of this.forks.list) { g.save(); g.translate(T(f.x), T(f.z)); g.rotate(-f.rot); g.lineWidth = 3; g.strokeStyle = inv; g.fillStyle = f.awake ? css : inv; g.beginPath(); g.arc(0, 0, f.awake ? 6 : 7, 0, 7); g.fill(); g.strokeStyle = css; if (!f.awake) g.stroke(); g.restore(); }
    g.save(); g.translate(T(craft.pos.x), T(craft.pos.z)); g.rotate(-craft.yaw); g.fillStyle = '#e4381f'; g.strokeStyle = inv; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -13); g.lineTo(8, 9); g.lineTo(0, 5); g.lineTo(-8, 9); g.closePath(); g.stroke(); g.fill(); g.restore();
  }
}
