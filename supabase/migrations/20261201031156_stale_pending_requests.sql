-- As before (20261026180208_safety_fixes.sql), plus: a pending request to someone who is no
-- longer active (it raced report_user hiding them, so end_activity never cancelled it) is
-- cancelled before the one-request-waiting check, so it can't block saying hi to someone else.
create or replace function public.send_request(target uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  req public.chat_requests;
begin
  perform private.require_active(uid);
  if target = uid then raise exception 'cannot request yourself'; end if;
  if private.blocked_between(uid, target) then raise exception 'not available'; end if;
  if not exists (
    select 1 from public.profiles where id = target and status = 'active'
  ) then raise exception 'not available'; end if;

  -- already waiting on this person: the same request, not a second one
  select * into req
  from public.chat_requests
  where from_user = uid and to_user = target and status = 'pending' and expires_at > now();
  if found then
    return jsonb_build_object(
      'id', req.id,
      'expiresAt', (extract(epoch from req.expires_at) * 1000)::bigint
    );
  end if;

  -- one chat at a time: finish the one you're in before saying hi to someone else
  if exists (
    select 1 from public.chat_requests
    where status = 'accepted' and uid in (from_user, to_user)
  ) or exists (
    select 1 from public.availability where user_id = uid and state = 'chatting'
  ) then
    raise exception 'already chatting';
  end if;
  -- both must be live, open, and actually near each other
  if not exists (
    select 1 from public.availability where user_id = target and state = 'open' and expires_at > now()
  ) or not private.near_each_other(uid, target) then
    raise exception 'not nearby';
  end if;
  -- rate limit: at most 5 requests per 10 minutes
  if (
    select count(*) from public.chat_requests
    where from_user = uid and created_at > now() - interval '10 minutes'
  ) >= 5 then
    raise exception 'too many requests';
  end if;

  -- A request whose 5 minutes are up may not be marked expired yet (the cron job runs once a
  -- minute), so do that now: it shouldn't count as the one request you can have waiting.
  update public.chat_requests set status = 'expired'
  where from_user = uid and status = 'pending' and expires_at <= now();
  -- Nor should one to someone who is no longer active: they can't see or answer it, and the
  -- app no longer shows it to you, so you couldn't cancel it either.
  update public.chat_requests r set status = 'cancelled', ended_at = now()
  where r.from_user = uid and r.status = 'pending'
    and not exists (
      select 1 from public.profiles p where p.id = r.to_user and p.status = 'active'
    );
  if exists (
    select 1 from public.chat_requests where from_user = uid and status = 'pending'
  ) then
    raise exception 'already waiting';
  end if;

  -- the partial unique index also stops a second pending request at the database level
  insert into public.chat_requests (from_user, to_user)
  values (uid, target)
  returning * into req;

  return jsonb_build_object(
    'id', req.id,
    'expiresAt', (extract(epoch from req.expires_at) * 1000)::bigint
  );
end;
$$;
