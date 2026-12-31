-- Mesā — full database setup.
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- Safe to run again: it keeps your data. Built by scripts/build-setup-sql.py.

begin;

-- Mesā — initial schema
-- Core flow: profiles, groups, meal sessions, and pass-the-phone votes,
-- plus a food feed. Run with `supabase db push` (or paste into the SQL editor).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text unique not null,
  display_name text not null,
  avatar_url   text,
  created_at   timestamptz not null default now()
);

-- Create a profile row automatically when a user signs up. The username and
-- display name come from the signup metadata, with sensible fallbacks.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'username',
      split_part(new.email, '@', 1) || '_' || substr(new.id::text, 1, 4)
    ),
    coalesce(new.raw_user_meta_data ->> 'display_name', 'Mesā Cook')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Groups (Station 12, Gym Crew, Family ...)
-- ---------------------------------------------------------------------------
create table if not exists public.groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  emoji      text not null default '🍽️',
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id  uuid not null references public.groups (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Meal sessions + votes
-- ---------------------------------------------------------------------------

-- Short, human-friendly, unambiguous join codes (no 0/O/1/I).
create or replace function public.generate_session_code()
returns text
language plpgsql
as $$
declare
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  result   text := '';
  i        int;
begin
  for i in 1..6 loop
    result := result || substr(alphabet, floor(random() * length(alphabet) + 1)::int, 1);
  end loop;
  return result;
end;
$$;

create table if not exists public.meal_sessions (
  id                uuid primary key default gen_random_uuid(),
  code              text unique not null default public.generate_session_code(),
  host_id           uuid not null references public.profiles (id) on delete cascade,
  title             text not null,
  cuisine_direction text not null default 'anything',
  group_id          uuid references public.groups (id) on delete set null,
  mode              text not null default 'pass_the_phone'
                      check (mode in ('pass_the_phone', 'remote')),
  status            text not null default 'lobby'
                      check (status in ('lobby', 'voting', 'revealed', 'closed')),
  winner_cuisine    text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists meal_sessions_host_idx on public.meal_sessions (host_id);
create index if not exists meal_sessions_code_idx on public.meal_sessions (code);

create table if not exists public.session_votes (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.meal_sessions (id) on delete cascade,
  voter_name    text not null,
  cuisine_id    text not null,
  cuisine_label text not null,
  created_at    timestamptz not null default now()
);

create index if not exists session_votes_session_idx on public.session_votes (session_id);

-- Tally a session's votes, most popular first.
create or replace function public.tally_session(p_session_id uuid)
returns table (cuisine_id text, cuisine_label text, votes bigint)
language sql
stable
as $$
  select cuisine_id, max(cuisine_label) as cuisine_label, count(*) as votes
  from public.session_votes
  where session_id = p_session_id
  group by cuisine_id
  order by votes desc, cuisine_label asc;
$$;

-- ---------------------------------------------------------------------------
-- Food feed
-- ---------------------------------------------------------------------------
create table if not exists public.feed_posts (
  id           uuid primary key default gen_random_uuid(),
  author_id    uuid not null references public.profiles (id) on delete cascade,
  image_url    text,
  caption      text not null,
  cuisine      text,
  calories     int,
  protein      int,
  carbs        int,
  fat          int,
  is_sponsored boolean not null default false,
  sponsor_name text,
  created_at   timestamptz not null default now()
);

create index if not exists feed_posts_created_idx on public.feed_posts (created_at desc);

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                 and schemaname = 'public' and tablename = 'meal_sessions') then
    alter publication supabase_realtime add table public.meal_sessions;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                 and schemaname = 'public' and tablename = 'session_votes') then
    alter publication supabase_realtime add table public.session_votes;
  end if;
end $$;


-- Mesā — Row Level Security
-- MVP policies: authenticated users can read the social graph and join
-- sessions by code; writes are scoped to the owner where it matters.

alter table public.profiles        enable row level security;
alter table public.groups          enable row level security;
alter table public.group_members   enable row level security;
alter table public.meal_sessions   enable row level security;
alter table public.session_votes   enable row level security;
alter table public.feed_posts      enable row level security;

