// Модели: всё собирается из простых фигур в одну геометрию с цветами вершин.
const TAU = Math.PI * 2;

const Models = (() => {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  // Конструктор: складывает фигуры и склеивает их в одну геометрию
  class Kit {
    constructor(lod = 1) { this.parts = []; this.lod = lod; }
    add(geo, color, x, y, z, sx, sy, sz, rot = [0, 0, 0], glow = 1) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
        new THREE.Vector3(sx, sy, sz));
      this.parts.push({ geo, color: new THREE.Color(color).multiplyScalar(glow), m });
      return this;
    }
    // шар / эллипсоид
    s(c, x, y, z, rx, ry = rx, rz = rx, rot, glow) {
      return this.add(this.lod ? BALL : BALL_LOW, c, x, y, z, rx, ry, rz, rot, glow);
    }
    // брусок (r > 0 даёт скруглённые края)
    b(c, x, y, z, w, h, d, r = 0, rot, glow) {
      return r ? this.add(roundBox(w, h, d, r), c, x, y, z, 1, 1, 1, rot, glow)
               : this.add(BOX, c, x, y, z, w, h, d, rot, glow);
    }
    // цилиндр, конус, кольцо
    c(c, x, y, z, r, h, rot, glow) { return this.add(CYL, c, x, y, z, r, h, r, rot, glow); }
    k(c, x, y, z, r, h, rot, glow) { return this.add(CONE, c, x, y, z, r, h, r, rot, glow); }
    t(c, x, y, z, r, tube, rot, glow) { return this.add(new THREE.TorusGeometry(r, tube, 8, 28), c, x, y, z, 1, 1, 1, rot, glow); }
    geometry() {
      const pos = [], nor = [], col = [], idx = [];
      const v = new THREE.Vector3(), nm = new THREE.Matrix3();
      let base = 0;
      for (const { geo, color, m } of this.parts) {
        const p = geo.attributes.position, n = geo.attributes.normal;
        nm.getNormalMatrix(m);
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(v.x, v.y, v.z);
          v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
          col.push(color.r, color.g, color.b);
        }
        for (let i = 0; i < geo.index.count; i++) idx.push(geo.index.getX(i) + base);
        base += p.count;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      return g;
    }
    mesh() { return new THREE.Mesh(this.geometry(), mat); }
  }

  const BALL = new THREE.SphereGeometry(1, 20, 14);
  const BALL_LOW = new THREE.SphereGeometry(1, 10, 7);
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
  const CONE = new THREE.ConeGeometry(1, 1, 12);

  function roundBox(w, h, d, r) {
    const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal;
    const half = [w / 2, h / 2, d / 2], a = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i); q.set(0, 0, 0);
      ['x', 'y', 'z'].forEach((k, j) => {
        const inner = half[j] - r, sign = Math.sign(a[k]);
        if (Math.abs(a[k]) > half[j] - 1e-4) q[k] = sign;
        a[k] = sign * inner;
      });
      q.normalize(); a.addScaledVector(q, r);
      p.setXYZ(i, a.x, a.y, a.z); n.setXYZ(i, q.x, q.y, q.z);
    }
    return g;
  }

  // ---------- мордочки ----------
  const INK = '#1d1420', WHITE = '#ffffff';

  function angryEyes(k, x, y, z, r, brow = INK) {
    for (const s of [-1, 1]) {
      k.s(WHITE, s * x, y, z, r, r * 1.1, r * .7);
      k.s(INK, s * x * .86, y - r * .08, z + r * .55, r * .48, r * .56, r * .3);
      k.s(WHITE, s * x * .86 + r * .16, y + r * .18, z + r * .82, r * .15);
      k.b(brow, s * x, y + r * 1.0, z + r * .4, r * 2.3, r * .5, r * .6, r * .2, [0, 0, s * .45]);
    }
  }
  function mouth(k, y, z, w, h, teeth = 5) {
    k.s('#7a1226', 0, y, z, w, h, .22);
    k.s('#ff6f86', 0, y - h * .45, z + .1, w * .55, h * .42, .16);
    for (let i = 0; i < teeth; i++) {
      const x = (i - (teeth - 1) / 2) / (teeth / 2) * w * .8;
      const e = Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) * h;
      k.k(WHITE, x, y + e * .72, z + .2, w * .13, h * .6, [Math.PI, 0, 0]);
    }
  }

  // Общая заготовка хищника: большая голова, тело позади, четыре лапы
  function beast(k, { fur, light, dark, earIn, round = true }) {
    k.s(fur, 0, 1.25, -1.1, 1.0, .95, 1.4).s(light, 0, .95, -.7, .8, .7, 1);
    for (const s of [-1, 1]) {
      k.c(fur, s * .62, .45, -.2, .32, .9).s(light, s * .62, .14, -.02, .38, .22, .46);
      k.c(fur, s * .62, .45, -1.9, .32, .9);
      if (round) k.s(fur, s * .92, 2.95, .1, .4, .42, .24).s(earIn, s * .92, 2.93, .26, .24, .26, .14);
      for (const i of [-1, 0, 1]) k.k(WHITE, s * .62 + i * .2, .12, .42, .07, .24, [Math.PI / 2, 0, 0]);
    }
    k.s(fur, 0, 2.05, .2, 1.25, 1.1, 1.0);
    k.s(light, -.36, 1.72, 1.0, .5, .4, .4).s(light, .36, 1.72, 1.0, .5, .4, .4);
    k.s(dark, 0, 2.02, 1.36, .24, .17, .16);
    mouth(k, 1.32, 1.0, .62, .38);
    angryEyes(k, .48, 2.42, 1.0, .3, dark);
  }

  const mobs = {
    tiger(k) {
      beast(k, { fur: '#ff8a1f', light: '#fff3df', dark: INK, earIn: '#ffd3bd' });
      k.b(INK, 0, 3.02, .55, .16, .5, .3, .05, [-.5, 0, 0]);
      for (const s of [-1, 1]) {
        k.b(INK, s * .34, 2.98, .5, .14, .42, .3, .05, [-.5, 0, s * -.3]);
        for (const y of [1.75, 2.1]) k.b(INK, s * 1.17, y, .5, .3, .13, .5, .05, [0, s * -.5, s * .2]);
      }
      for (let i = 0; i < 4; i++) k.t(INK, 0, 1.25, -.5 - i * .42, .97 - i * .06, .07);
      k.c('#ff8a1f', 0, 2.1, -2.6, .16, 1.6, [-.4, 0, 0]).s(INK, 0, 2.95, -2.9, .24);
    },
    lion(k) {
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * TAU;
        k.s(i % 2 ? '#a8431b' : '#c65a1e', Math.cos(a) * 1.35, 2.1 + Math.sin(a) * 1.25, -.1, .52, .52, .5);
      }
      beast(k, { fur: '#ffc247', light: '#fff0c9', dark: '#5a2412', earIn: '#ff9f80' });
      k.c('#ffc247', 0, 2, -2.6, .13, 1.7, [-.4, 0, 0]).s('#a8431b', 0, 2.9, -2.95, .34);
    },
    bear(k) {
      beast(k, { fur: '#8a5433', light: '#e2b98c', dark: '#2a1610', earIn: '#e2b98c' });
      k.s('#7a482b', 0, 3.0, .1, .5, .25, .4);
    },
    shark(k) {
      const c = '#3f7fb5';
      k.s(c, 0, 1.7, -.6, 1.25, 1.15, 2.3).s('#eaf6fb', 0, 1.35, -.35, 1.08, .92, 2.05);
      k.k(c, 0, 3.2, -.9, .75, 1.5, [-.35, 0, 0]);
      for (const s of [-1, 1]) {
        k.k(c, s * 1.55, 1.35, -.6, .5, 1.6, [0, 0, s * -1.9]);
        k.k(c, 0, 1.7 + s * .7, -3.1, .4, 1.6, [-.6 * s + (s < 0 ? Math.PI : 0), 0, 0]);
        for (const i of [0, 1, 2]) k.b('#2b5f8c', s * (1.19 - i * .02), 1.8, .2 - i * .28, .1, .5, .08, .03);
      }
      k.s('#7a1226', 0, 1.18, 1.18, .82, .5, .4);
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * .22, e = Math.sqrt(1 - (x / .85) ** 2);
        k.k(WHITE, x, 1.2 + .4 * e, 1.52 - Math.abs(x) * .25, .12, .32, [Math.PI, 0, 0]);
        k.k(WHITE, x, 1.12 - .4 * e, 1.48 - Math.abs(x) * .25, .1, .26);
      }
      angryEyes(k, .58, 2.18, 1.0, .3, '#23496b');
    },
    dino(k) {
      const c = '#58b947', d = '#2f7f38', l = '#e9f5a6';
      k.s(c, 0, 1.6, -.7, 1.0, 1.35, 1.1).s(l, 0, 1.45, -.2, .75, 1.1, .75);
      k.s(c, 0, 1.0, -2, .6, .55, 1.3).s(c, 0, .9, -3.2, .32, .3, .9);
      k.b(c, 0, 3.25, .25, 1.75, 1.25, 1.7, .4).b(c, 0, 2.95, 1.25, 1.5, .75, 1.3, .3);
      k.b('#7a1226', 0, 2.5, 1.05, 1.25, .5, 1.3, .15).b(d, 0, 2.15, 1.0, 1.4, .35, 1.6, .15);
      for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * .23;
        k.k(WHITE, x, 2.5, 1.8, .1, .34, [Math.PI, 0, 0]);
        k.k(WHITE, x, 2.38, 1.72, .09, .26);
      }
      for (const s of [-1, 1]) {
        k.s(INK, s * .3, 3.2, 1.88, .09);
        k.s(c, s * .7, .75, -.6, .5, .75, .6).b(d, s * .7, .16, -.2, .65, .32, 1, .12);
        k.c(c, s * .85, 1.95, .3, .15, .8, [1.1, 0, 0]).s(d, s * .85, 1.75, .68, .19);
      }
      for (let i = 0; i < 5; i++) k.k('#ffb52e', 0, 4.05 - i * .62 - (i > 1 ? .2 : 0), -.35 - i * .5, .26, .6, [-.5 - i * .15, 0, 0]);
      angryEyes(k, .5, 3.72, .85, .32, d);
    },
    book(k) {
      const c = '#c8283c';
      for (const s of [-1, 1]) {
        k.b(c, s * 1.15, 2.0, 0, 2.4, 2.9, .22, .08, [0, s * -.35, 0]);
        k.b('#fff6dc', s * 1.08, 2.0, .28, 2.1, 2.6, .34, .08, [0, s * -.35, 0]);
        for (let i = 0; i < 4; i++) k.k(WHITE, s * (.25 + i * .42), 1.62, .62 + i * .12, .19, .5, [Math.PI, 0, 0]);
        for (let i = 0; i < 4; i++) k.k(WHITE, s * (.25 + i * .42), .92, .6 + i * .12, .17, .42);
        k.b('#7a1226', s * .95, 1.25, .5, 1.8, .85, .12, .05, [0, s * -.35, 0]);
        k.b('#ffcf3f', s * 2.1, 3.2, .3, .5, .5, .5, .1, [0, s * -.35, 0]);
      }
      k.b('#ff5f7a', 0, .75, .85, .55, .16, 1.2, .07, [.5, 0, 0]);
      angryEyes(k, .75, 2.65, .75, .42, c);
    },
    sock(k) {
      const a = '#ff5d9e', b = '#fff2f7';
      for (let i = 0; i < 6; i++) k.c(i % 2 ? b : a, 0, 3.75 - i * .42, -.4, .82 + i * .02, .43);
      k.c('#38bfc2', 0, 4.05, -.4, .95, .4);
      k.s(a, 0, 1.25, -.2, .95, .95, 1.0).s(a, 0, 1.0, .7, .95, .85, 1.2).s('#38bfc2', 0, 1.0, 1.25, .88, .8, .85);
      mouth(k, .95, 2.0, .65, .42, 4);
      angryEyes(k, .48, 2.35, .4, .4, '#38bfc2');
      for (const s of [-1, 1]) k.s('#38bfc2', s * 1.15, 1.9, .1, .28);
    },
    dust(k) {
      const g = ['#8d86a3', '#a59dbd', '#756e8c'];
      k.s(g[0], 0, 1.7, 0, 1.25);
      for (let i = 0; i < 54; i++) { // шарик-ёжик из пыли
        const y = 1 - 2 * (i + .5) / 54, r = Math.sqrt(1 - y * y), t = i * 2.399963;
        const v = new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r);
        if (v.z > .72) continue;
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v));
        k.k(g[i % 3], v.x * 1.4, 1.7 + v.y * 1.4, v.z * 1.4, .34, .95, [e.x, e.y, e.z]);
      }
      mouth(k, 1.2, 1.12, .6, .36);
      angryEyes(k, .46, 2.05, 1.02, .38, '#4a4460');
      k.b('#ffcf3f', .9, 2.9, .5, .5, .5, .12, .05, [0, 0, .5]);
    },
    car(k) {
      const c = '#e8372c';
      k.b(c, 0, 1.1, -.4, 2.7, 1.15, 4, .35).b('#9fe3f5', 0, 2.05, -.7, 2.1, 1.0, 2, .3).b(c, 0, 2.6, -.8, 2.0, .22, 1.8, .1);
      for (const s of [-1, 1]) for (const z of [.8, -1.7])
        k.c('#241c28', s * 1.3, .5, z, .58, .45, [0, 0, Math.PI / 2]).c('#f3f3f3', s * 1.52, .5, z, .27, .08, [0, 0, Math.PI / 2]);
      k.b('#241c28', 0, .85, 1.6, 1.9, .62, .2, .1);
      for (let i = 0; i < 6; i++) k.k(WHITE, (i - 2.5) * .3, 1.0, 1.75, .15, .38, [Math.PI, 0, 0]).k(WHITE, (i - 2.5) * .3, .68, 1.75, .13, .28);
      angryEyes(k, .82, 1.62, 1.45, .4, '#8e1712');
    },
    meteor(k) {
      const rnd = mulberry(5);
      k.s('#7a5548', 0, 1.7, 0, 1.4, 1.35, 1.3);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU;
        k.s(i % 2 ? '#8f6654' : '#684438', Math.cos(a) * 1.1, 1.7 + Math.sin(a) * 1.1, -.1 + rnd() * .3, .5 + rnd() * .2);
        k.k(i % 2 ? '#ffb01f' : '#ff5a1f', Math.cos(a) * .95, 1.7 + Math.sin(a) * .95, -2.0, .5, 2.6 + rnd() * 1.4, [-Math.PI / 2, 0, 0], 1.5);
      }
      k.s('#573629', -.75, 2.5, .85, .26, .22, .14).s('#573629', .95, 1.2, .8, .22, .2, .14);
      mouth(k, 1.15, 1.2, .6, .34, 4);
      angryEyes(k, .48, 1.95, 1.15, .36, '#3b2219');
    },
    ufo(k) {
      k.s('#b9c6d8', 0, 1.3, 0, 2.0, .5, 2.0).s('#7d8da6', 0, 1.05, 0, 1.3, .55, 1.3);
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.s(i % 2 ? '#ffd43b' : '#ff5d9e', Math.cos(a) * 1.72, 1.35, Math.sin(a) * 1.72, .2, .2, .2, undefined, 1.6); }
      k.s('#7be35a', 0, 2.2, 0, .95, .95, .85);
      for (const s of [-1, 1]) k.c('#7be35a', s * .5, 3.3, 0, .06, .8, [0, 0, s * -.35]).s('#ff5d9e', s * .64, 3.72, 0, .2);
      mouth(k, 1.85, .72, .4, .2, 3);
      angryEyes(k, .38, 2.4, .72, .33, '#2f8a2b');
    },
    octopus(k) {
      const c = '#e8457f', d = '#b52a62';
      k.s(c, 0, 2.6, -.2, 1.35, 1.5, 1.25);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU + .2, x = Math.cos(a), z = Math.sin(a);
        for (let j = 0; j < 5; j++) k.s(j % 2 ? d : c, x * (.7 + j * .36), 1.3 - Math.sin(j * .9) * .7 + (j === 4 ? .3 : 0), z * (.7 + j * .36) - .1, .42 - j * .055);
      }
      for (const [x, y] of [[-.7, 3.6], [.4, 3.85], [.95, 3.2]]) k.s('#ffd0e0', x, y, .25, .2, .2, .14);
      mouth(k, 1.75, .95, .55, .32);
      angryEyes(k, .52, 2.6, .92, .4, d);
    },
  };

  // ---------- герои (смотрят в +z) ----------
  const heroes = {
    cat: { fur: '#ff9a3d', light: '#fff4e2', cart: '#19a7a0', trim: '#ffd23f' },
    bunny: { fur: '#fbf6f4', light: '#ffc9d6', cart: '#ef4f7d', trim: '#fff2c4' },
    puppy: { fur: '#c98f5a', light: '#fff1dc', cart: '#2f7de0', trim: '#ff7f3f' },
  };

  function buildHero(id) {
    const o = heroes[id], g = new THREE.Group();
    // вагончик
    const c = new Kit();
    c.b(o.cart, 0, .85, 0, 2.7, 1.0, 3.4, .32).b(o.trim, 0, 1.32, 0, 2.86, .22, 3.56, .1).b('#4a2c23', 0, 1.36, 0, 2.2, .2, 2.8, .08);
    c.b(o.cart, 0, 1.6, -1.45, 2.4, .9, .4, .18);
    c.s(o.trim, 0, .9, -1.68, .4, .4, .12).s(o.trim, 0, .95, 1.7, .55, .4, .14).s('#fff7c9', -.85, 1.0, 1.72, .24, .24, .14, undefined, 1.4).s('#fff7c9', .85, 1.0, 1.72, .24, .24, .14, undefined, 1.4);
    for (const s of [-1, 1]) {
      c.s('#ff4c4c', s * .95, 1.0, -1.7, .2, .2, .1, undefined, 1.4);
      for (const z of [-1.05, 1.05]) c.c('#2b2431', s * 1.22, .32, z, .4, .3, [0, 0, Math.PI / 2]).c(o.trim, s * 1.4, .32, z, .18, .06, [0, 0, Math.PI / 2]);
    }
    c.b('#d8dde6', 0, 1.95, .95, 2.0, .16, .16, .06);
    // туловище
    const b = new Kit();
    b.s(o.fur, 0, 1.9, -.1, .78, .85, .68).s(o.light, 0, 1.85, .22, .55, .65, .45);
    b.t(o.cart, 0, 2.42, -.05, .52, .13, [Math.PI / 2, 0, 0]);
    // голова (начало координат в шее)
    const h = new Kit();
    h.s(o.fur, 0, .85, 0, 1.12, 1.0, .98);
    if (id === 'puppy') h.s(o.light, 0, 1.0, .5, .3, .8, .55);
    h.s(o.light, -.27, .55, .82, .38, .3, .28).s(o.light, .27, .55, .82, .38, .3, .28);
    h.s(id === 'puppy' ? INK : '#ff7d96', 0, .74, 1.08, .15, .11, .1);
    for (const s of [-1, 1]) h.add(new THREE.TorusGeometry(.17, .04, 6, 12, Math.PI), INK, s * .17, .56, 1.08, 1, 1, 1, [.15, s * .3, Math.PI]);
    h.s('#d63a5a', 0, .36, 1.0, .15, .13, .1);
    for (const s of [-1, 1]) {
      h.s(INK, s * .44, .98, .82, .22, .27, .16).s(WHITE, s * .44 + .07, 1.08, .97, .085).s(WHITE, s * .44 - .06, .88, .97, .045);
      h.s('#ff9fae', s * .76, .62, .66, .2, .13, .12);
      if (id === 'cat') {
        h.k(o.fur, s * .68, 1.85, 0, .42, .85, [0, 0, s * -.28]).k('#ffb7c0', s * .67, 1.8, .16, .26, .6, [.1, 0, s * -.28]);
        for (const j of [0, 1]) h.b('#ffffff', s * 1.05, .58 - j * .16, .75, .7, .035, .035, 0, [0, s * -.4, s * (.12 - j * .25)]);
        h.b('#d9691a', s * .3, 1.76, -.15, .13, .16, .7, .05, [0, 0, s * -.3]);
        h.b('#d9691a', s * .95, .95, -.35, .3, .13, .55, .05, [0, s * .5, 0]);
      } else if (id === 'bunny') {
        h.s(o.fur, s * .45, 2.35, -.05, .3, 1.05, .2, [0, 0, s * -.16]).s('#ffb1c4', s * .46, 2.35, .1, .17, .8, .1, [0, 0, s * -.16]);
      } else {
        h.s('#7d4a27', s * 1.08, .75, -.05, .3, .75, .48, [0, 0, s * .22]);
      }
    }
    if (id === 'cat') h.b('#d9691a', 0, 1.82, -.1, .15, .16, .8, .05);
    if (id === 'bunny') h.s('#ef4f7d', -.18, 1.78, .45, .22, .16, .1, [0, 0, .5]).s('#ef4f7d', .18, 1.78, .45, .22, .16, .1, [0, 0, -.5]).s('#fff2c4', 0, 1.78, .5, .1);
    // лапка (поднимается, когда герой радуется) и хвост
    const arm = s => { const a = new Kit(); a.s(o.fur, 0, .36, 0, .21, .5, .21).s(o.light, 0, .8, 0, .25); const m = a.mesh(); m.position.set(s * .68, 2.1, .1); return m; };
    const t = new Kit();
    if (id === 'bunny') t.s(WHITE, 0, .1, 0, .42);
    else for (let i = 0; i < 6; i++) t.s(id === 'cat' ? (i === 5 ? o.light : i % 2 ? '#d9691a' : o.fur) : '#7d4a27', Math.sin(i * .5) * .22, i * .27, -Math.sin(i * .55) * .22, .2 - (id === 'puppy' ? i * .015 : 0), .24, .2);
    const head = h.mesh(), tail = t.mesh(), body = new THREE.Group(), armL = arm(-1), armR = arm(1);
    head.position.set(0, 2.35, 0); tail.position.set(0, 1.85, -.85);
    body.add(b.mesh(), head, tail, armL, armR);
    g.add(c.mesh(), body);
    g.userData = { head, tail, body, armL, armR };
    return g;
  }

  const cache = {};
  function buildMob(id) {
    if (!cache[id]) { const k = new Kit(); mobs[id](k); cache[id] = k.geometry(); }
    return new THREE.Mesh(cache[id], mat);
  }

  const starGeo = (() => {
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i % 2 ? .48 : 1; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    return new THREE.ExtrudeGeometry(sh, { depth: .3, bevelEnabled: true, bevelSize: .1, bevelThickness: .1, bevelSegments: 1 }).translate(0, 0, -.15);
  })();

  return { shared: g => g === starGeo || Object.values(cache).includes(g), Kit, mat, buildHero, buildMob, starGeo, heroes };
})();

// Повторяемый генератор случайных чисел
function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
