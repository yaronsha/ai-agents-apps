// Every sound is synthesised: sizzle, flames, bells, the dog, and a small darbuka-and-oud band.
let ac, master, music, sfx, noise, sizzleGain, fireGain, timer = 0, beat = 0, nextT = 0, plucks = {};
export const audio = { muted: false, musicOn: true, start, setMuted, setSizzle, setMusic, play };

function start() {
  if (ac) { ac.resume?.(); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  ac = new C(); master = ac.createGain(); master.gain.value = audio.muted ? 0 : 0.8;
  const comp = ac.createDynamicsCompressor(); master.connect(comp).connect(ac.destination);
  music = ac.createGain(); music.gain.value = 0.2; music.connect(master);
  sfx = ac.createGain(); sfx.gain.value = 0.75; sfx.connect(master);
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // sizzle: bright noise with random crackle
  const cr = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), c = cr.getChannelData(0); let e = 0;
  for (let i = 0; i < c.length; i++) { if (Math.random() < 0.0011) e = 0.4 + Math.random() * 0.6; e *= 0.993; c[i] = (Math.random() * 2 - 1) * (0.13 + e); }
  sizzleGain = loop(cr, 'highpass', 3200); fireGain = loop(noise, 'lowpass', 260); fireGain.gain.value = 0.05;
  nextT = ac.currentTime + 0.1; timer = setInterval(band, 90);
}
function loop(buf, type, f) { const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; s.loop = true; q.type = type; q.frequency.value = f; g.gain.value = 0; s.connect(q).connect(g).connect(sfx); s.start(); return g; }
function setMuted(m) { audio.muted = m; if (ac) master.gain.setTargetAtTime(m ? 0 : 0.8, ac.currentTime, 0.05); }
function setMusic(level) { if (ac) music.gain.setTargetAtTime(audio.musicOn ? level : 0, ac.currentTime, 0.4); }
function setSizzle(k, fire) { if (!ac) return; sizzleGain.gain.setTargetAtTime(Math.min(0.42, k * 0.075), ac.currentTime, 0.15); fireGain.gain.setTargetAtTime(0.05 + fire * 0.3, ac.currentTime, 0.2); }

function tone(f, t, dur, { type = 'sine', v = 0.3, to = f, out = sfx, a = 0.005 } = {}) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
}
function burst(t, dur, f, { type = 'bandpass', q = 1, v = 0.3, to = f, out = sfx } = {}) {
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
function play(n, x = 0) {
  if (!ac || audio.muted) return; const t = ac.currentTime;
  switch (n) {
    case 'place': burst(t, 0.55, 5200, { v: 0.5, to: 2600, q: 0.6 }); tone(130, t, 0.09, { v: 0.25, to: 70 }); break;
    case 'flip': burst(t, 0.12, 900, { v: 0.2, to: 2400 }); burst(t + 0.24, 0.5, 5600, { v: 0.5, to: 2600, q: 0.6 }); break;
    case 'take': tone(420, t, 0.09, { type: 'triangle', v: 0.22, to: 640 }); break;
    case 'side': tone(320, t, 0.07, { type: 'triangle', v: 0.2, to: 460 }); break;
    case 'ready': tone(1320, t, 0.22, { v: 0.09 }); tone(1980, t + 0.05, 0.25, { v: 0.05 }); break;
    case 'no': tone(190, t, 0.14, { type: 'square', v: 0.07, to: 150 }); break;
    case 'serve': [0, 4, 7].forEach((s, i) => tone(523 * 2 ** ((s + x * 2) / 12), t + i * 0.07, 0.3, { type: 'triangle', v: 0.2 })); break;
    case 'perfect': [0, 4, 7, 12, 16].forEach((s, i) => tone(587 * 2 ** ((s + x) / 12), t + i * 0.06, 0.4, { type: 'triangle', v: 0.2 })); break;
    case 'angry': tone(240, t, 0.25, { type: 'sawtooth', v: 0.1, to: 170 }); tone(170, t + 0.24, 0.4, { type: 'sawtooth', v: 0.11, to: 90 }); break;
    case 'bell': tone(988, t, 0.5, { v: 0.12 }); tone(784, t + 0.16, 0.6, { v: 0.12 }); break;
    case 'flare': burst(t, 0.7, 300, { type: 'lowpass', v: 0.8, to: 1500 }); break;
    case 'douse': burst(t, 0.9, 7000, { type: 'highpass', v: 0.4, to: 2500 }); break;
    case 'bark': for (const d of [0, 0.2]) { tone(520, t + d, 0.11, { type: 'sawtooth', v: 0.2, to: 230 }); burst(t + d, 0.1, 900, { v: 0.25 }); } break;
    case 'knob': burst(t, 0.03, 2500, { v: 0.35, q: 3 }); break;
    case 'boom': burst(t, 1.1, 420, { type: 'lowpass', v: 0.32, to: 60 }); break;
    case 'win': [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => tone(440 * 2 ** (s / 12), t + i * 0.12, 0.5, { type: 'triangle', v: 0.22 })); break;
    case 'lose': [7, 5, 1, 0].forEach((s, i) => tone(294 * 2 ** (s / 12), t + i * 0.22, 0.6, { type: 'triangle', v: 0.22 })); break;
    case 'click': tone(600, t, 0.05, { type: 'triangle', v: 0.14 }); break;
  }
}

// Karplus-Strong string
function pluck(f) {
  if (plucks[f]) return plucks[f];
  const sr = ac.sampleRate, b = ac.createBuffer(1, sr * 1.3, sr), d = b.getChannelData(0), N = Math.round(sr / f), r = new Float32Array(N).map(() => Math.random() * 2 - 1);
  for (let i = 0; i < d.length; i++) { const j = i % N; d[i] = r[j]; r[j] = (r[j] + r[(j + 1) % N]) * 0.4972; }
  return (plucks[f] = b);
}
const HIJAZ = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16];
const TUNE = [
  [4, -1, 3, 4, 5, 4, 3, -1, 2, -1, 3, 2, 1, -1, 0, -1], [0, -1, 1, 2, 3, -1, 4, -1, 5, 4, 3, 2, 3, -1, -1, -1],
  [7, -1, 6, 5, 4, -1, 5, 4, 3, -1, 4, 3, 2, 1, 0, -1], [4, 4, 5, 4, 3, 2, 3, -1, 2, 2, 3, 2, 1, -1, 0, -1],
];
function band() {
  if (!audio.musicOn || audio.muted) { nextT = ac.currentTime + 0.1; return; }
  const st = 60 / 104 / 2;
  while (nextT < ac.currentTime + 0.25) {
    const i = beat % 16, bar = (beat / 16) | 0, t = nextT;
    const dr = ['D', 't', 'T', 't', 'T', 't', 'D', 't', 'D', 't', 'T', 't', 'T', 't', 't', 'T'][i];
    if (dr === 'D') tone(120, t, 0.2, { v: 0.75, to: 58, out: music }); else burst(t, dr === 'T' ? 0.07 : 0.03, 2600, { v: dr === 'T' ? 0.45 : 0.12, q: 2, out: music });
    if (i % 8 === 0) tone(73.4 * 2 ** ([0, 0, 5, 0][bar % 4] / 12), t, 0.55, { type: 'triangle', v: 0.55, out: music });
    if (bar % 8 > 1) { const n = TUNE[bar % 4][i]; if (n >= 0) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = pluck(293.66 * 2 ** (HIJAZ[n] / 12)); g.gain.value = 0.55; s.connect(g).connect(music); s.start(t); } }
    nextT += st; beat++;
  }
}
