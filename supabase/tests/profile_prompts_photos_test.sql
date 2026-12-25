-- Checks for 20261225040000_profile_prompts_and_photo_list.sql: prompt answers follow the profile
-- text rules, and a profile holds one ordered list of at most 6 photos with the main photo first.
-- Each limit is tried just inside and just outside. Run against the local stack:
--
--   supabase start
--   supabase test db
--
-- Everything happens inside one transaction that is rolled back, so nothing is left behind.
-- chr(8238) is a right-to-left override.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(40);

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000ef' || lpad(n::text, 2, '0'))::uuid, 'prompts' || n || '@example.test'
from generate_series(1, 3) as n;

create function pg_temp.id_of(person int) returns uuid
language sql as $$
  select ('00000000-0000-0000-0000-00000000ef' || lpad(person::text, 2, '0'))::uuid;
$$;

-- A photo path in `person`'s own folder.
create function pg_temp.photo(person int, name text) returns text
language sql as $$
  select pg_temp.id_of(person)::text || '/' || name || '.jpg';
$$;

-- `count` photo paths in `person`'s folder, named p1, p2 and so on.
create function pg_temp.photos(person int, count int) returns text[]
language sql as $$
  select coalesce(array_agg(pg_temp.photo(person, 'p' || n) order by n), '{}')
  from generate_series(1, count) as n;
$$;

-- One prompt answer as the app sends it.
create function pg_temp.answer(prompt text, answer text) returns jsonb
language sql as $$
  select jsonb_build_object('prompt', prompt, 'answer', answer);
$$;

insert into public.profiles (id, first_name, last_name, gender, intro, interests, is_adult)
select pg_temp.id_of(n), 'Person', 'Tester', 'prefer-not', 'Here to test.', array['Coffee', 'Books', 'Music'], true
from generate_series(1, 2) as n;

-- Prompts --------------------------------------------------------------------------------

select is((select prompts from public.profiles where id = pg_temp.id_of(1)), '[]'::jsonb,
  'a profile saved without prompts has none, as accounts from before prompts do');

select ok(has_column_privilege('authenticated', 'public.profiles', 'prompts', 'insert')
  and has_column_privilege('authenticated', 'public.profiles', 'prompts', 'update'),
  'signed-in people can write their prompts like the rest of their profile');

select lives_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('ask-me-about', 'Film cameras.'))
     where id = pg_temp.id_of(1) $$,
  'one prompt is accepted');

select lives_ok(
  $$ update public.profiles set prompts = jsonb_build_array(
       pg_temp.answer('ask-me-about', 'Film cameras.'),
       pg_temp.answer('go-to-spot', 'The window seat at the library café.'),
       pg_temp.answer('say-hi-if', 'You know a good bakery.'))
     where id = pg_temp.id_of(1) $$,
  '3 prompts, the most a profile holds, are accepted');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(
       pg_temp.answer('ask-me-about', 'One.'), pg_temp.answer('go-to-spot', 'Two.'),
       pg_temp.answer('say-hi-if', 'Three.'), pg_temp.answer('fun-fact', 'Four.'))
     where id = pg_temp.id_of(1) $$,
  '23514', null, 'a 4th prompt is refused');

select lives_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', repeat('x', 150)))
     where id = pg_temp.id_of(1) $$,
  'a 150 character answer is accepted');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', repeat('x', 151)))
     where id = pg_temp.id_of(1) $$,
  '23514', null, 'a 151 character answer is refused');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', ''))
     where id = pg_temp.id_of(1) $$,
  '23514', null, 'an empty answer is refused');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', '   '))
     where id = pg_temp.id_of(1) $$,
  '23514', null, 'an answer of only spaces is refused');

select lives_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', 'Line one' || chr(10) || 'line two'))
     where id = pg_temp.id_of(1) $$,
  'an answer may run over more than one line, like the intro');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', 'Test' || chr(8238)))
     where id = pg_temp.id_of(1) $$,
  '23514', null, 'a direction override in an answer is refused');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('not-a-prompt', 'Hello.'))
     where id = pg_temp.id_of(1) $$,
  '23514', null, 'a prompt the app does not offer is refused');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(
       pg_temp.answer('hot-take', 'One.'), pg_temp.answer('hot-take', 'Two.'))
     where id = pg_temp.id_of(1) $$,
  '23514', null, 'the same prompt twice is refused');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', 'One.') || '{"extra": 1}')
     where id = pg_temp.id_of(1) $$,
  '23514', null, 'an answer with extra fields is refused');

select throws_ok(
  $$ update public.profiles set prompts = '[{"prompt": "hot-take", "answer": 5}]' where id = pg_temp.id_of(1) $$,
  '23514', null, 'an answer that is not text is refused');

select throws_ok(
  $$ update public.profiles set prompts = '["hot-take"]' where id = pg_temp.id_of(1) $$,
  '23514', null, 'a list of plain values is refused');

select throws_ok(
  $$ update public.profiles set prompts = '{"prompt": "hot-take", "answer": "Hi."}' where id = pg_temp.id_of(1) $$,
  '23514', null, 'a single answer outside a list is refused');

select throws_ok(
  $$ update public.profiles set prompts = null where id = pg_temp.id_of(1) $$,
  '23502', null, 'prompts can be empty but never missing');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', 'Honestly kys.'))
     where id = pg_temp.id_of(1) $$,
  'P0001', 'objectionable text', 'an answer with a blocked word is refused, like the intro');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', 'Hi' || chr(10) || 'kys'))
     where id = pg_temp.id_of(1) $$,
  'P0001', 'objectionable text', 'a blocked word at the start of a new line is refused');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', 'Hi' || chr(9) || 'kys'))
     where id = pg_temp.id_of(1) $$,
  'P0001', 'objectionable text', 'a blocked word right after a tab is refused');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', 'Hi' || chr(13) || 'kys'))
     where id = pg_temp.id_of(1) $$,
  'P0001', 'objectionable text', 'a blocked word right after a carriage return is refused');

