// Solid footprints of props: number = circle radius, [halfWidth, halfDepth] = box, list of [dx, dz, r] = several circles.
export const SOLID = { cottage: [3.5, 2.8], belltower: [2.5, 2.5], well: 1.2, stall: [1.6, 1], cart: 1.3, barrel: 0.45, crate: 0.65, lantern: 0.18, fence: [2, 0.15], arch: 'arch', wall: [2.6, 0.5], column: 0.8, statue: 1.15, campfire: 0.7, tent: 1.6, monolith: 0.8, deadbell: 2.2, furnace: [2.6, 1.8], crucible: 2.3, anvil: 0.6, moulds: [[0, 0, 0.9], [2, 0, 0.9], [4, 0, 1]], icicles: 1.5, roots: 1.5, boat: 1, spire: 9, chain: 0 };
export const rot = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
export function footprints(L) {
  const out = [], circ = (n, x, z, r, tall) => out.push({ n, x, z, r, tall }), box = (n, x, z, hw, hd, a, tall) => out.push({ n, x, z, hw, hd, c: Math.cos(a), s: Math.sin(a), R: Math.hypot(hw, hd), tall });
  for (const [n, x, z, ry, o = {}] of L.props) { const c = SOLID[n], s = n === 'statue' && L.id === 'spire' ? 1.4 : 1; if (c === 'arch') { const w = (o.w ?? 5) / 2 + 0.6; for (const k of [-w, w]) { const [a, b] = rot(k, 0, ry); circ(n, x + a, z + b, 0.95, 1); } } else if (typeof c === 'number' && c) circ(n, x, z, c * s * (n === 'deadbell' ? (o.s ?? 3.4) / 3.4 : 1), n === 'spire' || n === 'statue'); else if (Array.isArray(c) && Array.isArray(c[0])) c.forEach(([a, b, r]) => { const [p, t] = rot(a, b, ry); circ(n, x + p, z + t, r); }); else if (c) box(n, x, z, c[0], c[1], ry, TALL.has(n)); }
  return out;
}
const TALL = new Set(['cottage', 'belltower', 'furnace']);
