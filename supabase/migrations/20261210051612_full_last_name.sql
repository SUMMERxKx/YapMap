-- People see each other's full name ("Sam Khanna") instead of a first name and last initial
-- ("Sam K."); someone without a last name still shows as just their first name.
--
-- Each function below is its latest definition with only the name parts changed; every
-- visibility, block, membership, active-account and rate-limit rule is the same. Cards keep
-- `lastInitial` beside the new `lastName` so app builds from before this change keep working.
-- `create or replace` keeps each function's existing grants.
begin;

-- As in 20261119120000_restricted_visibility.sql, plus `lastName`.
create or replace function private.person_card(target uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'firstName', p.first_name,
    'lastName', p.last_name,
    'lastInitial', upper(left(p.last_name, 1)),
    'gender', case when p.show_gender and p.gender <> 'prefer-not' then p.gender end,
    'intro', p.intro,
    'interests', to_jsonb(p.interests),
    'photoPath', p.photo_path,
    'photoPaths', to_jsonb(p.photo_paths),
    'note', coalesce(a.note, ''),
    'verified', p.verified
  )
  from public.profiles p
  left join public.availability a on a.user_id = p.id
  where p.id = target and p.status = 'active';
$$;

-- As in 20261026180208_safety_fixes.sql, plus the host's `lastName`.
create or replace function private.event_card(ev uuid, viewer uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'emoji', e.emoji,
    'title', e.title,
    'description', e.description,
    'latitude', extensions.st_y(e.location::extensions.geometry),
    'longitude', extensions.st_x(e.location::extensions.geometry),
    'startsAt', (extract(epoch from e.starts_at) * 1000)::bigint,
    'host', jsonb_build_object(
      'id', h.id,
      'firstName', h.first_name,
      'lastName', h.last_name,
      'lastInitial', upper(left(h.last_name, 1)),
      'photoPath', case when joined.yes then h.photo_path end
    ),
    'memberCount', (select count(*) from public.event_members m where m.event_id = e.id),
    'joined', joined.yes
  )
  from public.events e
  join public.profiles h on h.id = e.host
  cross join lateral (
    select exists (
      select 1 from public.event_members m where m.event_id = e.id and m.user_id = viewer
    ) as yes
  ) as joined
  where e.id = ev;
$$;

-- As in 20261005070830_status_and_names.sql, plus `lastName`.
create or replace function public.blocked_list()
returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'firstName', p.first_name,
    'lastName', p.last_name,
    'lastInitial', upper(left(p.last_name, 1))
  )
  from public.blocks b
  join public.profiles p on p.id = b.blocked
  where b.blocker = (select auth.uid())
  order by b.created_at desc;
$$;

-- As in 20261210010000_optional_last_name.sql; the sender label is the full name.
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
      else ' ' || p.last_name end from public.profiles p where p.id = uid),
    body
  )
  returning * into saved;
  return to_jsonb(saved);
end;
$$;

-- As in 20261210010000_optional_last_name.sql; the sender label is the full name.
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
      else ' ' || p.last_name end from public.profiles p where p.id = uid),
    body
  )
  returning * into saved;
  return to_jsonb(saved);
end;
$$;

-- Messages already sent carry the old "First L." label; give them the sender's full name too.
-- The moderation trigger only fires on changes to `body`, so this leaves it alone.
update public.messages m
set sender_name = p.first_name || case when coalesce(p.last_name, '') = '' then ''
  else ' ' || p.last_name end
from public.profiles p
where p.id = m.sender
  and m.sender_name is distinct from p.first_name || case when coalesce(p.last_name, '') = '' then ''
    else ' ' || p.last_name end;

commit;
