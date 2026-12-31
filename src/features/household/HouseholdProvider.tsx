import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';
import { demoStore } from './demoStore';

type Tables = Database['public']['Tables'];
export type Household = Tables['households']['Row'];
export type PantryItem = Tables['pantry_items']['Row'];
export type Recipe = Tables['recipes']['Row'];
export type FoodLog = Tables['food_logs']['Row'];
export type Targets = Tables['user_targets']['Row'];
export type Person = { id: string; name: string };

export interface HouseholdData {
  household: Household | null;
  /** You first, then the other person. */
  people: Person[];
  pantry: PantryItem[];
  recipes: Recipe[];
  logs: FoodLog[];
  targets: Targets[];
}

export const EMPTY: HouseholdData = {
  household: null, people: [], pantry: [], recipes: [], logs: [], targets: [],
};

/** What a screen may write. Ids and owners are filled in here. */
export type PantryDraft = Pick<PantryItem, 'name' | 'amount' | 'unit' | 'status' | 'food'>;
export type RecipeDraft = Pick<
  Recipe,
  'title' | 'servings' | 'minutes' | 'source_name' | 'source_url' | 'ingredients' | 'steps'
>;
export type LogDraft = Omit<FoodLog, 'id' | 'user_id' | 'created_at'>;
export type TargetsDraft = Pick<Targets, 'kcal' | 'protein' | 'carbs' | 'fat'>;

type Value = HouseholdData & {
  me: string | null;
  /** False until the first load finishes. */
  ready: boolean;
  /** Set when the last refresh failed, so stale numbers are never silent. */
  offline: boolean;
  refresh: () => Promise<void>;
  createHousehold: (name: string) => Promise<void>;
  joinHousehold: (code: string) => Promise<void>;
  leaveHousehold: () => Promise<void>;
  savePantry: (draft: Partial<PantryDraft>, id?: string) => Promise<void>;
  removePantry: (id: string) => Promise<void>;
  saveRecipe: (draft: Partial<RecipeDraft>, id?: string) => Promise<string>;
  removeRecipe: (id: string) => Promise<void>;
  addLog: (draft: LogDraft) => Promise<void>;
  removeLog: (id: string) => Promise<void>;
  saveTargets: (draft: TargetsDraft) => Promise<void>;
};

const Context = createContext<Value | undefined>(undefined);

/** The local calendar day, not UTC's. */
export function dayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function shiftDay(key: string, by: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by));
}

function check<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

async function load(me: string): Promise<HouseholdData> {
  const since = shiftDay(dayKey(), -14);
  const [homes, profiles, pantry, recipes, logs, targets] = await Promise.all([
    supabase.from('households').select('*').then(check),
    supabase.from('profiles').select('*').then(check),
    supabase.from('pantry_items').select('*').order('name').then(check),
    supabase.from('recipes').select('*').order('title').then(check),
    supabase.from('food_logs').select('*').gte('eaten_on', since).order('created_at').then(check),
    supabase.from('user_targets').select('*').then(check),
  ]);
  return {
    household: homes[0] ?? null,
    people: profiles
      .map((p) => ({ id: p.id, name: p.display_name }))
      .sort((a, b) => Number(b.id === me) - Number(a.id === me)),
    pantry,
    recipes,
    logs,
    targets,
  };
}

