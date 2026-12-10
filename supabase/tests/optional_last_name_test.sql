-- Omitted last names work without weakening supplied-name validation or message labels.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000aa01', 'optional-name-1@example.test'),
  ('00000000-0000-0000-0000-00000000aa02', 'optional-name-2@example.test');
insert into public.profiles (id, first_name, last_name, gender, intro, interests, is_adult)
values
  ('00000000-0000-0000-0000-00000000aa01', 'Alex', 'Morgan', 'prefer-not', 'Here to test.', array['Coffee','Books','Music'], true),
  ('00000000-0000-0000-0000-00000000aa02', 'Sam', null, 'prefer-not', 'Here to test.', array['Coffee','Books','Music'], true);

select lives_ok($$update public.profiles set last_name = '' where first_name = 'Alex'$$, 'empty last name is allowed');
select lives_ok($$update public.profiles set last_name = null where first_name = 'Alex'$$, 'null last name is allowed');
select lives_ok($$update public.profiles set last_name = 'García' where first_name = 'Alex'$$, 'a supplied name supports accents');
select lives_ok($$update public.profiles set last_name = repeat('x', 30) where first_name = 'Alex'$$, '30-character last name is allowed');
select throws_ok($$update public.profiles set last_name = repeat('x', 31) where first_name = 'Alex'$$, '23514', null, '31-character last name is refused');
select throws_ok($$update public.profiles set last_name = '   ' where first_name = 'Alex'$$, '23514', null, 'spaces do not count as an omitted name');
select throws_ok($$update public.profiles set last_name = chr(8203) where first_name = 'Alex'$$, '23514', null, 'invisible last name is refused');
select throws_ok($$update public.profiles set last_name = 'Test' || chr(8238) where first_name = 'Alex'$$, '23514', null, 'direction overrides are refused');
select throws_ok($$update public.profiles set last_name = E'Test\nName' where first_name = 'Alex'$$, '23514', null, 'multiline last name is refused');
select throws_ok($$update public.profiles set first_name = '' where first_name = 'Alex'$$, '23514', null, 'first name stays required');

insert into public.chat_requests (id, from_user, to_user, status)
values ('00000000-0000-0000-0000-00000000aa03', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000aa02', 'accepted');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aa01', true);
update public.profiles set last_name = '' where first_name = 'Alex';
select is(public.send_chat_message('00000000-0000-0000-0000-00000000aa03', 'Empty name')->>'sender_name', 'Alex', 'chat sender with empty last name is first name only');
update public.profiles set last_name = null where first_name = 'Alex';
select is(public.send_chat_message('00000000-0000-0000-0000-00000000aa03', 'Null name')->>'sender_name', 'Alex', 'chat sender with null last name is first name only');
update public.profiles set last_name = 'Morgan' where first_name = 'Alex';
select is(public.send_chat_message('00000000-0000-0000-0000-00000000aa03', 'Full name')->>'sender_name', 'Alex Morgan', 'supplied name is shown in full');

insert into public.events (id, host, title, location, starts_at)
values ('00000000-0000-0000-0000-00000000aa04', '00000000-0000-0000-0000-00000000aa01', 'Test event', extensions.st_point(-123.1, 49.2)::extensions.geography, now() + interval '1 hour');
insert into public.event_members (event_id, user_id)
values ('00000000-0000-0000-0000-00000000aa04', '00000000-0000-0000-0000-00000000aa01');
update public.profiles set last_name = null where first_name = 'Alex';
select is(public.send_event_message('00000000-0000-0000-0000-00000000aa04', 'Hello')->>'sender_name', 'Alex', 'group chat sender is first name only');
select * from finish();
rollback;
