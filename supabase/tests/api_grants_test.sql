-- The API roles have the access the migrations were written for, whatever defaults the project
-- was created with, and every narrowing the migrations made still holds.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(16);

select ok(has_table_privilege('authenticated', 'public.profiles', 'select'),
  'signed-in people can read profiles (RLS limits the rows)');
select ok(has_column_privilege('authenticated', 'public.profiles', 'first_name', 'insert'),
  'signed-in people can create their profile');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'verified', 'insert')
  and not has_column_privilege('authenticated', 'public.profiles', 'verified', 'update'),
  'verified stays server-only');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'status', 'insert')
  and not has_column_privilege('authenticated', 'public.profiles', 'status', 'update'),
  'status stays server-only');
select ok(has_table_privilege('authenticated', 'public.messages', 'select'),
  'signed-in people can read messages (RLS limits the rows)');
select ok(not has_table_privilege('authenticated', 'public.messages', 'insert'),
  'messages are written only through functions');
select ok(has_table_privilege('authenticated', 'public.blocks', 'delete'),
  'unblocking is a plain delete');
select ok(not has_table_privilege('anon', 'public.profiles', 'select'),
  'anon cannot read profiles');
select ok(has_table_privilege('service_role', 'public.profiles', 'select, insert, update, delete'),
  'the server keeps full table access');

select ok(has_function_privilege('authenticated', 'public.my_status()', 'execute'),
  'signed-in people can run my_status');
select ok(has_function_privilege('authenticated', 'public.go_offline()', 'execute'),
  'signed-in people can go offline');
select ok(not has_function_privilege('anon', 'public.my_status()', 'execute')
  and not has_function_privilege('anon', 'public.blocked_list()', 'execute'),
  'anon still cannot run my_status or blocked_list');
select ok(not has_function_privilege('authenticated', 'public.before_user_created(jsonb)', 'execute'),
  'the sign-up hook stays closed to signed-in people');
select ok(not has_function_privilege('authenticated', 'public.prepare_review_account(integer)', 'execute'),
  'review accounts stay server-only');
select ok(not has_function_privilege('authenticated', 'private.person_card(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.delete_user(uuid, boolean)', 'execute'),
  'private helpers stay closed');

select ok(exists (
  select 1 from pg_default_acl d
  where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace
    and d.defaclobjtype = 'f' and 'authenticated=X/postgres' = any (d.defaclacl::text[])
), 'new public functions start executable by signed-in people, as the migrations expect');

select * from finish();
rollback;
