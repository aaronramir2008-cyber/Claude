/** Portion and macro maths. Pure functions, no guessing: an amount we can't
 *  turn into grams from USDA's own weights stays "unknown". */

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** Macros are per 100 g. `portions` holds [label, grams] for one of each. */
export interface Food extends Macros {
  id: string;
  name: string;
  portions: [string, number][];
}

export interface Ingredient {
  id: string;
  name: string;
  amount: number | null;
  unit: string;
  food: Food | null;
  /** What the recipe called for before somebody swapped it. */
  was?: { name: string; amount: number | null; unit: string; food: Food | null };
  /** Left out, but kept so it can come back. */
  off?: boolean;
}

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

const WEIGHTS: Record<string, number> = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 };
/** US kitchen volumes, in teaspoons. */
const VOLUMES: Record<string, number> = { tsp: 1, tbsp: 3, 'fl oz': 6, cup: 48, ml: 1 / 4.92892 };
const ALIASES: Record<string, string> = { tablespoon: 'tbsp', teaspoon: 'tsp', tbs: 'tbsp' };

/** Every unit we can weigh for this food, as unit → grams. */
export function unitsFor(food: Food | null): Record<string, number> {
  const units: Record<string, number> = { ...WEIGHTS };
  if (!food) return units;
  let gramsPerTsp: number | null = null;
  for (const [raw, grams] of food.portions) {
    const label = ALIASES[raw] ?? raw;
    if (label in WEIGHTS) continue;
    units[label] = grams;
    if (label in VOLUMES && gramsPerTsp === null) gramsPerTsp = grams / VOLUMES[label];
  }
  if (gramsPerTsp !== null) {
    for (const [label, tsp] of Object.entries(VOLUMES)) units[label] ??= gramsPerTsp * tsp;
  }
  return units;
}

export function gramsOf(food: Food | null, amount: number | null, unit: string): number | null {
  if (amount === null) return null;
  const each = unitsFor(food)[unit];
  return each === undefined ? null : amount * each;
}

export function macrosOf(food: Food | null, amount: number | null, unit: string): Macros | null {
  const grams = gramsOf(food, amount, unit);
  if (!food || grams === null) return null;
  return scale(food, grams / 100);
}

export function scale(m: Macros, by: number): Macros {
  return { kcal: m.kcal * by, protein: m.protein * by, carbs: m.carbs * by, fat: m.fat * by };
}

export function add(a: Macros, b: Macros): Macros {
  return {
    kcal: a.kcal + b.kcal,
    protein: a.protein + b.protein,
    carbs: a.carbs + b.carbs,
    fat: a.fat + b.fat,
  };
}

export function sum(list: Macros[]): Macros {
  return list.reduce(add, ZERO);
}

/** Macros for one serving, plus the ingredients we could not count. */
export function perServing(ingredients: Ingredient[], servings: number) {
  let total = ZERO;
  const missing: string[] = [];
  for (const i of ingredients) {
    if (i.off) continue;
    const m = macrosOf(i.food, i.amount, i.unit);
    if (m) total = add(total, m);
    else missing.push(i.name);
  }
  return { macros: scale(total, 1 / servings), missing };
}

/** Swap in another food at the same weight, remembering the first original. */
export function swap(i: Ingredient, food: Food): Ingredient {
  const grams = gramsOf(i.food, i.amount, i.unit);
  const was = i.was ?? { name: i.name, amount: i.amount, unit: i.unit, food: i.food };
  if (food.id === was.food?.id) return restore({ ...i, was });
  const base = { id: i.id, name: shortName(food.name), food, was };
  if (grams === null) return { ...base, amount: null, unit: 'g' };
  if (i.unit in WEIGHTS) return { ...base, amount: i.amount, unit: i.unit };
  return { ...base, amount: Math.round(grams), unit: 'g' };
}

export function restore(i: Ingredient): Ingredient {
  return i.was ? { id: i.id, ...i.was } : { ...i, off: false };
}

/** "Chicken, broilers or fryers, thigh, raw" → first three parts. */
export function shortName(name: string): string {
  return name.split(', ').slice(0, 3).join(', ');
}

export function formatAmount(n: number | null): string {
  if (n === null) return '';
  const whole = Math.floor(n + 1e-9);
  const rest = n - whole;
  const nice: [number, string][] = [[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾']];
  const hit = nice.find(([v]) => Math.abs(v - rest) < 0.01);
  if (hit && n < 20) return `${whole || ''}${hit[1]}`;
  return String(Math.round(n * (n < 10 ? 100 : 1)) / (n < 10 ? 100 : 1));
}

/** "1.5", "1/2" and "1 1/2" → number. Anything else → null. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(',', '.');
  const m = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (m) return Number(m[3]) ? Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]) : null;
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : null;
}
