import AsyncStorage from '@react-native-async-storage/async-storage';

import type { FoodLog, HouseholdData, PantryItem, Recipe, Targets } from './HouseholdProvider';
import type { Food } from './nutrition';
import { loadFoods } from './foods';

/** Demo mode: the same shapes as the database, kept on this device only. */
const KEY = 'mesa-demo-household';
const PARTNER = 'demo-partner';
let state: HouseholdData | null = null;

const newId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

async function read(me: string): Promise<HouseholdData> {
  if (!state) {
    const saved = await AsyncStorage.getItem(KEY).catch(() => null);
    state = saved ? (JSON.parse(saved) as HouseholdData) : await sample(me);
  }
  return state;
}

async function write(next: HouseholdData) {
  state = next;
  await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}

async function sample(me: string): Promise<HouseholdData> {
  const foods = await loadFoods();
  const by = (id: string): Food | null => foods.find((f) => f.id === id) ?? null;
  const now = new Date().toISOString();
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const home = 'demo-home';
  const item = (name: string, amount: number, unit: string, food: string, status: PantryItem['status'] = 'have'): PantryItem => ({
    id: newId(), household_id: home, name, amount, unit, status, food: by(food), updated_by: me, created_at: now, updated_at: now,
  });
  const recipe: Recipe = {
    id: newId(), household_id: home, created_by: me, title: 'Sample: eggs and rice', servings: 2, minutes: 25,
    source_name: null, source_url: null,
    ingredients: [
      { id: newId(), name: 'Eggs', amount: 4, unit: 'large', food: by('01123') },
      { id: newId(), name: 'White rice, dry', amount: 0.75, unit: 'cup', food: by('20044') },
      { id: newId(), name: 'Olive oil', amount: 1, unit: 'tbsp', food: by('04053') },
      { id: newId(), name: 'Spinach', amount: 2, unit: 'cup', food: by('11457') },
    ],
    steps: ['Cook the rice the way its packet says.', 'Wilt the spinach in the oil, then scramble in the eggs.', 'Serve over the rice.'],
    updated_by: me, created_at: now, updated_at: now,
  };
  const log = (user_id: string, name: string, kcal: number, protein: number, carbs: number, fat: number): FoodLog => ({
    id: newId(), user_id, eaten_on: today, meal: 'lunch', name, detail: 'Sample', kcal, protein, carbs, fat, recipe_id: null, created_at: now,
  });
  return {
    household: { id: home, name: 'Our kitchen', code: 'DEMO', max_members: 2, created_by: me, created_at: now },
    people: [{ id: me, name: 'You' }, { id: PARTNER, name: 'Sample partner' }],
    pantry: [
      item('Eggs', 12, 'large', '01123'),
      item('Olive oil', 1, 'cup', '04053', 'low'),
      item('Spinach', 1, 'bunch', '11457'),
      item('White rice', 2, 'lb', '20044'),
    ],
    recipes: [recipe],
    logs: [log(me, 'Sample lunch', 620, 45, 60, 20), log(PARTNER, 'Sample lunch', 480, 35, 45, 16)],
    targets: [
      { user_id: me, kcal: 2200, protein: 140, carbs: null, fat: null, updated_at: now },
      { user_id: PARTNER, kcal: 2000, protein: 110, carbs: null, fat: null, updated_at: now },
    ],
  };
}

type List = 'pantry' | 'recipes' | 'logs';

export const demoStore = {
  load: read,
  async create(me: string, name: string) {
    const fresh = await sample(me);
    await write({ ...fresh, household: { ...fresh.household!, name } });
  },
  async leave() {
    if (state) await write({ ...state, household: null, people: state.people.slice(0, 1), pantry: [], recipes: [] });
  },
  async save(list: List, row: Partial<PantryItem> | Partial<Recipe> | Partial<FoodLog>, id?: string) {
    if (!state) throw new Error('Still loading.');
    const now = new Date().toISOString();
    const rows = state[list] as { id: string }[];
    const next = id ?? newId();
    await write({
      ...state,
      [list]: id
        ? rows.map((r) => (r.id === id ? { ...r, ...row, updated_at: now } : r))
        : [...rows, { created_at: now, updated_at: now, ...row, id: next }],
    });
    return next;
  },
  async remove(list: List, id: string) {
    if (state) await write({ ...state, [list]: (state[list] as { id: string }[]).filter((r) => r.id !== id) });
  },
  async targets(row: Targets) {
    if (state) await write({ ...state, targets: [...state.targets.filter((t) => t.user_id !== row.user_id), row] });
  },
};