const LIVE_TABLES = ['household_members', 'pantry_items', 'recipes', 'food_logs', 'user_targets'];

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const me = isSupabaseConfigured ? (session?.user.id ?? null) : (profile?.id ?? null);
  const [data, setData] = useState<HouseholdData>(EMPTY);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const turn = useRef(0);

  const refresh = useCallback(async () => {
    if (!me) return;
    const mine = ++turn.current;
    try {
      const next = isSupabaseConfigured ? await load(me) : await demoStore.load(me);
      // A slower, older answer must not overwrite a newer one.
      if (mine !== turn.current) return;
      setData(next);
      setOffline(false);
      setReady(true);
    } catch {
      if (mine === turn.current) setOffline(true);
    }
  }, [me]);

  useEffect(() => {
    turn.current++;
    setData(EMPTY);
    setReady(false);
    setOffline(false);
    void refresh();
  }, [refresh]);

  const home = data.household?.id;

  // Live updates. A phone that was asleep misses events, so also refresh when
  // the app comes back, when the feed (re)connects, and on a slow timer.
  useEffect(() => {
    if (!me || !isSupabaseConfigured) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 150);
    };
    let channel = supabase.channel(`household:${home ?? me}`).on('system', {}, soon);
    for (const table of LIVE_TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon);
    }
    channel.subscribe();
    const app = AppState.addEventListener('change', (s) => s === 'active' && soon());
    const poll = setInterval(() => AppState.currentState === 'active' && soon(), 30000);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      app.remove();
      void supabase.removeChannel(channel);
    };
  }, [me, home, refresh]);

  const value = useMemo<Value>(() => {
    const then = async <T,>(work: Promise<T>) => {
      const result = await work;
      await refresh();
      return result;
    };
    const user = () => {
      if (!me) throw new Error('Sign in first.');
      return me;
    };
    const house = () => {
      if (!home) throw new Error('Set up your household first.');
      return home;
    };
    const db = isSupabaseConfigured;
    return {
      ...data,
      me,
      ready,
      offline,
      refresh,
      createHousehold: (name) =>
        then((async () => {
          if (db) check(await supabase.rpc('create_household', { p_name: name.trim() }));
          else await demoStore.create(user(), name.trim());
        })()),
      joinHousehold: (code) =>
        then((async () => {
          if (!db) throw new Error('Joining needs the real database. This is demo mode.');
          check(await supabase.rpc('join_household', { p_code: code }));
        })()),
      leaveHousehold: () =>
        then((async () => {
          if (db) check(await supabase.rpc('leave_household', {}));
          else await demoStore.leave();
        })()),
      savePantry: (draft, id) =>
        then((async () => {
          const row = { ...draft, updated_by: user() };
          if (!db) await demoStore.save('pantry', { ...row, household_id: house() }, id);
          else if (id) check(await supabase.from('pantry_items').update(row).eq('id', id).select().single());
          else check(await supabase.from('pantry_items').insert({ ...row, name: draft.name ?? '', household_id: house() }));
        })()),
      removePantry: (id) =>
        then((async () => {
          if (!db) await demoStore.remove('pantry', id);
          else check(await supabase.from('pantry_items').delete().eq('id', id));
        })()),
      saveRecipe: (draft, id) =>
        then((async () => {
          const row = { ...draft, updated_by: user() };
          if (!db) return demoStore.save('recipes', { ...row, household_id: house(), ...(id ? {} : { created_by: user() }) }, id);
          if (id) return check(await supabase.from('recipes').update(row).eq('id', id).select('id').single()).id;
          return check(
            await supabase.from('recipes')
              .insert({ ...row, title: draft.title ?? '', household_id: house(), created_by: user() })
              .select('id').single(),
          ).id;
        })()),
      removeRecipe: (id) =>
        then((async () => {
          if (!db) await demoStore.remove('recipes', id);
          else check(await supabase.from('recipes').delete().eq('id', id));
        })()),
      addLog: (draft) =>
        then((async () => {
          if (!db) await demoStore.save('logs', { ...draft, user_id: user() });
          else check(await supabase.from('food_logs').insert({ ...draft, user_id: user() }));
        })()),
      removeLog: (id) =>
        then((async () => {
          if (!db) await demoStore.remove('logs', id);
          else check(await supabase.from('food_logs').delete().eq('id', id));
        })()),
      saveTargets: (draft) =>
        then((async () => {
          if (!db) await demoStore.targets({ ...draft, user_id: user(), updated_at: new Date().toISOString() });
          else check(await supabase.from('user_targets').upsert({ ...draft, user_id: user() }));
        })()),
    };
  }, [data, me, ready, offline, home, refresh]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useHousehold() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useHousehold must be used within a HouseholdProvider');
  return ctx;
}