-- Profiles --------------------------------------------------------------------
drop policy if exists "Profiles are readable by authenticated users" on public.profiles;
create policy "Profiles are readable by authenticated users"
  on public.profiles for select
  to authenticated using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Groups ----------------------------------------------------------------------
drop policy if exists "Authenticated users can read groups" on public.groups;
create policy "Authenticated users can read groups"
  on public.groups for select
  to authenticated using (true);

drop policy if exists "Authenticated users can create groups" on public.groups;
create policy "Authenticated users can create groups"
  on public.groups for insert
  to authenticated with check (auth.uid() = created_by);

drop policy if exists "Group owners can update their groups" on public.groups;
create policy "Group owners can update their groups"
  on public.groups for update
  to authenticated using (auth.uid() = created_by);

drop policy if exists "Members can read membership" on public.group_members;
create policy "Members can read membership"
  on public.group_members for select
  to authenticated using (true);

drop policy if exists "Users manage their own membership" on public.group_members;
create policy "Users manage their own membership"
  on public.group_members for all
  to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Meal sessions ---------------------------------------------------------------
-- Readable by any authenticated user so a join code resolves to a session.
drop policy if exists "Authenticated users can read sessions" on public.meal_sessions;
create policy "Authenticated users can read sessions"
  on public.meal_sessions for select
  to authenticated using (true);

drop policy if exists "Users can host sessions" on public.meal_sessions;
create policy "Users can host sessions"
  on public.meal_sessions for insert
  to authenticated with check (auth.uid() = host_id);

drop policy if exists "Hosts can update their sessions" on public.meal_sessions;
create policy "Hosts can update their sessions"
  on public.meal_sessions for update
  to authenticated using (auth.uid() = host_id) with check (auth.uid() = host_id);

drop policy if exists "Hosts can delete their sessions" on public.meal_sessions;
create policy "Hosts can delete their sessions"
  on public.meal_sessions for delete
  to authenticated using (auth.uid() = host_id);

-- Votes -----------------------------------------------------------------------
-- In pass-the-phone mode the host's device records every guest's vote, so we
-- allow authenticated inserts/reads against any session.
drop policy if exists "Authenticated users can read votes" on public.session_votes;
create policy "Authenticated users can read votes"
  on public.session_votes for select
  to authenticated using (true);

drop policy if exists "Authenticated users can cast votes" on public.session_votes;
create policy "Authenticated users can cast votes"
  on public.session_votes for insert
  to authenticated with check (true);

-- Feed ------------------------------------------------------------------------
drop policy if exists "Authenticated users can read the feed" on public.feed_posts;
create policy "Authenticated users can read the feed"
  on public.feed_posts for select
  to authenticated using (true);

drop policy if exists "Users can post their own meals" on public.feed_posts;
create policy "Users can post their own meals"
  on public.feed_posts for insert
  to authenticated with check (auth.uid() = author_id);


-- Mesā — shared household: pantry, recipes, food log, targets.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create or replace function public.generate_household_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes    bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  result   text := '';
  i        int;
begin
  -- Bytes 6 and 8 of a v4 uuid are partly fixed, so skip them.
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
    result := result || substr(alphabet, get_byte(bytes, i) % length(alphabet) + 1, 1);
  end loop;
  return result;
end;
$$;

create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 60),
  code        text unique not null default public.generate_household_code(),
  max_members int  not null default 2,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- user_id is the key: a person is in one household at a time.
create table if not exists public.household_members (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  joined_at    timestamptz not null default now()
);
create index if not exists household_members_household_idx
  on public.household_members (household_id);

create table if not exists public.pantry_items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 120),
  amount       numeric check (amount >= 0),
  unit         text not null default '',
  status       text not null default 'have' check (status in ('have', 'low', 'out')),
  food         jsonb,
  updated_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists pantry_items_household_idx on public.pantry_items (household_id);

