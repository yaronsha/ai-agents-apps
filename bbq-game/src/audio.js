// Every sound is synthesised: sizzle, flames, bells and the dog. The music is in music.js.
import { makeBand } from './music.js';

let ac, master, music, sfx, noise, sizzleGain, fireGain, band, beat = 0, nextT = 0, key = 0, pace = 104, level = 1;
const MUSIC = 0.3;
export const audio = { muted: false, musicOn: true, start, setMuted, setMusicOn, setSizzle, setMusic, song, play };

function start() {
  if (ac) { ac.resume?.(); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  ac = new C(); master = ac.createGain(); master.gain.value = 0.8;
  const comp = ac.createDynamicsCompressor(); master.connect(comp).connect(ac.destination);
  music = ac.createGain(); music.gain.value = audio.musicOn ? level * MUSIC : 0; music.connect(master);
  sfx = ac.createGain(); sfx.gain.value = audio.muted ? 0 : 0.75; sfx.connect(master);
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // sizzle: bright noise with random crackle
  const cr = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), c = cr.getChannelData(0); let e = 0;
  for (let i = 0; i < c.length; i++) { if (Math.random() < 0.0011) e = 0.4 + Math.random() * 0.6; e *= 0.993; c[i] = (Math.random() * 2 - 1) * (0.13 + e); }
  sizzleGain = loop(cr, 'highpass', 3200); fireGain = loop(noise, 'lowpass', 260); fireGain.gain.value = 0.05;
  nextT = ac.currentTime + 0.1; band = makeBand(ac, music); setInterval(schedule, 90);
}
function loop(buf, type, f) { const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; s.loop = true; q.type = type; q.frequency.value = f; g.gain.value = 0; s.connect(q).connect(g).connect(sfx); s.start(); return g; }
// Sound effects and music are switched separately.
function setMuted(m) { audio.muted = m; if (ac) sfx.gain.setTargetAtTime(m ? 0 : 0.75, ac.currentTime, 0.05); }
function setMusicOn(on) { audio.musicOn = on; if (ac) music.gain.setTargetAtTime(on ? level * MUSIC : 0, ac.currentTime, 0.08); }
/** How present the music is: 1 in play, less behind a menu. */
function setMusic(k) { level = k; if (ac && audio.musicOn) music.gain.setTargetAtTime(k * MUSIC, ac.currentTime, 0.4); }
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

/** Each night starts the song from the top, in its own key and at its own pace. */
function song(i) { key = [0, 2, -3, 3, -1, 1, -2][i % 7]; pace = [104, 108, 102, 112, 108, 110, 114][i % 7]; beat = 0; if (ac) nextT = Math.max(nextT, ac.currentTime + 0.4); }
function schedule() {
  const st = 30 / pace, now = ac.currentTime;
  if (!audio.musicOn || document.hidden || nextT < now) { nextT = Math.max(nextT, now + 0.1); if (!audio.musicOn || document.hidden) return; }
  while (nextT < now + 0.3) { band(beat++, nextT, st, key); nextT += st; }
}
