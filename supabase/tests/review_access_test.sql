-- Isolated review access uses real safety functions. All fixtures roll back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

select is((select count(*) from private.review_accounts), 0::bigint, 'migration enrols nobody and contains no credentials');
create function pg_temp.id_of(n int) returns uuid language sql as $$
  select case when n <= 2 then ('f1000000-0000-4000-8000-00000000000' || n)::uuid
    when n in (11, 12) then ('f1000000-0000-4000-8000-00000000000' || (n - 8))::uuid
    else ('00000000-0000-4000-8000-0000000009' || lpad(n::text, 2, '0'))::uuid end;
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id_of(n)::text, true);
$$;
insert into auth.users(id, email)
select pg_temp.id_of(n), 'review-test-' || n || '@example.test' from (select generate_series(1, 9) union all values (11), (12)) s(n);
insert into public.profiles(id, first_name, last_name, gender, intro, interests, is_adult)
select pg_temp.id_of(n), 'Person', 'Tester', 'prefer-not', 'Here to test.', array['Coffee', 'Books', 'Music'], true
from generate_series(3, 9) n;

select pg_temp.act_as(3);
set local role authenticated;
select is(public.review_location(), null::jsonb, 'ordinary caller has no virtual location');
select throws_ok($$ select public.prepare_review_account(1) $$, '42501', null, 'clients cannot enrol review accounts');
select throws_ok($$ insert into private.review_accounts values (pg_temp.id_of(3)) $$, '42501', null, 'clients cannot flag themselves');
select throws_ok($$ select * from private.review_accounts $$, '42501', null, 'membership table is private');
reset role;
set local role anon;
select throws_ok($$ select public.review_location() $$, '42501', null, 'signed-out callers cannot inspect review access');
reset role;
insert into public.profiles(id, first_name, last_name, gender, intro, interests, is_adult)
values (pg_temp.id_of(1), 'Ordinary', 'Tester', 'prefer-not', 'Not a review profile.', array['Coffee','Books','Music'], true);
set local role service_role;
select throws_ok($$ select public.prepare_review_account(1) $$, 'cannot enrol an existing profile', 'provisioning refuses to convert an ordinary profile');
reset role;
delete from public.profiles where id = pg_temp.id_of(1);
set local role service_role;
select is(public.prepare_review_account(1), pg_temp.id_of(1), 'admin can prepare first reserved identity');
select is(public.prepare_review_account(2), pg_temp.id_of(2), 'admin can prepare second reserved identity');
select is(public.prepare_review_account(3), pg_temp.id_of(11), 'admin can prepare the second store pair');
select is(public.prepare_review_account(4), pg_temp.id_of(12), 'admin can prepare the second store partner');
select throws_ok($$ select public.prepare_review_account(5) $$, 'invalid review slot', 'no arbitrary review slots');
reset role;
select lives_ok($$ select public.prepare_review_account(1) $$, 'provisioning is idempotent');
select throws_ok($$ insert into private.review_accounts values (pg_temp.id_of(3), 1) $$, '23514', null, 'even membership data only accepts reserved ids');
select throws_ok($$ update private.review_accounts set pair = 1 where user_id = pg_temp.id_of(11) $$, '23514', null, 'reserved ids stay in their own store pair');
update auth.users set raw_user_meta_data = '{"review":true}', raw_app_meta_data = '{"review":true}' where id = pg_temp.id_of(3);
select is(public.review_location(), null::jsonb, 'metadata cannot enable review access');

-- Devices can be anywhere; the stored demo point passes the exact same rules.
select pg_temp.act_as(1);
select is(public.review_location(), '{"latitude":49.2827,"longitude":-123.1207}'::jsonb, 'reviewer gets disclosed demo point');
select public.set_map_position(51.5072, -0.1276);
select public.go_green(43.6532, -79.3832, 1000000, 60, 'Demonstration only');
select public.go_offline();
select lives_ok($$ select public.go_green(-33.8688, 151.2093, 5, 60, '') $$, 'changing physical cities never changes virtual position');
select pg_temp.act_as(2);
select public.go_green(35.6762, 139.6503, 5, 60, 'Demonstration only');
select is((select st_astext(location::geometry) from public.availability where user_id = pg_temp.id_of(1)),
  st_astext(private.cell_center(49.2827, -123.1207)::geometry), 'server stores only the fixed demo cell');
