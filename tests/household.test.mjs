// Two people against a real local Supabase: `npx supabase start`, run
// supabase/setup.sql, then `npm run test:db`.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const run = Date.now().toString(36);
const clients = [];

async function person(name) {
  const c = createClient(url, key, { auth: { persistSession: false } });
  clients.push(c);
  const { data, error } = await c.auth.signUp({
    email: `${name}-${run}@example.com`,
    password: 'correct-horse',
    options: { data: { display_name: name, username: 'same_name' } },
  });
  assert.ifError(error);
  return { c, id: data.user.id };
}
const ok = ({ data, error }) => (assert.ifError(error), data);

after(() => Promise.all(clients.map((c) => c.removeAllChannels())));

test('two people share a household and nobody else gets in', async () => {
  const [a, b, x] = [await person('ann'), await person('ben'), await person('mallory')];
  const home = ok(await a.c.rpc('create_household', { p_name: 'Home' }));
  const { code } = ok(await a.c.from('households').select('*').single());
  assert.equal(code.length, 8);

  // A code is the only way in, and an outsider can't read or guess one.
  assert.equal(ok(await x.c.from('households').select('*')).length, 0);
  assert.ok((await x.c.from('household_members').insert({ user_id: x.id, household_id: home })).error);
  assert.match((await x.c.rpc('join_household', { p_code: 'WRONG' })).error.message, /No household/);

  ok(await b.c.rpc('join_household', { p_code: ` ${code.toLowerCase().slice(0, 4)}-${code.slice(4)}` }));
  assert.match((await x.c.rpc('join_household', { p_code: code })).error.message, /full/);

  // Ben hears about Ann's change, live.
  const heard = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('no live update')), 15000);
    // 'system' says when the database feed is up; SUBSCRIBED comes too early.
    b.c.channel('t')
      .on('system', {}, async (p) => {
        if (p.status === 'ok') ok(await a.c.from('pantry_items').insert({ household_id: home, name: 'Limes', amount: 4 }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pantry_items' }, (p) => {
        clearTimeout(t);
        resolve(p.new);
      })
      .subscribe();
  });
  assert.equal((await heard).name, 'Limes');

  // Either can edit either's things.
  const [lime] = ok(await b.c.from('pantry_items').update({ status: 'low' }).eq('name', 'Limes').select());
  assert.equal(lime.status, 'low');
  const recipe = ok(await a.c.from('recipes').insert({ household_id: home, title: 'Soup' }).select().single());
  assert.equal(ok(await b.c.from('recipes').update({ title: 'Better soup' }).eq('id', recipe.id).select()).length, 1);

  // Logs and targets: read each other's, write only your own.
  const day = { eaten_on: '2027-01-01', name: 'Eggs', kcal: 150 };
  ok(await a.c.from('food_logs').insert({ ...day, user_id: a.id }));
  ok(await a.c.from('user_targets').upsert({ user_id: a.id, kcal: 2200, protein: 140 }));
  assert.equal(ok(await b.c.from('food_logs').select('*')).length, 1);
  assert.equal(ok(await b.c.from('user_targets').select('*')).length, 1);
  assert.ok((await b.c.from('food_logs').insert({ ...day, user_id: a.id })).error);
  assert.equal(ok(await b.c.from('food_logs').delete().eq('user_id', a.id).select()).length, 0);
  assert.equal(ok(await b.c.from('user_targets').update({ kcal: 1200 }).eq('user_id', a.id).select()).length, 0);

  // The outsider and a signed-out visitor see none of it.
  for (const t of ['pantry_items', 'recipes', 'food_logs', 'user_targets', 'household_members', 'households'])
    assert.equal(ok(await x.c.from(t).select('*')).length, 0, t);
  assert.equal(ok(await x.c.from('profiles').select('*')).length, 1);
  assert.ok((await x.c.from('pantry_items').insert({ household_id: home, name: 'Spam' })).error);
  const anon = createClient(url, key, { auth: { persistSession: false } });
  for (const t of ['pantry_items', 'recipes', 'food_logs', 'profiles'])
    assert.equal(((await anon.from(t).select('*')).data ?? []).length, 0, t);
  assert.ok((await anon.rpc('create_household', { p_name: 'x' })).error);

  // Leaving cuts access but keeps your own log.
  ok(await a.c.rpc('leave_household'));
  assert.equal(ok(await a.c.from('pantry_items').select('*')).length, 0);
  assert.equal(ok(await a.c.from('food_logs').select('*')).length, 1);
  assert.equal(ok(await b.c.from('food_logs').select('*')).length, 0);
});