select throws_ok(
  $$ update public.profiles set prompts = jsonb_build_array(
       pg_temp.answer('ask-me-about', 'Film cameras.'), pg_temp.answer('hot-take', 'Honestly kys.'))
     where id = pg_temp.id_of(1) $$,
  'P0001', 'objectionable text', 'a blocked word in a later answer is refused');

-- Only what the person typed is checked. The prompt ids and the "prompt" and "answer" keys are
-- the app's own words, so listing one as a blocked word must not refuse every answer.
insert into private.blocked_words (word) values ('answer'), ('prompt'), ('take');
select lives_ok(
  $$ update public.profiles set prompts = jsonb_build_array(pg_temp.answer('hot-take', 'Pineapple belongs on pizza.'))
     where id = pg_temp.id_of(1) $$,
  'the prompt id and the field names are not checked as the person''s words');
delete from private.blocked_words where word in ('answer', 'prompt', 'take');

update public.profiles set prompts = jsonb_build_array(
  pg_temp.answer('ask-me-about', 'Film cameras.'), pg_temp.answer('say-hi-if', 'You know a good bakery.'))
where id = pg_temp.id_of(1);

select is(private.person_card(pg_temp.id_of(1)) -> 'prompts',
  jsonb_build_array(pg_temp.answer('ask-me-about', 'Film cameras.'), pg_temp.answer('say-hi-if', 'You know a good bakery.')),
  'the person card carries the prompt answers in order');

update public.profiles set status = 'hidden' where id = pg_temp.id_of(1);
select is(private.person_card(pg_temp.id_of(1)), null,
  'a hidden person''s card, and so their answers, stays out of sight');
update public.profiles set status = 'active' where id = pg_temp.id_of(1);

select set_config('request.jwt.claim.sub', pg_temp.id_of(2)::text, true);
select lives_ok($$ select public.report_user(pg_temp.id_of(1), 'harassment') $$, 'a person can be reported');
select is(
  (select content -> 'prompts' from public.reports where reporter = pg_temp.id_of(2) and reported = pg_temp.id_of(1)),
  jsonb_build_array(pg_temp.answer('ask-me-about', 'Film cameras.'), pg_temp.answer('say-hi-if', 'You know a good bakery.')),
  'the report keeps the prompt answers as they were');
select set_config('request.jwt.claim.sub', '', true);

-- Photos ---------------------------------------------------------------------------------

select lives_ok(
  $$ update public.profiles set photo_path = null, photo_paths = pg_temp.photos(2, 6) where id = pg_temp.id_of(2) $$,
  '6 photos, the most a profile holds, are accepted');

select is((select photo_path from public.profiles where id = pg_temp.id_of(2)), pg_temp.photo(2, 'p1'),
  'the first photo in the list is the main photo');

select throws_ok(
  $$ update public.profiles set photo_paths = pg_temp.photos(2, 7) where id = pg_temp.id_of(2) $$,
  'P0001', 'too many photos', 'a 7th photo is refused');

select throws_ok(
  $$ insert into public.profiles (id, first_name, gender, intro, interests, is_adult, photo_paths)
     values (pg_temp.id_of(3), 'Person', 'prefer-not', 'Here to test.', array['Coffee', 'Books', 'Music'], true,
       pg_temp.photos(3, 7)) $$,
  'P0001', 'too many photos', 'a new profile with 7 photos is refused');

select lives_ok(
  $$ update public.profiles
     set photo_path = pg_temp.photo(2, 'p1'),
         photo_paths = array[pg_temp.photo(2, 'p4'), pg_temp.photo(2, 'p1'), pg_temp.photo(2, 'p2')]
     where id = pg_temp.id_of(2) $$,
  'moving another photo to the front is accepted');

select is((select photo_path from public.profiles where id = pg_temp.id_of(2)), pg_temp.photo(2, 'p4'),
  'the photo moved to the front becomes the main photo, whatever photo_path said');

update public.profiles set photo_path = pg_temp.photo(2, 'apart'), photo_paths = pg_temp.photos(2, 2)
where id = pg_temp.id_of(2);
select is((select photo_paths from public.profiles where id = pg_temp.id_of(2)), pg_temp.photos(2, 2),
  'a main photo written apart from the list does not join it');
select is((select photo_path from public.profiles where id = pg_temp.id_of(2)), pg_temp.photo(2, 'p1'),
  'and the first photo in the list stays the main photo');

update public.profiles set photo_path = pg_temp.photo(2, 'apart') where id = pg_temp.id_of(2);
select is((select photo_path from public.profiles where id = pg_temp.id_of(2)), pg_temp.photo(2, 'p1'),
  'a write to the main photo alone changes nothing');

update public.profiles set photo_paths = array[pg_temp.photo(2, 'p3'), pg_temp.photo(2, 'p1')] where id = pg_temp.id_of(2);
select is((select photo_path from public.profiles where id = pg_temp.id_of(2)), pg_temp.photo(2, 'p3'),
  'a write that only changes the list also changes the main photo');

update public.profiles set photo_paths = '{}' where id = pg_temp.id_of(2);
select is((select photo_path from public.profiles where id = pg_temp.id_of(2)), null,
  'a profile without photos has no main photo');

select throws_ok(
  $$ update public.profiles set photo_paths = array[pg_temp.photo(1, 'someone-else')] where id = pg_temp.id_of(2) $$,
  '23514', null, 'a photo from someone else''s folder is still refused');

select * from finish();
rollback;
