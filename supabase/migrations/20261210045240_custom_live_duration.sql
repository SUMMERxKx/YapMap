-- Live sessions can last any whole number of minutes from 5 to 60, chosen in the app with a
-- minutes picker, instead of only 30, 60 or 120.
--
-- go_green is the definition from 20261202000000_review_access.sql with only the duration
-- check changed; every other check is the same. `create or replace` keeps the function's
-- existing grants. Saved preferences of 30 and 60 minutes are inside the new range; the app turns a
-- saved 120 into 60.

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
