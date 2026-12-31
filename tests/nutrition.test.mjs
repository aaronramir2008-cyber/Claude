import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as n from '../src/features/household/nutrition.ts';
import { searchFoods } from '../src/features/household/foods.ts';

const foods = JSON.parse(readFileSync(new URL('../src/data/foods.json', import.meta.url))).map(
  ([id, name, kcal, protein, carbs, fat, portions]) => ({ id, name, kcal, protein, carbs, fat, portions }),
);
const by = (id) => foods.find((f) => f.id === id);
const near = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);
const oil = by('04053'), egg = by('01123'), rice = by('20044');

test('USDA portions and kitchen units turn into grams', () => {
  near(n.gramsOf(egg, 2, 'large'), 100);
  near(n.gramsOf(oil, 1, 'tbsp'), 13.5);
  near(n.gramsOf(oil, 3, 'tsp'), 13.5);
  near(n.gramsOf(rice, 0.5, 'cup'), 92.5);
  near(n.gramsOf(null, 1, 'lb'), 453.6);
  near(n.macrosOf(oil, 1, 'tbsp').kcal, 119, 1);
});

test('unknown amounts stay unknown instead of guessed', () => {
  assert.equal(n.gramsOf(egg, 1, 'cup, chopped'), null);
  assert.equal(n.unitsFor(by('12006')).tbsp, undefined);
  const { missing } = n.perServing([{ id: '1', name: 'Mystery', amount: 1, unit: 'cup', food: null }], 2);
  assert.deepEqual(missing, ['Mystery']);
});

test('per serving, swap, leave out, and back to the original', () => {
  const eggs = { id: 'a', name: 'Eggs', amount: 4, unit: 'large', food: egg };
  const fat = { id: 'b', name: 'Olive oil', amount: 2, unit: 'tbsp', food: oil };
  near(n.perServing([eggs, fat], 2).macros.kcal, 143 + 119.3, 1);
  near(n.perServing([eggs, { ...fat, off: true }], 2).macros.kcal, 143, 1);
  const butter = n.swap(fat, by('01001'));
  assert.deepEqual([butter.amount, butter.unit, butter.was.name], [27, 'g', 'Olive oil']);
  const again = n.swap(butter, by('01123'));
  assert.equal(again.was.name, 'Olive oil');
  assert.deepEqual(n.restore(again), fat);
  assert.deepEqual(n.swap(butter, oil), fat);
});

test('amounts read and print the way people write them', () => {
  assert.deepEqual(['2', '1/2', '1 1/2', '.5', '1,5', 'x', '1/0', ''].map(n.parseAmount), [2, 0.5, 1.5, 0.5, 1.5, null, null, null]);
  assert.deepEqual([0.5, 1.5, 2, 1 / 3, 250.4].map(n.formatAmount), ['½', '1½', '2', '⅓', '250']);
});

test('plain foods come up first', () => {
  const top = (q) => searchFoods(foods, q, 8).map((f) => f.name);
  for (const [q, re] of [
    ['olive oil', /^Oil, olive/], ['eggs', /^Egg, whole, raw/], ['potatoes raw', /^Potatoes.*raw/],
    ['chicken thigh raw', /^Chicken.*thigh.*raw/], ['paprika', /paprika/], ['whole milk', /^Milk, whole/],
    ['butter', /^Butter/], ['white rice', /^Rice, white/], ['broccoli frozen', /^Broccoli, frozen/],
  ]) {
    const names = top(q);
    assert.ok(names.slice(0, 5).some((x) => re.test(x)), `${q}: ${names.join(' | ')}`);
  }
});
