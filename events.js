// Приключения на трассе. Каждое описано своей функцией: она строит объекты и возвращает
// { group, update(dt), limit(v), tap(), push(power), hint(), front(), dispose() } - всё, кроме group и update, необязательно.
// env - то, что даёт game.js: g, world, cart, hero, burst, say, bar, hurt, shake, hard, project.
const Events = (() => {
  const V = THREE.Vector3, ONE = new V(1, 1, 1), YAX = new V(0, 1, 0), ZAX = new V(0, 0, 1), m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new V();
  const basis = F => new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(F.r, F.u, F.d.clone().negate()));
  const at = (env, s) => env.world.track.at(s, newFrame());
  const spot = (F, lat, h, fwd = 0) => F.p.clone().addScaledVector(F.r, lat).addScaledVector(F.u, h).addScaledVector(F.d, fwd);

  // Обломки: много копий одной детали, которые разлетаются
  class Debris {
    constructor(geo, points, quat, tints, material = Models.mat) {
      this.mesh = new THREE.InstancedMesh(geo, material, points.length); this.mesh.frustumCulled = false; this.live = false; this.t = 0;
      this.list = points.map(p => ({ p, q: quat.clone(), v: new V(), a: new V(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(), w: 3 + Math.random() * 8 }));
      this.list.forEach((o, i) => { this.mesh.setMatrixAt(i, m.compose(o.p, o.q, ONE)); if (tints) this.mesh.setColorAt(i, new THREE.Color(tints[i * 7 % tints.length])); });
    }
    explode(from, dir, power = 1) { this.live = true; this.mesh.visible = true; for (const o of this.list) { const d = o.p.clone().sub(from), n = Math.max(1.5, d.length()); o.v.copy(d.divideScalar(n)).multiplyScalar(12 * power + Math.random() * 8).addScaledVector(dir, (14 + Math.random() * 22) * power); o.v.y += 7 * power; } }
    update(dt) {
      if (!this.live) return; this.t += dt; if (this.t > 4) { this.live = this.mesh.visible = false; return; }
      this.list.forEach((o, i) => { o.v.y -= 26 * dt; o.p.addScaledVector(o.v, dt); o.q.premultiply(q.setFromAxisAngle(o.a, o.w * dt)); this.mesh.setMatrixAt(i, m.compose(o.p, o.q, ONE)); }); this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------- преграда: тележка тормозит, её надо растыкать ----------
  function barrier(env, B, name, { onHit, onBreak }) {
    const hp = env.hard ? 8 : 5; let left = hp, seen = false;
    return {
      B, get broken() { return left <= 0; }, get near() { return env.g.s > B - 75 && left > 0; },
      limit(speed) { return this.near ? Math.min(speed, Math.max(0, B - 10 - env.g.s) * 1.9) : speed; },
      watch() { if (!seen && this.near) { seen = true; env.say(name + '!', undefined, 0, 'mid'); env.bar(name, 1); } },
      tap() {
        if (env.g.s < B - 32 || left <= 0) return false;
        left--; env.bar(name, left / hp); Sound.knock(); env.shake(.35); env.hero.userData.cheer = .4; onHit(hp - left);
        if (left <= 0) { env.bar(null); Sound.boom(); env.shake(1); env.g.push = 18; env.g.stars += 5; env.hud(); env.say('Бабах!', undefined, 0, 'mid hot'); onBreak(); }
        return true;
      },
      hint() { return env.g.s > B - 32 && left === hp ? { p: this.p } : null; },
    };
  }

  // Шкаф падает поперёк рельсов / автобус выезжает на рельсы
  function block(env, e) {
    const B = e.a + 62, F = at(env, B), Q = basis(F), group = new THREE.Group(), bus = e.kind === 'bus', k = new Models.Kit(0);
    const low = -Math.min(F.p.y, 6);
    if (bus) {
      k.b('#f0a81c', 0, 5.6, 0, 23, 8.6, 7, 1.2).b('#ffffff', 0, 9.9, 0, 21, .7, 6.4, .3).b('#d8432f', 0, 3.2, 0, 23.2, 1, 7.2, .3);
      for (let i = 0; i < 5; i++) for (const z of [3.55, -3.55]) k.b('#8fd8ef', -8.6 + i * 4.3, 7.2, z, 3.3, 2.7, .15, .06);
      for (const x of [-7, 7]) for (const z of [3.2, -3.2]) k.c('#26222c', x, 1.6, z, 1.7, 1, [Math.PI / 2, 0, 0]).c('#e8e8ee', x, 1.6, z * 1.16, .8, .3, [Math.PI / 2, 0, 0]);
    } else { const s = new Models.Kit(0); props.shelf(s, mulberry(4)); for (const p of s.parts) k.parts.push({ ...p, m: new THREE.Matrix4().makeTranslation(7, 0, 0).multiply(new THREE.Matrix4().makeScale(.66, .66, .66)).multiply(p.m) }); }
    const o = k.mesh(); o.position.copy(spot(F, bus ? 60 : 15, low)); o.quaternion.copy(Q); group.add(o);
    const bk = new Models.Kit(0); bk.b('#ffffff', 0, 0, 0, bus ? 1.6 : 2.4, bus ? 1.6 : .8, bus ? .6 : 1.8, .15);
    const pts = []; for (let i = 0; i < 70; i++) pts.push(spot(F, (Math.random() - .5) * 20, low + Math.random() * 10, (Math.random() - .5) * 4));
    const bits = new Debris(bk.geometry(), pts, Q, bus ? ['#f0a81c', '#8fd8ef', '#d8432f', '#ffffff'] : BOOKS); bits.mesh.visible = false; group.add(bits.mesh);
    let t = 0, landed = false, punch = 0;
    const b = barrier(env, B, bus ? 'Автобус' : 'Шкаф', { onHit() { punch = 1; env.burst(spot(F, (Math.random() - .5) * 6, 3, -4), 10, .4, 12); }, onBreak() { o.visible = false; bits.explode(env.cart.position, F.d); env.burst(spot(F, 0, 3), 50, .6, 18); } });
    b.p = spot(F, 0, 3);
    return Object.assign(b, {
      group,
      update(dt) {
        b.watch(); bits.update(dt); punch = Math.max(0, punch - dt * 5); if (env.g.s < B - 72) return;
        t += dt; const x = Math.min(1, t / 1.15);
        if (bus) { o.position.copy(spot(F, 60 * (1 - x) ** 2, low)); o.quaternion.copy(Q).multiply(q.setFromAxisAngle(ZAX, punch * .06 - (1 - x) * .06)); }
        else o.quaternion.copy(Q).multiply(q.setFromAxisAngle(ZAX, Math.PI / 2 * x * x + punch * .06));
        if (x === 1 && !landed) { landed = true; Sound.bump(); env.shake(1); env.burst(spot(F, 0, 0, -3), 25, .4, 12); }
      },
    });
  }

  // Огромная стиральная машина: разбить дверцу и проехать сквозь крутящийся барабан
  function washer(env, e) {
    const B = e.a + 62, L = 62, F = at(env, B), Q = basis(F), group = new THREE.Group(), base = -F.p.y, C = 4, R = 8.4;
    const k = new Models.Kit(), W = '#ffffff', top = 25;
    for (const s of [-1, 1]) k.b(W, s * 12.4, (top + base) / 2, -L / 2, 8, top - base, L, .8);
    k.b(W, 0, (top + C + R) / 2, -L / 2, 18, top - C - R, L - .4).b(W, 0, (base + C - R) / 2, -L / 2, 18, Math.max(.4, C - R - base), L - .4);
    for (const z of [.05, -L - .05]) k.add(new THREE.RingGeometry(R, 13, 40), W, 0, C, z, 1, 1, 1, [0, z < 0 ? Math.PI : 0, 0]).t('#9fb4c2', 0, C, z, R + .5, .9);
    k.b('#d5e9ee', 0, 21.4, .3, 29, 4.6, .8, .2).b('#37bfc7', -8.5, 21.4, .8, 8, 2.8, .5, .2).c('#ff6f91', 9.5, 21.4, .9, 1.6, 1, [Math.PI / 2, 0, 0]).b('#2a1622', 1.5, 21.4, .8, 5.4, 2, .3, .1);
    for (let i = 0; i < 3; i++) k.s('#5dff9b', .2 + i * 1.3, 21.4, 1, .36, .36, .15, undefined, 1.6);
    const body = k.mesh(); body.position.copy(F.p); body.quaternion.copy(Q); group.add(body);
    // барабан
    const drum = new THREE.Group(), tex = canvasTex(c => { c.fillStyle = '#aebfca'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#7f95a4'; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.beginPath(); c.arc(32 + x * 64, 32 + y * 64 , 12, 0, 7); c.fill(); } }, 1); tex.repeat.set(8, 9);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 40, 1, true).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex, side: THREE.BackSide, emissive: '#5a7f8c', emissiveIntensity: .5 }));
    const inn = new Models.Kit(0), CL = ['#ff6f91', '#ffd23f', '#37bfc7', '#ffffff', '#8a7be0', '#ff9d5c'];
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; inn.b('#dce7ec', Math.cos(a) * (R - .8), Math.sin(a) * (R - .8), 0, 2, .9, L - 2, .3, [0, 0, a]); }
    for (let i = 0; i < 34; i++) { const a = i * 2.4, z = L / 2 - 3 - i * 1.7, r = R - 1; if (i % 3) inn.s(CL[i % 6], Math.cos(a) * r, Math.sin(a) * r, z, 1.1, 1.0, 1.7); else inn.b(CL[i % 6], Math.cos(a) * r, Math.sin(a) * r, z, 1.9, .7, 2.6, .3, [0, 0, a + 1.57]); }
    drum.add(tube, inn.mesh()); drum.position.copy(spot(F, 0, C, L / 2)); drum.quaternion.copy(Q); group.add(drum);
    // пена на выходе и дверца с трещинами
    const foam = new Models.Kit(0); for (let i = 0; i < 30; i++) { const a = i / 30 * TAU; foam.s(i % 3 ? '#ffffff' : '#c9f3f7', Math.cos(a) * (R + .4), C + Math.sin(a) * (R + .4), -L - .5, 1.3 + (i % 4) * .3); }
    const fm = foam.mesh(); fm.position.copy(F.p); fm.quaternion.copy(Q); group.add(fm);
    const door = new THREE.Group(), glassMat = new THREE.MeshPhongMaterial({ color: '#6fd0ee', specular: '#ffffff', shininess: 80, transparent: true, opacity: .62, side: THREE.DoubleSide });
    const glass = new THREE.Mesh(new THREE.SphereGeometry(R + .2, 30, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, .28), glassMat), hk = new Models.Kit();
    hk.t('#ff6f91', 0, 0, .1, R + .3, .55).b('#2a1622', R - .4, 0, 1.4, 1.2, 4, 1.2, .4); door.add(glass, hk.mesh());
    const cracks = []; for (let i = 0; i < 8; i++) { const g = new Models.Kit(0), a = i * 2.4; let x = Math.cos(a) * .6, y = Math.sin(a) * .6; for (let j = 0; j < 4; j++) { const aa = a + (j % 2 ? .5 : -.4), l = 1.7, nx = x + Math.cos(aa) * l, ny = y + Math.sin(aa) * l; g.b('#ffffff', (x + nx) / 2, (y + ny) / 2, 2.6 - Math.hypot(x, y) * .16, l + .1, .24, .12, 0, [0, 0, aa], 1.5); x = nx; y = ny; } const c = g.mesh(); c.visible = false; cracks.push(c); door.add(c); }
    door.position.copy(spot(F, 0, C, -.6)); door.quaternion.copy(Q); group.add(door);
    const pts = []; for (let i = 0; i < 60; i++) { const a = i * 2.4, r = R * Math.sqrt(i / 60); pts.push(spot(F, Math.cos(a) * r, C + Math.sin(a) * r, -1.5)); }
    const bits = new Debris(new THREE.TetrahedronGeometry(1.1), pts, Q, null, glassMat); bits.mesh.visible = false; group.add(bits.mesh);
    let punch = 0, inside = false;
    const b = barrier(env, B, 'Дверца', {
      onHit(n) { punch = 1; const show = Math.ceil(n / (env.hard ? 8 : 5) * 8); cracks.forEach((c, i) => c.visible = i < show); env.burst(spot(F, (Math.random() - .5) * 8, C + (Math.random() - .5) * 8, -4), 10, .4, 12); },
      onBreak() { door.visible = false; bits.explode(env.cart.position, F.d, .9); env.burst(spot(F, 0, C, -3), 60, .5, 18); },
    });
    b.p = spot(F, 0, C, -2);
    return Object.assign(b, {
      group, zone: [B - 14, B + L + 12],
      update(dt) {
        b.watch(); bits.update(dt); drum.rotateZ(dt * 1.7); punch = Math.max(0, punch - dt * 5); door.scale.setScalar(1 + punch * .06);
        const s = env.g.s; if (s > B && s < B + L) { env.wobble(Math.sin(performance.now() / 160) * .16); if (!inside) { inside = true; env.say('Кручу-верчу!', undefined, 0, 'mid'); Sound.swipe(); } if (Math.random() < dt * 14) env.burst(spot(at(env, s + 14), (Math.random() - .5) * 8, 6), 2, .5, 4); }
      },
    });
  }

  // ---------- щупальца: держат тележку, пока не раскачаешь взмахами ----------
  function grab(env, S, colors, name) {
    const N = 8, M = 24, mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), new THREE.MeshLambertMaterial(), N * M); mesh.frustumCulled = false; mesh.visible = false;
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) mesh.setColorAt(i * M + j, new THREE.Color(colors[(j >> 1) % colors.length]));
    let state = 0, grow = 0, power = 0, t = 0, jerk = 0, cap = 30; // state: 0 ждут, 1 держат, 2 отпустили
    const F = newFrame();
    const add = p => { power += p; jerk = 1; env.shake(.3); env.hero.userData.cheer = .3; Sound.push(power); env.burst(env.cart.position, 6, .3, 9); env.bar(name, Math.max(0, 1 - power)); };
    return {
      mesh,
      limit(speed) { return state === 1 ? Math.min(speed, cap) : speed; },
      push(p) { if (state !== 1) return false; add((env.hard ? .13 : .2) + p * .08); return true; },
      tap() { if (state !== 1) return false; add(env.hard ? .03 : .06); return true; },
      hint() { return state === 1 ? { up: true } : null; },
      update(dt) {
        const g = env.g;
        if (!state && g.s > S) { state = 1; mesh.visible = true; env.bar(name, 1); env.say('Вырывайся!', undefined, 0, 'mid'); Sound.roar(); env.shake(.8); env.hero.userData.dizzy = .8; }
        if (!state) return; t += dt; jerk = Math.max(0, jerk - dt * 4);
        if (state === 1) {
          grow = Math.min(1, grow + dt * 2.6); cap += (2 - cap) * Math.min(1, dt * 7); if (t > 7) power += dt * .12; // долго не получается - щупальца сами устают
          if (power >= 1) { state = 2; g.push = 24; g.stars += 8; env.hud(); env.bar(null); Sound.pop(8); Sound.leap(); env.shake(1); env.burst(env.cart.position, 50, .5, 18); env.say('Вырвались!', undefined, 0, 'mid hot'); this.F = env.world.track.at(g.s, newFrame()); }
        } else { grow -= dt * 1.4; if (grow <= 0) { mesh.visible = false; return; } }
        const f = this.F || env.world.track.at(g.s, F), out = state === 2 ? (1 - grow) * 9 : 0, grip = 1 - Math.min(1, power) * .45 + jerk * .15;
        for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
          const k = j / (M - 1), a = i / N * TAU + k * k * 2.1 * grip + Math.sin(t * 3 + i * 2 + k * 3) * .14, r = 4.8 - 3.1 * Math.min(1, k * 1.5) * grip + jerk * .8 + out * k + (k > .75 ? (k - .75) * -1.6 : 0);
          const h = -4.5 + k * 7.4 * grow + Math.sin(t * 4 + i + k * 5) * .15, sc = (.7 - .45 * k) * Math.min(1, grow * 1.5);
          v.copy(f.p).addScaledVector(f.r, Math.cos(a) * r * .8).addScaledVector(f.d, Math.sin(a) * r).addScaledVector(f.u, h);
          mesh.setMatrixAt(i * M + j, m.makeScale(sc, sc, sc).setPosition(v));
        }
        mesh.instanceMatrix.needsUpdate = true;
      },
    };
  }
  function socks(env, e) { const gr = grab(env, e.a + 45, ['#ff5d9e', '#ff5d9e', '#fff2f7', '#fff2f7'], 'Носки-щупальца'), group = new THREE.Group(); group.add(gr.mesh); return Object.assign(gr, { group }); }

  // Метеорит ломает рельсы, тележка падает в пещеру к пришельцам
  function cave(env, e) {
    const X = e.a + 50, group = new THREE.Group(), F = at(env, X), Q = basis(F), tr = env.world.track;
    // мост, который выглядит продолжением пути
    const bk = new Models.Kit(0); for (const s of [-.9, .9]) bk.b(env.world.def.rail, s, -.12, 0, .32, .32, 3.1, 0, undefined, 1.2); for (const z of [-.8, .8]) bk.b(env.world.def.tie, 0, -.42, z, 2.6, .25, .7);
    const pts = []; for (let i = 0; i < 26; i++) pts.push(spot(F, 0, 0, 2.6 + i * 3));
    const bridge = new Debris(bk.geometry(), pts, Q, null); group.add(bridge.mesh);
    const rock = Models.buildMob('meteor'), hit = spot(F, 0, -2, 16), from = spot(F, 34, 75, 70); rock.scale.setScalar(4.2); rock.visible = false; group.add(rock);
    // стены пещеры вокруг пути
    const a = X + 60, b = e.b - 6, pos = [], col = [], idx = [], SEG = 18, rnd = mulberry(9), c = new THREE.Color(); let rows = 0;
    for (let s = a; s <= b; s += 4, rows++) { const f = at(env, s); for (let i = 0; i < SEG; i++) { const an = i / SEG * TAU, r = 11.5 + rnd() * 3.4, p = spot(f, Math.cos(an) * r, 3.4 + Math.sin(an) * r); pos.push(p.x, p.y, p.z); c.set(['#5b3f8c', '#6c4aa3', '#4b3577', '#7d57b5'][rnd() * 4 | 0]); col.push(c.r, c.g, c.b); } }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < SEG; i++) { const p = j * SEG + i, n = j * SEG + (i + 1) % SEG; idx.push(p, n, p + SEG, n, n + SEG, p + SEG); }
    let geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo = geo.toNonIndexed(); geo.computeVertexNormals();
    const walls = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#3b2270', emissiveIntensity: .55 })); walls.frustumCulled = false; group.add(walls);
    // светящиеся кристаллы и пришельцы
    const ck = new Models.Kit(0); ck.k('#ffffff', 0, 1.6, 0, .8, 3.6, undefined, 1.5).k('#ffffff', .8, .9, .2, .5, 2.2, [0, 0, -.5], 1.5).k('#ffffff', -.7, .8, .1, .45, 2, [0, 0, .5], 1.5);
    const cm = new THREE.InstancedMesh(ck.geometry(), Models.mat, 44); cm.frustumCulled = false;
    for (let i = 0; i < 44; i++) { const f = at(env, a + 6 + (i + rnd()) / 44 * (b - a - 12)), an = rnd() * TAU, up = v.copy(f.r).multiplyScalar(-Math.cos(an)).addScaledVector(f.u, -Math.sin(an)).clone(), sc = .8 + rnd() * .9; q.setFromUnitVectors(YAX, up); cm.setMatrixAt(i, m.compose(spot(f, Math.cos(an) * 12, 3.4 + Math.sin(an) * 12), q, new V(sc, sc, sc))); cm.setColorAt(i, new THREE.Color(['#37e6d4', '#ff5fa8', '#ffe04d', '#7be35a'][i % 4])); }
    group.add(cm);
    const aliens = []; for (let i = 0; i < 9; i++) { const f = at(env, X + 88 + i * 12), side = i % 2 ? 1 : -1, o = Models.buildMob(i % 3 === 1 ? 'ufo' : 'octopus'); o.scale.setScalar(1.25); o.position.copy(spot(f, side * 6.8, -1.5 + (i % 3) * 1.6)); o.quaternion.copy(basis(f)); o.rotateY(-side * .7); o.userData.y = o.position.y; aliens.push(o); group.add(o); }
    const gr = grab(env, X + 116, ['#58d36b', '#58d36b', '#c8f58a'], 'Щупальца'); group.add(gr.mesh);
    const secret = [walls, cm, ...aliens]; secret.forEach(o => o.visible = false); // пещера появляется только после удара метеорита
    let t = 0, state = 0, clock = 0;
    return {
      group, zone: [X + 50, b], push: p => gr.push(p), tap: () => gr.tap(), hint: () => gr.hint(), limit: s => gr.limit(s),
      update(dt) {
        const g = env.g; clock += dt; gr.update(dt); bridge.update(dt);
        aliens.forEach((o, i) => { o.position.y = o.userData.y + Math.sin(clock * 3 + i) * .5; });
        if (!state && g.s > X - 48) { state = 1; rock.visible = true; env.say('Метеорит!', undefined, 0, 'mid hot'); Sound.roar(); }
        if (state === 1) {
          t += dt; const x = Math.min(1, t / 1.0); rock.position.lerpVectors(from, hit, x * x); rock.quaternion.copy(Q); rock.rotateX(.5); rock.rotateZ(t * 3);
          if (x === 1) { state = 2; rock.visible = false; secret.forEach(o => o.visible = true); Sound.boom(); env.shake(1.4); bridge.explode(hit, F.d, 1.1); env.burst(hit, 90, .9, 26); }
        }
        if (state === 2 && g.s > X) { state = 3; env.say('А-а-а!', undefined, 0, 'mid'); Sound.leap(); env.hero.userData.cheer = 2.2; }
        if (g.s > X + 6 && g.s < X + 66) env.wobble(Math.sin(clock * 9) * .35);
        if (state === 3 && g.s > X + 66) { state = 4; Sound.bump(); env.shake(1.2); env.burst(env.cart.position, 40, .5, 14); }
      },
    };
  }

  // ---------- погоня: камера спереди, сзади догоняет великан ----------
  function chase(env, e) {
    const o = Models.buildMob(e.kind), group = new THREE.Group(), fly = e.kind === 'ufo'; group.add(o); o.visible = false;
    let state = 0, gap = 20, t = 0, back = 0, punch = 0, helped = false;
    return {
      group, front: () => state === 1,
      push() { if (state === 1) { helped = true; back += 1.6; } return false; },
      tap() { if (state !== 1) return false; back += 1.3; punch = 1; Sound.knock(); env.burst(o.position, 6, .4, 10); return true; },
      hint() { return state === 1 && !helped ? { up: true } : null; },
      update(dt) {
        const g = env.g, F = env.world.track.at(g.s, newFrame());
        if (!state && g.s > e.a) { state = 1; o.visible = true; env.cut(); env.say('Погоня!', undefined, 0, 'mid hot'); Sound.roar(); }
        if (!state || state === 3) return; t += dt; punch = Math.max(0, punch - dt * 5);
        if (state === 1) {
          const move = Math.min(back, 14 * dt); back -= move;
          gap = Math.min(24, gap + move + (Math.min(g.push, 16) * .28 - (env.hard ? 4.2 : 2.6)) * dt);
          if (gap < 7) { env.hurt(); gap = 17; Sound.roar(); }
          if (g.s > e.b) { state = 2; t = 0; env.cut(); g.stars += 8; env.hud(); Sound.star(4); env.say('Убежали!', undefined, 0, 'mid hot'); env.hero.userData.look = 1.2; }
        } else { gap += 30 * dt; if (t > 1.2) { state = 3; o.visible = false; return; } }
        env.world.track.at(g.s - gap, F); const hop = Math.abs(Math.sin(t * 6));
        o.position.copy(spot(F, Math.sin(t * 1.6) * .8, fly ? .6 + Math.sin(t * 3) * .6 : hop * 1.4)); o.quaternion.copy(basis(F)).multiply(q.setFromAxisAngle(YAX, Math.PI)); o.rotateZ(Math.sin(t * 6) * .09); o.rotateX(-punch * .25);
        const k = 2.5 * (1 + punch * .12), sq = fly ? 0 : (hop - .5) * .14; o.scale.set(k * (1 - sq), k * (1 + sq), k);
      },
    };
  }

  const make = { block, washer, socks, cave, chase };
  return {
    build: env => env.world.track.events.map(e => make[e.type](env, e)),
    dispose(list) { for (const x of list) x.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !Models.shared(o.geometry)) o.geometry.dispose(); }); },
  };
})();