create table if not exists public.recipes (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by   uuid references public.profiles (id) on delete set null,
  title        text not null check (char_length(title) between 1 and 160),
  servings     numeric not null default 2 check (servings > 0),
  minutes      int check (minutes >= 0),
  source_name  text,
  source_url   text,
  ingredients  jsonb not null default '[]'::jsonb,
  steps        jsonb not null default '[]'::jsonb,
  updated_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists recipes_household_idx on public.recipes (household_id);

-- A log keeps its own copy of the numbers, so editing a recipe later never
-- rewrites what somebody already ate.
create table if not exists public.food_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  eaten_on   date not null,
  meal       text not null default 'snack'
               check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  name       text not null check (char_length(name) between 1 and 160),
  detail     text not null default '',
  kcal       numeric not null check (kcal >= 0),
  protein    numeric not null default 0 check (protein >= 0),
  carbs      numeric not null default 0 check (carbs >= 0),
  fat        numeric not null default 0 check (fat >= 0),
  recipe_id  uuid references public.recipes (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists food_logs_user_day_idx on public.food_logs (user_id, eaten_on);

create table if not exists public.user_targets (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  kcal       int not null check (kcal between 1000 and 8000),
  protein    int not null check (protein between 0 and 600),
  carbs      int check (carbs between 0 and 1200),
  fat        int check (fat between 0 and 500),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Who is in my household? security definer, so the policies below don't
-- recurse into household_members.
-- ---------------------------------------------------------------------------
create or replace function public.my_household()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select household_id from public.household_members where user_id = auth.uid();
$$;

create or replace function public.in_my_household(p_user uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select p_user = auth.uid() or exists (
    select 1
    from public.household_members me
    join public.household_members them on them.household_id = me.household_id
    where me.user_id = auth.uid() and them.user_id = p_user
  );
$$;

-- Joining only goes through these functions: there is no insert policy on
-- households or household_members, so nobody can add themselves by hand.
create or replace function public.create_household(p_name text)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if public.my_household() is not null then
    raise exception 'You are already in a household.';
  end if;
  insert into public.households (name, created_by)
  values (trim(p_name), auth.uid()) returning id into v_id;
  insert into public.household_members (user_id, household_id) values (auth.uid(), v_id);
  return v_id;
end;
$$;

create or replace function public.join_household(p_code text)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_house public.households;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if public.my_household() is not null then
    raise exception 'You are already in a household.';
  end if;
  -- Lock the row so two people can't take the last seat at once.
  select * into v_house from public.households
  where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))
  for update;
  if not found then raise exception 'No household has that code.'; end if;
  if (select count(*) from public.household_members where household_id = v_house.id)
     >= v_house.max_members then
    raise exception 'That household is full.';
  end if;
  insert into public.household_members (user_id, household_id) values (auth.uid(), v_house.id);
  return v_house.id;
end;
$$;

-- Leaving keeps your own food log. The last one out deletes the household.
create or replace function public.leave_household()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid := public.my_household();
begin
  if v_id is null then return; end if;
  perform 1 from public.households where id = v_id for update;
  delete from public.household_members where user_id = auth.uid();
  if not exists (select 1 from public.household_members where household_id = v_id) then
    delete from public.households where id = v_id;
  end if;
end;
$$;

revoke execute on function public.create_household(text), public.join_household(text),
  public.leave_household(), public.my_household(), public.in_my_household(uuid)
  from public, anon;
grant execute on function public.create_household(text), public.join_household(text),
  public.leave_household(), public.my_household(), public.in_my_household(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.pantry_items      enable row level security;
alter table public.recipes           enable row level security;
alter table public.food_logs         enable row level security;
alter table public.user_targets      enable row level security;

drop policy if exists "Members read their household" on public.households;
create policy "Members read their household" on public.households for select
  to authenticated using (id = (select public.my_household()));

drop policy if exists "Members read their household's members" on public.household_members;
create policy "Members read their household's members" on public.household_members for select
  to authenticated using (household_id = (select public.my_household()));

drop policy if exists "Members share the pantry" on public.pantry_items;
create policy "Members share the pantry" on public.pantry_items for all
  to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));

drop policy if exists "Members share recipes" on public.recipes;
create policy "Members share recipes" on public.recipes for all
  to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));

