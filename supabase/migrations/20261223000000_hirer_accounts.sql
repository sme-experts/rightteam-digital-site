-- Hirer accounts, phase 1: people who hire creators sign up on /hire (hire.html) and see full profiles.
-- Run once in the SQL Editor, after 20261222000000_join_code.sql. Safe to run again.
-- Nothing changes for visitors until the flag "hirers_open" is turned on (it starts off), EXCEPT the
-- public creator list: from now on it gives only a preview (photo, first name, niche, city, follower range).
--
-- What it adds
--   hirers          one row per signed-in hirer: Brand or Individual, name, brand name, city, what they hire for
--   credit_ledger   every credit given or spent, one line each; lines are never changed
--   welcome_grants  the 5 free credits go once per verified phone number or email, even if the account is deleted
--
-- Functions
--   anon + signed in:  hire_options()            is sign-up open, which code channels are on
--                      public_creators()         PREVIEW only (no handle, bio, brands, reels, exact numbers)
--   signed in:         my_hirer()                the hirer's own account, credits and whether a creator profile uses the same login
--                      save_my_hirer(jsonb)      sign up, or change the details later
--                      creator_profiles()        FULL public profiles; only for an active hirer (or a reviewer)
--                      public_ig_counts()        now only for hirers and reviewers (it was open to anyone, keyed by handle)
--   reviewers (aal2):  admin_hirers(), admin_set_hirer_status(uuid, text)
--
-- Never in any of these: WhatsApp, phone, email, date of birth, gender or rates of a creator.
-- A creator and a hirer can be the same login (one login per phone); the two roles never share rights.

do $$ begin
  if to_regprocedure('public._flag_on(text)') is null or to_regprocedure('public._require_admin()') is null
     or to_regprocedure('public.is_admin()') is null or to_regclass('public.feature_flags') is null
     or to_regprocedure('public.public_creators()') is null or to_regclass('public.ig_lookups') is null then
    raise exception 'Run the earlier migrations first (up to 20261222000000_join_code.sql). Nothing was changed.';
  end if;
end $$;

insert into public.feature_flags (key, enabled, note) values
  ('hirers_open', false, 'Hire page (/hire): people who hire creators can sign up and see full profiles. Add user ids to payload.testers to let testers in first.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- tables
create table if not exists public.hirers (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('brand', 'individual')),
  name         text not null check (char_length(btrim(name)) between 2 and 80),
  brand_name   text check (brand_name is null or char_length(btrim(brand_name)) between 2 and 80),
  city         text not null check (char_length(btrim(city)) between 2 and 60),
  hiring_for   text[] not null default '{}' check (cardinality(hiring_for) between 1 and 5),
  status       text not null default 'active' check (status in ('active', 'blocked')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  constraint hirers_brand_has_name check (kind <> 'brand' or brand_name is not null)
);

create table if not exists public.credit_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.hirers (user_id) on delete cascade,
  delta      int not null check (delta <> 0 and delta between -1000 and 1000),
  reason     text not null check (reason in ('welcome', 'request', 'refund', 'purchase', 'adjust')),
  ref        uuid,                                           -- the request or payment it belongs to (phase 2, 3)
  note       text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists credit_ledger_user_idx on public.credit_ledger (user_id, created_at desc);

create table if not exists public.welcome_grants (
  identity_hash text primary key,                            -- sha256 of the verified phone or email, never the value itself
  user_id       uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);

-- only the functions below read or write these; the website roles get nothing directly
alter table public.hirers enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.welcome_grants enable row level security;
revoke all on public.hirers, public.credit_ledger, public.welcome_grants from public, anon, authenticated;

-- a ledger line is a record: it can be added, never changed (a mistake is fixed with a new 'adjust' line)
create or replace function public._ledger_locked()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Credit lines are never changed. Add an adjust line instead.' using errcode = '42501';
end $$;
drop trigger if exists ledger_no_update on public.credit_ledger;
create trigger ledger_no_update before update on public.credit_ledger
  for each row execute function public._ledger_locked();

-- ---------------------------------------------------------------- helpers
-- the verified phone or email of a login, as a one-way hash (no value is stored)
create or replace function public._login_identity(p_uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(
           case when u.phone is not null and u.phone <> '' and u.phone_confirmed_at is not null
                  then 'p:' || regexp_replace(u.phone, '\D', '', 'g')
                when u.email is not null and u.email <> '' and u.email_confirmed_at is not null
                  then 'e:' || lower(btrim(u.email)) end, 'UTF8')), 'hex')
  from auth.users u
  where u.id = p_uid
    and ((u.phone is not null and u.phone <> '' and u.phone_confirmed_at is not null)
      or (u.email is not null and u.email <> '' and u.email_confirmed_at is not null))
