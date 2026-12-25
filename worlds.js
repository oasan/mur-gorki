// Трасса и миры. Чтобы добавить мир, допишите запись в WORLDS.

// ---------- куски трассы ----------
const flat = (len, turn = 0) => ({ len, turn, pitch: () => 0 });
const hill = (len, a, turn = 0) => ({ len, turn, pitch: t => a * Math.sin(TAU * t) });
const climb = (len, a, turn = 0) => ({ len, turn, pitch: t => a * Math.sin(Math.PI * t) });
const drop = (len, a, turn = 0) => climb(len, -a, turn);
const ease = t => t * t * (3 - 2 * t);
const loop = (side = 1) => ({ len: 150, turn: 0, loop: true, side, pitch: t => TAU * ease(t) });
const screw = (side = 1) => ({ len: 130, turn: 0, loop: true, pitch: () => 0, roll: t => side * TAU * ease(t) });

// отрезок с приключением (сами приключения - в events.js)
const event = (type, seg, kind) => ({ ...seg, ev: type, kind });
const CAVE = [event('cave', flat(50)), drop(70, 1.05), flat(130), climb(80, .7, .3)];

const RAMP = 46, ramp = () => ({ len: RAMP, turn: 0, pitch: t => .6 * ease(t) });

class Track {
  constructor(segs, exit) {
    // последние метры: разбег до стены или трамплин, с которого рельсы обрываются
    this.exit = exit; if (exit === 'ramp') segs = [...segs.slice(0, -1), flat(84), ramp()];
    this.ds = .5; this.P = []; this.D = []; this.U = []; this.R = []; this.loops = []; this.events = []; this.gap = null; this.keep = [];
    const V = THREE.Vector3, pos = new V(), side = new V(), ups = [], rolls = [];
    let yaw = 0, s = 0;
    for (const g of segs) {
      const n = Math.round(g.len / this.ds), yaw0 = yaw, base = side.clone();
      const right0 = new V(Math.cos(yaw0), 0, Math.sin(yaw0));
      if (g.loop) this.loops.push([s, s + g.len]);
      if (g.ev) this.events.push({ type: g.ev, kind: g.kind, a: s, b: s + (g.ev === 'cave' ? 250 : g.len) });
      if (g.ev === 'cave') this.gap = [s + 52, s + 114]; // здесь рельсов нет
      for (let i = 0; i < n; i++) {
        const t = i / n, p = g.pitch(t);
        yaw = yaw0 + g.turn * (t - Math.sin(TAU * t) / TAU);
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        pos.addScaledVector(new V(sy * Math.cos(p), Math.sin(p), -cy * Math.cos(p)), this.ds);
        if (g.side) side.copy(base).addScaledVector(right0, g.side * 10 * ease(t)); // чтобы петля не врезалась сама в себя
        this.P.push(pos.clone().add(side));
        ups.push(new V(-sy * Math.sin(p), Math.cos(p), cy * Math.sin(p)));
        rolls.push((g.roll ? g.roll(t) : 0) + g.turn / g.len * (1 - Math.cos(TAU * t)) * 22);
      }
      yaw = yaw0 + g.turn; s += g.len;
    }
    const min = Math.min(...this.P.map(p => p.y));
    this.P.forEach(p => p.y += 5 - min);
    const N = this.P.length;
    for (let i = 0; i < N; i++) {
      const d = this.P[Math.min(i + 1, N - 1)].clone().sub(this.P[Math.max(i - 1, 0)]).normalize();
      const r = d.clone().cross(ups[i]).normalize(), u = r.clone().cross(d);
      const c = Math.cos(rolls[i]), k = Math.sin(rolls[i]);
      const u2 = u.clone().multiplyScalar(c).addScaledVector(r, k);
      this.D.push(d); this.U.push(u2); this.R.push(d.clone().cross(u2));
    }
    this.total = (N - 1) * this.ds;
    this.finish = this.total - 90;
    this.exitAt = exit === 'ramp' ? this.total : this.total - 25; // где стена или край трамплина
    this.portalAt = this.exitAt + (exit === 'ramp' ? 64 : 11);
    // место под большие объекты приключений: декорации туда не ставим
    for (const e of this.events) {
      const put = (s, r) => this.keep.push({ p: this.at(s, newFrame()).p, r });
      if (e.type === 'block') put(e.a + 62, 20);
      if (e.type === 'washer') for (let s = 60; s <= 126; s += 11) put(e.a + s, 20);
      if (e.type === 'cave') { for (let s = 50; s <= 256; s += 8) put(e.a + s, 15); const f = this.at(e.a + 50, newFrame()); for (let i = 5; i < 90; i += 8) this.keep.push({ p: f.p.clone().addScaledVector(f.d, i), r: 8 }); }
    }
    this.beyond = []; for (let s = this.total; s < this.portalAt + 30; s += 4) this.beyond.push(this.at(s, newFrame()).p);
  }
  // Точка и направление на расстоянии s от старта
  at(s, o) {
    const f = s / this.ds, N = this.P.length, i = Math.max(0, Math.min(N - 2, Math.floor(f))), t = Math.max(0, Math.min(1, f - i));
    for (const [k, a] of [['p', this.P], ['d', this.D], ['u', this.U], ['r', this.R]]) o[k].lerpVectors(a[i], a[i + 1], t);
    if (s < 0) o.p.addScaledVector(o.d, s); else if (s > this.total) {
      if (this.exit !== 'ramp') o.p.addScaledVector(o.d, s - this.total);
      else { // полёт по дуге
        const c = Math.hypot(o.d.x, o.d.z), k = o.d.y / c, h = (s - this.total) * c, x = o.d.x / c, z = o.d.z / c;
        o.p.x += x * h; o.p.z += z * h; o.p.y += k * h - k * h * h / 70;
        o.d.set(x, k - 2 * k * h / 70, z).normalize(); o.u.crossVectors(o.r, o.d);
      }
    }
    return o;
  }
  inLoop(s, before = 0, after = 0) { return this.loops.some(([a, b]) => s > a - before && s < b + after); }
  inEvent(s, before = 0, after = 0) { return this.events.some(e => s > e.a - before && s < e.b + after); }
  clear(x, y, z, r, flatCheck) {
    if (this.keep.some(k => (k.p.x - x) ** 2 + (k.p.z - z) ** 2 + (flatCheck ? 0 : (k.p.y - y) ** 2) < (k.r + r - 4) ** 2)) return false;
    for (let i = 0; i < this.P.length; i += 6) {
      const p = this.P[i], dy = flatCheck ? 0 : p.y - y;
      if ((p.x - x) ** 2 + (p.z - z) ** 2 + dy * dy < r * r) return false;
    }
    return this.beyond.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > (r + 6) ** 2);
  }
}
const newFrame = () => ({ p: new THREE.Vector3(), d: new THREE.Vector3(), u: new THREE.Vector3(), r: new THREE.Vector3() });