select is((select count(*) from public.nearby()), 1::bigint, 'remote review pair sees each other');
select pg_temp.act_as(11);
select public.go_green(48.8566, 2.3522, 5, 60, 'Other store');
select is((select count(*) from public.nearby()), 0::bigint, 'other store pair cannot see the first pair at the same demo point');
select throws_ok($$ select public.send_request(pg_temp.id_of(1)) $$, 'not available', 'other store pair cannot request the first pair');
select throws_ok($$ select public.report_user(pg_temp.id_of(1), 'other', '') $$, 'not available', 'other store pair cannot report the first pair');
select pg_temp.act_as(2);
select ok((select bool_and(not (card ?| array['latitude','longitude','distance'])) from public.nearby() card), 'cards still hide positions and distances');
select pg_temp.act_as(3);
select public.go_green(49.2827, -123.1207, 5, 60, '');
select is((select count(*) from public.nearby()), 0::bigint, 'ordinary caller at demo coordinates cannot see reviewers');
select throws_ok($$ select public.send_request(pg_temp.id_of(1)) $$, 'not available', 'ordinary caller cannot request a reviewer by id');
select throws_ok($$ select public.report_user(pg_temp.id_of(1), 'other', '') $$, 'not available', 'ordinary reports cannot affect reviewers');
select pg_temp.act_as(1);
select is((select count(*) from public.nearby()), 1::bigint, 'reviewer cannot see ordinary caller at same physical point');
select throws_ok($$ select public.send_request(pg_temp.id_of(3)) $$, 'not available', 'reviewer cannot request ordinary user by id');
select throws_ok($$ select public.report_user(pg_temp.id_of(3), 'other', '') $$, 'not available', 'review reports cannot affect ordinary users');

-- Event creation uses the real chosen pin; discovery and membership respect the space boundary.
create temp table demo_event as select (public.create_event('☕', 'Review demo', '', 49.2827, -123.1207,
  (extract(epoch from now()) * 1000)::bigint) ->> 'id')::uuid id;
create temp table far_event as select (public.create_event('☕', 'Far demo', '', 49.4, -123.1207,
  (extract(epoch from now()) * 1000)::bigint) ->> 'id')::uuid id;
select pg_temp.act_as(3);
create temp table ordinary_event as select (public.create_event('☕', 'Ordinary', '', 49.2827, -123.1207,
  (extract(epoch from now()) * 1000)::bigint) ->> 'id')::uuid id;
select is((select count(*) from public.events_near()), 1::bigint, 'ordinary event discovery hides all demo fixtures');
select throws_ok($$ select public.join_event((select id from demo_event)) $$, 'not available', 'ordinary caller cannot join demo event by id');
select pg_temp.act_as(12);
select public.set_map_position(-33.8688, 151.2093);
select is((select count(*) from public.events_near()), 0::bigint, 'other store pair cannot discover the first pair''s events');
select throws_ok($$ select public.join_event((select id from demo_event)) $$, 'not available', 'other store pair cannot join the first pair''s event');
select pg_temp.act_as(2);
select public.set_map_position(51.5072, -0.1276);
select is((select count(*) from public.events_near()), 1::bigint, 'review event discovery hides ordinary events');
select throws_ok($$ select public.join_event((select id from ordinary_event)) $$, 'not available', 'reviewer cannot join ordinary event by id');
select throws_ok($$ select public.join_event((select id from far_event)) $$, 'too far away', 'reviewers still obey 5 km event joining limit');
select lives_ok($$ select public.join_event((select id from demo_event)) $$, 'reviewer can join nearby demo event from any physical city');
select lives_ok($$ select public.send_event_message((select id from demo_event), 'Hello review group') $$, 'normal group messaging works');
select lives_ok($$ select public.report_event((select id from demo_event), 'other', 'Review demonstration') $$, 'normal event reporting works');

update public.profiles set photo_paths = array[id || '/demo.png'] where id in (pg_temp.id_of(1), pg_temp.id_of(3));
select ok(private.can_see_photo(pg_temp.id_of(1) || '/demo.png'), 'reviewer can read visible review photo');
select ok(not private.can_see_photo(pg_temp.id_of(3) || '/demo.png'), 'reviewer cannot sign an ordinary photo');
select pg_temp.act_as(3);
select ok(not private.can_see_photo(pg_temp.id_of(1) || '/demo.png'), 'ordinary caller cannot sign a demo photo');