$$;

-- true for a signed-in, active hirer while the hire page is open
create or replace function public._hirer_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public._flag_on('hirers_open')
     and exists (select 1 from public.hirers h where h.user_id = auth.uid() and h.status = 'active')
$$;

-- a short stable id for a creator card, so the preview needs no handle
create or replace function public._creator_key(p_handle text)
returns text language sql immutable set search_path = '' as $$
  select left(encode(sha256(convert_to(lower(p_handle), 'UTF8')), 'hex'), 12)
$$;

-- an audience size rounded down to a range, for the preview
create or replace function public._reach_band(n bigint)
returns bigint language sql immutable set search_path = '' as $$
  select case when n is null or n <= 0 then 0
              when n >= 1000000 then 1000000 when n >= 500000 then 500000 when n >= 250000 then 250000
              when n >= 100000 then 100000 when n >= 50000 then 50000 when n >= 25000 then 25000
              when n >= 10000 then 10000 when n >= 5000 then 5000 when n >= 1000 then 1000 else 0 end
$$;

-- followers Meta reported in the last 30 days (the Instagram check), else what the creator typed
create or replace function public._ig_now(p_handle text, p_typed bigint)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select l.followers from public.ig_lookups l
                    where l.handle = p_handle and l.status = 'found' and l.followers is not null
                      and l.checked_at > now() - interval '30 days'), p_typed)
$$;

-- ---------------------------------------------------------------- what anyone may read
create or replace function public.hire_options()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('open', public._flag_on('hirers_open'),
                            'phone', public._flag_on('accounts_signin_phone'),
                            'email', public._flag_on('accounts_signin_email'))
$$;

-- the public list is now a PREVIEW: enough to browse and filter, not enough to contact anyone
create or replace function public.public_creators()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', public._creator_key(c.handle),
    'name', split_part(btrim(c.name), ' ', 1),
    'city', c.city, 'state', coalesce(c.state, ''),
    'langs', c.langs, 'niches', c.niches, 'roles', c.roles, 'platforms', c.platforms, 'collabs', c.collabs,
    'travels', coalesce(c.open_to_travel, false), 'featured', c.featured,
    'followers', public._reach_band(public._ig_now(c.handle, c.ig_followers)),
    'yt', public._reach_band(c.yt_subscribers),
    'photo', coalesce(c.photo_url, ''), 'avatar', coalesce(c.avatar_url, ''),
    'preview', true
  ) order by c.featured desc, greatest(public._ig_now(c.handle, c.ig_followers), c.yt_subscribers) desc), '[]'::jsonb)
  from public.creators c
  where c.status in ('approved', 'live') and not c.hidden_by_creator and c.deletion_requested_at is null
$$;

-- ---------------------------------------------------------------- hirers (signed in)
create or replace function public.my_hirer()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare h public.hirers; v_open boolean := public._flag_on('hirers_open'); v_is boolean;
begin
  if auth.uid() is null then return jsonb_build_object('signed_in', false, 'open', v_open); end if;
  select * into h from public.hirers where user_id = auth.uid();
  v_is := found;                       -- kept: the update below changes FOUND
  if v_is and v_open then
    update public.hirers set last_seen_at = now() where user_id = auth.uid()
      and (last_seen_at is null or last_seen_at < now() - interval '10 minutes');
  end if;
  return jsonb_build_object(
    'signed_in', true, 'open', v_open,
    'verified', public._login_identity(auth.uid()) is not null,
    'is_creator', exists (select 1 from public.creators c where c.user_id = auth.uid()),
    'hirer', case when v_is then jsonb_build_object(
      'kind', h.kind, 'name', h.name, 'brand_name', coalesce(h.brand_name, ''), 'city', h.city,
      'hiring_for', to_jsonb(h.hiring_for), 'status', h.status, 'since', h.created_at) end,
    'credits', case when v_is then (select coalesce(sum(l.delta), 0) from public.credit_ledger l where l.user_id = auth.uid()) end);
end $$;

