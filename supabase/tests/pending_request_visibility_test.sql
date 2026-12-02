-- A pending request inserted after its recipient was hidden must not break status
-- refreshes, or stop the sender saying hi to someone else. Run with `supabase test db`;
-- all fixtures are rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(14);

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000005' || lpad(n::text, 2, '0'))::uuid,
  'pending-visibility' || n || '@example.test'
from generate_series(1, 3) as n;

insert into public.profiles (id, first_name, last_name, gender, intro, interests, is_adult)
select id, 'Person', 'Tester', 'prefer-not', 'Here to test.', array['Coffee', 'Books', 'Music'], true
from auth.users where email like 'pending-visibility%@example.test';

create function pg_temp.id_of(person int) returns uuid
language sql as $$
  select ('00000000-0000-0000-0000-0000000005' || lpad(person::text, 2, '0'))::uuid;
$$;

select set_config('request.jwt.claim.sub', pg_temp.id_of(1)::text, true);
select public.go_green(49.8951, -97.1384, 5, 60, 'Still here');

select is(public.my_status() -> 'outgoing', 'null'::jsonb, 'no pending request means null outgoing');

create temp table pending_request (id uuid);
with made as (
  insert into public.chat_requests (from_user, to_user)
  values (pg_temp.id_of(1), pg_temp.id_of(2))
  returning id
)
insert into pending_request select id from made;

select is(
  public.my_status() -> 'outgoing',
  (select jsonb_build_object(
    'id', r.id,
    'expiresAt', (extract(epoch from r.expires_at) * 1000)::bigint,
    'to', private.person_card(r.to_user)
  ) from public.chat_requests r where r.id = (select id from pending_request)),
  'a visible recipient still returns the request, deadline and card'
);

-- Reproduce the surviving row from the send_request/report_user race: end_activity
-- runs before the pending insert commits, so it cannot cancel that new request.
update public.profiles set status = 'hidden' where id = pg_temp.id_of(2);
select private.end_activity(pg_temp.id_of(2));
delete from pending_request;
with made as (
  insert into public.chat_requests (from_user, to_user)
  values (pg_temp.id_of(1), pg_temp.id_of(2))
  returning id
)
insert into pending_request select id from made;

select ok(
  (select status = 'pending' and expires_at > now() from public.chat_requests
    where id = (select id from pending_request)),
  'the racing request is still pending and has not expired'
);
select is(private.person_card(pg_temp.id_of(2)), null::jsonb, 'the hidden recipient has no card');

-- Exercise the RPC with the same grants as the app.
set local role authenticated;
select is(public.my_status() -> 'outgoing', 'null'::jsonb, 'a hidden recipient means null outgoing immediately');
select is(public.my_status() #>> '{live,note}', 'Still here', 'hiding the recipient preserves the sender''s live session');
select is(public.my_status() -> 'chatId', 'null'::jsonb, 'a pending request does not become a chat');
select is(jsonb_typeof(public.my_status() -> 'now'), 'number', 'status still includes the server clock');
reset role;

update public.profiles set status = 'suspended' where id = pg_temp.id_of(2);
select is(public.my_status() -> 'outgoing', 'null'::jsonb, 'a suspended recipient also means null outgoing');

update public.profiles set status = 'active' where id = pg_temp.id_of(2);
select is(
  (public.my_status() #>> '{outgoing,to,id}')::uuid,
  pg_temp.id_of(2),
  'a visible recipient is returned again while the request is still pending'
);

-- Someone else nearby to say hi to while that request is still pending.
select set_config('request.jwt.claim.sub', pg_temp.id_of(3)::text, true);
select public.go_green(49.8951, -97.1384, 5, 60, '');
select set_config('request.jwt.claim.sub', pg_temp.id_of(1)::text, true);

select throws_ok(
  format('select public.send_request(%L)', pg_temp.id_of(3)),
  'already waiting',
  'a pending request to an active recipient still blocks a new one'
);

update public.profiles set status = 'hidden' where id = pg_temp.id_of(2);
create temp table new_hi as select public.send_request(pg_temp.id_of(3)) as answer;
select is(
  (select status from public.chat_requests where id = (select id from pending_request)),
  'cancelled',
  'saying hi to someone else cancels the request to the hidden recipient'
);
select is(
  (select array_agg(id) from public.chat_requests
    where from_user = pg_temp.id_of(1) and status = 'pending'),
  array[(select (answer ->> 'id')::uuid from new_hi)],
  'the new request is inserted and is the sender''s only pending one'
);
select is(
  (public.my_status() #>> '{outgoing,to,id}')::uuid,
  pg_temp.id_of(3),
  'status shows the new request'
);

select * from finish();
rollback;