-- Requests and chats are real, with reports, blocks, expiry and restrictions unchanged.
select pg_temp.act_as(1);
create temp table demo_request as select (public.send_request(pg_temp.id_of(2)) ->> 'id')::uuid id;
select pg_temp.act_as(2);
select lives_ok($$ select public.respond((select id from demo_request), true) $$, 'reviewer accepts request normally');
select lives_ok($$ select public.send_chat_message((select id from demo_request), 'Hello review chat') $$, 'normal direct messaging works');
select lives_ok($$ select public.report_user(pg_temp.id_of(1), 'other', 'Review demonstration', (select id from demo_request)) $$, 'normal person reporting works');
select is((select count(*) from public.reports where reporter = pg_temp.id_of(2)), 2::bigint, 'review reports reach real safety queue');
select lives_ok($$ select public.block_user(pg_temp.id_of(1)) $$, 'normal blocking works');
select is((select count(*) from public.nearby()), 0::bigint, 'blocked review partner disappears');
select is(public.request_person((select id from demo_request)), null::jsonb, 'blocked partner card is unavailable');
select throws_ok($$ select public.join_event((select id from demo_event)) $$, 'not available', 'block prevents rejoining host event');
set local role authenticated;
delete from public.blocks where blocker = (select auth.uid());
reset role;
select public.go_green(1, 1, 5, 60, '');
update public.availability set expires_at = now() - interval '1 second' where user_id = pg_temp.id_of(1);
select is((select count(*) from public.nearby()), 0::bigint, 'expired reviewer is not nearby');
update public.profiles set status = 'suspended' where id = pg_temp.id_of(2);
select throws_ok($$ select public.go_green(1, 1, 5, 60, '') $$, 'account restricted', 'review membership never bypasses suspension');
update public.profiles set status = 'active' where id = pg_temp.id_of(2);
insert into private.call_counts(user_id, fn, window_start, calls) values (pg_temp.id_of(2), 'nearby', date_bin(interval '1 minute', now(), timestamptz '2000-01-01'), 12)
  on conflict (user_id, fn) do update set window_start = date_bin(interval '1 minute', now(), timestamptz '2000-01-01'), calls = 12;
select throws_ok($$ select * from public.nearby() $$, 'too many lookups', 'reviewers keep normal lookup rate limit');

-- Ordinary accounts retain every location protection, including shared map/live limits.
select pg_temp.act_as(4);
select throws_ok($$ select * from public.events_near() $$, 'location needed', 'ordinary events require server-held position');
select throws_ok($$ select public.join_event((select id from ordinary_event)) $$, 'location needed', 'ordinary joining requires server-held position');
select throws_ok($$ select public.go_green(null, 1, 5, 60, '') $$, 'invalid location', 'ordinary live calls require valid coordinates');
select throws_ok($$ select public.set_map_position(91, 1) $$, 'invalid location', 'ordinary map calls require valid coordinates');
select public.set_map_position(43.6532, -79.3832);
select throws_ok($$ select public.set_map_position(49.2827, -123.1207) $$, 'location jumped', 'ordinary map cannot jump cities');
select throws_ok($$ select public.go_green(49.2827, -123.1207, 5, 60, '') $$, 'location jumped', 'ordinary offline/live cannot jump cities');
select throws_ok($$ select public.join_event((select id from ordinary_event)) $$, 'too far away', 'ordinary event joining still checks 5 km');
select public.go_green(43.6532, -79.3832, 99999, 60, '');
select is((select accuracy_m from public.availability where user_id = pg_temp.id_of(4)), 50::double precision, 'ordinary accuracy remains clamped');
select is((select st_astext(location::geometry) from public.availability where user_id = pg_temp.id_of(4)),
  st_astext(private.cell_center(43.6532, -79.3832)::geometry), 'ordinary locations remain cell-rounded');
select throws_ok($$ select public.go_green(43.7, -79.3832, 5, 60, '') $$, 'moving too fast', 'ordinary live movement remains speed limited');
select public.go_offline();
insert into private.location_changes(user_id) select pg_temp.id_of(4) from generate_series(1, 3);
update private.last_positions set set_at = now() - interval '3 hours' where user_id = pg_temp.id_of(4);
select throws_ok($$ select public.set_map_position(43.7, -79.3832) $$, 'too many location changes', 'ordinary map still limits location changes');
select throws_ok($$ select public.go_green(43.7, -79.3832, 5, 60, '') $$, 'too many location changes', 'ordinary live shares location change limit');
select pg_temp.act_as(5);
select public.go_green(49.2827, -123.1207, 5, 60, '');
select pg_temp.act_as(6);
select public.go_green(49.3, -123.1207, 5, 60, '');
select throws_ok($$ select public.send_request(pg_temp.id_of(5)) $$, 'not nearby', 'ordinary nearby requests still require 150 m');
select is((select count(*) from public.nearby()), 0::bigint, 'ordinary nearby listing still requires 150 m');

select pg_temp.act_as(2);
select public.delete_account();
select ok(not exists(select 1 from private.review_accounts where user_id = pg_temp.id_of(2)), 'account deletion removes review membership');
select * from finish();
rollback;
