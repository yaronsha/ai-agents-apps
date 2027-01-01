// The background music: a relaxed bossa nova for nylon guitar, bass, vibraphone and light percussion.
// It is written to stay in the background for a long time. The form is 96 bars, about three and a half
// minutes, so no night hears it twice. The line-up changes every 8 bars, the melody rests more than it
// plays, and no two bars are strummed exactly alike.

// Four upper notes for the guitar and a bass root, as MIDI notes in F major.
const CH = {
  F: [41, 57, 60, 64, 67], Gm: [43, 58, 62, 65, 69], C: [48, 58, 62, 64, 69], Am: [45, 55, 60, 64, 69], D: [50, 54, 60, 63, 69],
  Bb: [46, 57, 62, 65, 72], Bbm: [46, 55, 61, 65, 70],
};
const A = ['F', 'F', 'Gm', 'C', 'Am', 'D', 'Gm', 'C'], A2 = ['F', 'F', 'Gm', 'C', 'Am', 'D', 'Gm', 'F'], B = ['Bb', 'Bbm', 'Am', 'D', 'Gm', 'C', 'F', 'C'];
// Melodies: for each bar, [eighth, note, length in eighths].
const MA = [[[2, 76, 2], [4, 79, 3], [7, 77, 1]], [[0, 76, 3], [4, 72, 4]], [[2, 74, 2], [4, 77, 3], [7, 76, 1]], [[0, 74, 3], [4, 69, 4]], [[2, 72, 2], [4, 76, 3], [7, 74, 1]], [[0, 72, 3], [3, 69, 4]], [[2, 70, 2], [4, 74, 3], [7, 72, 1]], [[0, 69, 2], [2, 67, 6]]];
const MB = [[[0, 77, 4], [5, 74, 3]], [[0, 73, 4], [5, 70, 3]], [[0, 72, 3], [4, 76, 4]], [[0, 75, 3], [4, 72, 4]], [[2, 74, 2], [4, 70, 4]], [[0, 69, 3], [4, 74, 4]], [[0, 72, 8]], []];
// Who plays in each 8-bar section: b bass, p percussion, m the melody, i a few improvised notes.
const FORM = [[A, 'b'], [A2, 'bpm'], [B, 'bp'], [A2, 'bpm'], [A, 'bpi'], [A2, 'bp'], [B, 'bpm'], [A2, 'b'], [A, 'bp'], [A2, 'bpi'], [B, 'bpm'], [A2, 'bm']];
export const BARS = FORM.length * 8;
// Strumming patterns over one bar, in eighths. Odd and even bars answer each other.
const STRUM = [[[0, 3, 6], [0, 3, 5], [0, 3]], [[2, 5], [1, 4, 7], [2, 5, 7]]];
const STICK = [[0, 3, 6], [2, 5]];
const hz = (n) => 440 * 2 ** ((n - 69) / 12), pick = (a) => a[(Math.random() * a.length) | 0], soft = (v) => v * (0.82 + Math.random() * 0.36);

