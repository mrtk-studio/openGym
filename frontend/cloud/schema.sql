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

alter table opengym.food enable row level security;
alter table opengym.food_day enable row level security;
alter table opengym.members enable row level security;
alter table opengym.state enable row level security;
alter table opengym.state_day enable row level security;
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

-- Supabase grants new functions to anon by default.
revoke all on function opengym.caller() from public, anon, authenticated;
revoke all on function public.og_me(), public.og_load(), public.og_rev(),
  public.og_save(bigint, text, bigint, text, json), public.og_food(), public.og_food_load(text[]),
  public.og_food_save(text, bigint, bigint, json) from public, anon;
grant execute on function public.og_me(), public.og_load(), public.og_rev(),
  public.og_save(bigint, text, bigint, text, json), public.og_food(), public.og_food_load(text[]),
  public.og_food_save(text, bigint, bigint, json) to authenticated;