-- sign up (first call) or change the details (later calls). The first call gives the free credits once per phone/email.
create or replace function public.save_my_hirer(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_identity text;
  v_kind text := lower(btrim(coalesce(p->>'kind', '')));
  v_name text := btrim(regexp_replace(coalesce(p->>'name', ''), '\s+', ' ', 'g'));
  v_brand text := nullif(btrim(regexp_replace(coalesce(p->>'brand_name', ''), '\s+', ' ', 'g')), '');
  v_city text := btrim(regexp_replace(coalesce(p->>'city', ''), '\s+', ' ', 'g'));
  v_for text[];
  v_new boolean;
  v_status text;
  allowed constant text[] := array['Reels / posts', 'UGC (videos without posting)', 'Event or shoot', 'Long-term ambassador', 'Not sure yet'];
begin
  if v_uid is null then raise exception 'Please sign in again.' using errcode = '42501', hint = 'signin'; end if;
  if not public._flag_on('hirers_open') then
    raise exception 'Sign-up for hiring isn''t open yet.' using errcode = '42501', hint = 'closed';
  end if;
  v_identity := public._login_identity(v_uid);
  if v_identity is null then
    raise exception 'Confirm your WhatsApp number or email with a code first.' using errcode = '42501', hint = 'verify';
  end if;
  select status into v_status from public.hirers where user_id = v_uid;
  if v_status = 'blocked' then
    raise exception 'This account is paused. Write to us if you think it''s a mistake.' using errcode = '42501', hint = 'blocked';
  end if;

  if jsonb_typeof(p->'hiring_for') is distinct from 'array' then
    raise exception 'Pick what you''re hiring for.' using errcode = '22023', hint = 'hiring_for';
  end if;
  select coalesce(array_agg(distinct v order by v), '{}') into v_for
    from jsonb_array_elements_text(p->'hiring_for') v;
  if cardinality(v_for) = 0 or not (v_for <@ allowed) then
    raise exception 'Pick what you''re hiring for.' using errcode = '22023', hint = 'hiring_for';
  end if;
  if v_kind not in ('brand', 'individual') then
    raise exception 'Choose Brand or Individual.' using errcode = '22023', hint = 'kind';
  end if;
  if char_length(v_name) not between 2 and 80 or v_name !~ '[[:alpha:]]' then
    raise exception 'Enter your name.' using errcode = '22023', hint = 'name';
  end if;
  if v_kind = 'brand' and (v_brand is null or char_length(v_brand) not between 2 and 80) then
    raise exception 'Enter your brand or company name.' using errcode = '22023', hint = 'brand_name';
  end if;
  if v_kind = 'individual' then v_brand := null; end if;
  if char_length(v_city) not between 2 and 60 or v_city !~ '[[:alpha:]]' then
    raise exception 'Enter your city.' using errcode = '22023', hint = 'city';
  end if;

  insert into public.hirers (user_id, kind, name, brand_name, city, hiring_for, last_seen_at)
  values (v_uid, v_kind, v_name, v_brand, v_city, v_for, now())
  on conflict (user_id) do update set kind = excluded.kind, name = excluded.name, brand_name = excluded.brand_name,
    city = excluded.city, hiring_for = excluded.hiring_for, updated_at = now()
  returning (xmax = 0) into v_new;

  if v_new then
    insert into public.welcome_grants (identity_hash, user_id) values (v_identity, v_uid) on conflict do nothing;
    if found then
      insert into public.credit_ledger (user_id, delta, reason, note) values (v_uid, 5, 'welcome', 'Free credits on sign-up');
    end if;
  end if;
  return public.my_hirer();
end $$;

-- FULL public profiles, for active hirers and reviewers only. Still no contact details, birth date, gender or rates.
create or replace function public.creator_profiles()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public._hirer_ok() or public.is_admin()) then
    raise exception 'Sign in to see full profiles.' using errcode = '42501', hint = 'hirer';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'key', public._creator_key(c.handle),
    'handle', c.handle, 'name', c.name, 'city', c.city, 'state', coalesce(c.state, ''),
    'langs', c.langs, 'niches', c.niches, 'roles', c.roles, 'platforms', c.platforms,
    'followers', public._ig_now(c.handle, c.ig_followers),
    'igChecked', exists (select 1 from public.ig_lookups l where l.handle = c.handle and l.status = 'found'
                          and l.followers is not null and l.checked_at > now() - interval '30 days'),
    'yt', c.yt_subscribers, 'ytLink', coalesce(c.yt_link, ''),
    'avgViews', coalesce(c.avg_views, ''), 'audienceIn', coalesce(c.audience_in, ''),
    'setup', coalesce(c.setup, ''), 'posts', coalesce(c.posts_consistently, ''),
    'travels', coalesce(c.open_to_travel, false), 'collabs', c.collabs,
    'brands', case when c.worked_with_brands is not false then coalesce(c.brands, '') else '' end,
    'bio', coalesce(c.bio, c.style, ''), 'style', case when c.bio is not null then coalesce(c.style, '') else '' end,
    'reels', c.best_posts, 'featured', c.featured,
    'photo', coalesce(c.photo_url, ''), 'avatar', coalesce(c.avatar_url, '')
  ) order by c.featured desc, greatest(public._ig_now(c.handle, c.ig_followers), c.yt_subscribers) desc), '[]'::jsonb)
  from public.creators c
  where c.status in ('approved', 'live') and not c.hidden_by_creator and c.deletion_requested_at is null);