export function makeBand(ac, out) {
  const dry = ac.createGain(), wet = ac.createGain(), room = ac.createConvolver(), warm = ac.createBiquadFilter(), strings = {}, sr = ac.sampleRate;
  warm.type = 'lowpass'; warm.frequency.value = 4200; warm.Q.value = 0.4; dry.connect(warm); warm.connect(out); wet.gain.value = 0.2; dry.connect(room); room.connect(wet); wet.connect(warm);
  const ir = ac.createBuffer(2, sr * 1.4, sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let y = 0; for (let i = 0; i < d.length; i++) { y += ((Math.random() * 2 - 1) - y) * 0.35; d[i] = y * Math.exp((-5 * i) / d.length); } } room.buffer = ir;
  const hiss = ac.createBuffer(1, sr, sr), h = hiss.getChannelData(0); for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;

  // A plucked nylon string. The start is smoothed so the attack is a fingertip, not a pick, and the delay is fractional so it is in tune.
  function string(n) {
    if (strings[n]) return strings[n];
    const f = hz(n), b = ac.createBuffer(1, (sr * 1.8) | 0, sr), d = b.getChannelData(0), P = sr / f - 0.5, N = Math.floor(P), fr = P - N, damp = Math.pow(0.001, 1 / (f * 2.6));
    let y = 0, z = 0; const e = Array.from({ length: N }, () => (z += ((y += ((Math.random() * 2 - 1) - y) * 0.3) - z) * 0.3)), mid = e.reduce((p, q) => p + q, 0) / N, top = Math.max(...e.map((q) => Math.abs(q - mid)));
    for (let i = 0; i < d.length; i++) { const at = (k) => (k < 0 ? 0 : d[k]), s = (k) => at(k) * (1 - fr) + at(k - 1) * fr; d[i] = (i < N ? (e[i] - mid) / top : 0) + damp * 0.5 * (s(i - N) + s(i - N - 1)); }
    const fade = sr * 0.3; for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade;
    return (strings[n] = b);
  }
  function guitar(n, t, v, len) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = string(n); g.gain.setValueAtTime(v, t); g.gain.setTargetAtTime(0, t + len, 0.09); s.connect(g).connect(dry); s.start(t); s.stop(t + len + 0.6); }
  function sine(f, t, v, a, decay, len, type = 'sine') { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + a, decay); g.gain.setTargetAtTime(0, t + len, 0.06); o.connect(g).connect(dry); o.start(t); o.stop(t + len + 0.45); }
  const bass = (n, t, v, len) => { sine(hz(n), t, v, 0.014, 0.5, len); sine(hz(n + 12), t, v * 0.22, 0.01, 0.18, len); };
  const vibes = (n, t, v, len) => { sine(hz(n), t, v, 0.012, 0.75, len); sine(hz(n) * 3.98, t, v * 0.09, 0.004, 0.07, 0.3); };
  const shh = (t, v, f, dur) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = hiss; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 0.9; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.35); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(b).connect(g).connect(dry); s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.01); };

  let strum = [];
  /** Schedule one eighth note. `step` counts from the start of the song, `st` is its length, `key` moves the song up or down. */
  return (step, t, st, key = 0) => {
    const i = step % 8, bar = ((step / 8) | 0) % BARS, [chords, who] = FORM[(bar / 8) | 0], b = bar % 8, c = CH[chords[b]], late = () => Math.random() * 0.012, at = t + late();
    if (i === 0) strum = pick(STRUM[bar % 2]);
    if (strum.includes(i)) { const next = strum.find((x) => x > i) ?? 8, v = soft(i === 0 ? 0.3 : 0.25); for (let k = 1; k < 5; k++) guitar(c[k] + key, at + k * 0.007, v, (next - i) * st * 0.85); }
    if (who.includes('b')) {
      const root = c[0] + key, fifth = root + (c[0] > 45 ? -5 : 7);
      if (i === 0) bass(root, t, soft(0.5), st * 3.2); else if (i === 4) bass(chords[b] === 'D' ? root : fifth, t, soft(0.4), st * 2.8); else if ((i === 3 || i === 7) && Math.random() < 0.22) bass(i === 3 ? root : CH[chords[(b + 1) % 8]][0] + key, t, 0.24, st * 0.8);
    } else if (i === 0) guitar(c[0] + key, t, 0.4, st * 7);
    if (who.includes('p')) { shh(at, soft(i % 2 ? 0.035 : 0.06), 5200, 0.07); if (STICK[bar % 2].includes(i)) shh(t, soft(0.11), 1500, 0.028); }
    if (who.includes('m')) for (const [s, n, len] of (chords === B ? MB : MA)[b]) if (s === i) vibes(n + key, at, soft(0.2), len * st * 1.1);
    // Improvised bars: two or three chord notes, then silence.
    if (who.includes('i') && b % 4 < 2 && [1, 4, 6].includes(i) && Math.random() < 0.7) vibes(c[1 + ((Math.random() * 4) | 0)] + 12 + key, at, soft(0.15), st * 2.5);
  };
}
