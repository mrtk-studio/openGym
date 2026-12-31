-- Checks schema.sql against a throwaway Postgres (docs/CLOUD.md says how). Stops at the first failure.
\set ON_ERROR_STOP on
create role anon nologin; create role authenticated nologin;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create schema auth;
create table auth.users (id uuid primary key, email text);
create table auth.sessions (id uuid primary key, user_id uuid references auth.users on delete cascade);
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
grant usage on schema auth to anon, authenticated;
\ir schema.sql
\ir schema.sql
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || n)::uuid, n || '@example.com' from generate_series(1, 3) n;
insert into auth.sessions select ('10000000-0000-0000-0000-00000000000' || n)::uuid, ('00000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 3) n;
insert into opengym.members (user_id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');

create function public.t_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-00000000000%s","session_id":"10000000-0000-0000-0000-00000000000%s"}', n, n), false) $$;
create function public.t_ok(ok boolean, what text) returns void language plpgsql as $$
  begin if ok is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create function public.t_denied(q text, what text) returns void language plpgsql as $$
  begin
    begin execute q; exception when insufficient_privilege then raise notice 'ok: %', what; return; end;
    raise exception 'FAILED: % (was allowed)', what;
  end $$;

set role authenticated;
select t_as(1);
select t_ok(og_me() ->> 'name' = 'A', 'a member is recognised');
select t_ok((og_load() ->> 'rev') = '0', 'a new member starts empty');
select t_ok(og_save(0, null, 1, 'w1', '{"b":1,"a":2}'), 'first save');
select t_ok(not og_save(0, null, 1, 'w9', '{}'), 'a second first save is refused');
select t_ok(og_load()::text like '%{"b":1,"a":2}%', 'key order is kept');
select t_ok(not og_save(1, 'other', 2, 'w2', '{}'), 'the right number with the wrong write id is refused');
select t_ok(og_save(1, 'w1', 2, 'w2', '{"x":1}'), 'save over what was read');
select t_ok(not og_save(1, 'w1', 2, 'w3', '{"x":2}'), 'save over an old revision is refused');
select t_as(2);
select t_ok((og_load() ->> 'rev') = '0', 'B does not see A''s document');
select t_ok(og_save(0, null, 1, 'b1', '{"who":"B"}'), 'B saves their own');
select t_as(1);
select t_ok(og_load() -> 'doc' ->> 'x' = '1', 'A''s document is untouched by B');
select t_denied('select * from opengym.state', 'reading the table directly');
select t_denied('insert into opengym.members values (auth.uid(), ''x'')', 'adding oneself as a member');
select t_denied('select opengym.caller()', 'calling the inner function');
select t_as(3);
select t_ok(og_me() is null, 'an account that is not a member is nobody');
select t_denied('select og_load()', 'a non-member reading');
select t_denied('select og_save(0, null, 1, ''z'', ''{}'')', 'a non-member saving');
reset role; set role anon;
select set_config('request.jwt.claims', '', false);
select t_denied('select og_load()', 'an anonymous visitor reading');
select t_denied('select og_me()', 'an anonymous visitor asking who they are');

reset role;
delete from auth.sessions where user_id = '00000000-0000-0000-0000-000000000001';
set role authenticated; select t_as(1);
select t_denied('select og_load()', 'a token whose session was ended');
reset role;
insert into auth.sessions values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001');
insert into opengym.state_day select '00000000-0000-0000-0000-000000000001', current_date - n - 1, 1, '{}' from generate_series(1, 35) n;
update opengym.state set updated_at = now() - interval '1 day' where wid = 'w2';
set role authenticated;
select t_ok(og_save(2, 'w2', 3, 'w3', '{"x":3}'), 'first save of a new day');
select t_ok(og_save(3, 'w3', 4, 'w4', '{"x":4}'), 'second save of the day');
reset role;
select t_ok((select count(*) = 30 from opengym.state_day), '30 days are kept');
select t_ok((select doc ->> 'x' = '1' from opengym.state_day order by day desc limit 1), 'yesterday''s copy is what yesterday ended with');

set role authenticated;
select t_as(1);
select t_ok(og_food()::text = '{}', 'no food yet');
select t_ok(og_food_save('2026-12', 0, 5, '{"items":{"b":1,"a":2}}'), 'first food save');
select t_ok(not og_food_save('2026-12', 0, 6, '{"items":{}}'), 'a second first food save is refused');
select t_ok(not og_food_save('2026-12', 4, 6, '{"items":{}}'), 'food over an old revision is refused');
select t_ok(og_food_save('main', 0, 5, '{"items":{}}'), 'a second food document');
select t_ok((og_food() ->> '2026-12') = '5' and (og_food() ->> 'main') = '5', 'revisions of both');
select t_ok(og_food_load('{2026-12}')::text like '%{"b":1,"a":2}%' and og_food_load('{2026-12}') -> 'main' is null, 'only the food asked for');
select t_as(2);
select t_ok(og_food()::text = '{}' and og_food_load('{2026-12,main}')::text = '{}', 'B does not see A''s food');
select t_ok(og_food_save('2026-12', 0, 9, '{"items":{"who":"B"}}'), 'B saves their own food');
select t_as(1);
select t_ok((og_food() ->> '2026-12') = '5', 'A''s food is untouched by B');
select t_denied('select * from opengym.food', 'reading the food table directly');
select t_denied('select * from opengym.food_day', 'reading the food copies directly');
select t_as(3);
select t_denied('select og_food()', 'a non-member listing food');
select t_denied('select og_food_load(''{main}'')', 'a non-member reading food');
select t_denied('select og_food_save(''main'', 0, 1, ''{"items":{}}'')', 'a non-member saving food');
reset role; set role anon;
select set_config('request.jwt.claims', '', false);
select t_denied('select og_food()', 'an anonymous visitor listing food');
select t_denied('select og_food_save(''main'', 0, 1, ''{"items":{}}'')', 'an anonymous visitor saving food');
reset role;
do $$ begin insert into opengym.food values ('00000000-0000-0000-0000-000000000001', '../x', 1, '{}'); raise exception 'FAILED: a bad food id'; exception when check_violation then raise notice 'ok: a bad food id is refused'; end $$;
insert into opengym.food_day select '00000000-0000-0000-0000-000000000001', '2026-12', current_date - n - 1, 1, '{}' from generate_series(1, 9) n;
update opengym.food set updated_at = now() - interval '1 day' where rev = 5;
set role authenticated; select t_as(1);
select t_ok(og_food_save('2026-12', 5, 6, '{"items":{"x":3}}'), 'first food save of a new day');
reset role;
select t_ok((select count(*) = 7 from opengym.food_day where id = '2026-12'), '7 days of food are kept');
delete from auth.users where id = '00000000-0000-0000-0000-000000000001';
select t_ok((select count(*) = 0 from opengym.food where user_id = '00000000-0000-0000-0000-000000000001') and (select count(*) = 0 from opengym.food_day), 'food goes with the account');
