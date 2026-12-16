-- Creator accounts, step 1: the database part of docs/CREATOR_ACCOUNTS_PRD.md.
-- Run once in the SQL Editor, after 20261218000000_adults_only.sql. Safe to run again.
-- Nothing changes for creators until the flag "accounts_open" is turned on (it starts off).
--
-- What it adds
--   creators: user_id (who manages it), hidden_by_creator, ig_verified_at, needs_recheck,
--             note_for_creator, deletion_requested_at, linked_at, last_seen_at
--   profile_edits         changes waiting for review (one per section)
--   ig_ownership_checks   bio codes that prove someone owns the Instagram account
--   account_events        claims, edits, disputes, deletions (ids only, no personal data)
--   notifications_outbox  messages to send later (step 5 sends them)
--
-- Creator functions (signed in; reviewers never get rights from these):
--   claim_my_profile, my_profile, update_my_profile, cancel_my_edit, set_my_listing_hidden,
--   sync_my_contact, start_ig_check, ig_check_pending, request_profile_deletion, cancel_profile_deletion
-- Server only (Edge Functions, service role): ig_check_finish, profiles_due_for_deletion, finish_profile_deletion
-- Reviewers (aal2): admin_pending_edits, admin_review_edit, admin_disputes, admin_note_for_creator, admin_orphan_photos
--
-- Also: the public list hides creators who hid themselves or asked to be deleted; the 18+ rule now also
-- checks edits to date of birth; the daily clean-up keeps photos that are waiting for review.

do $$ begin
  if to_regprocedure('public._check_join_input(jsonb)') is null or to_regprocedure('public._require_adult()') is null
     or to_regprocedure('public._require_admin()') is null or to_regclass('public.feature_flags') is null then
    raise exception 'Run the earlier migrations first (up to 20261218000000_adults_only.sql). Nothing was changed.';
  end if;
end $$;

-- ---------------------------------------------------------------- columns and tables
alter table public.creators add column if not exists user_id uuid unique references auth.users (id) on delete set null;
alter table public.creators add column if not exists linked_at timestamptz;
alter table public.creators add column if not exists last_seen_at timestamptz;
alter table public.creators add column if not exists needs_recheck boolean not null default false;
alter table public.creators add column if not exists hidden_by_creator boolean not null default false;
alter table public.creators add column if not exists ig_verified_at timestamptz;
alter table public.creators add column if not exists note_for_creator text check (char_length(note_for_creator) <= 500);
alter table public.creators add column if not exists deletion_requested_at timestamptz;

create table if not exists public.profile_edits (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.creators (id) on delete cascade,
  section     text not null check (section in ('about', 'links', 'photo', 'birthday')),
  old         jsonb not null default '{}'::jsonb,
  new         jsonb not null,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'sent_back', 'cancelled')),
  note        text check (char_length(note) <= 500),
  reviewer    uuid,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create unique index if not exists profile_edits_one_pending on public.profile_edits (creator_id, section) where status = 'pending';
create index if not exists profile_edits_status_idx on public.profile_edits (status, created_at);

create table if not exists public.ig_ownership_checks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  handle      text not null check (handle ~ '^[a-z0-9._]{1,30}$'),
  code        text not null check (code ~ '^RT-[0-9]{4}$'),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '30 minutes',
  result      text check (result in ('passed', 'expired', 'one_profile')),
  finished_at timestamptz
);
create index if not exists ig_ownership_checks_user_idx on public.ig_ownership_checks (user_id, created_at);

create table if not exists public.account_events (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  user_id     uuid,
  creator_id  uuid,
  kind        text not null check (kind ~ '^[a-z][a-z_]{2,40}$'),
  props       jsonb not null default '{}'::jsonb   -- section names, counts, results; never contact details
);
create index if not exists account_events_creator_idx on public.account_events (creator_id, at);
create index if not exists account_events_kind_idx on public.account_events (kind, at);

