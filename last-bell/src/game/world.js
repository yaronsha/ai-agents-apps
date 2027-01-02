// Turns a chapter's data into a lit, populated scene.
import * as THREE from 'three';
import { Ground, grass, waterMesh, lavaMesh } from '../gfx/terrain.js';
import { Kit, PROPS, forest, scatter, rockGeo, reeds } from '../gfx/build.js';
import { motes } from '../gfx/fx.js';
import { surf, U } from '../gfx/mat.js';
import { rng, vnoise } from '../util.js';

// Solid footprints: number = circle radius, [halfWidth, halfDepth] = box, list of [dx, dz, r] = several circles.
const SOLID = { cottage: [3.5, 2.8], belltower: [2.5, 2.5], well: 1.2, stall: [1.6, 1], cart: 1.3, barrel: 0.45, crate: 0.65, lantern: 0.18, fence: [2, 0.15], arch: 'arch', wall: [2.6, 0.5], column: 0.8, statue: 1.15, campfire: 0.7, tent: 1.6, monolith: 0.8, deadbell: 2.2, furnace: [2.6, 1.8], crucible: 2.3, anvil: 0.6, moulds: [[0, 0, 0.9], [2, 0, 0.9], [4, 0, 1]], icicles: 1.5, roots: 1.5, boat: 1, spire: 9, chain: 0 };
const LIGHTS = { lantern: [[0.65, 2.3, 0], '#ffb45a', 14], campfire: [[0, 0.5, 0], '#ff8a3a', 26, 'fire'], furnace: [[0, 1.3, 2.6], '#ff6a22', 60, 'fire'], crucible: [[0, 3.3, 0], '#ff7a2a', 50], cottage: [[0, 2, 3.6], '#ffb45a', 14], monolith: [[0, 2.6, 1], '#5fe8d0', 12], spire: [[0, 14, 14], '#5fe8d0', 120] };

