-- Give the API roles back exactly the access every earlier migration assumed.
--
-- The earlier migrations were written against Supabase's classic defaults: anything `postgres`
-- creates in `public` starts with all privileges for anon, authenticated and service_role, and
-- the migrations then revoke what a role must not have. Projects created with newer defaults
-- give those roles only truncate/references/trigger/maintain on new tables and nothing on new
-- functions, so the revokes leave nothing behind: a signed-in person could not even read their
-- own profile, and functions such as my_status() were not executable at all.
--
-- The grants below are what replaying the classic defaults and then every migration produces,
-- minus what this project already has. On a project that has the classic defaults they change
-- nothing. Every narrowing the earlier migrations made still holds: anon keeps no table access
-- and no function in this list, `profiles` keeps its column grants (so `verified` and `status`
-- stay server-only for clients), the write revokes on the other tables stay, and nothing in
-- `private` changes.
begin;

-- Later migrations get the same starting point they were written for.
alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on functions to anon, authenticated, service_role;

-- tables -------------------------------------------------------------------------------------

-- RLS decides which rows a signed-in person sees; these tables were readable before RLS.
grant select on
  public.availability, public.blocks, public.chat_requests, public.event_members,
  public.events, public.messages, public.profiles, public.reports
to authenticated;
-- The schema migration never revoked delete on profiles; there is no delete policy, so RLS
-- still refuses every row.
grant delete on public.profiles to authenticated;

grant select, insert, update, delete on
  public.availability, public.blocks, public.chat_requests, public.event_members,
  public.events, public.messages, public.profiles, public.reports
to service_role;

-- functions ----------------------------------------------------------------------------------

-- Revoked from public and anon only, so signed-in callers and the server kept them.
grant execute on function
  public.go_offline (),
  public.update_note (text),
  public.nearby (),
  public.send_request (uuid),
  public.respond (uuid, boolean),
  public.request_person (uuid),
  public.end_chat (uuid, text),
  public.block_user (uuid),
  public.report_user (uuid, text, text, uuid),
  public.delete_account (),
  public.create_event (text, text, text, double precision, double precision, bigint),
  public.leave_event (uuid),
  public.my_status (),
  public.blocked_list ()
to authenticated, service_role;

-- Already granted to authenticated by their migration; the server kept them too.
grant execute on function
  public.go_green (double precision, double precision, double precision, integer, text),
  public.cancel_request (uuid),
  public.delete_event (uuid),
  public.events_near (double precision),
  public.join_event (uuid),
  public.report_event (uuid, text, text),
  public.report_message (uuid, text, text),
  public.review_location (),
  public.send_chat_message (uuid, text),
  public.send_event_message (uuid, text),
  public.set_map_position (double precision, double precision),
  public.before_user_created (jsonb)
to service_role;

commit;
