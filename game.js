{
const $ = id => document.getElementById(id), V3 = THREE.Vector3;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), pick = a => a[Math.random() * a.length | 0];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HEROES = { cat: 'Котик', bunny: 'Зайка', puppy: 'Щенок' };
// Настройки сложности: скорость монстров, пауза между ними, сердечки, сила босса
const LEVELS = {
  easy: { approach: [8, 12], gap: [2.4, 1.4], lives: Infinity, boss: 8, ride: .82, tap: 1.5 },
  hard: { approach: [13, 20], gap: [1.6, .8], lives: 5, boss: 15, ride: 1.05, tap: 1.2 },
};
const STAR = (c = '#ffd23f') => `<svg viewBox="0 0 24 24" fill="${c}"><path d="M12 2l3 6.6 7 .8-5.200 4.800 1.500 7L12 17.600 5.700 21.200l1.500-7L2 9.400l7-.8z"/></svg>`;
const HEART = off => `<svg viewBox="0 0 24 24" fill="#f0364b" class="${off ? 'off' : ''}"><path d="M12 21C5 15.500 2 12 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 4-3 7.500-10 13z"/></svg>`;

const save = (() => { try { return JSON.parse(localStorage.getItem('murgorki')) || {}; } catch { return {}; } })();
const opt = { hero: HEROES[save.hero] ? save.hero : 'cat', world: WORLDS.some(w => w.id === save.world) ? save.world : 'library', level: LEVELS[save.level] ? save.level : 'easy', muted: !!save.muted, pushSeen: !!save.pushSeen, best: save.best || {} };
const store = () => { try { localStorage.setItem('murgorki', JSON.stringify(opt)); } catch { } };

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (e) { $('oops').hidden = false; $('menu').hidden = true; throw e; }
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1, .3, 700);
scene.add(new THREE.HemisphereLight('#ffffff', '#c9a9a0', 2.3));
const sun = new THREE.DirectionalLight('#fff3dc', 2.0); sun.position.set(.5, 1, .55); scene.add(sun);
const rim = new THREE.DirectionalLight('#ffffff', .7); rim.position.set(-.6, .3, -1); scene.add(rim);

let wide = 0, W = 1, H = 1, ratio = Math.min(devicePixelRatio || 1, 2);
const baseFov = () => clamp(78 - (W / H - .5) * 18, 56, 78);
function resize() {
  W = innerWidth || 1; H = innerHeight || 1; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
  cam.aspect = W / H; cam.fov = baseFov() + wide; cam.updateProjectionMatrix();
}

// ---------- портреты для кнопок меню ----------
function portrait(obj, y, dist, ry) {
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(28, 1.2, .1, 100);
  s.add(new THREE.HemisphereLight('#ffffff', '#d8c0b8', 2.8)); const l = new THREE.DirectionalLight('#ffffff', 2); l.position.set(1, 2, 3); s.add(l);
  obj.rotation.y = ry; s.add(obj); c.position.set(0, y + .8, dist); c.lookAt(0, y, 0);
  renderer.setPixelRatio(1); renderer.setSize(216, 180, false); renderer.setClearColor(0, 0); renderer.render(s, c);
  const url = $('view').toDataURL('image/png'); s.remove(obj); obj.rotation.y = 0; return url;
}
const heroObj = {}; for (const id in HEROES) heroObj[id] = Models.buildHero(id);
$('heroes').innerHTML = Object.keys(HEROES).map(id => `<button data-id="${id}"><img alt="" src="${portrait(heroObj[id], id === 'bunny' ? 3.75 : 3.25, id === 'bunny' ? 10 : 8, -.25)}">${HEROES[id]}</button>`).join('');
$('worlds').innerHTML = WORLDS.map(w => `<button data-id="${w.id}"><img alt="" src="${portrait(Models.buildMob(w.mobs[0]), 1.9, 11, -.35)}">${w.name}</button>`).join('');
resize();

// ---------- состояние ----------
const F = newFrame(), G = newFrame(), T = newFrame(), basis = new THREE.Matrix4(), tmp = new V3(), tmp2 = new V3(), dummy = new THREE.Object3D();
const worlds = {}, cart = new THREE.Group(); scene.add(cart);
cart.scale.setScalar(.74); // размер вагончика с героем
// Разгон толчками: слабый и сильный взмах, предел, предел рядом с боссом, трение
const PUSH = { min: 5, max: 10, limit: 26, bossLimit: 10, friction: .28 };
let world, hero, mode = 'menu', g = null, mobs = [], time = 0, shake = 0;
const camUp = new V3(0, 1, 0), camPos = new V3(), camLook = new V3();

