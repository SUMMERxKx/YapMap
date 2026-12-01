-- Disclosed, isolated store-review space. Four reserved server-provisioned accounts, one pair
-- per store (pair 1: Apple, pair 2: Google), use its demonstration coordinates. Each pair is its
-- own space, so one store's reviewers never see or affect the other's. The production safety
-- checks below still run unchanged after resolving those coordinates: no distance, speed,
-- expiry, moderation or rate bypass.
-- No account is enrolled by this migration; the admin seed takes passwords at runtime.
create table private.review_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pair smallint not null,
  constraint reserved_review_ids check ((user_id, pair) in (
    ('f1000000-0000-4000-8000-000000000001'::uuid, 1),
    ('f1000000-0000-4000-8000-000000000002'::uuid, 1),
    ('f1000000-0000-4000-8000-000000000003'::uuid, 2),
    ('f1000000-0000-4000-8000-000000000004'::uuid, 2)
  ))
);
alter table private.review_accounts enable row level security;
revoke all on private.review_accounts from public, anon, authenticated, service_role;

create function private.same_review_space(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select pair from private.review_accounts where user_id = a)
    is not distinct from (select pair from private.review_accounts where user_id = b);
$$;
revoke execute on function private.same_review_space(uuid, uuid) from public, anon, authenticated;

