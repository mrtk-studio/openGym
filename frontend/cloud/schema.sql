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

-- Supabase grants new functions to anon by default.
revoke all on function opengym.caller() from public, anon, authenticated;
revoke all on function public.og_me(), public.og_load(), public.og_rev(),
  public.og_save(bigint, text, bigint, text, json) from public, anon;
grant execute on function public.og_me(), public.og_load(), public.og_rev(),
  public.og_save(bigint, text, bigint, text, json) to authenticated;
