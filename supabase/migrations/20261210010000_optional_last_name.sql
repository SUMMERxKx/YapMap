-- A last name may be omitted. Supplied names keep the existing length and text rules.
-- Existing non-empty values remain valid; no data rewrite is needed.
begin;

alter table public.profiles
  alter column last_name drop not null,
  drop constraint profiles_last_name_check,
  drop constraint profiles_last_name_text,
  add constraint profiles_last_name_check check (char_length(last_name) <= 30),
  add constraint profiles_last_name_text check (
    last_name is null or last_name = '' or
    (private.has_visible_text(last_name) and private.is_clean_text(last_name, false))
  );

-- Preserve all authorization, membership and rate-limit checks. Only sender labels change.
create or replace function public.send_chat_message(request_id uuid, body text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  req public.chat_requests;
  saved public.messages;
begin
  perform private.require_active(uid);
  if char_length(coalesce(body, '')) not between 1 and 1000 then
    raise exception 'invalid message';
  end if;
  select * into req
  from public.chat_requests
  where id = request_id and uid in (from_user, to_user) and status = 'accepted';
  if not found then raise exception 'no such chat'; end if;
  if private.blocked_between(req.from_user, req.to_user) then
    raise exception 'not available';
  end if;
  -- rate limit: at most 30 messages a minute per sender
  if (
    select count(*) from public.messages
    where sender = uid and created_at > now() - interval '1 minute'
  ) >= 30 then
    raise exception 'too many messages';
  end if;

  insert into public.messages (request_id, sender, sender_name, body)
  values (
    req.id,
    uid,
    (select p.first_name || case when coalesce(p.last_name, '') = '' then ''
      else ' ' || upper(left(p.last_name, 1)) || '.' end from public.profiles p where p.id = uid),
    body
  )
  returning * into saved;
  return to_jsonb(saved);
end;
$$;

-- As before (20261022024832_server_rules.sql), plus: the sender's account must be active.
create or replace function public.send_event_message(event_id uuid, body text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  saved public.messages;
begin
  perform private.require_active(uid);
  if char_length(coalesce(body, '')) not between 1 and 1000 then
    raise exception 'invalid message';
  end if;
  if not exists (
    select 1 from public.event_members m where m.event_id = send_event_message.event_id and m.user_id = uid
  ) then raise exception 'not a member'; end if;
  if (
    select count(*) from public.messages
    where sender = uid and created_at > now() - interval '1 minute'
  ) >= 30 then
    raise exception 'too many messages';
  end if;

  insert into public.messages (event_id, sender, sender_name, body)
  values (
    send_event_message.event_id,
    uid,
    (select p.first_name || case when coalesce(p.last_name, '') = '' then ''
      else ' ' || upper(left(p.last_name, 1)) || '.' end from public.profiles p where p.id = uid),
    body
  )
  returning * into saved;
  return to_jsonb(saved);
end;
$$;

commit;
