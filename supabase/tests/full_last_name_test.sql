-- Checks for 20261210051612_full_last_name.sql: person cards, event hosts and the blocked list
-- carry the full last name beside the old last initial. Run against the local stack:
--
--   supabase start
--   supabase test db
--
-- Everything happens inside one transaction that is rolled back, so nothing is left behind.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000ab01', 'full-name-1@example.test'),
  ('00000000-0000-0000-0000-00000000ab02', 'full-name-2@example.test');
insert into public.profiles (id, first_name, last_name, gender, intro, interests, is_adult)
values
  ('00000000-0000-0000-0000-00000000ab01', 'Alex', 'Morgan', 'prefer-not', 'Here to test.', array['Coffee','Books','Music'], true),
  ('00000000-0000-0000-0000-00000000ab02', 'Sam', null, 'prefer-not', 'Here to test.', array['Coffee','Books','Music'], true);

select is(private.person_card('00000000-0000-0000-0000-00000000ab01')->>'lastName', 'Morgan',
  'person card has the full last name');
select is(private.person_card('00000000-0000-0000-0000-00000000ab01')->>'lastInitial', 'M',
  'person card keeps the last initial for older app builds');
select is(private.person_card('00000000-0000-0000-0000-00000000ab02')->>'lastName', null,
  'person card without a last name has none');

insert into public.events (id, host, title, location, starts_at)
values ('00000000-0000-0000-0000-00000000ab03', '00000000-0000-0000-0000-00000000ab01', 'Test event',
  extensions.st_point(-123.1, 49.2)::extensions.geography, now() + interval '1 hour');
select is(private.event_card('00000000-0000-0000-0000-00000000ab03', '00000000-0000-0000-0000-00000000ab02')->'host'->>'lastName',
  'Morgan', 'event host has the full last name');
select is(private.event_card('00000000-0000-0000-0000-00000000ab03', '00000000-0000-0000-0000-00000000ab02')->'host'->>'lastInitial',
  'M', 'event host keeps the last initial');

insert into public.blocks (blocker, blocked)
values ('00000000-0000-0000-0000-00000000ab02', '00000000-0000-0000-0000-00000000ab01');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ab02', true);
select is((select b->>'lastName' from public.blocked_list() b), 'Morgan', 'blocked list has the full last name');
select is((select b->>'lastInitial' from public.blocked_list() b), 'M', 'blocked list keeps the last initial');

insert into public.event_members (event_id, user_id)
values ('00000000-0000-0000-0000-00000000ab03', '00000000-0000-0000-0000-00000000ab01');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ab01', true);
select is(public.send_event_message('00000000-0000-0000-0000-00000000ab03', 'Hello')->>'sender_name', 'Alex Morgan',
  'group chat sender label is the full name');

select * from finish();
rollback;
