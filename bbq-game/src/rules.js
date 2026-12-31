// Pure game rules: no rendering, no DOM. Everything here is covered by rules.test.js.

// `side` is the seconds one side needs at heat 3 to reach a perfect sear (1.0).
// `fat` drives flare-ups. `strict` meats are dangerous when undercooked (chicken).
export const MEATS = {
  kebab:   { name: 'Kebab',         he: 'קבב',        side: 5.0, price: 14, fat: 0.8, key: '1' },
  chorizo: { name: 'Chorizo',       he: "צ'וריסוס",   side: 6.0, price: 16, fat: 0.9, key: '2' },
  pargit:  { name: 'Pargit',        he: 'פרגית',      side: 7.5, price: 20, fat: 0.35, key: '3', strict: true },
  picanha: { name: 'Picanha',       he: 'פיקניה',     side: 6.5, price: 28, fat: 1.0, key: '4', beef: true },
  newyork: { name: 'New York',      he: 'ניו יורק',   side: 8.0, price: 36, fat: 0.6, key: '5', beef: true },
  butcher: { name: "Butcher's cut", he: 'נתח קצבים',  side: 4.2, price: 40, fat: 0.4, key: '6', beef: true },
};

export const SIDES = {
  pita:  { name: 'Pita',  he: 'פיתה',  price: 4, key: 'q' },
  salad: { name: 'Salad', he: 'סלט',   price: 8, key: 'w' },
  drink: { name: 'Soda',  he: 'סודה',  price: 6, key: 'e' },
};

export const HEAT = [0, 0.55, 0.8, 1, 1.32, 1.7];
export const BURNT = 1.65;
export const TAKE_AT = 0.6;

// Where the perfect sear sits for each way of ordering beef.
export const DONENESS = {
  rare:   { label: 'Rare',      target: 0.76 },
  medium: { label: 'Medium',    target: 1.0 },
  well:   { label: 'Well done', target: 1.28 },
};

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Quality of one side, 0..1. `window` is the half-width that still counts as perfect. */
export function sideQuality(sear, target, window = 0.14, strict = false) {
  const d = sear - target;
  const over = Math.abs(d) - window;
  if (over <= 0) return 1;
  const fall = d < 0 && strict ? 0.26 : d < 0 ? 0.48 : 0.42;
  return clamp(1 - over / fall);
}

/** Quality of a whole piece. The worse side pulls the result down. */
export function meatQuality(item, order = {}, window = 0.14) {
  const m = MEATS[item.type];
  const target = DONENESS[order.doneness || 'medium'].target;
  const a = sideQuality(item.sear[0], target, window, m.strict);
  const b = sideQuality(item.sear[1], target, window, m.strict);
  const cold = item.cold || 0;
  return clamp((Math.min(a, b) * 0.6 + ((a + b) / 2) * 0.4) * (1 - 0.45 * cold));
}

export function grade(q) {
  if (q >= 0.9) return { id: 'perfect', label: 'Perfect!' };
  if (q >= 0.65) return { id: 'good', label: 'Good' };
  if (q >= 0.35) return { id: 'meh', label: 'So-so' };
  return { id: 'bad', label: 'Bad' };
}

/** Why a piece was rejected, in the guest's words. */
export function complaint(item, order = {}) {
  const target = DONENESS[order.doneness || 'medium'].target;
  if (Math.max(...item.sear) > target + 0.3) return 'This is burnt!';
  if (Math.min(...item.sear) < target - 0.3) return 'This is raw!';
  return 'This is cold!';
}

export const isBurnt = (item) => Math.max(...item.sear) >= BURNT;

export function cookStep(item, heat, dt) {
  item.sear[item.down] += (dt * heat) / MEATS[item.type].side;
  // The side facing up keeps cooking a little from the heat around it.
  item.sear[1 - item.down] += (dt * heat * 0.05) / MEATS[item.type].side;
}

/** What a tap on a piece should do: flip it, take it off, wait, or give it to the dog. */
export function tapAction(item) {
  if (isBurnt(item)) return 'toss';
  const top = item.sear[1 - item.down];
  const bottom = item.sear[item.down];
  if (top < TAKE_AT) return 'flip';
  return bottom >= TAKE_AT ? 'take' : 'wait';
}

/**
 * Pick which board items to hand to a guest. Returns [{ line, index }] where `line`
 * is the index of the open order line and `index` the board slot used for it.
 * Each line gets the best matching piece that is still free.
 */
export function matchOrder(lines, board, window) {
  const used = new Set();
  const out = [];
  lines.forEach((line, li) => {
    if (line.done) return;
    let best = -1, bestQ = -1;
    board.forEach((it, i) => {
      if (!it || used.has(i) || it.type !== line.type) return;
      const q = MEATS[it.type] ? meatQuality(it, line, window) : 1;
      if (q > bestQ) { bestQ = q; best = i; }
    });
    if (best >= 0) { used.add(best); out.push({ line: li, index: best }); }
  });
  return out;
}

/** Final rating of a guest, 1..5, from the average quality and the patience left (0..1). */
export function guestRating(avgQuality, patience) {
  const s = avgQuality * 0.72 + clamp(patience * 1.35) * 0.28;
  return clamp(Math.round(s * 5), 1, 5);
}

export function payment(lines, patience, combo) {
  const base = lines.reduce((sum, l) => {
    const price = (MEATS[l.type] || SIDES[l.type]).price;
    return sum + price * (MEATS[l.type] ? 0.35 + 0.65 * l.quality : 1);
  }, 0);
  const tip = base * 0.4 * clamp(patience);
  return Math.round((base + tip) * (1 + 0.1 * Math.min(combo, 5)));
}

export function starsFor(money, goals) {
  return goals.filter((g) => money >= g).length;
}