-- The same boundary is used by nearby, requests, event discovery/joining, and photos.
create or replace function private.blocked_between(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not private.same_review_space(a, b) or exists (
    select 1 from public.blocks
    where (blocker = a and blocked = b) or (blocker = b and blocked = a)
  );
$$;

-- Returns a point only for the caller; clients cannot choose an id or enrol themselves.
create function public.review_location()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when exists (
    select 1 from private.review_accounts where user_id = (select auth.uid())
  ) then jsonb_build_object('latitude', 49.2827, 'longitude', -123.1207) end;
$$;
revoke execute on function public.review_location() from public, anon;
grant execute on function public.review_location() to authenticated;

-- Admin-only enrolment of reserved identities, never an existing ordinary profile. Re-running
-- the seed does not clear blocks/reports/limits, restore restricted accounts, or erase activity.
create function public.prepare_review_account(slot integer)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid;
begin
  if slot is null or slot not in (1, 2, 3, 4) then raise exception 'invalid review slot'; end if;
  uid := ('f1000000-0000-4000-8000-00000000000' || slot)::uuid;
  if exists (select 1 from public.profiles where id = uid)
    and not exists (select 1 from private.review_accounts where user_id = uid)
  then
    raise exception 'cannot enrol an existing profile';
  end if;
  insert into private.review_accounts(user_id, pair) values (uid, (slot + 1) / 2) on conflict do nothing;
  insert into public.profiles(id, first_name, last_name, gender, intro, interests, is_adult)
  values (uid, case slot when 1 then 'Review One' when 2 then 'Review Two' when 3 then 'Review Three'
    else 'Review Four' end, 'Demo', 'prefer-not',
    'Store review demonstration account. Isolated from real people.',
    array['Coffee', 'Books', 'Music'], true)
  on conflict do nothing;
  return uid;
end;
$$;
revoke execute on function public.prepare_review_account(integer) from public, anon, authenticated;
grant execute on function public.prepare_review_account(integer) to service_role;

-- Existing safety rules with only the review coordinate resolution added.
create or replace function public.set_map_position(lat double precision, lng double precision)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  review_point jsonb;
  here extensions.geography;
  previous private.last_positions;
  moved_m double precision;
begin
  perform private.require_active(uid);
  if lat is null or lng is null or abs(lat) > 90 or abs(lng) > 180 then
    raise exception 'invalid location';
  end if;
  -- Resolve the isolated demonstration position on the server, then apply normal checks.
  review_point := public.review_location();
  if review_point is not null then
    lat := (review_point ->> 'latitude')::double precision;
    lng := (review_point ->> 'longitude')::double precision;
  end if;

  here := extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;

  -- one call at a time per person, so parallel calls can't all pass the limit below
  perform pg_advisory_xact_lock(hashtextextended('yap:location:' || uid::text, 0));

  select * into previous from private.last_positions where user_id = uid;
  if found then
    moved_m := extensions.st_distance(previous.location, here);
    -- GPS wobble: stay where you were
    if moved_m <= 150 then
      update private.last_positions set set_at = now() where user_id = uid;
      return;
    end if;
    -- 1000 km/h is 1000000 m per 3600 s, counted from when the last position was set
    if moved_m > 5000 + 1000000.0 / 3600 * extract(epoch from now() - previous.set_at) then
      raise exception 'location jumped';
    end if;
  end if;

  if not exists (
    select 1 from public.availability a
    where a.user_id = uid and a.expires_at > now() and extensions.st_dwithin(a.location, here, 150)
  ) then
    if (
      select count(*) from private.location_changes
      where user_id = uid and changed_at > now() - interval '10 minutes'
    ) >= 3 then
      raise exception 'too many location changes';
    end if;
    insert into private.location_changes (user_id) values (uid);
  end if;

  insert into private.last_positions (user_id, location, set_at)
  values (uid, private.cell_center(lat, lng), now())
  on conflict (user_id) do update set
    location = excluded.location,
    set_at = excluded.set_at;
end;
$$;

-- Existing safety rules with only the review coordinate resolution added.
create or replace function public.go_green(
  lat double precision,
  lng double precision,
  accuracy double precision,
  minutes integer,
  note text default ''
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  review_point jsonb;
  here extensions.geography;
  live_at extensions.geography;  -- the position to store
  previous public.availability;
  last_known private.last_positions;
  moved_m double precision;  -- how far from your live position; null when you're not live
  allowed_m double precision;
  set_at timestamptz := now();  -- when the stored live position was set
  new_state text := 'open';
  saved public.availability;
begin
  perform private.require_active(uid);
  if minutes is null or minutes not in (30, 60, 120) then raise exception 'invalid duration'; end if;
  if char_length(coalesce(note, '')) > 60 then raise exception 'note too long'; end if;
  if lat is null or lng is null or abs(lat) > 90 or abs(lng) > 180 then
    raise exception 'invalid location';
  end if;

  -- Resolve the isolated demonstration position on the server, then apply normal checks.
  review_point := public.review_location();
  if review_point is not null then
    lat := (review_point ->> 'latitude')::double precision;
    lng := (review_point ->> 'longitude')::double precision;
  end if;

  here := extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
  live_at := private.cell_center(lat, lng);

  -- one call at a time per person, so parallel calls can't all pass the limit below
  perform pg_advisory_xact_lock(hashtextextended('yap:location:' || uid::text, 0));

  -- a session that has run out (the cron job just hasn't removed it yet) isn't a live position
  select * into previous from public.availability where user_id = uid;
  if found and previous.expires_at > now() then
    moved_m := extensions.st_distance(previous.location, here);
  end if;

  if moved_m is not null and moved_m <= 150 then
    -- GPS wobble: stay where you were
    live_at := previous.location;
    set_at := previous.started_at;
  else
    if moved_m is not null then
      -- 10 km/h is 10000 m per 3600 s, counted from when your live position was set
      allowed_m := 150 + 10000.0 / 3600 * extract(epoch from now() - previous.started_at);
      if moved_m > allowed_m then raise exception 'moving too fast'; end if;
    else
      -- not live: 5 km plus 1000 km/h from the last known position, as in set_map_position
      select * into last_known from private.last_positions where user_id = uid;
      if found and extensions.st_distance(last_known.location, here)
        > 5000 + 1000000.0 / 3600 * extract(epoch from now() - last_known.set_at)
      then
        raise exception 'location jumped';
      end if;
    end if;
    if not exists (
      select 1 from private.last_positions m
      where m.user_id = uid and m.set_at > now() - interval '2 hours'
        and extensions.st_dwithin(m.location, here, 150)
    ) then
      if (
        select count(*) from private.location_changes
        where user_id = uid and changed_at > now() - interval '10 minutes'
      ) >= 3 then
        raise exception 'too many location changes';
      end if;
      insert into private.location_changes (user_id) values (uid);
    end if;
  end if;

  -- Someone still in a chat stays off the nearby lists.
  if exists (
    select 1 from public.chat_requests
    where status = 'accepted' and uid in (from_user, to_user)
  ) then
    new_state := 'chatting';
  end if;

  insert into public.availability (user_id, location, accuracy_m, note, state, started_at, expires_at)
  values (
    uid,
    live_at,
    greatest(0, least(coalesce(accuracy, 0), 50)),
    coalesce(note, ''),
    new_state,
    set_at,
    now() + make_interval(mins => minutes)
  )
  on conflict (user_id) do update set
    location = excluded.location,
    accuracy_m = excluded.accuracy_m,
    note = excluded.note,
    state = excluded.state,
    started_at = excluded.started_at,
    expires_at = excluded.expires_at
  returning * into saved;

  insert into private.last_positions (user_id, location, set_at)
  values (uid, live_at, now())
  on conflict (user_id) do update set
    location = excluded.location,
    set_at = excluded.set_at;

  return jsonb_build_object(
    'startedAt', (extract(epoch from saved.started_at) * 1000)::bigint,
    'expiresAt', (extract(epoch from saved.expires_at) * 1000)::bigint
  );
end;
$$;

-- A review identity cannot file safety reports against ordinary people (or vice versa).
create or replace function private.file_report(
  uid uuid,
  target uuid,
  reason text,
  details text,
  request_id uuid,
  about text,
  message_id uuid,
  event_id uuid,
  content jsonb
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  counts boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not private.same_review_space(uid, target) then raise exception 'not available'; end if;
  if target = uid then raise exception 'cannot report yourself'; end if;
  if not exists (select 1 from public.profiles where id = target) then
    raise exception 'not available';
  end if;
  if reason is null or reason not in
    ('inappropriate-photo', 'harassment', 'unsafe', 'spam-or-fake', 'under-18', 'other')
  then
    raise exception 'invalid reason';
  end if;
  details := coalesce(details, '');
  if char_length(details) > 500 or not private.is_clean_text(details, true) then
    raise exception 'invalid details';
  end if;

  -- one call at a time per reporter, so parallel calls can't all pass the checks below
  perform pg_advisory_xact_lock(hashtextextended('yap:report_user:' || uid::text, 0));
  -- already reported the same thing today: that report stands
  if exists (
    select 1 from public.reports r
    where r.reporter = uid and r.reported = target and r.created_at > now() - interval '24 hours'
      and r.about = file_report.about
      and r.message_id is not distinct from file_report.message_id
      and r.event_id is not distinct from file_report.event_id
  ) then
    return;
  end if;
  -- rate limit: at most 10 reports a day
  if (
    select count(*) from public.reports r
    where r.reporter = uid and r.created_at > now() - interval '24 hours'
  ) >= 10 then
    raise exception 'too many reports';
  end if;

  counts := exists (
    select 1 from public.profiles p where p.id = uid and p.status = 'active'
  ) and (
    exists (
      select 1 from public.chat_requests r
      where (r.from_user = target and r.to_user = uid)
        or (
          r.from_user = uid and r.to_user = target
          and (r.status in ('accepted', 'met') or (r.status = 'cancelled' and r.responded_at is not null))
        )
    )
    or exists (
      select 1
      from public.messages m
      join public.event_members mine on mine.event_id = m.event_id and mine.user_id = uid
      join public.event_members theirs on theirs.event_id = m.event_id and theirs.user_id = target
      where m.sender = target
    )
    or (
      exists (
        select 1 from public.profiles p
        where p.id = uid and p.created_at <= now() - interval '3 days'
      )
      and not exists (
        select 1 from public.reports r where r.reported = uid and r.reviewed_at is null
      )
    )
  );

  insert into public.reports
    (reporter, reported, request_id, reason, details, counts_toward_hide, about, message_id, event_id, content)
  values
    (uid, target, file_report.request_id, reason, details, counts, file_report.about,
     file_report.message_id, file_report.event_id, file_report.content);

  -- one hide check at a time per reported person, so three reports at once still hide them
  perform pg_advisory_xact_lock(hashtextextended('yap:reported:' || target::text, 0));
  -- three different reporters whose reports count, and aren't reviewed yet, hide the profile
  -- until a human reviews it
  update public.profiles
  set status = 'hidden'
  where id = target
    and status = 'active'
    and (
      select count(distinct r.reporter) from public.reports r
      where r.reported = target and r.counts_toward_hide and r.reviewed_at is null
    ) >= 3;
  if found then
    perform private.end_activity(target);
  end if;
end;
$$;