end $$;

-- was open to anyone and keyed by handle; now only hirers and reviewers (others get an empty list)
create or replace function public.public_ig_counts()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not (public._hirer_ok() or public.is_admin()) then '{}'::jsonb else
    (select coalesce(jsonb_object_agg(l.handle, l.followers), '{}'::jsonb)
     from public.ig_lookups l
     where l.status = 'found' and l.followers is not null
       and l.checked_at > now() - interval '30 days'
       and (exists (select 1 from public.creators c where c.handle = l.handle and c.status in ('approved', 'live'))
            or exists (select 1 from public.ig_watch w where w.handle = l.handle))) end
$$;

-- ---------------------------------------------------------------- reviewers
create or replace function public.admin_hirers()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', h.user_id, 'kind', h.kind, 'name', h.name, 'brand_name', coalesce(h.brand_name, ''), 'city', h.city,
    'hiring_for', to_jsonb(h.hiring_for), 'status', h.status, 'created_at', h.created_at, 'last_seen_at', h.last_seen_at,
    'phone', case when u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '' then '+' || u.phone else '' end,
    'email', case when u.email_confirmed_at is not null then coalesce(u.email, '') else '' end,
    'credits', (select coalesce(sum(l.delta), 0) from public.credit_ledger l where l.user_id = h.user_id),
    'is_creator', exists (select 1 from public.creators c where c.user_id = h.user_id)
  ) order by h.created_at desc), '[]'::jsonb)
  from public.hirers h join auth.users u on u.id = h.user_id);
end $$;

create or replace function public.admin_set_hirer_status(p_user uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_status not in ('active', 'blocked') then raise exception 'Status must be active or blocked.' using errcode = '22023'; end if;
  update public.hirers set status = p_status, updated_at = now() where user_id = p_user;
  if not found then raise exception 'No such hirer.' using errcode = 'P0002'; end if;
  return jsonb_build_object('user_id', p_user, 'status', p_status);
end $$;

-- ---------------------------------------------------------------- who may call what
revoke all on function public._ledger_locked(), public._login_identity(uuid), public._hirer_ok(),
  public._creator_key(text), public._reach_band(bigint), public._ig_now(text, bigint) from public, anon, authenticated;

revoke all on function public.hire_options(), public.public_creators() from public;
grant execute on function public.hire_options(), public.public_creators() to anon, authenticated;

revoke all on function public.my_hirer(), public.save_my_hirer(jsonb), public.creator_profiles(), public.public_ig_counts()
  from public, anon;
grant execute on function public.my_hirer(), public.save_my_hirer(jsonb), public.creator_profiles(), public.public_ig_counts()
  to authenticated;

revoke all on function public.admin_hirers(), public.admin_set_hirer_status(uuid, text) from public, anon;
grant execute on function public.admin_hirers(), public.admin_set_hirer_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------- check: what you should see
select
  to_regclass('public.hirers') is not null and to_regclass('public.credit_ledger') is not null as tables_ready,
  (select enabled from public.feature_flags where key = 'hirers_open') as hirers_open_false,
  public.hire_options() as hire_options_now,
  jsonb_array_length(public.public_creators()) as creators_on_site,
  coalesce((select bool_and(not (e ? 'handle') and not (e ? 'bio')) from jsonb_array_elements(public.public_creators()) e), true)
    as preview_has_no_handles;