// ---------- рисованные полы ----------
function canvasTex(draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const floors = {
  parquet: g => { const c = ['#b5713a', '#c5803f', '#a9652f', '#bd7840']; for (let y = 0; y < 8; y++) for (let x = -1; x < 3; x++) { g.fillStyle = c[(x * 3 + y * 5 + 8) % 4]; g.fillRect(x * 128 + (y % 2) * 64, y * 32, 126, 30.5); } },
  tiles: g => { g.fillStyle = '#e9fbfb'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#7fd6db'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128); g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128); },
  streets: g => { g.fillStyle = '#7ccf6a'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#e6dccb'; g.fillRect(0, 84, 256, 88); g.fillRect(84, 0, 88, 256); g.fillStyle = '#59606e'; g.fillRect(0, 96, 256, 64); g.fillRect(96, 0, 64, 256); g.fillStyle = '#fff3c4'; for (let i = 0; i < 4; i++) for (const o of [8, 200]) { g.fillRect(o + i * 24 - (i > 1 ? 999 : 0), 126, 14, 4); g.fillRect(126, o + i * 24 - (i > 1 ? 999 : 0), 4, 14); } },
};

// ---------- декорации (K - конструктор из models.js) ----------
const BOOKS = ['#d8344a', '#1f8f8a', '#f2b632', '#3f63c4', '#e9763a', '#5a9e47', '#f3e3c3', '#7c3b6b'];
const props = {
  shelf(k, rnd) {
    k.b('#7a4526', 0, 20, -2.6, 20, 40, .5);
    for (const x of [-10, 10]) k.b('#8f5530', x, 20, 0, .9, 40, 6);
    for (let r = 0; r < 6; r++) {
      k.b('#9c6036', 0, r * 6.6 + .4, 0, 20, .8, 6);
      for (let x = -9; x < 8.6;) { const w = 1.1 + rnd() * 1.3, h = 3.8 + rnd() * 1.8; k.b(BOOKS[rnd() * 8 | 0], x + w / 2, r * 6.6 + .8 + h / 2, .3, w * .94, h, 4.2, 0, rnd() < .1 ? [0, 0, .09] : undefined); x += w; }
    }
    k.b('#9c6036', 0, 40, 0, 21, 1, 6.6);
  },
  stack(k, rnd) {
    let y = 0;
    for (let i = 0; i < 7; i++) { const h = 1.3 + rnd(), a = [0, (rnd() - .5) * .8, 0], w = 8 - i * .4; k.b(BOOKS[i], 0, y + h / 2, 0, w, h, 6, .25, a).b('#fff6dc', .3, y + h / 2, .2, w, h * .7, 5.9, 0, a); y += h; }
  },
  lamp(k) { k.c('#2d6b57', 0, .4, 0, 3, .8).c('#d9a441', 0, 9, 0, .35, 18).k('#2d8f6f', 0, 19.5, 0, 5, 5).c('#fff0b0', 0, 17.1, 0, 4.4, .3, undefined, 1.8); },
  pencil(k) { k.c('#ffc52e', 0, 9, 0, 1.3, 16).k('#f5d9ae', 0, 18.6, 0, 1.3, 3.2).k('#33303d', 0, 19.7, 0, .55, 1.3).c('#c9ced8', 0, 1.1, 0, 1.36, 1.2).c('#ff7f94', 0, .3, 0, 1.3, .9); },
  globe(k) { k.c('#7a4526', 0, .5, 0, 3, 1).c('#d9a441', 0, 2.4, 0, .4, 3).t('#d9a441', 0, 8, 0, 5.1, .28).s('#3a9fd6', 0, 8, 0, 4.6); for (const [x, y, z, r] of [[2, 9.5, 3.2, 1.9], [-2.6, 7.5, 3, 1.7], [0, 5, 3.4, 1.2], [3.8, 6.6, -1, 1.7], [-3, 10, -1.7, 1.8]]) k.s('#79c257', x, y, z, r, r * 1.2, r * .75); },

  washer(k) {
    k.b('#ffffff', 0, 9, 0, 15, 18, 13, 1.2).b('#d5e9ee', 0, 15.6, 6.4, 13.4, 2.8, .4, .15);
    k.t('#aebfca', 0, 7.6, 6.7, 4.6, .8).s('#2d9cc4', 0, 7.6, 6.2, 4.3, 4.3, 1.1);
    for (const [c, x, y] of [['#ff6f91', -1.5, 6.4], ['#ffd23f', 1.4, 6], ['#ffffff', 0, 8], ['#8ee3d1', 2, 8.2], ['#ffffff', -2.2, 8.4]]) k.s(c, x, y, 6.9, 1.4, 1.2, .5);
    k.c('#ff6f91', 5, 15.6, 6.8, .9, .6, [Math.PI / 2, 0, 0]).b('#37bfc7', -4, 15.6, 6.7, 4, 1.5, .3, .1);
  },
  towels(k) { const c = ['#ff8fab', '#ffd76a', '#ffffff', '#74cfe0', '#ffab73', '#b7e08a']; c.forEach((q, i) => k.b(q, 0, 1 + i * 1.9, 0, 8.5 - i * .3, 1.8, 6.5, .7, [0, i % 2 ? .1 : -.08, 0])); },
  soap(k) { k.b('#ff7a2f', 0, 6, 0, 7, 12, 3.6, .3).s('#ffe14d', 0, 6.6, 1.7, 2.8, 2.8, .4).s('#ffffff', 0, 6.6, 1.95, 1.9, 1.9, .4).b('#2f8fd0', 0, 1.8, 1.75, 6.4, 1.6, .3, .1).b('#2f8fd0', 0, 11, 1.75, 6.4, 1, .3, .1); },
  basket(k) { for (let i = 0; i < 5; i++) k.t(i % 2 ? '#e0a65c' : '#c98a42', 0, .8 + i * 1.4, 0, 4 + i * .25, .75, [Math.PI / 2, 0, 0]); [['#ff6f91', -1.5, 1], ['#ffffff', 1.6, .8], ['#5bbfe0', 0, -1.5], ['#ffd23f', .3, 1.9], ['#8a7be0', -2.2, -1]].forEach(([c, x, z]) => k.s(c, x, 7, z, 2.3, 1.5, 2)); },
  line(k) {
    for (const x of [-13, 13]) k.c('#f0955a', x, 13, 0, .5, 26);
    k.b('#ffffff', 0, 25, 0, 26, .2, .2);
    [['#ff6f91', -9], ['#ffd23f', -1], ['#37bfc7', 7.5]].forEach(([c, x]) => k.b(c, x, 20.5, 0, 4.4, 7.5, .5, .2).b(c, x - 2.8, 22.6, 0, 2.6, 2.4, .5, .2, [0, 0, .5]).b(c, x + 2.8, 22.6, 0, 2.6, 2.4, .5, .2, [0, 0, -.5]).s('#ffffff', x, 20.5, .25, 1.1, 1.1, .15));
    for (const x of [-5, 3.3]) k.b('#ffffff', x, 22.4, 0, 1.4, 4.6, .5, .2).b('#ff8fab', x + .7, 19.8, 0, 2.6, 1.4, .5, .2);
  },

  towerA(k) { k.b('#ffffff', 0, 20, 0, 15, 40, 15).b('#6b5560', 0, 40.6, 0, 16, 1.4, 16); for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { const c = (x * 7 + y * 3) % 5 ? '#4b87a8' : '#ffe58a', q = -5.2 + x * 3.5; for (const z of [7.55, -7.55]) k.b(c, q, 6 + y * 4.4, z, 2.1, 2.8, .1).b(c, z, 6 + y * 4.4, q, .1, 2.8, 2.1); } k.b('#7a3f33', 0, 1.9, 7.6, 3, 3.8, .3); },
  towerB(k) { k.b('#ffffff', 0, 12, 0, 18, 24, 14).k('#d95b43', 0, 29, 0, 14, 10, [0, Math.PI / 4, 0]); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const c = (x + y * 2) % 4 ? '#ffe58a' : '#4b87a8'; for (const z of [7.05, -7.05]) k.b(c, -6.3 + x * 4.2, 6 + y * 4.8, z, 2.3, 3, .1); } for (let i = 0; i < 6; i++) k.b(i % 2 ? '#ffffff' : '#e8483f', -7.5 + i * 3, 4.1, 8, 3, .4, 2.6, 0, [.35, 0, 0]); },
  tree(k) { k.c('#8a5a37', 0, 3, 0, .8, 6).s('#4fae4a', 0, 9, 0, 4.2, 4.4, 4.2).s('#63c257', 1.8, 10.8, 1.2, 2.9).s('#3f9641', -2, 7.8, .8, 2.8); },
  lights(k) { k.c('#3c4150', 0, 7, 0, .4, 14).b('#2c303c', 0, 15.6, .2, 2.8, 7.4, 2.2, .4); [['#ff4a3d', 17.8], ['#ffc93b', 15.6], ['#45d86b', 13.4]].forEach(([c, y]) => k.s(c, 0, y, 1.3, .88, .88, .4, undefined, 1.5)); },
  auto(k) { k.b('#ffffff', 0, 1.7, 0, 4.2, 1.9, 8.4, .5).b('#a9e4f2', 0, 3.2, -.4, 3.5, 1.6, 4.4, .4).b('#ffffff', 0, 4, -.4, 3.3, .3, 3.8, .1); for (const s of [-1, 1]) for (const z of [-2.6, 2.6]) k.c('#26222c', s * 2, .9, z, .95, .6, [0, 0, Math.PI / 2]); k.s('#fff6bd', -1.3, 1.8, 4.2, .4).s('#fff6bd', 1.3, 1.8, 4.2, .4); },
  cloud(k) { k.s('#ffffff', 0, 0, 0, 6, 3.6, 4).s('#ffffff', 5, -.6, 0, 4, 2.6, 3).s('#ffffff', -5, -.7, 0, 4.4, 2.5, 3).s('#ffffff', 1.5, 2, 0, 3.6); },

  planetA(k) { k.s('#ff9d5c', 0, 0, 0, 9).add(new THREE.TorusGeometry(1, .16, 6, 40), '#ffe0a3', 0, 0, 0, 13.5, 13.5, 1.5, [1.25, .2, 0]); for (let i = 0; i < 4; i++) k.t(i % 2 ? '#ffc48a' : '#e87a3d', 0, -4.5 + i * 3, 0, Math.sqrt(81 - (4.5 - i * 3) ** 2) - .3, .7, [Math.PI / 2, 0, 0]); },
  planetB(k, rnd) { k.s('#3ec6b8', 0, 0, 0, 8); for (let i = 0; i < 16; i++) { const y = 1 - 2 * (i + .5) / 16, r = Math.sqrt(1 - y * y), a = i * 2.4; k.s(i % 2 ? '#f5f0a8' : '#259a94', Math.cos(a) * r * 7.4, y * 7.4, Math.sin(a) * r * 7.4, 1.2 + rnd() * 1.3); } },
  cheese(k) { k.s('#ffd84d', 0, 0, 0, 7); for (let i = 0; i < 20; i++) { const y = 1 - 2 * (i + .5) / 20, r = Math.sqrt(1 - y * y), a = i * 2.4; k.s('#e0a526', Math.cos(a) * r * 6.6, y * 6.6, Math.sin(a) * r * 6.6, .8 + (i % 3) * .4); } },
  rock(k, rnd) { k.s('#8d7f9e', 0, 0, 0, 2.6, 2.1, 2.3); for (let i = 0; i < 7; i++) k.s(i % 2 ? '#a294b5' : '#6f6285', (rnd() - .5) * 4, (rnd() - .5) * 3, (rnd() - .5) * 4, 1.3); },
  rocket(k) { k.c('#ffffff', 0, 0, 0, 2, 9).k('#ff4f5e', 0, 6.4, 0, 2, 4).s('#58c8f2', 0, 1.6, 1.7, 1.1, 1.1, .5).t('#c8d0dd', 0, 1.6, 1.9, 1.1, .25).k('#ffb52e', 0, -6.6, 0, 1.4, 4.4, [Math.PI, 0, 0], 1.6); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.b('#ff4f5e', Math.cos(a) * 2.4, -3.4, Math.sin(a) * 2.4, 2.4, 3.6, .5, .2, [0, -a, 0]); } },
};

// ---------- кольца, сквозь которые пролетает вагончик ----------
const gates = {
  library(k) { for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; k.b(BOOKS[i % 8], Math.cos(a) * 10, 3 + Math.sin(a) * 10, 0, 2.6, 3, 4, .2, [0, 0, a]).b('#fff6dc', Math.cos(a) * 10.2, 3 + Math.sin(a) * 10.2, 0, 2.6, 2.2, 4.1, 0, [0, 0, a]); } },
  laundry(k) { k.t('#ffffff', 0, 3, 0, 10.4, 1.9).t('#a9bcc8', 0, 3, 1, 9.2, .7); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; k.s(i % 3 ? '#ffffff' : '#c9f3f7', Math.cos(a) * (10.6 + (i % 3) * .7), 3 + Math.sin(a) * (10.6 + (i % 2)), 1.2, 1.5 + (i % 4) * .25); } },
  city(k) { for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; k.b(i % 2 ? '#ffffff' : '#ff4d3d', Math.cos(a) * 10, 3 + Math.sin(a) * 10, 0, 1.6, 2.9, 2, .3, [0, 0, a]); k.s('#ffe14d', Math.cos(a) * 11.2, 3 + Math.sin(a) * 11.2, .4, .5, .5, .5, undefined, 1.7); } },
  space(k) { k.t('#37e6d4', 0, 3, 0, 10, .55, undefined, 1.5).t('#ff5fa8', 0, 3, 1.4, 11.2, .4, undefined, 1.5).t('#ffe04d', 0, 3, -1.4, 11.2, .4, undefined, 1.5); },
};

