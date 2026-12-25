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

select plan(22);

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

select * from finish();
rollback;