function setWorld(id) {
  opt.world = id;
  if (world) scene.remove(world.group);
  world = worlds[id] ||= buildWorld(WORLDS.find(w => w.id === id));
  scene.add(world.group); scene.fog = world.fog;
  document.documentElement.style.setProperty('--world', world.def.color);
  document.querySelector('meta[name=theme-color]').content = world.def.color;
}
function setHero(id) { opt.hero = id; if (hero) cart.remove(hero); hero = heroObj[id]; hero.rotation.y = Math.PI; cart.add(hero); }
// следующий мир по кругу и выход в него
const nextDef = () => WORLDS[(WORLDS.indexOf(world.def) + 1) % WORLDS.length];
let gate = null;
function setGate(on) { if (gate) { scene.remove(gate.group); gate.dispose(); gate = null; } if (on) { gate = buildExit(world, nextDef()); scene.add(gate.group); } }
// приключения текущего мира
let events = [], rock = 0;
const env = {
  get g() { return g; }, get world() { return world; }, get cart() { return cart; }, get hero() { return hero; }, get hard() { return opt.level === 'hard'; },
  burst: (...a) => burst(...a), say: (...a) => say(...a), hud: () => hud(), hurt: () => bump(), shake: v => { shake = Math.max(shake, v); }, cut: () => { snapCam = true; }, wobble: a => { rock = a; },
  bar: (name, f) => bar(name, f),
};
function setEvents(on) { events.forEach(e => scene.remove(e.group)); Events.dispose(events); events = on ? Events.build(env) : []; events.forEach(e => scene.add(e.group)); }
function syncMenu() {
  for (const [box, val] of [['heroes', opt.hero], ['worlds', opt.world]]) for (const b of $(box).children) b.setAttribute('aria-pressed', b.dataset.id === val);
  $('easy').setAttribute('aria-pressed', opt.level === 'easy'); $('hard').setAttribute('aria-pressed', opt.level === 'hard');
  document.querySelectorAll('.mute').forEach(b => b.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="${opt.muted ? 'M17 9l5 6M22 9l-5 6' : 'M17 9c1.500 2 1.500 4 0 6M20 6c3 4 3 8 0 12'}"/></svg>`);
}
function place(o, s, lat, h) {
  world.track.at(s, F); o.position.copy(F.p).addScaledVector(F.r, lat).addScaledVector(F.u, h);
  o.quaternion.setFromRotationMatrix(basis.makeBasis(F.r, F.u, tmp.copy(F.d).negate()));
}

// ---------- конфетти ----------
const MAXP = 220, bits = [], conf = new THREE.InstancedMesh(Models.starGeo, new THREE.MeshBasicMaterial(), MAXP);
conf.frustumCulled = false; scene.add(conf);
for (let i = 0; i < MAXP; i++) { bits.push({ life: 0, p: new V3(), v: new V3(), r: 0, size: .3 }); conf.setMatrixAt(i, basis.makeScale(0, 0, 0)); conf.setColorAt(i, new THREE.Color('#fff')); }
let bitAt = 0;
function burst(p, n, size = .3, power = 9) {
  const drift = mode === 'play' ? tmp2.copy(world.track.at(g.s, T).d).multiplyScalar(g.v * .9) : tmp2.set(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const b = bits[bitAt]; conf.setColorAt(bitAt, new THREE.Color(pick(['#ffd23f', '#ff5d8f', '#37d0c8', '#ffffff', '#ff8a2a']))); bitAt = (bitAt + 1) % MAXP;
    b.life = b.max = .6 + Math.random() * .5; b.p.copy(p); b.size = size * (.6 + Math.random()); b.r = Math.random() * 6;
    b.v.set(Math.random() - .5, Math.random() - .3, Math.random() - .5).normalize().multiplyScalar(power * (.4 + Math.random())).add(drift);
  }
  conf.instanceColor.needsUpdate = true;
}
function moveBits(dt) {
  bits.forEach((b, i) => {
    if (b.life <= 0) return; b.life -= dt; b.v.y -= 14 * dt; b.p.addScaledVector(b.v, dt);
    dummy.position.copy(b.p); dummy.rotation.set(b.r + time * 7, time * 9 + b.r, 0); dummy.scale.setScalar(Math.max(0, b.life / b.max) * b.size); dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix);
  });
  conf.instanceMatrix.needsUpdate = true;
}
function say(text, x, y, cls = '') {
  const e = document.createElement('span'); e.textContent = text; e.className = cls;
  if (x !== undefined) { e.style.left = clamp(x, 60, W - 60) + 'px'; e.style.top = clamp(y, 90, H - 40) + 'px'; }
  $('floats').append(e); setTimeout(() => e.remove(), 1800);
}

// ---------- монстры ----------
const FLY = new Set(['book', 'shark', 'meteor', 'ufo', 'octopus', 'dust']);
function spawn(kind, boss) {
  const L = LEVELS[opt.level], k = clamp(g.s / world.track.finish + g.stage * .25, 0, 1), big = !boss && k > .3 && Math.random() < .22;
  const o = Models.buildMob(kind), wide = W > H ? 9 : 5.5;
  const hp = boss ? L.boss : big ? 2 : 1;
  const m = { o, kind, boss, hp, max: hp, d: boss ? 75 : 58, lat0: boss ? 0 : (Math.random() * 2 - 1) * wide, h0: FLY.has(kind) ? 1 + Math.random() * 5 : 0, fly: FLY.has(kind), size: boss ? 2.7 : big ? 2.1 : 1.5, v: L.approach[0] + (L.approach[1] - L.approach[0]) * k * (.7 + Math.random() * .6), t: Math.random() * 6, punch: 0, state: 'come', x: 0, y: 0, r: 0 };
  if (boss) m.h0 = m.fly ? 1.5 : 0;
  scene.add(o); mobs.push(m); return m;
}
function removeMob(m) { scene.remove(m.o); mobs = mobs.filter(x => x !== m); }
const BAM = ['Бам!', 'Хлоп!', 'Бум!', 'Вжух!', 'Пуф!', 'Кыш!'];

function hit(m, dir) {
  if (m.state !== 'come') return;
  m.hp--; m.punch = 1; hero.userData.cheer = .5;
  if (m.hp > 0) { Sound.knock(); burst(m.o.position, 5, .25, 7); m.d += m.boss ? 1.2 : 5; if (m.boss) bossBar(m); return; }
  m.state = 'gone'; m.gone = 0;
  const a = dir || { x: Math.random() < .5 ? -1 : 1, y: -.5 };
  m.vx = a.x * 26; m.vy = -a.y * 24 + 8;
  g.combo++; g.kills++; g.stars += m.boss ? 15 : m.max; hud();
  dir ? Sound.swipe() : 0; Sound.pop(g.combo);
  say(g.combo % 5 === 0 ? `Ура! ×${g.combo}` : pick(BAM), m.x, m.y - 20, g.combo % 5 === 0 ? 'hot' : '');
  if (g.combo % 5 === 0) hero.userData.look = 1.3;
  burst(m.o.position, m.boss ? 90 : 16, m.boss ? .8 : .38, m.boss ? 22 : 11);
  if (!g.taught) { g.taught = true; $('hint').hidden = true; }
  if (m.boss) { g.bossDone = true; g.bosses++; $('boss').hidden = true; Sound.boom(); shake = 1; hero.userData.look = 2; say('Победа!', undefined, 0, 'mid hot'); }
}
function bump() {
  if (g.safe > 0) return; g.safe = 1.3; g.combo = 0; g.push *= .35; g.v *= .55; shake = 1; Sound.bump();
  hero.userData.dizzy = 1; burst(cart.position, 8, .25, 8); say('Ой!', W / 2, H * .55);
  if (g.lives !== Infinity) { g.lives--; hud(); if (g.lives <= 0) finish(false); }
}
function bar(name, f) { $('boss').hidden = !name; if (name) { $('boss').firstElementChild.textContent = name; $('boss').querySelector('b').style.width = clamp(f, 0, 1) * 100 + '%'; } }
function bossBar(m) { bar(world.def.bossName, m.hp / m.max); }

const project = v => { tmp.copy(v).project(cam); return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H, front: tmp.z < 1 }; };
function moveMobs(dt) {
  const track = world.track;
  for (const m of [...mobs]) {
    m.t += dt; m.punch = Math.max(0, m.punch - dt * 5);
    if (m.state === 'gone') {
      m.gone += dt; m.lat += m.vx * dt; m.h += m.vy * dt; m.vy -= 18 * dt; m.d += 10 * dt;
      place(m.o, g.s + m.d, m.lat, m.h); m.o.rotateZ(m.gone * 11 * -Math.sign(m.vx)); m.o.rotateX(m.gone * 6);
      m.o.scale.setScalar(m.size * Math.max(.01, 1 - m.gone / .8)); if (m.gone > .8) removeMob(m); continue;
    }
    if (m.boss) {
      if (m.state === 'flee') { m.h0 += 26 * dt; m.d += 30 * dt; if (m.d > 110) { removeMob(m); continue; } }
      else m.d -= (m.d > 24 ? 26 : opt.level === 'easy' ? 1.8 : 3.2) * dt;
      if (m.d < 8 && m.state === 'come') { bump(); m.d = 26; }
    } else m.d -= m.v * dt;
    // чем ближе, тем точнее целится в вагончик
    const near = clamp(m.d / 50, 0, 1);
    m.lat = m.boss ? Math.sin(m.t * .9) * 2.2 : m.lat0 * near ** .5 + (m.fly ? Math.sin(m.t * 2) * .8 * near : 0);
    const hop = Math.abs(Math.sin(m.t * (m.boss ? 3 : 6)));
    m.h = m.fly ? m.h0 * near ** .6 + .8 + Math.sin(m.t * 3) * .4 : hop * (m.boss ? 1 : 1.3) + (m.boss ? 0 : near * 1.2);
    place(m.o, g.s + m.d, m.lat, m.h);
    if (m.kind === 'ufo' || m.kind === 'octopus') m.o.rotateZ(Math.sin(m.t * 3) * .2);
    else if (m.kind === 'book') m.o.rotateX(Math.sin(m.t * 9) * .22);
    else if (m.kind === 'shark') m.o.rotateY(Math.sin(m.t * 6) * .25);
    else m.o.rotateZ(Math.sin(m.t * 6) * .1);
    const sq = m.fly ? 0 : (hop - .5) * .16, k = m.size * (1 + m.punch * .25);
    m.o.scale.set(k * (1 - sq), k * (1 + sq), k);
    tmp2.set(0, 1.9, 0).applyMatrix4(m.o.matrix.compose(m.o.position, m.o.quaternion, m.o.scale));
    const dist = tmp2.distanceTo(cam.position), q = project(tmp2);
    m.x = q.x; m.y = q.y; m.r = q.front ? Math.max(46, 1.9 * m.size * LEVELS[opt.level].tap / dist * H / 2 / Math.tan(cam.fov * Math.PI / 360)) : 0;
    if (!m.boss && m.d < 1.8) { bump(); if (mode !== 'play') return; m.state = 'gone'; m.gone = .2; m.vx = (Math.random() < .5 ? -1 : 1) * 14; m.vy = 14; }
  }
  const first = mobs.find(m => m.state === 'come' && m.d < 48);
  const ask = events.map(e => e.hint?.()).find(Boolean);
  $('hint').hidden = !ask && (g.taught || !first);
  // вторая подсказка: рука машет вверх, пока игрок не попробует толкнуть тележку
  const tip = g.taught && !opt.pushSeen && !first && g.s > 90 && g.tip > 0;
  const run = g.leaving && !g.jumped; // разбег перед стеной или трамплином
  $('hint').classList.toggle('up', !!(ask ? ask.up : tip || run));
  if (ask && ask.p) { const q = project(ask.p); $('hint').style.transform = `translate(${q.x - 30}px,${q.y}px)`; return; }
  if (tip || run || ask) { g.tip -= dt; $('hint').hidden = false; $('hint').style.transform = `translate(${W * .68}px,${H * .56}px)`; }
  if (!g.taught && first) $('hint').style.transform = `translate(${first.x - 30}px,${first.y}px)`;
}

// ---------- пальцы ----------
const fingers = new Map();
function strike(x0, y0, x1, y1, dir) { // ближайший монстр, которого задел отрезок
  let best = null;
  for (const m of mobs) if (m.state === 'come' && m.r) {
    const dx = x1 - x0, dy = y1 - y0, t = clamp(((m.x - x0) * dx + (m.y - y0) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    if (Math.hypot(m.x - x0 - dx * t, m.y - y0 - dy * t) < m.r && (!best || m.d < best.d)) best = m;
  }
  if (best) hit(best, dir); return best;
}
const view = $('view');
view.addEventListener('pointerdown', e => {
  if (mode !== 'play') return; e.preventDefault(); Sound.init();
  const got = strike(e.clientX, e.clientY, e.clientX, e.clientY) || events.some(x => x.tap?.()) && null; // мимо монстров - удар по преграде
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp, seen: new Set(got ? [got] : []) });
});
view.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f || mode !== 'play') return;
  const len = Math.hypot(e.clientX - f.sx, e.clientY - f.sy);
  if (len > 22) {
    const ready = mobs.filter(m => !f.seen.has(m)); // за один взмах каждый монстр получает один удар
    const all = mobs; mobs = ready; const got = strike(f.x, f.y, e.clientX, e.clientY, { x: (e.clientX - f.sx) / len, y: (e.clientY - f.sy) / len }); mobs = all;
    if (got) f.seen.add(got);
  }
  // взмах вверх мимо монстров толкает тележку, один толчок за касание
  const upY = f.sy - e.clientY;
  if (!f.boosted && !f.seen.size && upY > Math.min(80, H * .14) && upY > Math.abs(e.clientX - f.sx) * 1.4) { f.boosted = true; push(clamp(upY / Math.max(1, e.timeStamp - f.t) / 1.6, 0, 1)); }
  f.x = e.clientX; f.y = e.clientY;
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => fingers.delete(e.pointerId));
for (const n of ['touchmove', 'gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(n, e => e.preventDefault(), { passive: false });

// ---------- ход игры ----------
function push(power) { // power 0..1: насколько резким был взмах
  hero.userData.kick = .35; if (events.some(e => e.push?.(power))) return;
  const limit = g.boss && !g.bossDone ? PUSH.bossLimit : PUSH.limit;
  g.push = Math.max(g.push, Math.min(limit, g.push + PUSH.min + (PUSH.max - PUSH.min) * power));
  Sound.push(g.push / PUSH.limit);
  if (!opt.pushSeen) { opt.pushSeen = true; store(); }
}
function hud() {
  $('stars').innerHTML = STAR() + g.stars;
  $('lives').hidden = g.lives === Infinity;
  if (g.lives !== Infinity) $('lives').innerHTML = [0, 1, 2, 3, 4].map(i => HEART(i >= g.lives)).join('');
}
const LAST = WORLDS.length - 1;
function enter() { // начало очередного мира внутри одного путешествия
  Object.assign(g, { s: 16, v: 4, push: 0, next: 3.2, star: 0, boss: null, bossDone: false, last: '', leaving: false, jumped: false, drop: 0, fall: 0 });
  setGate(g.stage < LAST); setEvents(true); rock = 0; $('boss').hidden = true; Sound.play(world.def.tune); snapCam = true;
}
function warp(dt) { // экран заливается цветом следующего мира, под заливкой меняем мир
  const e = $('warp');
  if (g.warp > 0) { // заливка
    e.hidden = false; g.warp = Math.max(0, g.warp - dt); e.style.opacity = 1 - g.warp / .2;
    if (!g.warp) g.warp = -.001; return;
  }
  if (!g.switched) {
    g.switched = true; mobs.slice().forEach(removeMob); setWorld(nextDef().id); g.stage++; enter();
    Object.assign(g, { v: 26, drop: 15, fall: 0, bounce: 2, next: 2 }); g.safe = 1; if (g.lives !== Infinity) g.lives = Math.min(5, g.lives + 2);
    hud(); return;
  }
  g.warp -= dt; e.style.opacity = clamp(1 + (g.warp + .12) / .45, 0, 1);
  if (g.warp < -.6) { e.hidden = true; g.warp = 0; g.switched = false; }
}
function leave(dt) { // разбег, прыжок или таран, влёт в портал
  const tr = world.track;
  if (!g.jumped && g.s > tr.exitAt - (tr.exit === 'wall' ? 2.5 : 0)) {
    g.jumped = true; hero.userData.cheer = 3; shake = 1; tr.at(g.s, G);
    if (tr.exit === 'wall') { gate.smash(tmp2.copy(cart.position).addScaledVector(G.u, 2).clone(), G.d); Sound.boom(); burst(cart.position, 60, .6, 20); say('Бабах!', undefined, 0, 'mid hot'); }
    else { Sound.leap(); burst(cart.position, 25, .4, 12); say('Летим!', undefined, 0, 'mid hot'); }
  }
  if (g.jumped && !g.warp && g.s > tr.portalAt - 5) { g.warp = .2; $('warp').style.background = nextDef().fog; Sound.swipe(); }
}
function start() {
  if (g) setWorld(g.from); // «Ещё раз» начинает с того же мира
  mobs.slice().forEach(removeMob); fingers.clear();
  g = { from: opt.world, stage: 0, bosses: 0, seen: 0, warp: 0, switched: false, stars: 0, kills: 0, combo: 0, tip: 5, lives: LEVELS[opt.level].lives, safe: 0, taught: false };
  enter(); $('warp').hidden = true;
  mode = 'play'; $('menu').hidden = $('over').hidden = $('paused').hidden = true; $('hud').hidden = false; $('boss').hidden = true;
  hud(); store(); say('Поехали!', undefined, 0, 'mid hot');
}
function finish(won) {
  mode = 'over'; g.end = 0; $('hint').hidden = $('hud').hidden = true; Sound.speed(0); Sound.play(null);
  mobs.slice().forEach(removeMob);
  const goal = g.seen || 1, share = g.kills / goal, medal = !won ? 0 : g.bosses > LAST && share > .8 ? 3 : share > .5 ? 2 : 1;
  won ? Sound.win() : Sound.sad();
  opt.best[g.from] = Math.max(opt.best[g.from] || 0, g.stars); store();
  $('overTitle').textContent = won ? (medal === 3 ? 'Супер!' : 'Все миры пройдены!') : 'Ой-ой!';
  $('medal').innerHTML = [1, 2, 3].map(i => STAR(i <= medal ? '#ffd23f' : '#e6dccb')).join('');
  $('overText').textContent = won ? `Монстров: ${g.kills}, звёзд: ${g.stars}\nРекорд: ${opt.best[g.from]}` : 'Монстры победили. Попробуем ещё?';
  setTimeout(() => { if (mode === 'over') $('over').hidden = false; }, won ? 1500 : 700);
}
function toMenu() { mobs.slice().forEach(removeMob); if (g) setWorld(g.from); setGate(false); setEvents(false); $('warp').hidden = true; mode = 'menu'; g = null; $('over').hidden = $('paused').hidden = $('hud').hidden = $('hint').hidden = true; $('menu').hidden = false; Sound.speed(0); Sound.play(null); snapCam = true; syncMenu(); }
function pause() { if (mode !== 'play') return; mode = 'pause'; $('paused').hidden = false; Sound.suspend(); }

function play(dt) {
  const L = LEVELS[opt.level], tr = world.track; tr.at(g.s, G);
  g.v = clamp(g.v + (-G.d.y * 23 - (g.v - 20) * .4) * dt, g.s < 40 ? 4 : 13, 38);
  if (g.leaving) g.v += (30 - g.v) * Math.min(1, dt * 3);
  g.push *= Math.exp(-dt * (PUSH.friction + Math.max(0, G.d.y) * .5)); // в горку инерция гаснет быстрее
  if (g.push > 9 && Math.random() < dt * g.push) burst(tmp2.copy(cart.position).addScaledVector(G.r, Math.random() < .5 ? .9 : -.9).clone(), 1, .16, 5); // искры из-под колёс
  let speed = g.v * L.ride + g.push; for (const e of events) if (e.limit) speed = e.limit(speed);
  g.s += speed * dt; g.safe -= dt; g.next -= dt * (1 + g.push / 22); Sound.speed(speed);
  const bossAt = tr.finish - 330;
  rock = 0; for (const e of events) e.update(dt); if (mode !== 'play') return;
  if (!g.boss && g.s > bossAt && !mobs.length) { g.boss = spawn(world.def.boss, true); g.seen = (g.seen || 0) + 1; bossBar(g.boss); Sound.roar(); shake = .8; say(world.def.bossName + '!', undefined, 0, 'mid'); $('floats').lastElementChild.style.fontSize = '30px'; }
  else if (g.s < bossAt - 40 && g.next < 0 && !tr.inLoop(g.s, 75, 0) && !tr.inEvent(g.s, 45, 0)) {
    let k; do k = pick(world.def.mobs); while (k === g.last && Math.random() < .7);
    g.last = k; spawn(k); g.seen = (g.seen || 0) + 1; const p = Math.min(1, g.s / bossAt + g.stage * .2); g.next = (L.gap[0] + (L.gap[1] - L.gap[0]) * p) * (.7 + Math.random() * .6);
  }
  if (g.boss && !g.bossDone && g.s > tr.finish - 40) { g.bossDone = true; g.boss.state = 'flee'; $('boss').hidden = true; }
  while (g.star < world.starAt.length && world.starAt[g.star] < g.s) { world.stars.setMatrixAt(g.star, basis.makeScale(0, 0, 0)); g.star++; g.stars++; hud(); Sound.star(g.star); }
  [...$('road').children].forEach((e, i) => e.firstElementChild.style.width = clamp((i - g.stage ? (i < g.stage ? 1 : 0) : g.s / tr.finish) * 100, 0, 100) + '%');
  if (g.drop > 0 || g.bounce) { // приземление в новом мире
    g.fall -= 42 * dt; g.drop += g.fall * dt;
    if (g.drop <= 0) { g.bounce--; g.drop = 0; if (g.bounce) { g.fall = 9; shake = 1; Sound.bump(); burst(cart.position, 40, .45, 14); say(world.def.name + '!', undefined, 0, 'mid hot'); } else { g.fall = 0; g.bounce = 0; } }
  }
  moveMobs(dt); if (mode !== 'play') return;
  if (g.s >= tr.finish && !g.leaving) { if (g.stage >= LAST) return finish(true); g.leaving = true; say('Разгоняйся!', undefined, 0, 'mid'); Sound.star(4); }
  if (g.leaving) leave(dt);
  if (g.warp) warp(dt);
}
function spinStars() {
  const at = world.starAt, from = g ? g.star : 0, s0 = g ? g.s : 16;
  for (let i = from; i < at.length && at[i] < s0 + 130; i++) { place(dummy, at[i], 0, 1.9); dummy.rotateY(time * 3 + i); dummy.scale.setScalar(.75); dummy.updateMatrix(); world.stars.setMatrixAt(i, dummy.matrix); }
  world.stars.instanceMatrix.needsUpdate = true;
}
function animateHero(dt) {
  const u = hero.userData, s = mode === 'menu' ? 0 : 1;
  for (const k of ['cheer', 'look', 'dizzy', 'kick']) u[k] = Math.max(0, (u[k] || 0) - dt);
  const party = mode === 'over' && $('overTitle').textContent !== 'Ой-ой!', up = u.cheer > 0 || party || u.look > 0;
  const turn = u.look > 0 && mode === 'play' ? 2.5 : 0; u.turn = (u.turn || 0) + (turn - (u.turn || 0)) * Math.min(1, dt * 9);
  u.head.rotation.set(Math.sin(time * 2.2) * .05, u.turn + (u.dizzy > 0 ? Math.sin(time * 30) * .5 : Math.sin(time * 1.3) * .14), Math.sin(time * 1.7) * .07);
  u.tail.rotation.set(-.35, 0, Math.sin(time * 6) * .45);
  u.lift = (u.lift || 0) + ((up ? 1 : 0) - (u.lift || 0)) * Math.min(1, dt * 14);
  u.armL.rotation.set(1.1 * (1 - u.lift), 0, .45 + Math.sin(time * 14) * .25 * u.lift); u.armR.rotation.set(1.1 * (1 - u.lift), 0, -.45 - Math.sin(time * 14 + 1) * .25 * u.lift);
  u.body.position.y = up ? Math.abs(Math.sin(time * 9)) * .28 : Math.sin(time * 3) * .03;
  u.body.rotation.x = Math.sin(clamp(u.kick / .35, 0, 1) * Math.PI) * .45; // наклон вперёд при толчке
  hero.rotation.z = s * Math.sin(time * 21) * .012; hero.position.y = mode === 'play' ? Math.abs(Math.sin(time * 17)) * .05 : 0;
}

let snapCam = true;
function moveCamera(dt) {
  const s = g ? g.s : 16, tall = W / H < .8; world.track.at(s, G);
  if (mode === 'play' || mode === 'pause') {
    const back = tall ? 11 : 10;
    world.track.at(s - back, F);
    let up = tall ? 9.6 : 7.6;
    { // на гребне поднимаемся, чтобы видеть монстров на спуске поверх головы героя
      const head = tmp.subVectors(G.p, F.p).dot(F.u) + 4;
      for (const ahead of [12, 26]) { const k = back / (back + ahead), y = tmp.subVectors(world.track.at(s + ahead, T).p, F.p).dot(F.u) + 2; up = Math.max(up, (head - k * y) / (1 - k)); }
      up = Math.min(up, 21);
    }
    // в петле, наоборот, прижимаемся к вагончику, иначе он уходит под нижний край экрана
    let lp = 0; for (const [a, b] of world.track.loops) lp = Math.max(lp, clamp(Math.min(s - a + 25, b + 25 - s) / 30, 0, 1));
    for (const e of events) if (e.zone) lp = Math.max(lp, clamp(Math.min(s - e.zone[0] + 15, e.zone[1] + 15 - s) / 20, 0, 1)); // и внутри тоннелей
    lp = ease(lp); up += (5.2 - up) * lp;
    camPos.copy(F.p).addScaledVector(F.u, up);
    world.track.at(s + 13 - 6 * lp, T); camLook.copy(T.p).addScaledVector(T.u, (tall ? 5 : 2.7) * (1 - lp) + 1.2 * lp); tmp2.copy(F.u).lerp(G.u, .5).normalize();
    if (events.some(e => e.front?.())) { // погоня: едем спиной вперёд и видим, кто догоняет
      world.track.at(s + 11, F); camPos.copy(F.p).addScaledVector(F.u, 6.2).addScaledVector(F.r, 1.6);
      world.track.at(s - 9, T); camLook.copy(T.p).addScaledVector(T.u, tall ? 4.4 : 3.6); tmp2.copy(G.u);
    }
  } else { // спереди, лицом к герою; панель меню закрывает низ или правый край
    const a = Math.sin(time * .35) * .45 + .25, side = !tall && H < 561, r = tall ? 9.8 : side ? 8.3 : 9;
    camPos.copy(cart.position).addScaledVector(G.d, Math.cos(a) * r).addScaledVector(G.r, Math.sin(a) * r).addScaledVector(G.u, 2.8);
    camLook.copy(cart.position).addScaledVector(G.u, side ? 1.7 : tall ? -1.2 : -.9);
    if (side) camLook.addScaledVector(tmp.crossVectors(tmp2.subVectors(camLook, camPos), G.u).normalize(), 3.2);
    tmp2.set(0, 1, 0);
  }
  const w = g && mode !== 'over' && !calm ? clamp((g.v + g.push - 20) / 36, 0, 1) * 14 : 0; // на скорости обзор расширяется
  if (w !== wide) { wide = w; cam.fov = baseFov() + w; cam.updateProjectionMatrix(); }
  const k = snapCam ? 1 : 1 - Math.exp(-dt * (mode === 'play' ? 14 + g.push : 4)); snapCam = false;
  cam.position.lerp(camPos, k); camUp.lerp(tmp2, k).normalize(); cam.up.copy(camUp);
  lookNow.lerp(camLook, k); shake = Math.max(0, shake - dt * 2);
  if (shake && !calm) { cam.position.x += (Math.random() - .5) * shake * .7; cam.position.y += (Math.random() - .5) * shake * .7; }
  cam.lookAt(lookNow); cam.updateMatrixWorld(); world.sky.position.copy(cam.position);
}
const lookNow = new V3();

let prev = 0, slow = 0, frames = 0;
function step(dt) {
  if (mode !== 'pause') {
    if (g && g.jumped && mode === 'play') dt *= world.track.exit === 'wall' ? .4 : .8; // чуть замедляем самый зрелищный момент
    time += dt; if (gate) gate.update(dt);
    if (mode === 'play') play(dt);
    if (mode === 'over') { g.end += dt; g.v *= Math.exp(-dt * 2.2); g.s += g.v * dt; if ($('overTitle').textContent !== 'Ой-ой!' && Math.random() < dt * 5) burst(tmp2.copy(cart.position).add(tmp.set((Math.random() - .5) * 8, 6, (Math.random() - .5) * 8)), 12, .35, 7); }
    place(cart, g ? g.s : 16, 0, .2 + (g ? g.drop : 0));
    if (g && g.jumped && world.track.exit === 'ramp') { const a = ease(clamp((g.s - world.track.exitAt - 6) / 46, 0, 1)) * TAU; cart.rotateX(a); cart.position.addScaledVector(F.u, 1.5 * (1 - Math.cos(a))).addScaledVector(F.d, 1.5 * Math.sin(a)); } // сальто cart.visible = !(g && g.safe > 0 && mode === 'play' && Math.sin(time * 40) > .5);
    if (mode === 'play' && rock) cart.rotateZ(rock);
    animateHero(dt); spinStars(); moveBits(dt); moveCamera(dt);
  }
  renderer.render(scene, cam);
}
function loopFrame(now) {
  const raw = (now - prev) / 1000; prev = now; step(clamp(raw, 0, .05));
  if (mode === 'play') { frames++; if (raw > .024) slow++; if (frames > 120) { if (slow > 60 && ratio > 1) { ratio = Math.max(1, ratio - .35); resize(); } frames = slow = 0; } } // слабый телефон: снижаем чёткость
  requestAnimationFrame(loopFrame);
}

// ---------- кнопки ----------
const on = (id, f) => $(id).addEventListener('click', () => { Sound.init(); Sound.click(); f(); });
$('heroes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { Sound.init(); Sound.click(); setHero(b.dataset.id); hero.userData.cheer = 1; syncMenu(); store(); } });
$('worlds').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { Sound.init(); Sound.click(); setWorld(b.dataset.id); snapCam = true; syncMenu(); store(); } });
on('easy', () => { opt.level = 'easy'; syncMenu(); store(); }); on('hard', () => { opt.level = 'hard'; syncMenu(); store(); });
on('go', start); on('again', start); on('other', toMenu); on('quit', toMenu); on('pause', pause);
on('resume', () => { $('paused').hidden = true; mode = 'play'; Sound.resume(); });
document.querySelectorAll('.mute').forEach(b => b.addEventListener('click', () => { Sound.init(); opt.muted = !opt.muted; Sound.mute(opt.muted); syncMenu(); store(); }));
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); Sound.suspend(); } else if (mode !== 'pause') Sound.resume(); });
addEventListener('resize', resize);

Sound.mute(opt.muted); setWorld(opt.world); setHero(opt.hero); syncMenu();
window.murgorki = { step, get g() { return g; }, get mobs() { return mobs; }, get mode() { return mode; }, world: () => world, hero: () => hero, project, get events() { return events; } }; // для проверки из консоли
requestAnimationFrame(t => { prev = t; loopFrame(t); });
}