// ---------- сами миры ----------
const WORLDS = [
  {
    id: 'library', exit: 'wall', name: 'Библиотека', color: '#c8283c', sky: ['#7a2f3a', '#ffcf87'], fog: '#f7bb74', far: 190, floor: 'parquet', tile: 24,
    rail: '#ffd34d', tie: '#7a3a22', mobs: ['book', 'tiger', 'dino'], boss: 'dino', bossName: 'Книжный динозавр',
    items: [['shelf', 74, 26, 50, 12, [.8, 1.25]], ['stack', 60, 12, 36, 7, [.7, 1.5]], ['lamp', 26, 13, 34, 6, [.8, 1.2]], ['pencil', 26, 12, 30, 5, [.7, 1.3]], ['globe', 16, 16, 34, 8, [.9, 1.5]]],
    track: [flat(70), climb(80, .6, .3), drop(70, .78), hill(90, .5, -.6), event('block', flat(100)), loop(1), flat(30, .2), event('chase', hill(240, .2, .6), 'tiger'), climb(70, .55, -.5), drop(70, .65), hill(90, .5, -.3), flat(90, .4), hill(110, .32, -.4), flat(110, .2), flat(130)],
    tune: { bpm: 126, bass: [0, 5, 7, 0], notes: [0, 4, 7, 4, 9, 7, 4, null, 5, 9, 12, 9, 7, 4, 2, null], root: 262, wave: 'triangle' },
  },
  {
    id: 'laundry', exit: 'ramp', name: 'Прачечная', color: '#1396a8', sky: ['#1ba3bd', '#ffe3ec'], fog: '#d7f3f3', far: 200, floor: 'tiles', tile: 20, bubbles: true,
    rail: '#ff5d8f', tie: '#ffffff', mobs: ['shark', 'sock', 'dust'], boss: 'shark', bossName: 'Акула Пузырь',
    items: [['washer', 66, 20, 42, 11, [.9, 1.7]], ['line', 30, 24, 44, 15, [.9, 1.3]], ['towels', 40, 12, 32, 7, [.8, 1.6]], ['soap', 34, 12, 32, 6, [.8, 1.7]], ['basket', 34, 12, 32, 7, [.8, 1.4]]],
    track: [flat(70), climb(80, .5, -.4), drop(70, .7, .3), event('washer', flat(160)), hill(90, .5, .6), screw(1), flat(40, -.4), hill(100, .5, .4), event('socks', flat(100)), climb(80, .6, -.3), drop(80, .75), flat(90, -.3), hill(110, .35, .3), flat(110, -.3), flat(130)],
    tune: { bpm: 138, bass: [0, 9, 5, 7], notes: [7, null, 12, 7, 9, 7, 4, 0, 5, null, 9, 5, 7, 4, 2, null], root: 294, wave: 'square' },
  },
  {
    id: 'city', exit: 'ramp', name: 'Город', color: '#e5662a', sky: ['#1f86dd', '#ffe9c2'], fog: '#cfeaf5', far: 220, floor: 'streets', tile: 70,
    rail: '#ff4d3d', tie: '#ffffff', mobs: ['car', 'lion', 'bear'], boss: 'bear', bossName: 'Медведь-великан',
    items: [['towerA', 60, 26, 60, 12, [.7, 1.4], ['#ff9d7a', '#ffd27a', '#8fd0e8', '#f7f0e2', '#f5a3b5']], ['towerB', 50, 22, 50, 12, [.7, 1.2], ['#ffe0a8', '#b6e0c8', '#f5b9a0', '#ffffff']], ['tree', 70, 10, 34, 5, [.7, 1.3]], ['lights', 26, 11, 20, 4, [.9, 1.2]], ['auto', 60, 10, 30, 6, [.9, 1.3], ['#ffd23f', '#3f8fe0', '#ff6a4d', '#57c27a', '#ffffff', '#f07ab0']], ['cloud', 50, 30, 90, 14, [.8, 2], null, [50, 80]]],
    track: [flat(70), climb(100, .62, .4), drop(80, .82), event('block', flat(100), 'bus'), loop(-1), flat(30, .3), event('chase', hill(240, .2, .6), 'car'), climb(70, .5, -.6), drop(70, .62), hill(90, .5, -.4), flat(90, .4), hill(110, .33, -.4), flat(110, .2), flat(130)],
    tune: { bpm: 132, bass: [0, 7, 9, 5], notes: [0, 2, 4, 7, 4, null, 7, 9, 12, 9, 7, 4, 2, 4, 0, null], root: 277, wave: 'triangle' },
  },
  {
    id: 'space', exit: 'wall', name: 'Космос', color: '#c2327c', sky: ['#070b2b', '#2c3f94'], fog: '#1b2866', far: 260, stars: true,
    rail: '#37e6d4', tie: '#ff5fa8', mobs: ['meteor', 'ufo', 'octopus'], boss: 'octopus', bossName: 'Космический осьминог',
    items: [['planetA', 22, 40, 90, 24, [.7, 2], null, [-40, 45]], ['planetB', 22, 36, 90, 20, [.7, 2], null, [-40, 45]], ['cheese', 20, 28, 80, 18, [.6, 1.7], null, [-35, 40]], ['rock', 130, 14, 60, 11, [.5, 1.9], null, [-30, 34]], ['rocket', 26, 18, 50, 13, [.7, 1.4], null, [-20, 26]]],
    track: [flat(70), climb(80, .65, .5), drop(70, .8, -.4), screw(1), ...CAVE, loop(1), event('chase', hill(240, .22, -.6), 'ufo'), hill(90, .5, .4), flat(80, -.3), hill(110, .38, .3), flat(110, -.3), flat(130)],
    tune: { bpm: 116, bass: [0, 8, 3, 10], notes: [0, 7, 12, 7, 3, 7, 15, 12, 8, 12, 7, 3, 10, 7, 5, null], root: 233, wave: 'sine' },
  },
];

