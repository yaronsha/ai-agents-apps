// Where things stand. A wide screen gets the grill next to the table. An upright phone gets one column instead:
// the guests, then the board, the grill and the counter, so that everything is as wide as the screen.
import { Vector3 } from 'three';

const WIDE = { tall: false, cx: 1.47, grillX: -1.35, grillZ: 0, board: [0.36, 2.24], spots: [0.42, 1.12, 1.82, 2.52], beg: [2.78, -0.42], home: [0.82, 0.95, 0.82] };
const TALL = { tall: true, cx: 1.1, grillX: 1.1, grillZ: 0.64, board: [0.16, 2.04], spots: [0.17, 0.79, 1.41, 2.03], beg: [2.36, -0.5], home: [0.5, 0.95, 1.7] };

export const L = { ...WIDE };
/** The same four vectors all along, so a guest who holds one moves with the layout. */
export const SPOTS = WIDE.spots.map((x) => new Vector3(x, 0, -1.4));
export const BOARD = { y: 0.845, z: -0.36, x0: WIDE.board[0], x1: WIDE.board[1] };
export const COUNTER = { y: 0.91, front: 2.17 };

export function setLayout(tall) {
  Object.assign(L, tall ? TALL : WIDE); [BOARD.x0, BOARD.x1] = L.board; SPOTS.forEach((p, i) => (p.x = L.spots[i]));
}

/** Rows of the upright counter, as [item, x, z, width, depth]. Two rows hold the sides when there are more than five. */
export function shelves(meats, sides) {
  const out = [], W = 1.9, row = (list, z, most, d) => { const w = Math.min(most, W / list.length); list.forEach((t, i) => out.push([t, L.cx + (i - (list.length - 1) / 2) * w, z, w, d])); };
  row(meats, 1.22, 0.47, 0.36);
  if (sides.length > 5) { const n = Math.ceil(sides.length / 2); row(sides.slice(0, n), 1.61, 0.475, 0.37); row(sides.slice(n), 1.98, 0.475, 0.37); } else row(sides, 1.68, 0.475, 0.42);
  return out;
}

/**
 * The camera for the upright layout. `top` and `bottom` are how far down the screen, from 0 to 1, the guests' hair and
 * the edge of the counter should be. For each tilt and lens there is one place that does this. Take the one that fills the width.
 */
export function tallCamera(aspect, top, bottom) {
  const hair = [1.95, -1.4], edge = [0.86, COUNTER.front], wide = [[1.03, L.grillZ, 0.93], [1.1, -1.4, 1.18], [0.9, 1.98, 0.95]]; let best = null;
  for (let deg = 34; deg <= 62; deg += 2) for (let fov = 40; fov <= 78; fov += 2) {
    const a = deg / 57.296, t = Math.tan(fov / 114.592), F = [-Math.sin(a), -Math.cos(a)], U = [Math.cos(a), -Math.sin(a)];
    const line = ([y, z], n) => { const k = n * t, N = [U[0] - k * F[0], U[1] - k * F[1]]; return [...N, N[0] * y + N[1] * z]; };
    const [p, q, r] = line(hair, 1 - 2 * top), [s, u, v] = line(edge, 1 - 2 * bottom), D = p * u - q * s, y = (r * u - q * v) / D, z = (p * v - r * s) / D;
    const far = Math.max(...wide.map(([Y, Z, x]) => { const f = (Y - y) * F[0] + (Z - z) * F[1]; return f > 0.3 ? x / (f * t * aspect) : 9; }));
    const cost = Math.abs(far - 0.97) * (far > 0.97 ? 3 : 1) + Math.abs(deg - 46) * 0.003 + Math.abs(fov - 56) * 0.0015;
    if (y > 1.6 && (!best || cost < best.cost)) best = { cost, fov, y, z, dy: F[0], dz: F[1] };
  }
  return best;
}
