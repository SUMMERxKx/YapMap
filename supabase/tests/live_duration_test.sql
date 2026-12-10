-- go_green accepts any whole number of minutes from 5 to 60 (20261210045240_custom_live_duration.sql)
-- and still refuses everything else as before. Run against the local stack:
--
--   supabase start
--   supabase test db
--
-- Everything happens inside one transaction that is rolled back, so nothing is left behind.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(12);

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-00000000d001', 'live-duration@example.test');
insert into public.profiles (id, first_name, last_name, gender, intro, interests, is_adult)
values ('00000000-0000-0000-0000-00000000d001', 'Person', 'Tester', 'prefer-not', 'Here to test.', array['Coffee', 'Books', 'Music'], true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000d001', true);

set local role authenticated;

-- Out of range ----------------------------------------------------------------------------------

select throws_ok($$ select public.go_green(49.8951, -97.1384, 5, 4, '') $$, 'invalid duration', '4 minutes is too short');
select throws_ok($$ select public.go_green(49.8951, -97.1384, 5, 0, '') $$, 'invalid duration', 'zero minutes is refused');
select throws_ok($$ select public.go_green(49.8951, -97.1384, 5, -30, '') $$, 'invalid duration', 'a negative length is refused');
select throws_ok($$ select public.go_green(49.8951, -97.1384, 5, 61, '') $$, 'invalid duration', '61 minutes is too long');
select throws_ok($$ select public.go_green(49.8951, -97.1384, 5, 120, '') $$, 'invalid duration', 'the old 120-minute choice is now too long');
select throws_ok($$ select public.go_green(49.8951, -97.1384, 5, null, '') $$, 'invalid duration', 'a missing length is refused');

-- In range: the ends, any whole minute between, and the old 30-minute choice ----------------------

-- expiresAt is in ms; now() is fixed inside the transaction, so the session ends exactly that long from now.
select is(
  (public.go_green(49.8951, -97.1384, 5, 5, '') ->> 'expiresAt')::bigint - (extract(epoch from now()) * 1000)::bigint,
  5 * 60000::bigint,
  '5 minutes is allowed and ends in 5 minutes'
);
select is(
  (public.go_green(49.8951, -97.1384, 5, 60, '') ->> 'expiresAt')::bigint - (extract(epoch from now()) * 1000)::bigint,
  60 * 60000::bigint,
  '60 minutes is allowed and ends in 60 minutes'
);
select lives_ok($$ select public.go_green(49.8951, -97.1384, 5, 47, '') $$, 'any whole number of minutes in range is allowed');
select lives_ok($$ select public.go_green(49.8951, -97.1384, 5, 30, '') $$, 'saved 30-minute preferences still work');

-- The other checks are unchanged ----------------------------------------------------------------

select throws_ok($$ select public.go_green(49.8951, -97.1384, 5, 60, repeat('x', 61)) $$, 'note too long', 'notes are still at most 60 characters');
select throws_ok($$ select public.go_green(null, -97.1384, 5, 60, '') $$, 'invalid location', 'a location is still required');

reset role;

select * from finish();
rollback;