function buildWorld(def) {
  const g = new THREE.Group(), track = new Track(def.track, def.exit), rnd = mulberry(def.id.length * 97 + 11), F = newFrame();
  const M4 = THREE.Matrix4, V = THREE.Vector3, m = new M4(), q = new THREE.Quaternion(), YUP = new V(0, 1, 0);
  const inst = (geo, mat, list, tints) => {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); im.frustumCulled = false;
    list.forEach((x, i) => { im.setMatrixAt(i, x); if (tints) im.setColorAt(i, new THREE.Color(tints[i % tints.length])); });
    im.count = list.length; g.add(im); return im;
  };

  // небо: купол с переходом цвета, едет вместе с камерой
  const dome = new THREE.SphereGeometry(300, 24, 16), top = new THREE.Color(def.sky[0]), low = new THREE.Color(def.sky[1]), fog = new THREE.Color(def.fog), col = [];
  for (let i = 0; i < dome.attributes.position.count; i++) {
    const y = dome.attributes.position.getY(i) / 300, c = new THREE.Color();
    if (y < .06) c.copy(fog); else if (y < .25) c.lerpColors(fog, low, (y - .06) / .19); else c.lerpColors(low, top, Math.min(1, (y - .25) / .6));
    col.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const sky = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -2; sky.frustumCulled = false; g.add(sky);
  if (def.stars) {
    const p = []; for (let i = 0; i < 900; i++) { const v = new V(rnd() - .5, rnd() - .5, rnd() - .5).normalize().multiplyScalar(290); p.push(v.x, v.y, v.z); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const pts = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 2.6, sizeAttenuation: false, fog: false, depthWrite: false })); pts.renderOrder = -1; pts.frustumCulled = false; sky.add(pts);
  }
  if (def.floor) {
    const size = 5000, f = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshLambertMaterial({ map: canvasTex(floors[def.floor], size / def.tile) }));
    f.rotation.x = -Math.PI / 2; f.position.z = -1000; g.add(f);
  }

  // рельсы
  const pos = [], idx = [], N = track.P.length, step = 2, cs = [[-.16, -.16], [.16, -.16], [.16, .16], [-.16, .16]];
  for (const lat of [-.9, .9]) for (let i = 0; i < N; i += step) {
    const b = pos.length / 3;
    for (const [x, y] of cs) { const p = track.P[i].clone().addScaledVector(track.R[i], lat + x).addScaledVector(track.U[i], y - .12); pos.push(p.x, p.y, p.z); }
    const hole = track.gap && i * track.ds > track.gap[0] && i * track.ds < track.gap[1];
    if (i + step < N && !hole) for (let j = 0; j < 4; j++) { const a = b + j, c = b + (j + 1) % 4; idx.push(a, c, a + 4, c, c + 4, a + 4); }
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
  const rails = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: def.rail, emissive: def.rail, emissiveIntensity: .25, side: THREE.DoubleSide })); rails.frustumCulled = false; g.add(rails);
  const ties = [], posts = [];
  for (let s = 0; s < track.total; s += 2.4) {
    if (track.gap && s > track.gap[0] && s < track.gap[1]) continue;
    track.at(s, F); m.makeBasis(F.r, F.u, F.d.clone().negate()).setPosition(F.p.clone().addScaledVector(F.u, -.42)); ties.push(m.clone());
    if (def.floor && Math.round(s / 2.4) % 6 === 0 && !track.inLoop(s, 0, 0)) posts.push(new M4().compose(new V(F.p.x, F.p.y / 2 - .4, F.p.z), new THREE.Quaternion(), new V(.45, F.p.y - .6, .45)));
  }
  inst(new THREE.BoxGeometry(2.6, .25, .7), new THREE.MeshLambertMaterial({ color: def.tie }), ties);
  inst(new THREE.CylinderGeometry(1, 1.3, 1, 8), new THREE.MeshLambertMaterial({ color: def.tie }), posts);

  if (def.exit === 'ramp') { // яркий настил трамплина
    const deck = []; for (let s = track.total - RAMP; s < track.total; s += 1.6) { track.at(s, F); deck.push(m.makeBasis(F.r, F.u, F.d.clone().negate()).setPosition(F.p.clone().addScaledVector(F.u, -.2)).clone()); }
    inst(new THREE.BoxGeometry(5, .2, 1.6), new THREE.MeshLambertMaterial({ color: '#ffffff' }), deck, ['#ffd23f', '#ffd23f', '#ff4d3d', '#ff4d3d']);
  }
  // декорации вдоль трассы
  for (const [name, count, near, farD, r, scale, tints, heights] of def.items) {
    const k = new Models.Kit(0); props[name](k, rnd);
    const list = [];
    for (let i = 0, tries = 0; i < count && tries < count * 8; tries++) {
      track.at((i + rnd()) / count * track.total, F);
      const side = rnd() < .5 ? -1 : 1, dist = near + rnd() * (farD - near), sc = scale[0] + rnd() * (scale[1] - scale[0]);
      const h = Math.hypot(F.d.x, F.d.z) || 1, x = F.p.x - F.d.z / h * side * dist, z = F.p.z + F.d.x / h * side * dist;
      const y = !heights ? 0 : heights[0] + rnd() * (heights[1] - heights[0]) + (def.floor ? 0 : F.p.y);
      if (!track.clear(x, y, z, r * sc + 4, !heights)) continue;
      const face = Math.atan2(F.p.x - x, F.p.z - z);
      q.setFromAxisAngle(YUP, face + (rnd() - .5) * .7);
      if (!def.floor) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - .5) * .8, 0, (rnd() - .5) * .8)));
      list.push(new M4().compose(new V(x, y, z), q, new V(sc, sc, sc))); i++;
    }
    inst(k.geometry(), Models.mat, list, tints);
  }
  if (def.bubbles) {
    const list = [];
    for (let i = 0; i < 260; i++) { track.at(rnd() * track.total, F); const s = .4 + rnd() * 1.8, side = rnd() < .5 ? -1 : 1; list.push(new M4().compose(new V(F.p.x + side * (6 + rnd() * 26), 3 + rnd() * 45, F.p.z + (rnd() - .5) * 20), new THREE.Quaternion(), new V(s, s, s))); }
    inst(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshPhongMaterial({ color: '#d8fbff', specular: '#ffffff', shininess: 90, transparent: true, opacity: .38, depthWrite: false }), list);
  }
  // кольца и финиш
  const gk = new Models.Kit(); gates[def.id](gk);
  const gl = [], gateAt = [];
  for (let s = 120; s < track.finish; s += 145) if (!track.inLoop(s, 14, 14) && !track.inEvent(s, 8, 12)) { track.at(s, F); if (def.floor && F.p.y < 9.5) { m.makeBasis(F.r, F.u, F.d.clone().negate()); m.scale(new V(.62, .62, .62)); } else m.makeBasis(F.r, F.u, F.d.clone().negate()); gl.push(m.clone().setPosition(F.p.clone().addScaledVector(F.u, F.p.y < 9.5 && def.floor ? 1.6 : 0))); gateAt.push(s); }
  inst(gk.geometry(), Models.mat, gl);
  const fk = new Models.Kit();
  for (const s of [-1, 1]) fk.c('#ffffff', s * 5.5, 3, 0, .5, 15).s('#ffd23f', s * 5.5, 11, 0, 1);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) fk.b((i + j) % 2 ? '#ffffff' : '#241c28', -5 + i * .91, 9.6 - j * .91, 0, .91, .91, .4);
  const fin = fk.mesh(); track.at(track.finish - 6, F); fin.quaternion.setFromRotationMatrix(m.makeBasis(F.r, F.u, F.d.clone().negate())); fin.position.copy(F.p); g.add(fin);

  // звёздочки на рельсах
  const starAt = [];
  for (let s = 90; s < track.finish - 20;) { const n = 5; for (let i = 0; i < n; i++) starAt.push(s + i * 5); s += 70 + rnd() * 30; }
  for (const [a, b] of track.loops) for (let s = a + 18; s < b - 12; s += 7) if (!starAt.some(x => Math.abs(x - s) < 4)) starAt.push(s);
  starAt.sort((a, b) => a - b);
  const stars = inst(Models.starGeo, new THREE.MeshLambertMaterial({ color: '#ffd52e', emissive: '#ff9d00', emissiveIntensity: .55 }), starAt.map(() => new M4().makeScale(0, 0, 0)));
  return { def, group: g, track, sky, stars, starAt, fog: new THREE.Fog(def.fog, def.far * .3, def.far) };
}