drop policy if exists "Household reads food logs" on public.food_logs;
create policy "Household reads food logs" on public.food_logs for select
  to authenticated using (public.in_my_household(user_id));
drop policy if exists "People write their own food log" on public.food_logs;
create policy "People write their own food log" on public.food_logs for all
  to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "Household reads targets" on public.user_targets;
create policy "Household reads targets" on public.user_targets for select
  to authenticated using (public.in_my_household(user_id));
drop policy if exists "People write their own targets" on public.user_targets;
create policy "People write their own targets" on public.user_targets for all
  to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Tighten the first version's policies: they let any signed-in user read
-- every profile and group, and add themselves to any group.
-- ---------------------------------------------------------------------------
create or replace function public.in_group(p_group uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.group_members
                 where group_id = p_group and user_id = auth.uid())
      or exists (select 1 from public.groups
                 where id = p_group and created_by = auth.uid());
$$;
create or replace function public.owns_group(p_group uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.groups
                 where id = p_group and created_by = auth.uid());
$$;
revoke execute on function public.in_group(uuid), public.owns_group(uuid) from public, anon;
grant execute on function public.in_group(uuid), public.owns_group(uuid) to authenticated;

drop policy if exists "Profiles are readable by authenticated users" on public.profiles;
drop policy if exists "Household reads profiles" on public.profiles;
create policy "Household reads profiles" on public.profiles for select
  to authenticated using (public.in_my_household(id));

drop policy if exists "Authenticated users can read groups" on public.groups;
drop policy if exists "Members read their groups" on public.groups;
create policy "Members read their groups" on public.groups for select
  to authenticated using (created_by = (select auth.uid()) or public.in_group(id));

drop policy if exists "Members can read membership" on public.group_members;
drop policy if exists "Users manage their own membership" on public.group_members;
drop policy if exists "Members read their groups' members" on public.group_members;
create policy "Members read their groups' members" on public.group_members for select
  to authenticated using (public.in_group(group_id));
drop policy if exists "Group owners add members" on public.group_members;
create policy "Group owners add members" on public.group_members for insert
  to authenticated with check (public.owns_group(group_id));
drop policy if exists "Members leave, owners remove" on public.group_members;
create policy "Members leave, owners remove" on public.group_members for delete
  to authenticated using (user_id = (select auth.uid()) or public.owns_group(group_id));

-- A taken username used to make the whole sign-up fail. Add a suffix instead.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := coalesce(
    nullif(new.raw_user_meta_data ->> 'username', ''),
    split_part(new.email, '@', 1)
  );
begin
  if exists (select 1 from public.profiles where username = v_name) then
    v_name := v_name || '_' || substr(new.id::text, 1, 6);
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, v_name,
          coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), 'Mesā Cook'))
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Say outright which tables the app may reach; the policies above then decide
-- which rows. Signed-out visitors get nothing.
grant usage on schema public to authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on
  public.groups, public.group_members, public.meal_sessions, public.session_votes,
  public.feed_posts, public.pantry_items, public.recipes, public.food_logs,
  public.user_targets to authenticated;

-- ---------------------------------------------------------------------------
-- updated_at, and live updates
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists pantry_items_touch on public.pantry_items;
create trigger pantry_items_touch before update on public.pantry_items
  for each row execute function public.touch_updated_at();
drop trigger if exists recipes_touch on public.recipes;
create trigger recipes_touch before update on public.recipes
  for each row execute function public.touch_updated_at();
drop trigger if exists user_targets_touch on public.user_targets;
create trigger user_targets_touch before update on public.user_targets
  for each row execute function public.touch_updated_at();

do $$
declare
  t text;
begin
  foreach t in array array['household_members', 'pantry_items', 'recipes', 'food_logs', 'user_targets'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

commit;
