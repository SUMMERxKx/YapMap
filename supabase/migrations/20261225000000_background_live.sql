-- Staying live with Yap in the background.
--
-- While someone is live, the app now checks in about once a minute, from the foreground or the
-- background, with the phone's position. live_ping records the check-in and moves the live square
-- when the person has walked somewhere new. It never touches the end time, the note or the state,
-- so the timer the person chose keeps running exactly as before. Calling go_green again would
-- restart the timer, which is why moving needs its own function.
--
-- The "still here" rule: a session that has checked in at least once and then goes 5 minutes
-- without a check-in ends at the next cron run, like a session whose time ran out. A phone that
-- died, lost the app or stopped running it no longer leaves someone listed until their timer ends.
-- Sessions from app builds that never check in keep last_seen_at null and are left alone.
--
-- The speed rule: a live square moves at 10 km/h at most, whichever function moves it. Going live
-- gives one allowance of 150 m for GPS error. After that every move, by live_ping or by go_green,
-- is measured from the last move: 10 km/h for the time since then, with no new allowance. So a
-- run of moves, however they are spaced and mixed, never adds up to more than 150 m plus 10 km/h
-- for the time since going live (private.live_move_allowance). Moves by live_ping are not counted
-- against go_green's limit of 3 location changes in 10 minutes: walking while live is what this
-- is for.
--
-- go_green is the definition from 20261210045240_custom_live_duration.sql with the speed rule
-- above and the two new columns set. expire_stale is the definition from
-- 20261026180208_safety_fixes.sql with only the check-in rule added to its first statement.
-- `create or replace` keeps both functions' existing grants.

alter table public.availability
  add column last_seen_at timestamptz,  -- the last check-in; null until the app checks in
  add column moved_at timestamptz;      -- when the square last moved while live; null until then

-- Finds sessions that stopped checking in, for the cron job.
create index availability_last_seen_idx on public.availability (last_seen_at)
  where last_seen_at is not null;

-- the speed rule -----------------------------------------------------------------------------

-- How far a live square may move now, in metres: 10 km/h (10000 m per 3600 s) for the time since
-- it last moved. A square that hasn't moved since going live also has 150 m for GPS error, once.
create function private.live_move_allowance(live public.availability)
returns double precision
language sql stable set search_path = ''
as $$
  select (
    case when live.moved_at is null then 150 else 0 end
    + 10000.0 / 3600 * extract(epoch from now() - coalesce(live.moved_at, live.started_at))
  )::double precision;
$$;

revoke execute on function private.live_move_allowance (public.availability) from public, anon, authenticated;

-- going live ----------------------------------------------------------------------------------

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
  set_at timestamptz := now();  -- when the stored live position was set
  moved_time timestamptz;  -- when the square last moved while live; null for a fresh session
  new_state text := 'open';
  saved public.availability;
begin
  perform private.require_active(uid);
  if minutes is null or minutes < 5 or minutes > 60 then raise exception 'invalid duration'; end if;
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
    moved_time := previous.moved_at;
  else
    if moved_m is not null then
      -- the speed rule, measured between the stored square and the new one
      if extensions.st_distance(previous.location, live_at) > private.live_move_allowance(previous) then
        raise exception 'moving too fast';
      end if;
      moved_time := now();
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

  insert into public.availability (user_id, location, accuracy_m, note, state, started_at, expires_at, moved_at)
  values (
    uid,
    live_at,
    greatest(0, least(coalesce(accuracy, 0), 50)),
    coalesce(note, ''),
    new_state,
    set_at,
    now() + make_interval(mins => minutes),
    moved_time
  )
  on conflict (user_id) do update set
    location = excluded.location,
    accuracy_m = excluded.accuracy_m,
    note = excluded.note,
    state = excluded.state,
    started_at = excluded.started_at,
    expires_at = excluded.expires_at,
    moved_at = excluded.moved_at,
    -- the timer starts again, and so do the check-ins
    last_seen_at = null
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

-- checking in while live ----------------------------------------------------------------------