// ---------- выход в следующий мир: портал, а перед ним стена из блоков ----------
const bricks = {
  library(k) { k.b('#ffffff', 0, 0, 0, 3.1, 1.9, 2.4, .2).b('#f2e4c4', 0, 0, -.15, 2.9, 1.4, 2.5).b('#ffd34d', -.95, 0, 1.2, .25, 1.9, .1).b('#ffd34d', .95, 0, 1.2, .25, 1.9, .1); },
  space(k) { k.b('#ffd84d', 0, 0, 0, 3.1, 1.95, 2.4, .25).s('#dfa022', -.8, .3, 1.15, .42, .42, .12).s('#dfa022', .6, -.35, 1.15, .55, .5, .12).s('#dfa022', .9, .55, 1.15, .22, .22, .1); },
};
function buildExit(world, next) {
  const g = new THREE.Group(), tr = world.track, F = newFrame(), m = new THREE.Matrix4();
  const face = s => { tr.at(s, F); return m.makeBasis(F.r, F.u, F.d.clone().negate()); };
  // портал закручен цветами следующего мира
  const tex = canvasTex(c => {
    c.fillStyle = next.fog; c.fillRect(0, 0, 256, 256); c.lineCap = 'round'; c.lineWidth = 15;
    for (let a = 0; a < 6; a++) { c.strokeStyle = [next.sky[0], next.color, '#ffffff'][a % 3]; c.beginPath(); for (let i = 0; i < 40; i++) { const q = a / 6 * TAU + i * .1, d = 22 + i * 2.9; c.lineTo(128 + Math.cos(q) * d, 128 + Math.sin(q) * d); } c.stroke(); }
  }, 1);
  const portal = new THREE.Group(), disc = new THREE.Mesh(new THREE.CircleGeometry(13, 40), new THREE.MeshBasicMaterial({ map: tex, fog: false, side: THREE.DoubleSide }));
  const k = new Models.Kit(); k.t('#ffffff', 0, 0, .2, 13.2, 1).t(next.rail, 0, 0, .6, 14.6, .6, undefined, 1.4);
  for (let i = 0; i < 12; i++) k.s('#ffd23f', Math.cos(i / 12 * TAU) * 13.6, Math.sin(i / 12 * TAU) * 13.6, 1.3, .9, .9, .9, undefined, 1.4);
  portal.add(disc, k.mesh()); portal.quaternion.setFromRotationMatrix(face(tr.portalAt)); portal.position.copy(F.p).addScaledVector(F.u, 3); g.add(portal);
  let wall = null, blocks = [];
  if (tr.exit === 'wall') {
    const b = new Models.Kit(); bricks[world.def.id](b);
    face(tr.exitAt); const q = new THREE.Quaternion().setFromRotationMatrix(m), low = world.def.floor ? -F.p.y : -14, tint = world.def.id === 'library' ? BOOKS : ['#ffffff', '#ffe9b0', '#ffd9a0'];
    for (let y = low + 1, row = 0; y < 21; y += 2, row++) for (let x = -7; x <= 7; x++)
      blocks.push({ p: F.p.clone().addScaledVector(F.r, x * 3.2 + (row % 2) * 1.6).addScaledVector(F.u, y), q: q.clone(), v: new THREE.Vector3(), axis: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(), spin: 3 + Math.random() * 7 });
    wall = new THREE.InstancedMesh(b.geometry(), Models.mat, blocks.length); wall.frustumCulled = false;
    blocks.forEach((o, i) => { wall.setMatrixAt(i, m.compose(o.p, o.q, new THREE.Vector3(1, 1, 1))); wall.setColorAt(i, new THREE.Color(tint[(i * 7 + (i / 15 | 0) * 3) % tint.length])); });
    g.add(wall);
  }
  const one = new THREE.Vector3(1, 1, 1), dq = new THREE.Quaternion();
  return {
    group: g, broken: false,
    smash(p, d) { this.broken = true; for (const o of blocks) { const away = o.p.clone().sub(p), n = Math.max(1.5, away.length()); o.v.copy(away.divideScalar(n)).multiplyScalar(150 / (n + 3)).addScaledVector(d, 330 / (n + 5)); o.v.y += 6; } },
    update(dt) {
      disc.rotation.z -= dt * 2.5; if (!this.broken || !wall) return;
      blocks.forEach((o, i) => { o.v.y -= 26 * dt; o.p.addScaledVector(o.v, dt); o.q.premultiply(dq.setFromAxisAngle(o.axis, o.spin * dt)); wall.setMatrixAt(i, m.compose(o.p, o.q, one)); });
      wall.instanceMatrix.needsUpdate = true;
    },
    dispose() { g.traverse(x => { x.geometry?.dispose(); if (x.isInstancedMesh) x.dispose(); }); tex.dispose(); disc.material.dispose(); },
  };
}
