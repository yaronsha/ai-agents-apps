export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export function rng(seed) {
  let s = seed >>> 0;
  const f = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Value noise in 0..1. `per` makes it tile with that period. */
export function vnoise(x, y, seed = 0, per = 0) {
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const pq = per?.[1] ?? per, pp = per?.[0] ?? per, mx = pp ? (v) => ((v % pp) + pp) % pp : (v) => v, my = pq ? (v) => ((v % pq) + pq) % pq : (v) => v;
  const a = hash(mx(xi), my(yi), seed), b = hash(mx(xi + 1), my(yi), seed), c = hash(mx(xi), my(yi + 1), seed), d = hash(mx(xi + 1), my(yi + 1), seed);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}
export function fbm(x, y, oct = 4, seed = 0, per = 0) {
  let v = 0, a = 0.5, n = 0, f = 1;
  for (let i = 0; i < oct; i++) { v += a * vnoise(x * f, y * f, seed + i * 17, per?.[1] ? [per[0] * f, per[1] * f] : per * f); n += a; a *= 0.5; f *= 2; }
  return v / n;
}
/** Tiling cell noise: returns [distance to nearest point, distance to nearest edge, cell id]. */
export function cells(x, y, per, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ((xi + i) % per + per) % per, cy = ((yi + j) % per + per) % per;
    const px = xi + i + 0.15 + 0.7 * hash(cx, cy, seed), py = yi + j + 0.15 + 0.7 * hash(cx, cy, seed + 7);
    const d = Math.hypot(px - x, py - y);
    if (d < d1) { d2 = d1; d1 = d; id = hash(cx, cy, seed + 13); } else if (d < d2) d2 = d;
  }
  return [d1, d2 - d1, id];
}