export function buildWorld(L, q) {
  const S = new THREE.Scene(), g = new Ground(L), W = { scene: S, ground: g, solids: [], lights: [], fires: [], upd: [] }, rot = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
  const circ = (x, z, r, tall) => W.solids.push({ x, z, r, tall }), box = (x, z, hw, hd, a, tall) => W.solids.push({ x, z, hw, hd, c: Math.cos(a), s: Math.sin(a), R: Math.hypot(hw, hd), tall }); W.box = box;
  const keep = [], pads = (L.pads = []); const kit = new Kit();
  for (const [n, x, z, ry, o = {}] of L.props) {
    let y = g.height(x, z); const s = n === 'statue' && L.id === 'spire' ? 1.4 : 1; if (n === 'dock') y = L.water.y + 0.45; if (n === 'boat') y = Math.max(y, L.water.y) - 0.06; kit.push(x, y, z, ry, s); PROPS[n](kit, o); kit.pop(); const c = SOLID[n];
    if (c === 'arch') { const w = (o.w ?? 5) / 2 + 0.6; for (const k of [-w, w]) { const [a, b] = rot(k, 0, ry); circ(x + a, z + b, 0.95, 1); } } else if (typeof c === 'number' && c) circ(x, z, c * s * (n === 'deadbell' ? (o.s ?? 3.4) / 3.4 : 1), n === 'spire' || n === 'statue'); else if (Array.isArray(c) && Array.isArray(c[0])) c.forEach(([a, b, r]) => { const [p, t] = rot(a, b, ry); circ(x + p, z + t, r); }); else if (c) box(x, z, c[0], c[1], ry, n === 'cottage' || n === 'belltower' || n === 'furnace');
    const l = LIGHTS[n]; if (l && !o.off) { const [a, b] = rot(l[0][0], l[0][2], ry), p = new THREE.Vector3(x + a, y + l[0][1], z + b); W.lights.push({ p, c: o.glow === 'glowI' ? '#8cc4ff' : l[1], k: l[2] }); if (l[3]) W.fires.push({ p: n === 'furnace' ? new THREE.Vector3(x + rot(0, 1.9, ry)[0], y + 0.6, z + rot(0, 1.9, ry)[1]) : p.clone().setY(y + 0.2), s: 1.1 }); }
    keep.push([x, z, n === 'cottage' || n === 'furnace' ? 5.5 : n === 'spire' ? 14 : n === 'belltower' ? 4 : 2.6]); if (['cottage', 'belltower', 'well', 'statue', 'furnace', 'column'].includes(n)) pads.push([x, z, n === 'cottage' ? 3.9 : n === 'belltower' ? 2.8 : 1.3]);
  }
  for (const [x, z] of L.bells) { keep.push([x, z, 3]); circ(x + 0.85, z, 0.4); circ(x - 0.85, z, 0.4); pads.push([x, z, 1.9]); } for (const k in L.items) keep.push([L.items[k].x, L.items[k].z, 3]); for (const n of L.npcs) keep.push([n.x, n.z, 2]);
  S.add(kit.build()); g.textures(); const tm = g.mesh(); S.add(tm);
  // vegetation and rocks
  const r = rng(L.seed * 31), clear = (x, z, m = 0) => keep.every(([a, b, c]) => Math.hypot(a - x, b - z) > c + m), trees = {}; const lim = g.half - 3;
  for (const t in L.trees) { const list = (trees[t] = []); let n = L.trees[t], guard = 0; while (list.length < n && guard++ < n * 60) { const x = r.range(-lim, lim), z = r.range(-lim, lim), e = g.edge(x, z); if (e < -3 || e > 46 || (e < 1 && (r() < 0.82 || g.at(g.P, x, z) > 0.2)) || !clear(x, z, 1.5) || g.slope(x, z) > 1.15 || vnoise(x * 0.05, z * 0.05, 9) < 0.34) continue; const y = g.height(x, z); if (L.water && y < L.water.y + (t === 'dead' || t === 'willow' ? -0.5 : 0.5)) continue; list.push([x, y, z, r() * 6.28, r.range(0.8, 1.45) * (e > 12 ? 1.25 : 1)]); if (e < 7) circ(x, z, 0.45); } }
  if (Object.keys(trees).length) S.add(forest(trees, L.pal)); const rock = [[], [], []], RC = new THREE.Color(L.pal.rock).multiplyScalar(1.15).getStyle(); for (let i = 0, k = 0; i < L.rocks && k < 9000; k++) { const x = r.range(-lim, lim), z = r.range(-lim, lim), e = g.edge(x, z); if (e < -2.5 || e > 40 || g.slope(x, z) > 0.85 || !clear(x, z, 1.5) || (e < 0.5 && r() < 0.75)) continue; const s = e < 1 ? r.range(0.4, 1.1) : r.range(0.8, 3.6); rock[i % 3].push([x, g.height(x, z) + s * (0.08 - Math.min(0.45, g.slope(x, z) * 0.55)), z, r() * 6.28, s, RC, r.range(-0.25, 0.25), r.range(-0.25, 0.25)]); if (e < 6 && s > 0.6) circ(x, z, s * 0.82); i++; }
  rock.forEach((it, i) => it.length && S.add(scatter(rockGeo(i + 2), surf('rock', { scale: 0.35, bump: 0.08, moss: L.cold || L.cave ? 0 : 1 }), it)));
  if (L.reeds) { const it = []; for (let k = 0; it.length < L.reeds && k < 20000; k++) { const x = r.range(-lim, lim), z = r.range(-lim, lim), y = g.height(x, z), e = g.edge(x, z); if (e > 26 || y > L.water.y + 0.35 || y < L.water.y - 0.9 || !clear(x, z, 0) || (e < -4 && r() < 0.7)) continue; it.push([x, y, z, r() * 6.28, r.range(0.7, 1.3)]); } S.add(reeds(it, ...L.reedCol)); }
  if (L.grass) { const gm = grass(g, [9000, 22000, 46000, 80000][q], [34, 42, 52, 62][q], L.grass); S.add(gm); W.grass = gm.userData.u; }
  if (L.water) { W.water = waterMesh(g, L.water); S.add(W.water); } if (L.lava) { W.lava = lavaMesh(g, L.lava.y); W.lavaY = L.lava.y; S.add(W.lava); for (const [x, z, rr] of L.lakes) W.lights.push({ p: new THREE.Vector3(x, 1, z), c: '#ff5a18', k: 90 }); }
  if (L.cave) S.add(g.ceiling(L.cave.y, L.cave.color, surf('rock', { scale: 0.08, bump: 0.1 }))); if (L.motes) S.add(motes({ ...L.motes, n: Math.round(L.motes.n * [0.4, 0.7, 1, 1.3][q]) }));
  const sun = new THREE.DirectionalLight(U.sunCol.value, 1); sun.castShadow = true; const sz = [1024, 2048, 4096, 4096][q]; sun.shadow.mapSize.set(sz, sz); sun.shadow.radius = 2.2; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; const c = sun.shadow.camera, E = (W.shR = [26, 32, 38, 44][q]); Object.assign(c, { left: -E, right: E, top: E, bottom: -E, near: 1, far: 190 }); S.add(sun, sun.target); W.sun = sun; const h = new THREE.HemisphereLight(...L.hemi); S.add(h);
  W.fill = new THREE.PointLight(L.fill?.[0] ?? '#ffe2c0', 0, 11, 1.4); S.add(W.fill); W.pl = [...Array([2, 4, 6, 8][q])].map(() => { const l = new THREE.PointLight('#fff', 0, 22, 1.7); S.add(l); return l; }); return W;
}
