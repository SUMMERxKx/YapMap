-- A request inserted while report_user hides its recipient can outlive end_activity.
-- As before (20261022103744_break_it_hardening.sql), but omit outgoing when that
-- recipient no longer has a visible card, without waiting for the request to expire.
create or replace function public.my_status()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'now', (extract(epoch from now()) * 1000)::bigint,
    'live', (
      select jsonb_build_object(
        'note', a.note,
        'startedAt', (extract(epoch from a.started_at) * 1000)::bigint,
        'expiresAt', (extract(epoch from a.expires_at) * 1000)::bigint
      )
      from public.availability a
      where a.user_id = (select auth.uid()) and a.expires_at > now()
    ),
    'chatId', (
      select r.id from public.chat_requests r
      where r.status = 'accepted' and (select auth.uid()) in (r.from_user, r.to_user)
        and exists (
          select 1 from public.availability a
          where a.user_id in (r.from_user, r.to_user) and a.expires_at > now()
        )
      order by r.responded_at desc nulls last
      limit 1
    ),
    'outgoing', (
      select jsonb_build_object(
        'id', r.id,
        'expiresAt', (extract(epoch from r.expires_at) * 1000)::bigint,
        'to', recipient.card
      )
      from public.chat_requests r
      cross join lateral (select private.person_card(r.to_user) as card) recipient
      where r.from_user = (select auth.uid()) and r.status = 'pending' and r.expires_at > now()
        and recipient.card is not null
      limit 1
    )
  );
$$;
