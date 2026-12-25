-- live_ping and the "still here" rule (20261225000000_background_live.sql). Run against the local
-- stack:
--
--   supabase start
--   supabase test db
--
-- Everything happens inside one transaction that is rolled back, so nothing is left behind.
-- now() is fixed inside a transaction, so time passing is set up by moving the stored times back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(33);

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-00000000b001', 'background-live@example.test');
insert into public.profiles (id, first_name, last_name, gender, intro, interests, is_adult)
values ('00000000-0000-0000-0000-00000000b001', 'Person', 'Tester', 'prefer-not', 'Here to test.', array['Coffee', 'Books', 'Music'], true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000b001', true);

-- Not live -------------------------------------------------------------------------------------

set local role authenticated;
select is(public.live_ping(49.8951, -97.1384, 5) ->> 'live', 'false', 'a check-in without a live session says not live');
select throws_ok($$ select public.live_ping(49.8951, null, 5) $$, 'invalid location', 'half a position is refused');
select throws_ok($$ select public.live_ping(91, -97.1384, 5) $$, 'invalid location', 'an impossible latitude is refused');

-- Going live, then checking in on the spot ------------------------------------------------------

select lives_ok($$ select public.go_green(49.8951, -97.1384, 5, 30, 'By the door') $$, 'going live works as before');
reset role;
select is((select last_seen_at from public.availability where user_id = '00000000-0000-0000-0000-00000000b001'), null,
  'a fresh session has not checked in yet');
create temporary table before_ping on commit drop as
  select * from public.availability where user_id = '00000000-0000-0000-0000-00000000b001';

set local role authenticated;
select is(public.live_ping(49.8951, -97.1384, 5) ->> 'live', 'true', 'a check-in while live says live');
reset role;
select is((select last_seen_at from public.availability where user_id = '00000000-0000-0000-0000-00000000b001'), now(),
  'the check-in time is recorded');
select is(
  (select (a.expires_at, a.note, a.state, a.started_at)::text from public.availability a
   where a.user_id = '00000000-0000-0000-0000-00000000b001'),
  (select (b.expires_at, b.note, b.state, b.started_at)::text from before_ping b),
  'a check-in never changes the end time, note, state or start'
);

-- Moving --------------------------------------------------------------------------------------

-- About 1 km north, 10 minutes after going live: 150 m + 10 km/h for 10 minutes is about 1817 m.
update public.availability set started_at = now() - interval '10 minutes', last_seen_at = now() - interval '1 minute'
where user_id = '00000000-0000-0000-0000-00000000b001';
set local role authenticated;
select is(public.live_ping(49.9041, -97.1384, 5) ->> 'moved', 'true', 'walking 1 km in 10 minutes moves the square');
reset role;
select ok(
  (select extensions.st_distance(a.location, private.cell_center(49.9041, -97.1384)) < 1
   from public.availability a where a.user_id = '00000000-0000-0000-0000-00000000b001'),
  'the stored square is the new one'
);
select is((select moved_at from public.availability where user_id = '00000000-0000-0000-0000-00000000b001'), now(),
  'the move time is recorded');
select is(
  (select expires_at from public.availability where user_id = '00000000-0000-0000-0000-00000000b001'),
  (select expires_at from before_ping),
  'moving keeps the end time'
);
select ok(
  (select extensions.st_distance(p.location, private.cell_center(49.9041, -97.1384)) < 1
   from private.last_positions p where p.user_id = '00000000-0000-0000-0000-00000000b001'),
  'moving updates the last known area'
);

-- Too fast: another 5 km a minute after the last move.
update public.availability set moved_at = now() - interval '1 minute', last_seen_at = now() - interval '1 minute'
where user_id = '00000000-0000-0000-0000-00000000b001';
set local role authenticated;
select is(public.live_ping(49.9491, -97.1384, 5) ->> 'tooFast', 'true', 'a move faster than 10 km/h is reported as too fast');
reset role;
select ok(
  (select extensions.st_distance(a.location, private.cell_center(49.9041, -97.1384)) < 1
   from public.availability a where a.user_id = '00000000-0000-0000-0000-00000000b001'),
  'a move that is too fast keeps the last accepted square'
);
select is((select last_seen_at from public.availability where user_id = '00000000-0000-0000-0000-00000000b001'), now(),
  'a move that is too fast still counts as a check-in');

-- Checking in again within 20 seconds moves nothing.
update public.availability set moved_at = now() - interval '30 minutes', last_seen_at = now() - interval '10 seconds'
where user_id = '00000000-0000-0000-0000-00000000b001';
set local role authenticated;
select is(public.live_ping(49.9131, -97.1384, 5) ->> 'moved', 'false', 'a second check-in within 20 seconds does not move the square');

-- No position: still a check-in.
select is(public.live_ping(null, null, null) ->> 'live', 'true', 'a check-in without a position still counts');
reset role;

-- The "still here" rule -------------------------------------------------------------------------

update public.availability set last_seen_at = now() - interval '4 minutes'
where user_id = '00000000-0000-0000-0000-00000000b001';
select private.expire_stale();
select is((select count(*)::int from public.availability where user_id = '00000000-0000-0000-0000-00000000b001'), 1,
  'a session that checked in 4 minutes ago stays live');

update public.availability set last_seen_at = now() - interval '5 minutes'
where user_id = '00000000-0000-0000-0000-00000000b001';
select private.expire_stale();
select is((select count(*)::int from public.availability where user_id = '00000000-0000-0000-0000-00000000b001'), 0,
  'a session that stopped checking in 5 minutes ago ends');

-- A session from a build that never checks in is left alone until its time runs out.
set local role authenticated;
select lives_ok($$ select public.go_green(49.9041, -97.1384, 5, 30, '') $$, 'going live again works');
reset role;
update public.availability set started_at = now() - interval '20 minutes'
where user_id = '00000000-0000-0000-0000-00000000b001';
select private.expire_stale();
select is((select count(*)::int from public.availability where user_id = '00000000-0000-0000-0000-00000000b001'), 1,
  'a session that never checked in is not ended by the check-in rule');

-- The speed rule --------------------------------------------------------------------------------
--
-- A live square moves at 10 km/h at most, however it is moved: one allowance of 150 m for GPS
-- error when going live, then 10 km/h measured from the last move. These run near longitude 0,
-- where the squares line up from north to south, so "2 squares north" is the same distance (about
-- 200 m) every time.

-- Time passing for the live session: every stored time moves back.
create function pg_temp.pass_time(passed interval)
returns void
language sql
as $$
  update public.availability set
    started_at = started_at - passed,
    expires_at = expires_at - passed,
    last_seen_at = last_seen_at - passed,
    moved_at = moved_at - passed
  where user_id = '00000000-0000-0000-0000-00000000b001';
  update private.last_positions set set_at = set_at - passed
  where user_id = '00000000-0000-0000-0000-00000000b001';
$$;

-- Starting again somewhere else, as a person who has never been live.
create function pg_temp.start_over()
returns void
language sql
as $$
  delete from public.availability where user_id = '00000000-0000-0000-0000-00000000b001';
  delete from private.last_positions where user_id = '00000000-0000-0000-0000-00000000b001';
  delete from private.location_changes where user_id = '00000000-0000-0000-0000-00000000b001';
$$;

-- A check-in every 20 seconds for 10 minutes, each asking for the square 2 further north (about
-- 200 m: more than GPS wobble, and what 150 m plus 10 km/h for 20 seconds would allow every time
-- if the allowance were given again on every move, which adds up to about 36 km/h).
select pg_temp.start_over();
set local role authenticated;
select lives_ok($$ select public.go_green(51.5, 0.0005, 5, 60, '') $$, 'going live somewhere new works');
reset role;

create temporary table hops (k integer, from_start_m double precision) on commit drop;
do $$
declare
  me constant uuid := '00000000-0000-0000-0000-00000000b001';
  start_at extensions.geography;
  square_lat double precision;
begin
  select location into start_at from public.availability where user_id = me;
  for k in 1..30 loop
    perform pg_temp.pass_time(interval '20 seconds');
    select extensions.st_y(location::extensions.geometry) into square_lat
    from public.availability where user_id = me;
    perform public.live_ping(square_lat + 2 / 1113.2, 0.0005, 5);
    insert into hops
    select k, extensions.st_distance(a.location, start_at)
    from public.availability a where a.user_id = me;
  end loop;
end;
$$;
select ok(
  (select bool_and(from_start_m <= 150 + 10000.0 / 3600 * 20 * k) from hops),
  'check-ins every 20 seconds never take the square further than 150 m plus 10 km/h from where it went live'
);
select ok(
  (select from_start_m > 1000 from hops where k = 30),
  'someone moving at the limit still moves: more than 1 km in 10 minutes'
);

-- A long move by live_ping, followed at once by go_green: the two share one allowance.
select pg_temp.start_over();
set local role authenticated;
select lives_ok($$ select public.go_green(51.5, 0.0005, 5, 60, '') $$, 'going live again from a clean start works');
reset role;
select pg_temp.pass_time(interval '30 minutes');
set local role authenticated;
select is(public.live_ping(51.5 + 15 / 1113.2, 0.0005, 5) ->> 'moved', 'true',
  'after 30 minutes on the spot, a check-in 1.5 km away moves the square');
select throws_ok($$ select public.go_green(51.5 + 30 / 1113.2, 0.0005, 5, 60, '') $$, 'moving too fast',
  'going live another 1.5 km away straight after that move is refused');
reset role;
select ok(
  (select extensions.st_distance(a.location, private.cell_center(51.5 + 15 / 1113.2, 0.0005)) < 1
   from public.availability a where a.user_id = '00000000-0000-0000-0000-00000000b001'),
  'the square stays where the check-in moved it'
);

-- Going live again on the spot, followed by live_ping: the allowance is still counted from the
-- move, not from when the session started.
set local role authenticated;
select lives_ok($$ select public.go_green(51.5 + 15 / 1113.2, 0.0005, 5, 60, '') $$, 'going live again on the spot works');
select is(public.live_ping(51.5 + 30 / 1113.2, 0.0005, 5) ->> 'tooFast', 'true',
  'a check-in 1.5 km away straight after going live again on the spot is too fast');
reset role;
select ok(
  (select extensions.st_distance(a.location, private.cell_center(51.5 + 15 / 1113.2, 0.0005)) < 1
   from public.availability a where a.user_id = '00000000-0000-0000-0000-00000000b001'),
  'going live again on the spot does not give a new allowance'
);
select pg_temp.pass_time(interval '10 minutes');
set local role authenticated;
select is(public.live_ping(51.5 + 30 / 1113.2, 0.0005, 5) ->> 'moved', 'true',
  'the same 1.5 km is allowed once 10 minutes have passed since the last move');
reset role;

select * from finish();
rollback;
