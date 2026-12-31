import type { Food } from './nutrition';

type Row = [string, string, number, number, number, number, [string, number][]];
let cache: Food[] | null = null;

/** USDA Standard Reference 28, loaded the first time somebody searches. */
export async function loadFoods(): Promise<Food[]> {
  if (!cache) {
    const rows = (await import('@/data/foods.json')).default as unknown as Row[];
    cache = rows.map(([id, name, kcal, protein, carbs, fat, portions]) => ({
      id, name, kcal, protein, carbs, fat, portions,
    }));
  }
  return cache;
}

const stem = (w: string) => (w.length > 3 ? w.replace(/(oes|s)$/, (m) => (m === 'oes' ? 'o' : '')) : w);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9%]+/).filter(Boolean).map(stem);

/** Every word typed must start a word in the name. Plain foods come first. */
export function searchFoods(foods: Food[], query: string, limit = 40): Food[] {
  const want = words(query);
  if (!want.length) return [];
  const hits: { food: Food; score: number }[] = [];
  for (const food of foods) {
    const have = words(food.name);
    let score = have.length;
    let all = true;
    for (const w of want) {
      const at = have.findIndex((h) => h.startsWith(w));
      if (at < 0) {
        all = false;
        break;
      }
      score += Math.min(at, 4) * 2 + (have[at] === w ? 0 : 6);
    }
    if (!all) continue;
    if (have.includes('raw')) score -= 4;
    if (/^[A-Z' .&]{4,},/.test(food.name)) score += 8; // brand names
    hits.push({ food, score });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((h) => h.food);
}
