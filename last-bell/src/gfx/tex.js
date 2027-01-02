// Every surface in the game is generated here at start-up; nothing is loaded from disk.
// Detail textures are packed: R = brightness (mean ~0.5), G = height, B = large colour variation, A = roughness.
import * as THREE from 'three';
import { fbm, vnoise, cells, clamp, smooth, rng } from '../util.js';

const ridge = (v) => 1 - Math.abs(v * 2 - 1);
const KINDS = {
  ground: (u, v) => { const a = fbm(u * 24, v * 24, 4, 3, 24), b = vnoise(u * 128, v * 128, 9, 128), h = a * 0.6 + b * 0.4; return [0.3 + h * 0.42, h, fbm(u * 4, v * 4, 3, 5, 4), 0.9]; },
  dirt: (u, v) => { const [d, e, id] = cells(u * 30, v * 30, 30, 4); const peb = smooth(0.1 + id * 0.35, 0.04, d) * smooth(0.0, 0.2, e) * (id > 0.55 ? 1 : 0), a = fbm(u * 16, v * 16, 5, 8, 16); return [0.28 + a * 0.35 + peb * 0.09, a * 0.75 + peb * 0.3, fbm(u * 3, v * 3, 3, 2, 3), 0.95 - peb * 0.2]; },
  rock: (u, v) => { const w = fbm(u * 6, v * 6, 4, 21, 6), s = fbm(u * 5, v * 15 + w * 3, 5, 11, [5, 15]) , r = ridge(fbm(u * 8, v * 8, 5, 31, 8)); const h = clamp(s * 0.3 + r * 0.45 + w * 0.35); return [0.3 + h * 0.38, h, w, 0.85]; },
  snow: (u, v) => { const a = fbm(u * 10, v * 10, 4, 41, 10), b = vnoise(u * 170, v * 170, 3, 170); return [0.44 + a * 0.12 + b * 0.05, a * 0.8 + b * 0.2, a, 0.55 + b * 0.3]; },
  cobble: (u, v) => { const [d, e, id] = cells(u * 9, v * 9, 9, 6); const st = smooth(0.02, 0.22, e), n = fbm(u * 40, v * 40, 3, 5, 40); return [0.14 + st * (0.24 + id * 0.16) + n * 0.12, st * (0.75 - d * 0.35) + n * 0.15, id, 0.8 - st * 0.1]; },
  brick: (u, v) => { const row = Math.floor(v * 8), x = u * 4 + (row % 2) * 0.5, fx = x % 1, fy = (v * 8) % 1; const e = Math.min(fx, 1 - fx) * 2, f = Math.min(fy, 1 - fy); const st = smooth(0.01, 0.1, Math.min(e, f)), n = fbm(u * 24, v * 24, 5, 15, 24), id = vnoise(Math.floor(x) % 4 * 7.3, row * 3.1, 8); return [0.16 + st * (0.2 + id * 0.12) + n * 0.2, st * 0.7 + n * 0.3, id, 0.86]; },
  wood: (u, v) => { const pl = Math.floor(u * 6), e = Math.min((u * 6) % 1, 1 - (u * 6) % 1), gr = fbm(u * 64, v * 4, 4, 12 + pl, [64, 4]), g2 = vnoise(u * 180, v * 6 + pl * 5, 3), st = smooth(0, 0.07, e); return [(0.25 + gr * 0.4 + g2 * 0.1) * (0.45 + 0.55 * st), st * 0.6 + gr * 0.4, vnoise(pl * 3.7, 1, 4), 0.85]; },
  thatch: (u, v) => { const r = (v * 5 + fbm(u * 10, v * 10, 2, 3, 10) * 0.25) % 1, g = vnoise(u * 150, v * 9, 7, [150, 9]), g2 = vnoise(u * 60, v * 5, 6, [60, 5]); return [0.2 + g * 0.3 + g2 * 0.15 + r * 0.15, r * 0.6 + g * 0.4, g2, 0.95]; },
  plaster: (u, v) => { const a = fbm(u * 8, v * 8, 5, 51, 8), b = vnoise(u * 90, v * 90, 2, 90); return [0.4 + a * 0.18 + b * 0.04, a * 0.7 + b * 0.3, a, 0.92]; },
  metal: (u, v) => { const a = fbm(u * 12, v * 12, 5, 61, 12), [d] = cells(u * 14, v * 14, 14, 3); return [0.4 + a * 0.25 - smooth(0.35, 0, d) * 0.06, a * 0.5 + d * 0.5, fbm(u * 5, v * 5, 4, 8, 5), 0.32 + a * 0.4]; },
  cloth: (u, v) => { const wv = (Math.sin(u * 402.12) * Math.sin(v * 402.12)) * 0.5 + 0.5, a = fbm(u * 8, v * 8, 4, 71, 8); return [0.4 + wv * 0.05 + a * 0.2, wv * 0.4 + a * 0.6, a, 0.95]; },
  leather: (u, v) => { const [, e] = cells(u * 40, v * 40, 40, 9), a = fbm(u * 10, v * 10, 4, 81, 10); const c = smooth(0, 0.25, e); return [0.3 + a * 0.28 + c * 0.1, c * 0.5 + a * 0.5, a, 0.62 + a * 0.25]; },
  mail: (u, v) => { const N = 26, y = v * N, row = Math.floor(y), x = u * N + (row % 2) * 0.5, d = Math.hypot((x % 1) - 0.5, (y % 1) - 0.5), k = smooth(0.17, 0.02, Math.abs(d - 0.36)), a = fbm(u * 6, v * 6, 3, 17, 6); return [0.14 + k * 0.38 + a * 0.1, k, a, 0.5 - k * 0.12]; },
  clay: (u, v) => { const w = fbm(u * 8, v * 8, 3, 91, 8) * 0.6; const [, e, id] = cells(u * 7 + w * 0.01, v * 7, 7, 12); const cr = smooth(0, 0.05, e), n = fbm(u * 30, v * 30, 4, 19, 30); return [(0.25 + n * 0.3 + id * 0.1) * (0.3 + 0.7 * cr), cr * 0.7 + n * 0.3, 1 - cr, 0.9]; },
  bark: (u, v) => { const a = ridge(fbm(u * 18, v * 3, 5, 101, [18, 3])), b = vnoise(u * 90, v * 22, 5); return [0.16 + a * 0.4 + b * 0.14, a * 0.8 + b * 0.2, fbm(u * 3, v * 3, 2, 4, 3), 0.95]; },
  skin: (u, v) => { const a = fbm(u * 6, v * 6, 3, 111, 6), b = vnoise(u * 140, v * 140, 2, 140); return [0.46 + a * 0.07 + b * 0.03, b, a, 0.6]; },
};
const cache = {};
export function detail(kind) {
  if (cache[kind]) return cache[kind];
  const N = 512, d = new Uint8Array(N * N * 4), f = KINDS[kind];
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 4) { const c = f(i / N, j / N); for (let q = 0; q < 4; q++) d[k + q] = clamp(c[q]) * 255; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return (cache[kind] = t);
}
export const KIND_NAMES = Object.keys(KINDS);

