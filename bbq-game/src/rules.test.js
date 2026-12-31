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
test('orders take the best piece and never use one twice', () => {
  const board = [piece('picanha', 0.5, 0.5), piece('picanha', 1, 1), { type: 'drink' }, null];
  const lines = [{ type: 'picanha' }, { type: 'picanha' }, { type: 'drink' }, { type: 'newyork' }];
  expect(R.matchOrder(lines, board)).toEqual([{ line: 0, index: 1 }, { line: 1, index: 0 }, { line: 2, index: 2 }]);
});
const pita = (meat, ...fill) => ({ type: 'pita', meat: meat && piece(meat, 1, 1), fill });
const wants = (meat, ...fill) => ({ type: 'pita', meat, fill });
test('a pita is served only with the right meat and exactly the right filling', () => {
  const l = [wants('kebab', 'tahini', 'salad')];
  expect(R.matchOrder(l, [pita('kebab', 'salad', 'tahini')])).toEqual([{ line: 0, index: 0 }]);
  for (const b of [pita('kebab', 'tahini'), pita('kebab', 'tahini', 'salad', 'onion'), pita('chorizo', 'tahini', 'salad'), pita(null, 'tahini', 'salad'), piece('kebab', 1, 1)])
    expect(R.matchOrder(l, [b])).toEqual([]);
});
test('guests say what is wrong with a pita', () => {
  const l = [wants('kebab', 'tahini')];
  expect(R.hint(l, [pita('kebab')])).toBe('Add tahini');
  expect(R.hint(l, [pita('kebab', 'tahini', 'onion')])).toBe('No onions, please');
  expect(R.hint(l, [piece('kebab', 1, 1), null])).toBe('In a pita, please');
  expect(R.hint(l, [pita(null, 'tahini')])).toBe('Where is the kebab?');
  expect(R.hint(l, [null])).toBe('');
});
test('the filling adds to the price', () => {
  const pay = (...fill) => R.payment([{ ...wants('kebab', ...fill), quality: 1 }], 1, 0);
  expect(pay('tahini', 'salad')).toBeGreaterThan(pay('tahini'));
});
test('ratings and payment reward quality, speed and combos', () => {
  expect(R.guestRating(1, 1)).toBe(5);
  expect(R.guestRating(0.2, 0.1)).toBeLessThanOrEqual(2);
  const l = (quality) => [{ type: 'picanha', quality }];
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
