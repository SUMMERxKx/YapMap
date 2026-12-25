-- Profile prompts, and one ordered list of at most 6 photos with the main photo first.
--
-- Prompts: a profile holds 0 to 3 answers to prompts from a fixed list (PROMPTS in
-- src/data/constants.ts). They are profile text, so they pass the same clean text checks as the
-- intro, the blocked word filter, and the copy a report keeps. Other people see them on the
-- person card, under the same visibility rules as before.
--
-- Photos: `photo_paths` now holds every photo in display order, and its first entry is the main
-- photo. `photo_path` always equals that first entry, so avatars, event hosts and the storage
-- policy (can_see_photo) keep reading it as before. A trigger sets it from the list and refuses
-- any row with more than 6 photos.
--
-- The new check constraint is on a new column that starts empty on every row, so it can't fail
-- on the hosted data. Before pushing, this read-only query in the SQL editor lists the profiles
-- that will lose their last photo in "Profiles that already hold 7 photos" below, and the path of
-- the photo each one loses:
--
--   select id, (array_prepend(photo_path, photo_paths))[7] as photo_removed
--   from public.profiles
--   where photo_path is not null and not (photo_path = any (photo_paths))
--     and cardinality(photo_paths) = 6;
begin;

-- prompts ------------------------------------------------------------------------------

-- The prompt ids the app offers, as PROMPTS in src/data/constants.ts. A new prompt needs a new
-- migration that replaces this function, then an app release that shows it.
create function private.prompt_ids()
returns text[]
language sql immutable set search_path = ''
as $$
  select array[
    'ask-me-about', 'talk-for-hours', 'hot-take', 'teach-me', 'settle-debate',
    'working-on', 'learning-now', 'reading-watching', 'latest-obsession', 'best-of-week',
    'go-to-spot', 'best-coffee', 'hidden-gem', 'perfect-afternoon',
    'fun-fact', 'weirdly-good', 'small-joys', 'bucket-list', 'friends-say',
    'say-hi-if', 'easy-opener', 'never-tired'
  ];
$$;

