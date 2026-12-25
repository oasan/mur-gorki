// Все звуки синтезируются в браузере, звуковых файлов нет.
const Sound = (() => {
  let ac, master, music, rail, railGain, timer, next = 0, step = 0, tune = null, muted = false;
  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ac = new A(); ac.resume();
    master = ac.createGain(); master.gain.value = muted ? 0 : .8;
    const comp = ac.createDynamicsCompressor(); master.connect(comp).connect(ac.destination);
    music = ac.createGain(); music.gain.value = .32; music.connect(master);
    // стук и шум колёс
    rail = ac.createBufferSource(); rail.buffer = noise(2); rail.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 240; f.Q.value = .8;
    railGain = ac.createGain(); railGain.gain.value = 0; rail.connect(f).connect(railGain).connect(master); rail.start(); rail.filter = f;
    timer = setInterval(tick, 60);
  }
  function noise(sec) { const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  function tone(type, f0, f1, dur, vol, at = 0, out = master) {
    if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + .03);
  }
  function hiss(freq, dur, vol, at = 0) {
    if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise(dur); f.type = 'bandpass'; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f).connect(g).connect(master); s.start(t);
  }
  function tick() {
    if (!tune || ac.state !== 'running') return;
    const d = 60 / tune.bpm / 2; if (next < ac.currentTime) next = ac.currentTime + .05;
    while (next < ac.currentTime + .2) {
      const at = next - ac.currentTime, i = step % 16, bar = Math.floor(step / 16) % 4, hz = n => tune.root * 2 ** (n / 12);
      const n = tune.notes[(i + (bar === 3 ? 4 : 0)) % 16];
      if (n !== null) tone(tune.wave, hz(n), hz(n), d * 1.5, tune.wave === 'square' ? .13 : .32, at, music);
      if (i % 4 === 0) tone('triangle', hz(tune.bass[bar] - 24), hz(tune.bass[bar] - 24), d * 3, .55, at, music);
      if (i % 4 === 2) tone('triangle', hz(tune.bass[bar] - 12), hz(tune.bass[bar] - 12), d, .3, at, music);
      if (i % 2 === 1) hiss(7000, .04, .05, at);
      next += d; step++;
    }
  }
  return {
    init,
    play(t) { tune = t; step = 0; },
    speed(v) { if (railGain) { railGain.gain.setTargetAtTime(v ? .04 + v * .006 : 0, ac.currentTime, .15); rail.filter.frequency.setTargetAtTime(150 + v * 16, ac.currentTime, .15); } },
    suspend() { ac?.suspend(); }, resume() { ac?.resume(); },
    mute(m) { muted = m; if (ac) master.gain.setTargetAtTime(m ? 0 : .8, ac.currentTime, .02); },
    pop(n = 0) { const k = 2 ** (Math.min(n, 10) / 12); tone('sine', 420 * k, 1100 * k, .13, .5); hiss(1800, .09, .3); },
    swipe() { hiss(1200, .2, .5); tone('sine', 900, 250, .22, .3); },
    push(k) { hiss(500 + k * 900, .28, .55); tone('triangle', 130 + k * 90, 260 + k * 200, .2, .3); },
    leap() { tone('triangle', 200, 900, .8, .4); hiss(700, 1, .7); hiss(2400, .8, .3, .15); },
    knock() { tone('square', 260, 140, .1, .22); hiss(700, .07, .4); },
    bump() { tone('sawtooth', 190, 55, .3, .35); hiss(300, .25, .7); },
    star(n = 0) { tone('sine', 880 * 2 ** ((n % 5) * 2 / 12), 1000 * 2 ** ((n % 5) * 2 / 12), .14, .22); },
    roar() { tone('sawtooth', 110, 60, .9, .4); tone('sawtooth', 83, 48, .9, .35); hiss(260, .8, .5); },
    boom() { hiss(200, .9, 1); tone('sine', 160, 35, .7, .7); },
    win() { [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => tone('triangle', 392 * 2 ** (n / 12), 392 * 2 ** (n / 12), .3, .45, i * .12)); },
    sad() { [7, 5, 3, 0].forEach((n, i) => tone('triangle', 262 * 2 ** (n / 12), 262 * 2 ** (n / 12), .28, .4, i * .18)); },
    click() { tone('sine', 520, 760, .08, .3); },
  };
})();
