import { test, expect } from 'bun:test';
import * as R from './rules.js';
import { NIGHTS, GUESTS } from './levels.js';

const piece = (type, a, b, extra = {}) => ({ type, sear: [a, b], down: 0, ...extra });

test('an evenly seared piece is perfect', () => {
  expect(R.meatQuality(piece('kebab', 1, 1))).toBe(1);
  expect(R.grade(1).id).toBe('perfect');
});
test('one raw side ruins the piece', () => {
  expect(R.grade(R.meatQuality(piece('picanha', 1, 0.05))).id).toBe('bad');
});
test('undercooked chicken is punished harder than undercooked beef', () => {
  expect(R.meatQuality(piece('pargit', 0.7, 0.7))).toBeLessThan(R.meatQuality(piece('picanha', 0.7, 0.7)));
});
test('doneness moves the target', () => {
  const dark = piece('newyork', 1.28, 1.28);
  expect(R.meatQuality(dark, { doneness: 'well' })).toBe(1);
  expect(R.meatQuality(dark, { doneness: 'rare' })).toBeLessThan(0.35);
});
test('cold meat loses quality', () => {
  expect(R.meatQuality(piece('kebab', 1, 1, { cold: 1 }))).toBeCloseTo(0.55);
});
test('taps flip, wait, take and toss at the right time', () => {
  expect(R.tapAction(piece('kebab', 1, 0))).toBe('flip');
  expect(R.tapAction({ ...piece('kebab', 1, 0.2), down: 1 })).toBe('wait');
  expect(R.tapAction({ ...piece('kebab', 1, 0.9), down: 1 })).toBe('take');
  expect(R.tapAction(piece('kebab', 1.7, 0))).toBe('toss');
});
test('a side reaches 1.0 after its listed time at heat 3', () => {
  const p = piece('pargit', 0, 0);
  for (let i = 0; i < 75; i++) R.cookStep(p, R.HEAT[3], 0.1);
  expect(p.sear[0]).toBeCloseTo(1);
});
const dish = (type, meats, ...fill) => ({ type, meats: meats.map((m) => (typeof m === 'string' ? piece(m, 1, 1) : m)), fill });
const wants = (type, meats, ...fill) => ({ type, meats: meats.map((m) => ({ type: m, doneness: 'medium' })), fill });
test('orders take the best dish and never use one twice', () => {
  const board = [dish('plate', [piece('picanha', 0.5, 0.5)]), dish('plate', ['picanha']), { type: 'drink' }, null];
  expect(R.matchOrder([wants('plate', ['picanha']), { type: 'drink' }, { type: 'drink' }], board)).toEqual([{ line: 0, index: 1 }, { line: 1, index: 2 }]);
});
test('a dish is served only with the right meat and exactly the right filling', () => {
  const l = [wants('pita', ['kebab'], 'tahini', 'salad')];
  expect(R.matchOrder(l, [dish('pita', ['kebab'], 'salad', 'tahini')])).toEqual([{ line: 0, index: 0 }]);
  for (const b of [dish('pita', ['kebab'], 'tahini'), dish('pita', ['kebab'], 'tahini', 'salad', 'onion'), dish('pita', ['chorizo'], 'tahini', 'salad'), dish('pita', [], 'tahini', 'salad'), dish('plate', ['kebab'], 'tahini', 'salad'), piece('kebab', 1, 1)])
    expect(R.matchOrder(l, [b])).toEqual([]);
  const two = [wants('plate', ['kebab', 'kebab'], 'salad')];
  expect(R.matchOrder(two, [dish('plate', ['kebab'], 'salad')])).toEqual([]);
  expect(R.matchOrder(two, [dish('plate', ['kebab', 'kebab'], 'salad')]).length).toBe(1);
});
test('a pita takes one piece and no steak, a plate takes three of anything', () => {
  expect(R.accepts(dish('pita', []), 'kebab')).toBe(true);
  expect(R.accepts(dish('pita', []), 'newyork')).toBe(false);
  expect(R.accepts(dish('pita', ['kebab']), 'kebab')).toBe(false);
  expect(R.accepts(dish('plate', ['kebab', 'newyork']), 'newyork')).toBe(true);
  expect(R.accepts(dish('plate', ['kebab', 'newyork', 'kebab']), 'kebab')).toBe(false);
  expect(R.accepts({ type: 'drink' }, 'kebab')).toBe(false);
});
test('steaks on one plate are paired with the doneness they were cooked to', () => {
  const l = { type: 'plate', fill: [], meats: [{ type: 'newyork', doneness: 'well' }, { type: 'newyork', doneness: 'rare' }] };
  expect(R.dishQuality(l, dish('plate', [piece('newyork', 0.76, 0.76), piece('newyork', 1.28, 1.28)]))).toEqual([1, 1]);
});
test('a finished piece goes to the dish that an order wants it in', () => {
  const kebab = piece('kebab', 1, 1), a = dish('plate', ['picanha']), b = dish('pita', []);
  expect(R.dishFor(kebab, [a, b, null], [wants('pita', ['kebab'], 'tahini')])).toBe(b);
  expect(R.dishFor(kebab, [a, b], [wants('plate', ['picanha', 'kebab'])])).toBe(a);
  expect(R.dishFor(kebab, [a, b], [wants('plate', ['picanha'])])).toBe(null);
});
test('guests say what is wrong with a dish', () => {
  const l = [wants('pita', ['kebab'], 'tahini')];
  expect(R.hint(l, [dish('pita', ['kebab'])])).toBe('Add tahini');
  expect(R.hint(l, [dish('pita', ['kebab'], 'tahini', 'onion')])).toBe('No onions, please');
  expect(R.hint(l, [piece('kebab', 1, 1), null])).toBe('In a pita, please');
  expect(R.hint(l, [dish('pita', [], 'tahini')])).toBe('Where is the kebab?');
  expect(R.hint(l, [null])).toBe('');
  expect(R.hint([wants('plate', ['kebab', 'picanha'])], [dish('plate', ['kebab'])])).toBe('Where is the picanha?');
  expect(R.hint([wants('plate', ['kebab'])], [dish('pita', ['kebab'])])).toBe('On a plate, please');
});
test('the filling and every piece add to the price', () => {
  const pay = (meats, ...fill) => R.payment([{ ...wants('plate', meats, ...fill), quality: 1 }], 1, 0);
  expect(pay(['kebab'], 'tahini', 'salad')).toBeGreaterThan(pay(['kebab'], 'tahini'));
  expect(pay(['kebab', 'kebab'])).toBeGreaterThan(pay(['kebab']));
});
test('ratings and payment reward quality, speed and combos', () => {
  expect(R.guestRating(1, 1)).toBe(5);
  expect(R.guestRating(0.2, 0.1)).toBeLessThanOrEqual(2);
  const l = (quality) => [{ ...wants('plate', ['picanha']), quality }];
  expect(R.payment(l(1), 1, 0)).toBeGreaterThan(R.payment(l(0.5), 1, 0));
  expect(R.payment(l(1), 1, 5)).toBeGreaterThan(R.payment(l(1), 1, 0));
});
test('every night uses known meats, sides and guests, and its goals rise', () => {
  for (const n of NIGHTS) {
    n.meats.forEach((m) => expect(R.MEATS[m]).toBeDefined());
    n.sides.forEach((s) => expect(R.SIDES[s]).toBeDefined());
    n.tops.forEach((s) => expect(R.TOPS[s]).toBeDefined());
    Object.keys(n.types).forEach((t) => expect(GUESTS[t]).toBeDefined());
    expect([...n.goals].sort((a, b) => a - b)).toEqual(n.goals);
  }
});
