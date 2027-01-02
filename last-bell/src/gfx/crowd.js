// Hundreds of simple standing figures for the armies, drawn as instances that shift their weight.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Kit, scatter } from './build.js';
import { patch } from './mat.js';
import { rng } from '../util.js';

let mat; const geos = {};
function figure(side, v) {
  const key = side + v; if (geos[key]) return geos[key].clone(); const k = new Kit(), m = 'cloth', h = side === 'host', body = h ? ['#5a5148', '#4a4b44', '#63584a'][v] : ['#2f5f7a', '#9a6a34', '#2a6a5e'][v], skin = h ? '#9a8c78' : ['#b98662', '#8a5a40', '#d0a07a'][v], iron = h ? '#55524a' : '#a5a6a4';
  for (const s of [-1, 1]) k.cyl(m, h ? '#4a4238' : '#4a3b2c', 0.09, 0.11, 0.85, s * 0.12, 0, 0, 6); k.lathe(m, body, [[0.3, 0.45], [0.2, 0.95], [0.25, 1.3], [0.2, 1.48], [0.07, 1.55]], 0, 0, 0, 9); for (const s of [-1, 1]) k.beam(m, h ? skin : body, [s * 0.25, 1.42, 0], [s * 0.33, 0.95, 0.16], 0.13); k.add(m, skin, new THREE.SphereGeometry(0.13, 9, 7).scale(0.9, 1.15, 1), 0, 1.7, 0.02);
  if (!h || v === 1) k.add(m, iron, new THREE.SphereGeometry(0.155, 9, 6, 0, 6.283, 0, 1.6).scale(1, 1.15, 1.05), 0, 1.71, 0); if (v < 2) { k.cyl(m, '#4a3625', 0.022, 0.022, 2.7, 0.36, 0.1, 0.2, 5); k.add(m, iron, new THREE.ConeGeometry(0.055, 0.34, 5), 0.36, 2.95, 0.2); } if (v !== 1) k.cyl(m, h ? '#5f5a4a' : '#c9b78e', 0.34, 0.34, 0.07, -0.36, 1.05, 0.26, 12, 1.5708);
  if (v === 2) { k.cyl(m, '#3a2c20', 0.03, 0.03, 4, 0.3, 0, -0.1, 5); k.add(m, h ? '#3c4440' : body, new THREE.BoxGeometry(0.9, 1.4, 0.03), 0.76, 3.3, -0.1); } return (geos[key] = mergeGeometries(k.m[m], false)).clone();
}
export function crowd(c, ground, clear) {
  mat ??= patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 'crowd', (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float cp = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3; transformed.x += sin(uTime * 1.3 + cp) * .035 * position.y; transformed.y += abs(sin(uTime * ${c.side === 'host' ? '1.1' : '2.2'} + cp)) * .05 * step(.3, position.y);`); });
  const r = rng(Math.abs(c.x * 7 + c.z * 3) + 11), G = new THREE.Group(), sets = [[], [], []]; for (let i = 0, t = 0; i < c.n && t < c.n * 14; t++) { const x = c.x + r.range(-0.5, 0.5) * c.w, z = c.z + r.range(-0.5, 0.5) * c.d; if (Math.abs(x) > ground.half - 2 || Math.abs(z) > ground.half - 2 || ground.edge(x, z) < 4.5 || ground.slope(x, z) > 1 || !clear(x, z, 0)) continue; const v = r() < 0.07 ? 2 : r() < 0.55 ? 0 : 1; sets[v].push([x, ground.height(x, z) - 0.04, z, (c.side === 'host' ? 0 : Math.PI) + r.range(-0.3, 0.3) + (c.side === 'host' ? -Math.sign(x) * Math.min(0.7, Math.abs(x) * 0.008) : 0), r.range(0.92, 1.1)]); i++; }
  sets.forEach((s, v) => s.length && G.add(scatter(figure(c.side, v), mat, s, { shadow: false }))); return G;
}