-- True for a list of prompt answers a profile may hold: [{"prompt": "<id>", "answer": "<text>"}].
-- This is the one place the server sets how many a profile holds (0 to 3) and how long an
-- answer is (1 to 150 characters). The fewest is 0, because prompts are optional for every
-- account. The app recommends them at sign-up and never requires them (PROMPT_RANGE.min in
-- src/data/constants.ts is 0).
create function private.valid_prompts(prompts jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select case
    when prompts is null or jsonb_typeof(prompts) <> 'array' then false
    else
      jsonb_array_length(prompts) between 0 and 3
      and coalesce((
        select bool_and(
          case
            when jsonb_typeof(entry) <> 'object' then false
            else
              entry ?& array['prompt', 'answer']
              and entry - 'prompt' - 'answer' = '{}'::jsonb
              and jsonb_typeof(entry -> 'prompt') = 'string'
              and jsonb_typeof(entry -> 'answer') = 'string'
              and (entry ->> 'prompt') = any (private.prompt_ids())
              and char_length(entry ->> 'answer') between 1 and 150
              and private.has_visible_text(entry ->> 'answer')
              and private.is_clean_text(entry ->> 'answer', true)
          end
        )
        from jsonb_array_elements(prompts) as entry
      ), true)
      -- each prompt once per profile
      and (select count(distinct entry ->> 'prompt') = count(*) from jsonb_array_elements(prompts) as entry)
  end;
$$;

revoke execute on function private.prompt_ids (), private.valid_prompts (jsonb) from public, anon;
grant execute on function private.prompt_ids (), private.valid_prompts (jsonb) to authenticated, service_role;

-- Every existing row starts with no prompts, which the check accepts.
alter table public.profiles
  add column prompts jsonb not null default '[]'::jsonb
    constraint profiles_prompts_valid check (private.valid_prompts(prompts));

comment on column public.profiles.prompts is
  'Prompt answers in display order: [{"prompt": "<id from private.prompt_ids()>", "answer": "<text>"}].';

-- Clients may write prompts like the other profile text.
grant insert (prompts), update (prompts) on public.profiles to authenticated;

-- Prompt answers go through the blocked word filter like the intro and interests. Each answer
-- is checked as its own text, never as the JSON text of the list: JSON writes a line break as
-- the two characters \n, which would join onto the word after it and hide that word from the
-- filter. The prompt ids and the "prompt" and "answer" keys are not user text, so they stay out
-- of the check.
create function private.refuse_blocked_prompt_words()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Any other shape is left for the profiles_prompts_valid check to refuse.
  if jsonb_typeof(new.prompts) = 'array' then
    if exists (
      select 1 from jsonb_array_elements(new.prompts) as entry
      where private.has_blocked_word(entry ->> 'answer')
    ) then
      raise exception 'objectionable text';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function private.refuse_blocked_prompt_words () from public, anon, authenticated;

create trigger profiles_prompts_word_filter
  before insert or update of prompts on public.profiles
  for each row execute function private.refuse_blocked_prompt_words();

-- photos -------------------------------------------------------------------------------

-- The list is about to take in the main photo, so a profile that had a profile picture and 6
-- more photos holds 7 entries until it is trimmed below. The old limit would refuse that step,
-- so it goes here. The trigger at the end of this section sets the new limit of 6, main photo
-- included. It is created after both updates, once every row is within the limit, so it cannot
-- refuse them.
alter table public.profiles drop constraint profiles_photo_paths_max;

-- Every profile picture joins the front of its photo list. Nothing is removed.
update public.profiles
set photo_paths = array_prepend(photo_path, photo_paths)
where photo_path is not null and not (photo_path = any (photo_paths));

-- Profiles that already hold 7 photos ------------------------------------------------------
--
-- A profile that had a profile picture and 6 more photos now holds 7. It keeps its first 6 in
-- order, so its main photo stays the same and its last photo is taken off the profile. Only the
-- reference goes: the image file stays in the person's storage folder, where no one else can
-- load it any more (can_see_photo only signs photos on the profile). The app deletes it the next
-- time that person saves their profile, as it does with every file the profile no longer uses,
-- and deleting the account removes it too.
update public.profiles
set photo_paths = photo_paths[1:6]
where cardinality(photo_paths) > 6;

-- Sets `photo_path` to the first entry of `photo_paths`, and refuses any row with more than 6
-- photos. The list alone decides the main photo, so whatever a save writes to `photo_path` is
-- replaced, and a write that only changes `photo_paths` also changes the main photo.
create function private.keep_photo_list()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  max_photos constant integer := 6;  -- PHOTO_RANGE.max in src/data/constants.ts
begin
  if cardinality(new.photo_paths) > max_photos then
    raise exception 'too many photos';
  end if;
  new.photo_path := new.photo_paths[1];
  return new;
end;
$$;

revoke execute on function private.keep_photo_list () from public, anon, authenticated;

create trigger profiles_photo_list
  before insert or update of photo_path, photo_paths on public.profiles
  for each row execute function private.keep_photo_list();

-- cards and reports --------------------------------------------------------------------

-- As in 20261210051612_full_last_name.sql, plus `prompts`. `photoPaths` now starts with the
-- main photo, which is also `photoPath`.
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
    'prompts', p.prompts,
    'photoPath', p.photo_path,
    'photoPaths', to_jsonb(p.photo_paths),
    'note', coalesce(a.note, ''),
    'verified', p.verified
  )
  from public.profiles p
  left join public.availability a on a.user_id = p.id
  where p.id = target and p.status = 'active';
$$;

-- As in 20261119180607_report_context.sql, plus the person's prompt answers in the copy.
create or replace function public.report_user(
  target uuid,
  reason text,
  details text default '',
  request_id uuid default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  linked_request uuid;
  content jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;

  -- null unless the request is one between the two of you
  select r.id into linked_request
  from public.chat_requests r
  where r.id = report_user.request_id
    and ((r.from_user = uid and r.to_user = target) or (r.from_user = target and r.to_user = uid));

  select jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'intro', p.intro,
    'interests', to_jsonb(p.interests),
    'prompts', p.prompts,
    'note', a.note,
    'photo_path', p.photo_path,
    'photo_paths', to_jsonb(p.photo_paths)
  )
  into content
  from public.profiles p
  left join public.availability a on a.user_id = p.id
  where p.id = target and p.id <> uid;

  if linked_request is not null then
    content := content || jsonb_build_object('chat', (
      select coalesce(jsonb_agg(jsonb_build_object('sent_at', m.created_at, 'body', m.body)
                                order by m.created_at), '[]'::jsonb)
      from (
        select x.created_at, x.body from public.messages x
        where x.request_id = linked_request and x.sender = target
        order by x.created_at desc
        limit 20
      ) m
    ));
  end if;

  perform private.file_report(uid, target, reason, details, linked_request, 'person', null, null, content);
end;
$$;

commit;