create table if not exists public.notifications_outbox (
  id          bigint generated always as identity primary key,
  creator_id  uuid references public.creators (id) on delete cascade,
  kind        text not null check (kind in ('profile_live', 'edit_approved', 'edit_sent_back', 'team_question',
                                            'contact_changed', 'deletion_requested', 'profile_moved')),
  payload     jsonb not null default '{}'::jsonb,   -- may hold the OLD contact for contact_changed; cleared once sent
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index if not exists notifications_outbox_due_idx on public.notifications_outbox (created_at) where sent_at is null;

alter table public.profile_edits enable row level security;
alter table public.ig_ownership_checks enable row level security;
alter table public.account_events enable row level security;
alter table public.notifications_outbox enable row level security;
-- no policies on purpose: only the functions below read or write these tables
revoke all on public.profile_edits, public.ig_ownership_checks, public.account_events, public.notifications_outbox
  from anon, authenticated;

-- kill switches; accounts start closed. While closed, user ids listed in payload.testers can still use them.
insert into public.feature_flags (key, enabled, note, payload) values
  ('accounts_open', false, 'Creators can sign in and manage their profile', '{"testers": []}'::jsonb),
  ('profile_edits', true, 'Signed-in creators can save changes', '{}'::jsonb),
  ('ig_ownership_check', true, 'Instagram bio-code check', '{}'::jsonb),
  ('accounts_signin_phone', false, 'WhatsApp/SMS codes (provider must be set up first)', '{}'::jsonb),
  ('accounts_signin_email', true, 'Email codes', '{}'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- helpers
create or replace function public._flag_on(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select f.enabled
                      or (auth.uid() is not null and coalesce(f.payload->'testers', '[]'::jsonb) ? auth.uid()::text)
                   from public.feature_flags f where f.key = p_key), false)
$$;

-- the signed-in creator; refuses when accounts are closed
create or replace function public._me()
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in again.' using errcode = '42501', hint = 'signin';
  end if;
  if not public._flag_on('accounts_open') then
    raise exception 'Profile management isn''t open yet.' using errcode = '42501', hint = 'closed';
  end if;
  return auth.uid();
end $$;

create or replace function public._acct_log(p_kind text, p_creator uuid, p_props jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.account_events (user_id, creator_id, kind, props) values (auth.uid(), p_creator, p_kind, coalesce(p_props, '{}'::jsonb))
$$;

create or replace function public._notify(p_creator uuid, p_kind text, p_payload jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications_outbox (creator_id, kind, payload) values (p_creator, p_kind, coalesce(p_payload, '{}'::jsonb))
$$;

-- which sections exist, which are public, and which wait for review once the profile has been published
create or replace function public._section_kind(p_section text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_section in ('about', 'links', 'photo') then 'review'          -- public, waits for review
    when p_section in ('niches', 'location', 'availability') then 'public' -- public, live instantly
    when p_section = 'birthday' then 'birthday'                          -- private, review after publishing
    when p_section in ('rates', 'personal') then 'private'               -- private, live instantly
  end
$$;

-- current values of one section, with the same keys update_my_profile accepts
create or replace function public._section_values(p_id uuid, p_section text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case p_section
    when 'about'        then jsonb_build_object('name', c.name, 'bio', c.bio)
    when 'links'        then jsonb_build_object('yt_link', c.yt_link, 'portfolio_link', c.portfolio_link,
                                                'other_link', c.other_link, 'best_posts', to_jsonb(c.best_posts))
    when 'photo'        then jsonb_build_object('photo_path', c.photo_path)
    when 'niches'       then jsonb_build_object('niches', to_jsonb(c.niches), 'langs', to_jsonb(c.langs))
    when 'location'     then jsonb_build_object('country', c.country, 'state', c.state, 'city', c.city,
                                                'open_to_travel', c.open_to_travel)
    when 'availability' then jsonb_build_object('collabs', to_jsonb(c.collabs), 'roles', to_jsonb(c.roles),
                                                'platforms', to_jsonb(c.platforms))
    when 'rates'        then jsonb_build_object('rate_band', p.rate_band)
    when 'personal'     then jsonb_build_object('gender', p.gender)
    when 'birthday'     then jsonb_build_object('date_of_birth', p.date_of_birth)
  end
  from public.creators c left join public.creator_private p on p.creator_id = c.id
  where c.id = p_id
$$;

-- validate one section; returns the cleaned values or raises with the join form's hint codes
create or replace function public._section_input(p_section text, p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  l jsonb := public._join_lists();
  v text; v_list jsonb; v_country text; v_state text; v_dob date; k text;
  letters constant text := '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ .''-]+$';
  link constant text := '^https://[A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$';
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'Nothing to save' using errcode = '22023', hint = 'input';
  end if;
  case p_section
  when 'about' then
    v := public._clean_text(p->>'name', 80);
    if v is null or char_length(v) < 2 or v !~ letters then
      raise exception 'Use only letters in your name' using errcode = '22023', hint = 'name';
    end if;
    return jsonb_build_object('name', v, 'bio', public._clean_text(p->>'bio', 600));
  when 'links' then
    foreach k in array array['yt_link', 'portfolio_link', 'other_link'] loop
      v := nullif(btrim(coalesce(p->>k, '')), '');
      if v is not null and (v !~* link or char_length(v) > 300) then
        raise exception 'Paste the full link, starting with https://' using errcode = '22023', hint = k;
      end if;
    end loop;
    v_list := case when jsonb_typeof(p->'best_posts') = 'array' then p->'best_posts' else '[]'::jsonb end;
    if jsonb_array_length(v_list) > 3 or exists (
         select 1 from jsonb_array_elements(v_list) x
         where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~* '^https://(www\.)?instagram\.com/(p|reel|reels)/[A-Za-z0-9_-]+/?(\?[A-Za-z0-9=&_.-]*)?$') then
      raise exception 'Add up to 3 Instagram post or reel links' using errcode = '22023', hint = 'best_posts';
    end if;
    return jsonb_build_object('yt_link', nullif(btrim(coalesce(p->>'yt_link', '')), ''),
                              'portfolio_link', nullif(btrim(coalesce(p->>'portfolio_link', '')), ''),
                              'other_link', nullif(btrim(coalesce(p->>'other_link', '')), ''),
                              'best_posts', v_list);
  when 'photo' then
    v := p->>'photo_path';
    if v is null or not public._upload_ok(v) then
      raise exception 'The photo didn''t upload. Please choose it again.' using errcode = '22023', hint = 'photo';
    end if;
    return jsonb_build_object('photo_path', v);
  when 'niches' then
    v_list := case when jsonb_typeof(p->'niches') = 'array' then p->'niches' else '[]'::jsonb end;
    if jsonb_array_length(v_list) = 0 or jsonb_array_length(v_list) > 5 or not public._all_in(v_list, l->'niches') then
      raise exception 'Pick 1 to 5 niches from the list' using errcode = '22023', hint = 'niches';
    end if;
    if jsonb_typeof(coalesce(p->'langs', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p->'langs', '[]'::jsonb)) > 10
       or exists (select 1 from jsonb_array_elements(coalesce(p->'langs', '[]'::jsonb)) x
                  where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ letters or char_length(x #>> '{}') > 40) then
      raise exception 'Use only letters for languages' using errcode = '22023', hint = 'langs';
    end if;
    return jsonb_build_object('niches', v_list, 'langs', coalesce(p->'langs', '[]'::jsonb));
  when 'location' then
    v_country := coalesce(p->>'country', 'India');
    if not (l->'countries' ? v_country) then
      raise exception 'Choose your country' using errcode = '22023', hint = 'country';
    end if;
    v_state := public._clean_text(p->>'state', 60);
    if v_country = 'India' and not (coalesce(v_state, '') = any (public._indian_states())) then
      raise exception 'Choose your state' using errcode = '22023', hint = 'state';
    end if;
    if v_state is not null and v_state !~ letters then
      raise exception 'Use only letters in your state or region' using errcode = '22023', hint = 'region';
    end if;
    v := public._clean_text(p->>'city', 60);
    if v is null or char_length(v) < 2 or v !~ letters then
      raise exception 'Enter your city or town' using errcode = '22023', hint = 'city';
    end if;
    if p ? 'open_to_travel' and jsonb_typeof(p->'open_to_travel') not in ('boolean', 'null') then
      raise exception 'Choose yes or no' using errcode = '22023', hint = 'open_to_travel';
    end if;
    return jsonb_build_object('country', v_country, 'state', v_state, 'city', v,
                              'open_to_travel', case when jsonb_typeof(p->'open_to_travel') = 'boolean' then p->'open_to_travel' else 'null'::jsonb end);
  when 'availability' then
    if not public._all_in(coalesce(p->'collabs', '[]'::jsonb), l->'collabs')
       or not public._all_in(coalesce(p->'roles', '[]'::jsonb), l->'roles')
       or not public._all_in(coalesce(p->'platforms', '[]'::jsonb), l->'platforms') then
      raise exception 'Pick from the lists shown' using errcode = '22023', hint = 'availability';
    end if;
    return jsonb_build_object('collabs', coalesce(p->'collabs', '[]'::jsonb), 'roles', coalesce(p->'roles', '[]'::jsonb),
                              'platforms', coalesce(p->'platforms', '[]'::jsonb));
  when 'rates' then
    v := p->>'rate_band';
    if v is null or v not in ('not_yet', 'under_2k', '2k_5k', '5k_10k', '10k_25k', '25k_50k', '50k_plus') then
      raise exception 'Choose your usual rate' using errcode = '22023', hint = 'rates';
    end if;
    return jsonb_build_object('rate_band', v);
  when 'personal' then
    v := nullif(p->>'gender', '');
    if v is not null and not (l->'genders' ? v) then
      raise exception 'Choose from the list' using errcode = '22023', hint = 'gender';
    end if;
    return jsonb_build_object('gender', v);
  when 'birthday' then
    begin
      if coalesce(p->>'date_of_birth', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad'; end if;
      v_dob := (p->>'date_of_birth')::date;
    exception when others then
      raise exception 'Enter your date of birth' using errcode = '22023', hint = 'date_of_birth';
    end;
    if v_dob < date '1920-01-01' or v_dob > ((now() at time zone 'Asia/Kolkata')::date - interval '18 years')::date then
      raise exception 'You need to be 18 or older.' using errcode = '22023', hint = 'date_of_birth';
    end if;
    return jsonb_build_object('date_of_birth', v_dob);
  else
    raise exception 'Unknown section' using errcode = '22023', hint = 'section';
  end case;
end $$;

-- write one validated section
create or replace function public._apply_section(p_id uuid, p_section text, v jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  case p_section
  when 'about' then
    update public.creators set name = v->>'name', bio = v->>'bio' where id = p_id;
  when 'links' then
    update public.creators set yt_link = v->>'yt_link', portfolio_link = v->>'portfolio_link', other_link = v->>'other_link',
      best_posts = array(select jsonb_array_elements_text(v->'best_posts')) where id = p_id;
  when 'photo' then
    update public.creators set photo_path = v->>'photo_path' where id = p_id;
  when 'niches' then
    update public.creators set niches = array(select jsonb_array_elements_text(v->'niches')),
      langs = array(select jsonb_array_elements_text(v->'langs')) where id = p_id;
  when 'location' then
    update public.creators set country = v->>'country', state = v->>'state', city = v->>'city',
      open_to_travel = (v->>'open_to_travel')::boolean where id = p_id;
  when 'availability' then
    update public.creators set collabs = array(select jsonb_array_elements_text(v->'collabs')),
      roles = array(select jsonb_array_elements_text(v->'roles')),
      platforms = array(select jsonb_array_elements_text(v->'platforms')) where id = p_id;
  when 'rates' then
    update public.creator_private set rate_band = v->>'rate_band' where creator_id = p_id;
  when 'personal' then
    update public.creator_private set gender = v->>'gender' where creator_id = p_id;
  when 'birthday' then
    update public.creator_private set date_of_birth = (v->>'date_of_birth')::date where creator_id = p_id;
  end case;
end $$;

-- ---------------------------------------------------------------- the 18+ rule on edits too
drop trigger if exists require_adult on public.creator_private;
create trigger require_adult before insert or update of date_of_birth on public.creator_private
  for each row execute function public._require_adult();

-- ---------------------------------------------------------------- creator: claim and read
create or replace function public.claim_my_profile()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._me();
  u record; c public.creators; v_wa text; v_email text; v_ids uuid[]; v_by_phone_only boolean; v_has_email boolean;
begin
  select * into c from public.creators where user_id = v_uid;
  if found then return jsonb_build_object('result', 'linked', 'id', c.id, 'handle', c.handle); end if;

  select phone, email, phone_confirmed_at, email_confirmed_at into u from auth.users where id = v_uid;
  v_wa := case when u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '' then '+' || ltrim(u.phone, '+') end;
  v_email := case when u.email_confirmed_at is not null and coalesce(u.email, '') <> '' then lower(u.email) end;

  select array_agg(c2.id order by c2.submitted_at desc) into v_ids
  from public.creators c2 join public.creator_private p on p.creator_id = c2.id
  where c2.deletion_requested_at is null
    and ((v_wa is not null and (p.whatsapp = v_wa or p.phone = v_wa))
      or (v_email is not null and lower(p.email) = v_email));

  if v_ids is null then
    perform public._acct_log('claim_none', null);
    return jsonb_build_object('result', 'none');
  end if;
  if cardinality(v_ids) > 1 then
    perform public._acct_log('claim_multiple', v_ids[1], jsonb_build_object('count', cardinality(v_ids)));
    return jsonb_build_object('result', 'multiple');
  end if;

  select p.email is not null and (v_email is null or lower(p.email) <> v_email),
         v_wa is not null and (v_email is null or lower(coalesce(p.email, '')) <> v_email)
    into v_has_email, v_by_phone_only
  from public.creator_private p where p.creator_id = v_ids[1];

  update public.creators set user_id = v_uid, linked_at = now(), last_seen_at = now(),
    -- signed in by phone, but the profile also has an email we haven't seen confirmed: check it's really them
    needs_recheck = coalesce(v_by_phone_only and v_has_email, false)
  where id = v_ids[1] and user_id is null
  returning * into c;
  if not found then
    perform public._acct_log('claim_elsewhere', v_ids[1]);
    return jsonb_build_object('result', 'linked_elsewhere');
  end if;
  perform public._acct_log('claim', c.id, jsonb_build_object('by', case when v_by_phone_only then 'phone' else 'email' end));
  return jsonb_build_object('result', 'linked', 'id', c.id, 'handle', c.handle);
end $$;

create or replace function public.my_profile()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._me();
  c public.creators; p public.creator_private; v_strength jsonb; v_next text; v_done int;
begin
  select * into c from public.creators where user_id = v_uid;
  if not found then return jsonb_build_object('linked', false); end if;
  -- 90 days away: the number may have changed hands; ask for a second check before sensitive changes
  if c.last_seen_at is not null and c.last_seen_at < now() - interval '90 days' then
    update public.creators set needs_recheck = true where id = c.id;
    c.needs_recheck := true;
  end if;
  if c.last_seen_at is null or c.last_seen_at < now() - interval '1 hour' then
    update public.creators set last_seen_at = now() where id = c.id;
  end if;
  select * into p from public.creator_private where creator_id = c.id;

  v_next := case
    when c.ig_verified_at is null then 'verify'
    when coalesce(c.photo_url, c.photo_path) is null then 'photo'
    when coalesce(c.bio, '') = '' then 'about'
    when cardinality(c.niches) = 0 then 'niches'
    when p.rate_band is null then 'rates'
    when c.ig_followers = 0 then 'numbers' end;
  v_done := (c.ig_verified_at is not null)::int + (coalesce(c.photo_url, c.photo_path) is not null)::int
          + (coalesce(c.bio, '') <> '')::int + (cardinality(c.niches) > 0)::int
          + (p.rate_band is not null)::int + (c.ig_followers > 0)::int;
  v_strength := jsonb_build_object('done', v_done, 'total', 6, 'next', v_next);

  return jsonb_build_object(
    'linked', true, 'id', c.id, 'handle', c.handle, 'status', c.status,
    'published', c.published_at is not null, 'hidden', c.hidden_by_creator,
    'verified', c.ig_verified_at is not null, 'needs_recheck', c.needs_recheck,
    'note', c.note_for_creator, 'deletion_requested_at', c.deletion_requested_at,
    'can_edit_public', c.ig_verified_at is not null and c.deletion_requested_at is null,
    'profile', jsonb_build_object(
      'name', c.name, 'bio', c.bio, 'photo', coalesce(c.photo_url, ''), 'avatar', coalesce(c.avatar_url, ''),
      'has_photo_upload', c.photo_path is not null,
      'niches', c.niches, 'langs', c.langs, 'country', c.country, 'state', c.state, 'city', c.city,
      'open_to_travel', c.open_to_travel, 'collabs', c.collabs, 'roles', c.roles, 'platforms', c.platforms,
      'yt_link', c.yt_link, 'portfolio_link', c.portfolio_link, 'other_link', c.other_link, 'best_posts', c.best_posts,
      'followers', c.ig_followers, 'yt_subscribers', c.yt_subscribers),
    'private', jsonb_build_object('whatsapp', p.whatsapp, 'email', p.email, 'date_of_birth', p.date_of_birth,
                                  'gender', p.gender, 'rate_band', p.rate_band),
    'pending', coalesce((select jsonb_object_agg(e.section, jsonb_build_object('id', e.id, 'new', e.new, 'at', e.created_at))
                         from public.profile_edits e where e.creator_id = c.id and e.status = 'pending'), '{}'::jsonb),
    'sent_back', coalesce((select jsonb_agg(jsonb_build_object('section', e.section, 'note', e.note, 'at', e.decided_at)
                                            order by e.decided_at desc)
                           from public.profile_edits e
                           where e.creator_id = c.id and e.status = 'sent_back' and e.decided_at > now() - interval '30 days'), '[]'::jsonb),
    'strength', v_strength);
end $$;

-- ---------------------------------------------------------------- creator: edit
create or replace function public.update_my_profile(p_section text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._me();
  c public.creators; v_kind text := public._section_kind(p_section); v_new jsonb; v_old jsonb; v_review boolean;
begin
  if not public._flag_on('profile_edits') then
    raise exception 'Saving changes is paused for a short while. Please try again later.' using errcode = '42501', hint = 'closed';
  end if;
  select * into c from public.creators where user_id = v_uid for update;
  if not found then raise exception 'Link your profile first.' using errcode = '42501', hint = 'claim'; end if;
  if v_kind is null then raise exception 'Unknown section' using errcode = '22023', hint = 'section'; end if;
  if c.deletion_requested_at is not null then
    raise exception 'Your profile is being deleted. Cancel the deletion to make changes.' using errcode = '42501', hint = 'deleting';
  end if;
  if v_kind in ('review', 'public') and c.ig_verified_at is null then
    raise exception 'Verify your Instagram first.' using errcode = '42501', hint = 'verify';
  end if;
  if v_kind in ('private', 'birthday') and c.needs_recheck then
    raise exception 'Confirm it''s you first.' using errcode = '42501', hint = 'recheck';
  end if;
  if (select count(*) from public.account_events where creator_id = c.id and kind = 'edit' and at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many changes in a short time. Please try again in a while.' using errcode = '42501', hint = 'slow_down';
  end if;

  v_new := public._section_input(p_section, p);
  v_old := public._section_values(c.id, p_section);
  if v_new = v_old then
    return jsonb_build_object('saved', true, 'pending', false, 'unchanged', true);
  end if;
  v_review := c.published_at is not null and v_kind in ('review', 'birthday');

  if v_review then
    insert into public.profile_edits (creator_id, section, old, new) values (c.id, p_section, v_old, v_new)
    on conflict (creator_id, section) where status = 'pending'
    do update set new = excluded.new, created_at = now();
  else
    perform public._apply_section(c.id, p_section, v_new);
    -- a change saved directly replaces anything still waiting in that section
    update public.profile_edits set status = 'cancelled', decided_at = now()
    where creator_id = c.id and section = p_section and status = 'pending';
  end if;
  perform public._acct_log('edit', c.id, jsonb_build_object('section', p_section, 'pending', v_review));
  return jsonb_build_object('saved', true, 'pending', v_review);
end $$;

create or replace function public.cancel_my_edit(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._me();
begin
  update public.profile_edits e set status = 'cancelled', decided_at = now()
  where e.id = p_id and e.status = 'pending'
    and e.creator_id = (select id from public.creators where user_id = v_uid);
  return found;
end $$;

-- the creator's own switch; it never changes the team's review status
create or replace function public.set_my_listing_hidden(p_hidden boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._me(); c public.creators;
begin
  update public.creators set hidden_by_creator = coalesce(p_hidden, false)
  where user_id = v_uid and deletion_requested_at is null returning * into c;
  if not found then raise exception 'Link your profile first.' using errcode = '42501', hint = 'claim'; end if;
  perform public._acct_log(case when c.hidden_by_creator then 'hide' else 'show' end, c.id);
  return jsonb_build_object('hidden', c.hidden_by_creator);
end $$;

-- After the app changes the sign-in number or email through Supabase Auth (which sends a code to the NEW
-- value), copy it onto the profile and queue a notice to the OLD one.
create or replace function public.sync_my_contact()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._me();
  c public.creators; p public.creator_private; u record; v_wa text; v_email text; v_changed text[] := '{}';
begin
  select * into c from public.creators where user_id = v_uid;
  if not found then raise exception 'Link your profile first.' using errcode = '42501', hint = 'claim'; end if;
  if c.needs_recheck then raise exception 'Confirm it''s you first.' using errcode = '42501', hint = 'recheck'; end if;
  select * into p from public.creator_private where creator_id = c.id for update;
  select phone, email, phone_confirmed_at, email_confirmed_at into u from auth.users where id = v_uid;
  v_wa := case when u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '' then '+' || ltrim(u.phone, '+') end;
  v_email := case when u.email_confirmed_at is not null and coalesce(u.email, '') <> '' then lower(u.email) end;
  if v_wa is not null and v_wa ~ '^\+[0-9]{7,13}$' and v_wa is distinct from p.whatsapp then
    perform public._notify(c.id, 'contact_changed', jsonb_build_object('field', 'whatsapp', 'old', p.whatsapp));
    update public.creator_private set whatsapp = v_wa, phone = v_wa where creator_id = c.id;
    v_changed := array_append(v_changed, 'whatsapp');
  end if;
  if v_email is not null and v_email is distinct from lower(coalesce(p.email, '')) then
    if p.email is not null then
      perform public._notify(c.id, 'contact_changed', jsonb_build_object('field', 'email', 'old', p.email));
    end if;
    update public.creator_private set email = v_email where creator_id = c.id;
    v_changed := array_append(v_changed, 'email');
  end if;
  if cardinality(v_changed) > 0 then perform public._acct_log('contact_change', c.id, jsonb_build_object('fields', v_changed)); end if;
  return jsonb_build_object('changed', v_changed);
end $$;

-- ---------------------------------------------------------------- creator: Instagram ownership (bio code)
create or replace function public.start_ig_check(p_handle text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._me();
  c public.creators; v_handle text; ck public.ig_ownership_checks;
begin
  if not public._flag_on('ig_ownership_check') then
    raise exception 'The Instagram check is paused for a short while.' using errcode = '42501', hint = 'closed';
  end if;
  select * into c from public.creators where user_id = v_uid;
  -- a linked creator can only check their own handle; otherwise the handle they say is theirs
  v_handle := coalesce(c.handle, lower(regexp_replace(btrim(coalesce(p_handle, '')), '^@+', '')));
  if v_handle !~ '^[a-z0-9._]{1,30}$' then
    raise exception 'Enter your Instagram username' using errcode = '22023', hint = 'handle';
  end if;
  if not exists (select 1 from public.creators where handle = v_handle and deletion_requested_at is null) then
    raise exception 'We couldn''t find a profile for @%. You can join instead.', v_handle using errcode = '22023', hint = 'handle';
  end if;
  if (select count(*) from public.ig_ownership_checks where user_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many tries. Please wait an hour.' using errcode = '42501', hint = 'slow_down';
  end if;
  update public.ig_ownership_checks set result = 'expired', finished_at = now()
  where user_id = v_uid and finished_at is null;
  insert into public.ig_ownership_checks (user_id, handle, code)
  values (v_uid, v_handle, 'RT-' || lpad((floor(random() * 10000))::int::text, 4, '0'))
  returning * into ck;
  perform public._acct_log('ig_check_start', c.id);
  return jsonb_build_object('id', ck.id, 'handle', ck.handle, 'code', ck.code, 'expires_at', ck.expires_at);
end $$;

-- called by the instagram Edge Function with the creator's own login, to know what to check
create or replace function public.ig_check_pending()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('id', k.id, 'handle', k.handle, 'code', k.code)
                   from public.ig_ownership_checks k
                   where k.user_id = auth.uid() and k.finished_at is null and k.expires_at > now()
                   order by k.created_at desc limit 1), 'null'::jsonb)
$$;

-- called by the Edge Function (service role) with a FRESH bio from Instagram
create or replace function public.ig_check_finish(p_id uuid, p_bio text)
returns text language plpgsql security definer set search_path = '' as $$
declare ck public.ig_ownership_checks; c public.creators; v_prev uuid;
begin
  select * into ck from public.ig_ownership_checks where id = p_id for update;
  if not found or ck.finished_at is not null then return 'expired'; end if;
  if ck.expires_at < now() then
    update public.ig_ownership_checks set result = 'expired', finished_at = now() where id = p_id;
    return 'expired';
  end if;
  if p_bio is null or position(upper(ck.code) in upper(p_bio)) = 0 then
    return 'missing';                                   -- stays open: they can add it and try again
  end if;
  select * into c from public.creators where handle = ck.handle and deletion_requested_at is null for update;
  if not found then
    update public.ig_ownership_checks set result = 'expired', finished_at = now() where id = p_id;
    return 'no_profile';
  end if;
  if exists (select 1 from public.creators where user_id = ck.user_id and id <> c.id) then
    update public.ig_ownership_checks set result = 'one_profile', finished_at = now() where id = p_id;
    return 'one_profile';
  end if;
  v_prev := c.user_id;
  update public.creators set user_id = ck.user_id, ig_verified_at = now(), needs_recheck = false,
    linked_at = case when v_prev is distinct from ck.user_id then now() else linked_at end, last_seen_at = now()
  where id = c.id;
  update public.ig_ownership_checks set result = 'passed', finished_at = now() where id = p_id;
  insert into public.account_events (user_id, creator_id, kind, props)
  values (ck.user_id, c.id, case when v_prev is not null and v_prev <> ck.user_id then 'dispute_transfer' else 'ig_verified' end, '{}'::jsonb);
  if v_prev is not null and v_prev <> ck.user_id then
    perform public._notify(c.id, 'profile_moved', jsonb_build_object('previous_user', v_prev));
  end if;
  return 'passed';
end $$;

-- ---------------------------------------------------------------- creator: delete
create or replace function public.request_profile_deletion()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._me(); c public.creators;
begin
  -- a fresh code: the last sign-in (not a token refresh) must be within 15 minutes
  if coalesce((select last_sign_in_at from auth.users where id = v_uid), 'epoch'::timestamptz) < now() - interval '15 minutes' then
    raise exception 'For your safety, sign in again before deleting.' using errcode = '42501', hint = 'fresh_signin';
  end if;
  update public.creators set deletion_requested_at = coalesce(deletion_requested_at, now()), hidden_by_creator = true
  where user_id = v_uid returning * into c;
  if not found then raise exception 'Link your profile first.' using errcode = '42501', hint = 'claim'; end if;
  perform public._notify(c.id, 'deletion_requested');
  perform public._acct_log('deletion_request', c.id);
  return jsonb_build_object('deletion_requested_at', c.deletion_requested_at,
                            'deletes_on', c.deletion_requested_at + interval '30 days');
end $$;

create or replace function public.cancel_profile_deletion()
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._me();
begin
  update public.creators set deletion_requested_at = null where user_id = v_uid and deletion_requested_at is not null;
  if found then perform public._acct_log('deletion_cancel', (select id from public.creators where user_id = v_uid)); end if;
  return found;
end $$;

-- server: profiles past their 30 days, with every file to remove first
create or replace function public.profiles_due_for_deletion(p_limit int default 20)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'handle', c.handle, 'user_id', c.user_id,
    'uploads', to_jsonb(array_remove(array[c.photo_path], null) || coalesce(p.insights_paths, '{}') || coalesce(p.yt_insights_paths, '{}')
                        || coalesce((select array_agg(e.new->>'photo_path') from public.profile_edits e
                                     where e.creator_id = c.id and e.new ? 'photo_path'), '{}')),
    'photos', coalesce((select jsonb_agg(o.name) from storage.objects o
                        where o.bucket_id = 'creator-photos' and left(o.name, char_length(c.handle) + 1) = c.handle || '-'), '[]'::jsonb))), '[]'::jsonb)
  from (select * from public.creators where deletion_requested_at < now() - interval '30 days'
        order by deletion_requested_at limit least(greatest(p_limit, 1), 100)) c
  left join public.creator_private p on p.creator_id = c.id
$$;

-- server: after its files are gone, remove the rows (creator_private, edits and outbox go with the creator)
create or replace function public.finish_profile_deletion(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_handle text;
begin
  select handle into v_handle from public.creators where id = p_id and deletion_requested_at < now() - interval '30 days';
  if v_handle is null then return false; end if;
  delete from public.ig_lookups where handle = v_handle;
  delete from public.ig_watch where handle = v_handle;
  delete from public.ig_ownership_checks where handle = v_handle;
  delete from public.creators where id = p_id;
  update public.account_events set creator_id = null, user_id = null where creator_id = p_id;
  insert into public.account_events (kind) values ('deleted');
  return true;
end $$;

-- ---------------------------------------------------------------- reviewers
create or replace function public.admin_pending_edits()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', e.id, 'creator_id', c.id, 'handle', c.handle, 'name', c.name, 'status', c.status,
      'verified', c.ig_verified_at is not null, 'section', e.section, 'old', e.old, 'new', e.new, 'at', e.created_at)
      order by e.created_at)
    from public.profile_edits e join public.creators c on c.id = e.creator_id where e.status = 'pending'), '[]'::jsonb);
end $$;

create or replace function public.admin_review_edit(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.profile_edits;
begin
  perform public._require_admin();
  select * into e from public.profile_edits where id = p_id and status = 'pending' for update;
  if not found then raise exception 'This change was already handled.' using errcode = 'P0002'; end if;
  if p_approve then
    perform public._apply_section(e.creator_id, e.section, e.new);
    update public.profile_edits set status = 'approved', reviewer = auth.uid(), decided_at = now(),
      note = public._clean_text(p_note, 500) where id = p_id;
    perform public._notify(e.creator_id, 'edit_approved', jsonb_build_object('section', e.section));
  else
    if public._clean_text(p_note, 500) is null then
      raise exception 'Add a note so the creator knows what to change.' using errcode = '22023', hint = 'note';
    end if;
    update public.profile_edits set status = 'sent_back', reviewer = auth.uid(), decided_at = now(),
      note = public._clean_text(p_note, 500) where id = p_id;
    perform public._notify(e.creator_id, 'edit_sent_back', jsonb_build_object('section', e.section));
  end if;
  perform public._acct_log(case when p_approve then 'edit_approved' else 'edit_sent_back' end, e.creator_id,
                           jsonb_build_object('section', e.section));
  return jsonb_build_object('id', p_id, 'approved', p_approve, 'section', e.section,
                            'publish_photo', p_approve and e.section = 'photo');   -- photo: publish it with the photo tool
end $$;

create or replace function public.admin_disputes(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('at', a.at, 'kind', a.kind, 'creator_id', a.creator_id,
                                                        'handle', c.handle, 'props', a.props) order by a.at desc)
    from public.account_events a left join public.creators c on c.id = a.creator_id
    where a.kind in ('claim_multiple', 'claim_elsewhere', 'dispute_transfer')
      and a.at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365))), '[]'::jsonb);
end $$;

-- the question shown to the creator on "Waiting for info" (ops_notes stay internal)
create or replace function public.admin_note_for_creator(p_id uuid, p_note text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare c public.creators;
begin
  perform public._require_admin();
  update public.creators set note_for_creator = public._clean_text(p_note, 500) where id = p_id returning * into c;
  if not found then raise exception 'Creator not found' using errcode = 'P0002'; end if;
  if c.note_for_creator is not null then perform public._notify(c.id, 'team_question'); end if;
  return true;
end $$;

-- public portraits whose creator no longer exists (what deleting a row used to leave behind)
create or replace function public.admin_orphan_photos()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then perform public._require_admin(); end if;
  return coalesce((select jsonb_agg(o.name order by o.name) from storage.objects o
                   where o.bucket_id = 'creator-photos'
                     -- exact prefix match: '_' in a handle must not act as a wildcard
                     and not exists (select 1 from public.creators c where left(o.name, char_length(c.handle) + 1) = c.handle || '-')), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- public list: respect "hide" and deletion
create or replace function public.public_creators()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'handle', c.handle, 'name', c.name, 'city', c.city, 'state', coalesce(c.state, ''),
    'langs', c.langs, 'niches', c.niches, 'roles', c.roles, 'platforms', c.platforms,
    'followers', c.ig_followers, 'yt', c.yt_subscribers, 'ytLink', coalesce(c.yt_link, ''),
    'avgViews', coalesce(c.avg_views, ''), 'audienceIn', coalesce(c.audience_in, ''),
    'setup', coalesce(c.setup, ''), 'posts', coalesce(c.posts_consistently, ''),
    'travels', coalesce(c.open_to_travel, false), 'collabs', c.collabs,
    'brands', case when c.worked_with_brands is not false then coalesce(c.brands, '') else '' end,
    'bio', coalesce(c.bio, c.style, ''), 'style', case when c.bio is not null then coalesce(c.style, '') else '' end,
    'reels', c.best_posts, 'featured', c.featured,
    'photo', coalesce(c.photo_url, ''), 'avatar', coalesce(c.avatar_url, '')
  ) order by c.featured desc, greatest(c.ig_followers, c.yt_subscribers) desc), '[]'::jsonb)
  from public.creators c
  where c.status in ('approved', 'live') and not c.hidden_by_creator and c.deletion_requested_at is null
$$;

-- ---------------------------------------------------------------- clean-up keeps photos waiting for review
create or replace function public.stale_pending_uploads(p_limit int default 500)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.name), '{}') from (
    select o.name from storage.objects o
    where o.bucket_id = 'creator-uploads'
      and o.name like 'pending/%'
      and o.created_at < now() - interval '24 hours'
      and not exists (select 1 from public.creators c where c.photo_path = o.name)
      and not exists (select 1 from public.creator_private p
                      where o.name = any (p.insights_paths) or o.name = any (p.yt_insights_paths))
      and not exists (select 1 from public.profile_edits e where e.status = 'pending' and e.new->>'photo_path' = o.name)
    order by o.created_at
    limit least(greatest(p_limit, 1), 1000)
  ) s
$$;

-- ---------------------------------------------------------------- who may call what
revoke all on function public._flag_on(text), public._me(), public._acct_log(text, uuid, jsonb), public._notify(uuid, text, jsonb),
  public._section_kind(text), public._section_values(uuid, text), public._section_input(text, jsonb),
  public._apply_section(uuid, text, jsonb) from public, anon, authenticated;

revoke all on function public.claim_my_profile(), public.my_profile(), public.update_my_profile(text, jsonb),
  public.cancel_my_edit(uuid), public.set_my_listing_hidden(boolean), public.sync_my_contact(),
  public.start_ig_check(text), public.ig_check_pending(), public.request_profile_deletion(),
  public.cancel_profile_deletion() from public, anon;
grant execute on function public.claim_my_profile(), public.my_profile(), public.update_my_profile(text, jsonb),
  public.cancel_my_edit(uuid), public.set_my_listing_hidden(boolean), public.sync_my_contact(),
  public.start_ig_check(text), public.ig_check_pending(), public.request_profile_deletion(),
  public.cancel_profile_deletion() to authenticated;

revoke all on function public.ig_check_finish(uuid, text), public.profiles_due_for_deletion(int),
  public.finish_profile_deletion(uuid) from public, anon, authenticated;
grant execute on function public.ig_check_finish(uuid, text), public.profiles_due_for_deletion(int),
  public.finish_profile_deletion(uuid) to service_role;

revoke all on function public.admin_pending_edits(), public.admin_review_edit(uuid, boolean, text),
  public.admin_disputes(int), public.admin_note_for_creator(uuid, text), public.admin_orphan_photos() from public, anon;
grant execute on function public.admin_pending_edits(), public.admin_review_edit(uuid, boolean, text),
  public.admin_disputes(int), public.admin_note_for_creator(uuid, text), public.admin_orphan_photos() to authenticated;
grant execute on function public.admin_orphan_photos() to service_role;

revoke all on function public.public_creators() from public;
grant execute on function public.public_creators() to anon, authenticated;
revoke all on function public.stale_pending_uploads(int) from public, anon, authenticated;
grant execute on function public.stale_pending_uploads(int) to service_role;

-- ---------------------------------------------------------------- check: what you should see
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'creators'
     and column_name in ('user_id', 'hidden_by_creator', 'ig_verified_at', 'needs_recheck', 'note_for_creator', 'deletion_requested_at')) as new_columns_6,
  to_regprocedure('public.update_my_profile(text,jsonb)') is not null as creator_functions_ready,
  (select enabled from public.feature_flags where key = 'accounts_open') as accounts_open_false,
  exists (select 1 from pg_trigger where tgname = 'require_adult' and tgtype & 16 = 16) as adult_rule_on_edits,
  jsonb_array_length(public.public_creators()) as creators_on_site;