/** Alpha-cut foliage cards. */
export function leafTexture(type) {
  const key = 'leaf-' + type; if (cache[key]) return cache[key];
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = rng(type.length * 77 + 5);
  const leaf = (x, y, a, l, w, col) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(w, -l * 0.45, 0, -l); g.quadraticCurveTo(-w, -l * 0.45, 0, 0); g.fill(); g.restore(); };
  const shade = () => { const v = 120 + r() * 120 | 0; return `rgb(${v},${v},${v})`; };
  if (type === 'pine') {
    g.strokeStyle = '#555'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 10); g.stroke();
    for (let i = 0; i < 46; i++) { const y = 250 - i * 5.2, L = 105 * (1 - i / 50) + 12; for (const s of [-1, 1]) { g.strokeStyle = shade(); g.lineWidth = 3.4; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(128, y); g.lineTo(128 + s * L * r.range(0.75, 1), y - 34 - r() * 22); g.stroke(); } } }
  } else if (type === 'willow') {
    for (let i = 0; i < 15; i++) { const x = 14 + i * 16, L = 150 + r() * 100; for (let y = 0; y < L; y += 9) { leaf(x + Math.sin(y * 0.04 + i) * 5, y, Math.PI * (0.8 + r() * 0.4), 24, 6, shade()); } }
  } else if (type === 'reed') {
    for (let i = 0; i < 22; i++) leaf(128 + r.range(-70, 70), 256, r.range(-0.32, 0.32), r.range(130, 250), 9, shade());
  } else {
    for (let i = 0; i < 190; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 104; leaf(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r() * 6.28, r.range(20, 36), 13, shade()); }
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return (cache[key] = t);
}
export function softDot() {
  if (cache.dot) return cache.dot;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.35, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64);
  return (cache.dot = new THREE.CanvasTexture(c));
}
