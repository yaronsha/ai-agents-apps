// Checks the chapter data: everything a quest needs exists and can be walked to.
import assert from 'node:assert/strict';
import { LEVELS } from '../src/game/levels.js';
import { Ground } from '../src/gfx/terrain.js';
const FOES = ['husk', 'rimehusk', 'emberhusk', 'wickling', 'hound', 'bulwark', 'brute', 'ringer', 'hart', 'castling', 'ysmere'];
for (const L of LEVELS) {
  const g = new Ground(L), on = (x, z, what, m = 3) => assert(g.edge(x, z) < m, `${L.id}: ${what} at ${x},${z} is off the path by ${g.edge(x, z).toFixed(1)}`);
  on(L.start[0], L.start[1], 'start', 0); L.bells.forEach((b) => on(b[0], b[1], 'shrine')); L.npcs.forEach((n) => on(n.x, n.z, n.id)); L.shards.forEach((s) => on(s[0], s[1], 'shard', 4.5)); L.lore.forEach((s) => on(s.x, s.z, s.title, 4.5)); L.jars.forEach((s) => on(s[0], s[1], 'jar', 4.5));
  for (const k in L.items) on(L.items[k].x, L.items[k].z, k); for (const k in L.groups) { on(...L.groups[k].at, k); L.groups[k].list.forEach((f) => assert(FOES.includes(f), f)); }
  const ids = new Set(); for (const q of L.quests) { assert(!ids.has(q.id)); ids.add(q.id); if (q.npc) assert(L.npcs.some((n) => n.id === q.npc), q.npc); if (q.group) { assert(L.groups[q.group], q.group); const G = L.groups[q.group]; assert(G.auto || L.quests.some((p) => p.done?.some((d) => d[0] === 'spawn' && d[1] === q.group)), `${q.group} never spawns`); } q.items?.forEach((i) => assert(L.items[i], i)); q.done?.forEach((d) => { if (d[0] === 'open') assert(L.gates.some((x) => x.id === d[1])); if (d[0] === 'spawn') assert(L.groups[d[1]]); }); }
  assert(L.quests.at(-1).done.some((d) => d[0] === 'win' || d[0] === 'ending')); for (const x of L.gates) { on(x.x, x.z, 'gate', 0); assert(L.quests.some((q) => q.done?.some((d) => d[0] === 'open' && d[1] === x.id)), x.id + ' never opens'); }
  // Walk the main path: no step may be too steep or drowned.
  const P = L.paths[0]; for (let i = 0; i < P.length - 1; i++) for (let t = 0; t < 1; t += 0.02) { const x = P[i][0] + (P[i + 1][0] - P[i][0]) * t, z = P[i][1] + (P[i + 1][1] - P[i][1]) * t; assert(g.slope(x, z) < 1.1, `${L.id}: steep at ${x},${z}: ${g.slope(x, z)}`); if (L.water) assert(L.water.y - g.height(x, z) < 1.2, `${L.id}: deep at ${x},${z}`); }
  console.log('ok', L.id);
}
