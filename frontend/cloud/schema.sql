-- Storage for the hosted web app (docs/CLOUD.md). Runs on any Supabase-compatible Postgres and can
-- be run again safely.
--
-- One document per person, as in the self-hosted api (state-<uid>.json). No table is reachable
-- from outside: row level security is on with no policy, and every read and write goes through a
-- function that acts for the signed-in person only (auth.uid()). `json`, not `jsonb`: the merge
-- stamps (api/sync-stamps.js) are compared as text, and jsonb would reorder the keys.

create schema if not exists opengym;
revoke all on schema opengym from public, anon, authenticated;

-- Who may use the app. Signing up is not enough: an account without a row here stores nothing.
create table if not exists opengym.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists opengym.state (
  user_id uuid primary key references opengym.members (user_id) on delete cascade,
  rev bigint not null check (rev > 0),
  wid text not null,
  doc json not null check (octet_length(doc::text) <= 8388608),
  updated_at timestamptz not null default now()
);

-- The document as it stood at the end of a day it was used: the newest 30 such days per person.
create table if not exists opengym.state_day (
  user_id uuid not null references opengym.members (user_id) on delete cascade,
  day date not null,
  rev bigint not null,
  doc json not null,
  primary key (user_id, day)
);

-- The food diary (docs/FORK_ARCHITECTURE.md): one document per month and `main`, apart from the
-- training, so an app from before food neither sees nor loses it.
create table if not exists opengym.food (
  user_id uuid not null references opengym.members (user_id) on delete cascade,
  id text not null check (id ~ '^(main|20[0-9]{2}-(0[1-9]|1[0-2]))$'),
  rev bigint not null check (rev > 0),
  doc json not null check (octet_length(doc::text) <= 2621440),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Each document as it stood at the end of a day it was changed: the newest 7 such days.
create table if not exists opengym.food_day (
  user_id uuid not null references opengym.members (user_id) on delete cascade,
  id text not null,
  day date not null,
  rev bigint not null,
  doc json not null,
  primary key (user_id, id, day)
);

-- Goals (docs/FORK_ARCHITECTURE.md). One document per goal and per monthly review, each of one
-- person or of a household, never both. A household is recorded by hand (docs/CLOUD.md): someone
-- added to the app later sees nothing shared until they are added to it.
create table if not exists opengym.households (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table if not exists opengym.household_members (
  user_id uuid primary key references opengym.members (user_id) on delete cascade,
  household_id uuid not null references opengym.households (id)
);
create table if not exists opengym.goals (
  id uuid primary key,
  owner uuid references opengym.members (user_id) on delete cascade,
  household_id uuid references opengym.households (id),
  rev bigint not null check (rev > 0),
  doc jsonb not null check (octet_length(doc::text) <= 262144),
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((owner is null) <> (household_id is null))
);
create table if not exists opengym.goal_reviews (
  id uuid primary key,
  owner uuid references opengym.members (user_id) on delete cascade,
  household_id uuid references opengym.households (id),
  due date not null,
  rev bigint not null check (rev > 0),
  doc jsonb not null check (octet_length(doc::text) <= 262144),
  updated_at timestamptz not null default now(),
  check ((owner is null) <> (household_id is null)),
  unique (owner, due),
  unique (household_id, due)
);
create index if not exists goals_owner on opengym.goals (owner);
create index if not exists goals_household on opengym.goals (household_id);

-- Each as it stood at the end of a day it was changed: the newest 30 such days.
create table if not exists opengym.goal_day (
  goal_id uuid not null references opengym.goals (id) on delete cascade,
  day date not null,
  rev bigint not null,
  doc jsonb not null,
  primary key (goal_id, day)
);
create table if not exists opengym.goal_review_day (
  review_id uuid not null references opengym.goal_reviews (id) on delete cascade,
  day date not null,
  rev bigint not null,
  doc jsonb not null,
  primary key (review_id, day)
);

alter table opengym.food enable row level security;
alter table opengym.food_day enable row level security;
alter table opengym.members enable row level security;
alter table opengym.state enable row level security;
alter table opengym.state_day enable row level security;
alter table opengym.households enable row level security;
alter table opengym.household_members enable row level security;
alter table opengym.goals enable row level security;
alter table opengym.goal_reviews enable row level security;
alter table opengym.goal_day enable row level security;
alter table opengym.goal_review_day enable row level security;
revoke all on all tables in schema opengym from public, anon, authenticated;

-- The caller, when they are a member and their session has not been ended. An access token stays
-- valid for up to an hour after "sign out everywhere"; the session row is gone at once.
create or replace function opengym.caller() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.user_id from opengym.members m
  where m.user_id = auth.uid()
    and exists (select 1 from auth.sessions s
                where s.user_id = m.user_id and s.id::text = auth.jwt() ->> 'session_id')
$$;

create or replace function public.og_me() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('id', m.user_id, 'name', m.name, 'email', u.email)
  from opengym.members m join auth.users u on u.id = m.user_id
  where m.user_id = opengym.caller()
$$;

create or replace function public.og_load() returns json
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := opengym.caller();
begin
  if me is null then raise exception 'not a member' using errcode = '42501'; end if;
  return coalesce((select json_build_object('rev', rev, 'wid', wid, 'doc', doc) from opengym.state where user_id = me),
                  json_build_object('rev', 0, 'wid', null, 'doc', null));
end $$;

create or replace function public.og_rev() returns json
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := opengym.caller();
begin
  if me is null then raise exception 'not a member' using errcode = '42501'; end if;
  return coalesce((select json_build_object('rev', rev, 'wid', wid) from opengym.state where user_id = me),
                  json_build_object('rev', 0, 'wid', null));
end $$;

-- Writes only over the revision and write id the caller read; false when another write came first.
create or replace function public.og_save(p_over bigint, p_over_wid text, p_rev bigint, p_wid text, p_doc json) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := opengym.caller();
begin
  if me is null then raise exception 'not a member' using errcode = '42501'; end if;
  if p_rev is null or p_over is null or p_rev <= p_over or json_typeof(p_doc) is distinct from 'object' then
    raise exception 'invalid state' using errcode = '22023';
  end if;
  if p_over = 0 then
    insert into opengym.state (user_id, rev, wid, doc) values (me, p_rev, p_wid, p_doc)
      on conflict (user_id) do nothing;
    return found;
  end if;
  perform 1 from opengym.state where user_id = me and rev = p_over and wid is not distinct from p_over_wid for update;
  if not found then return false; end if;
  insert into opengym.state_day (user_id, day, rev, doc)
    select user_id, (updated_at at time zone 'UTC')::date, rev, doc from opengym.state
    where user_id = me and (updated_at at time zone 'UTC')::date < (now() at time zone 'UTC')::date
    on conflict (user_id, day) do nothing;
  if found then
    delete from opengym.state_day where user_id = me and day not in
      (select day from opengym.state_day where user_id = me order by day desc limit 30);
  end if;
  update opengym.state set rev = p_rev, wid = p_wid, doc = p_doc, updated_at = now() where user_id = me;
  return true;
end $$;

create or replace function public.og_food() returns json
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := opengym.caller();
begin
  if me is null then raise exception 'not a member' using errcode = '42501'; end if;
  return coalesce((select json_object_agg(id, rev) from opengym.food where user_id = me), '{}');
end $$;

create or replace function public.og_food_load(p_ids text[]) returns json
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := opengym.caller();
begin
  if me is null then raise exception 'not a member' using errcode = '42501'; end if;
  return coalesce((select json_object_agg(id, json_build_object('rev', rev, 'doc', doc))
                   from opengym.food where user_id = me and id = any (p_ids)), '{}');
end $$;

-- As og_save: only over the revision the caller read (0 for a new document).
create or replace function public.og_food_save(p_id text, p_over bigint, p_rev bigint, p_doc json) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := opengym.caller();
begin
  if me is null then raise exception 'not a member' using errcode = '42501'; end if;
  if p_rev is null or p_over is null or p_rev <= p_over or json_typeof(p_doc -> 'items') is distinct from 'object' then
    raise exception 'invalid food' using errcode = '22023';
  end if;
  if p_over = 0 then
    insert into opengym.food (user_id, id, rev, doc) values (me, p_id, p_rev, p_doc)
      on conflict (user_id, id) do nothing;
    return found;
  end if;
  perform 1 from opengym.food where user_id = me and id = p_id and rev = p_over for update;
  if not found then return false; end if;
  insert into opengym.food_day (user_id, id, day, rev, doc)
    select user_id, id, (updated_at at time zone 'UTC')::date, rev, doc from opengym.food
    where user_id = me and id = p_id and (updated_at at time zone 'UTC')::date < (now() at time zone 'UTC')::date
    on conflict (user_id, id, day) do nothing;
  if found then
    delete from opengym.food_day where user_id = me and id = p_id and day not in
      (select day from opengym.food_day where user_id = me and id = p_id order by day desc limit 7);
  end if;
  update opengym.food set rev = p_rev, doc = p_doc, updated_at = now() where user_id = me and id = p_id;
  return true;
end $$;

create or replace function opengym.my_household() returns uuid
language sql stable security definer set search_path = '' as $$
  select household_id from opengym.household_members where user_id = opengym.caller()
$$;

-- A review without these goals, finished or still being filled in.
create or replace function opengym.without_goals(p_doc jsonb, p_ids text[]) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(d #> '{draft,items}') = 'object'
              then jsonb_set(d, '{draft,items}', (d #> '{draft,items}') - p_ids) else d end
  from (select case when jsonb_typeof(p_doc -> 'items') = 'array'
                    then jsonb_set(p_doc, '{items}', coalesce((
                      select jsonb_agg(i order by n) from jsonb_array_elements(p_doc -> 'items') with ordinality x (i, n)
                      where not coalesce(i ->> 'goalId' = any (p_ids), false)), '[]'))
                    else p_doc end as d) x
$$;

-- Everything the caller may see. What was deleted over 30 days ago goes first: nothing here runs
-- on a schedule. A private goal is then taken out of its owner's reviews as well.
create or replace function public.og_goals() returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := opengym.caller();
  home uuid := opengym.my_household();
  gone text[];
begin
  if me is null then raise exception 'not a member' using errcode = '42501'; end if;
  delete from opengym.goals where household_id = home and deleted_at < now() - interval '30 days';
  with d as (delete from opengym.goals where owner = me and deleted_at < now() - interval '30 days' returning id)
    select array_agg(id::text) into gone from d;
  if gone is not null then
    update opengym.goal_review_day set doc = opengym.without_goals(doc, gone)
      where review_id in (select id from opengym.goal_reviews where owner = me);
    update opengym.goal_reviews set doc = opengym.without_goals(doc, gone), rev = rev + 1
      where owner = me and opengym.without_goals(doc, gone) <> doc;
  end if;
  return json_build_object(
    'household', home is not null,
    'people', (select json_agg(json_build_object('id', m.user_id, 'name', m.name) order by m.created_at, m.name)
               from opengym.members m
               where m.user_id = me or m.user_id in (select h.user_id from opengym.household_members h where h.household_id = home)),
    'goals', coalesce((select json_agg(json_build_object('id', id, 'shared', owner is null, 'rev', rev,
                         'deleted', (deleted_at at time zone 'UTC')::date, 'doc', doc) order by id)
                       from opengym.goals where owner = me or household_id = home), '[]'),
    'reviews', coalesce((select json_agg(json_build_object('id', id, 'shared', owner is null, 'due', due, 'rev', rev, 'doc', doc) order by due, id)
                         from opengym.goal_reviews where owner = me or household_id = home), '[]'));
end $$;

/* Saves several documents, or none: false when any of them is not at the revision the caller read.
   One the caller may not see answers the same as one that does not exist. A goal can become the
   household's, and never one person's again. */
create or replace function public.og_goals_save(p_docs jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := opengym.caller();
  home uuid := opengym.my_household();
  d jsonb;
  was_shared boolean;
  today date := (now() at time zone 'UTC')::date;
begin
  if me is null then raise exception 'not a member' using errcode = '42501'; end if;
  if jsonb_typeof(p_docs) is distinct from 'array' or jsonb_array_length(p_docs) > 100 then
    raise exception 'invalid goals' using errcode = '22023';
  end if;
  -- In id order, so that two saves never wait for each other.
  for d in select x from jsonb_array_elements(p_docs) x order by x ->> 'id' loop
    if d ->> 'kind' not in ('goal', 'review') or (d ->> 'over')::bigint < 0 or jsonb_typeof(d -> 'shared') is distinct from 'boolean'
       or jsonb_typeof(d -> 'doc') is distinct from 'object' or num_nulls(d ->> 'kind', d ->> 'id', d ->> 'over') > 0 then
      raise exception 'invalid goals' using errcode = '22023';
    end if;
    if (d ->> 'over')::bigint = 0 then
      if (d ->> 'shared')::boolean and home is null then raise exception 'no household' using errcode = '42501'; end if;
      continue;
    end if;
    if d ->> 'kind' = 'goal' then
      select owner is null into was_shared from opengym.goals
        where id = (d ->> 'id')::uuid and rev = (d ->> 'over')::bigint and (owner = me or household_id = home) for update;
    else
      select owner is null into was_shared from opengym.goal_reviews
        where id = (d ->> 'id')::uuid and rev = (d ->> 'over')::bigint and (owner = me or household_id = home) for update;
    end if;
    if not found then return false; end if;
    if was_shared <> (d ->> 'shared')::boolean and (was_shared or home is null or d ->> 'kind' = 'review') then
      raise exception 'cannot change whose it is' using errcode = '42501';
    end if;
  end loop;

  begin
    for d in select x from jsonb_array_elements(p_docs) x order by x ->> 'id' loop
      if (d ->> 'over')::bigint = 0 and d ->> 'kind' = 'goal' then
        insert into opengym.goals (id, owner, household_id, rev, doc)
          values ((d ->> 'id')::uuid, case when not (d ->> 'shared')::boolean then me end, case when (d ->> 'shared')::boolean then home end, 1, d -> 'doc')
          on conflict do nothing;
      elsif (d ->> 'over')::bigint = 0 then
        insert into opengym.goal_reviews (id, owner, household_id, due, rev, doc)
          values ((d ->> 'id')::uuid, case when not (d ->> 'shared')::boolean then me end, case when (d ->> 'shared')::boolean then home end, (d ->> 'due')::date, 1, d -> 'doc')
          on conflict do nothing;
      elsif d ->> 'kind' = 'goal' then
        insert into opengym.goal_day (goal_id, day, rev, doc)
          select id, (updated_at at time zone 'UTC')::date, rev, doc from opengym.goals
          where id = (d ->> 'id')::uuid and (updated_at at time zone 'UTC')::date < today
          on conflict do nothing;
        delete from opengym.goal_day where goal_id = (d ->> 'id')::uuid and day not in
          (select day from opengym.goal_day where goal_id = (d ->> 'id')::uuid order by day desc limit 30);
        update opengym.goals set rev = rev + 1, doc = d -> 'doc', updated_at = now(),
            owner = case when not (d ->> 'shared')::boolean then me end,
            household_id = case when (d ->> 'shared')::boolean then home end,
            deleted_at = case when (d ->> 'deleted')::boolean then coalesce(deleted_at, now()) end
          where id = (d ->> 'id')::uuid;
      else
        insert into opengym.goal_review_day (review_id, day, rev, doc)
          select id, (updated_at at time zone 'UTC')::date, rev, doc from opengym.goal_reviews
          where id = (d ->> 'id')::uuid and (updated_at at time zone 'UTC')::date < today
          on conflict do nothing;
        delete from opengym.goal_review_day where review_id = (d ->> 'id')::uuid and day not in
          (select day from opengym.goal_review_day where review_id = (d ->> 'id')::uuid order by day desc limit 30);
        update opengym.goal_reviews set rev = rev + 1, doc = d -> 'doc', updated_at = now() where id = (d ->> 'id')::uuid;
      end if;
      -- An id or a review day that is taken: everything before it in this save is undone.
      if not found then raise exception 'taken' using errcode = 'OG409'; end if;
    end loop;
  exception when sqlstate 'OG409' then return false;
  end;
  return true;
end $$;

-- Supabase grants new functions to anon by default.
revoke all on function opengym.caller(), opengym.my_household(), opengym.without_goals(jsonb, text[]) from public, anon, authenticated;
revoke all on function public.og_me(), public.og_load(), public.og_rev(),
  public.og_save(bigint, text, bigint, text, json), public.og_food(), public.og_food_load(text[]),
  public.og_food_save(text, bigint, bigint, json),
  public.og_goals(), public.og_goals_save(jsonb) from public, anon;
grant execute on function public.og_me(), public.og_load(), public.og_rev(),
  public.og_save(bigint, text, bigint, text, json), public.og_food(), public.og_food_load(text[]),
  public.og_food_save(text, bigint, bigint, json),
  public.og_goals(), public.og_goals_save(jsonb) to authenticated;