-- The app's check-in while live. lat and lng may both be null when the phone has no position
-- (location turned off mid-session): the check-in still counts and the square stays put.
--
-- Returns { live: false } once the session is gone, so a phone still running stops itself.
-- Otherwise { live: true, expiresAt, moved, tooFast }:
--   moved    the square moved to where the phone is now
--   tooFast  the phone is further away than the speed rule allows, so the square stays where it
--            was and a later check-in tries again (the allowance grows with time)
-- A check-in within 20 seconds of the last one is counted as a check-in but doesn't move anything.
create function public.live_ping(
  lat double precision default null,
  lng double precision default null,
  accuracy double precision default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  review_point jsonb;
  here extensions.geography;
  ongoing public.availability;  -- the live session
  moved boolean := false;
  too_fast boolean := false;
begin
  perform private.require_active(uid);
  if (lat is null) <> (lng is null) or abs(lat) > 90 or abs(lng) > 180 then
    raise exception 'invalid location';
  end if;

  -- The isolated demonstration position, exactly as in go_green.
  review_point := public.review_location();
  if review_point is not null and lat is not null then
    lat := (review_point ->> 'latitude')::double precision;
    lng := (review_point ->> 'longitude')::double precision;
  end if;

  -- the same lock as go_green, so a check-in can't interleave with going live again
  perform pg_advisory_xact_lock(hashtextextended('yap:location:' || uid::text, 0));

  select * into ongoing from public.availability where user_id = uid;
  if not found or ongoing.expires_at <= now() then
    return jsonb_build_object('live', false);
  end if;

  if lat is not null
    and (ongoing.last_seen_at is null or ongoing.last_seen_at <= now() - interval '20 seconds')
  then
    here := extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
    -- 150 m or less is GPS wobble, as in go_green
    if extensions.st_distance(ongoing.location, here) > 150 then
      -- the speed rule, measured between the stored square and the new one
      if extensions.st_distance(ongoing.location, private.cell_center(lat, lng))
        <= private.live_move_allowance(ongoing)
      then
        moved := true;
      else
        too_fast := true;
      end if;
    end if;
  end if;

  update public.availability set
    last_seen_at = now(),
    location = case when moved then private.cell_center(lat, lng) else location end,
    accuracy_m = case when moved then greatest(0, least(coalesce(accuracy, 0), 50)) else accuracy_m end,
    moved_at = case when moved then now() else moved_at end
  where user_id = uid
  returning * into ongoing;

  if moved then
    insert into private.last_positions (user_id, location, set_at)
    values (uid, ongoing.location, now())
    on conflict (user_id) do update set
      location = excluded.location,
      set_at = excluded.set_at;
  end if;

  return jsonb_build_object(
    'live', true,
    'expiresAt', (extract(epoch from ongoing.expires_at) * 1000)::bigint,
    'moved', moved,
    'tooFast', too_fast
  );
end;
$$;

revoke execute on function public.live_ping(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_ping(double precision, double precision, double precision)
  to authenticated, service_role;

-- ending sessions -----------------------------------------------------------------------------

-- Runs every minute via pg_cron (scheduled in 20261005065920_functions.sql).
create or replace function private.expire_stale()
returns void
language sql security definer set search_path = ''
as $$
  -- time ran out, or a session that checks in stopped checking in 5 minutes ago
  delete from public.availability
  where expires_at <= now()
    or last_seen_at <= now() - interval '5 minutes';
  update public.chat_requests r set status = 'expired'
  where r.status = 'pending'
    and (
      r.expires_at <= now()
      or not exists (
        select 1 from public.availability a
        where a.user_id = r.from_user and a.expires_at > now()
      )
    );
  update public.chat_requests r set status = 'cancelled', ended_at = now()
  where r.status = 'accepted'
    and not exists (
      select 1 from public.availability a
      where a.user_id in (r.from_user, r.to_user) and a.expires_at > now()
    );
  delete from private.location_changes where changed_at <= now() - interval '10 minutes';
  delete from private.event_posts where posted_at <= now() - interval '24 hours';
  delete from private.call_counts where window_start <= now() - interval '1 hour';
  delete from private.signup_ips where created_at <= now() - interval '24 hours';
  delete from private.photo_uploads where uploaded_at <= now() - interval '24 hours';
$$;
