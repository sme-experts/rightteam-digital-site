-- Join form v3: Instagram last, picture saved after Join, country, "haven't charged yet", 30-hour cleanup.
-- Run once in the SQL Editor, after 20261208000000_short_form.sql. Safe to run again.
--
-- What changes:
--   * creators.country (India by default). India must pick one of its 36 states/UTs; other countries
--     type a state or region (optional) and a city.
--   * rate band 'not_yet' for creators who haven't charged for a collaboration yet.
--   * join_creator(): when Instagram found the account, no photo is needed at Join. The form asks the
--     "instagram" Edge Function to save the profile picture right after Join (action "picture"),
--     and the hourly job saves any it missed (ig_pictures_due + set_creator_photo).
--   * purge_stale_lookups(): Instagram lookups of handles that never registered are deleted 30 hours
--     after the last check (24 h of reuse by the form + a 6 h buffer for open tabs). Called by the
--     hourly "instagram" cron job; nothing new to schedule.

do $$ begin
  if to_regprocedure('public.join_creator(jsonb)') is null then
    raise exception 'Run 20261208000000_short_form.sql first. Nothing was changed.';
  end if;
end $$;

-- ---------------------------------------------------------------- columns
alter table public.creators add column if not exists country text not null default 'India';

alter table public.creator_private drop constraint if exists creator_private_rate_band_check;
alter table public.creator_private add constraint creator_private_rate_band_check
  check (rate_band in ('not_yet', 'under_2k', '2k_5k', '5k_10k', '10k_25k', '25k_50k', '50k_plus'));

create index if not exists ig_lookups_checked_at_idx on public.ig_lookups (checked_at);

-- ---------------------------------------------------------------- stage 1
create or replace function public.join_creator(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_handle  text := lower(ltrim(btrim(coalesce(p->>'handle', '')), '@'));
  v_wa      text := regexp_replace(coalesce(p->>'whatsapp', ''), '[\s().-]', '', 'g');
  v_country text := coalesce(public._clean_text(p->>'country', 60), 'India');
  v_state   text := public._clean_text(p->>'state', 60);
  v_city    text := public._clean_text(p->>'city', 60);
  v_niches  text[] := public._clean_list(p->'niches', 3);
  v_band    text := p->>'rate_band';
  v_ip      text := public._client_ip_hash();
  ig        public.ig_lookups;
  v_name text; v_followers int; v_photo text; v_bio text; v_posts text[] := '{}';
  v_verified boolean := false; v_pic_later boolean := false;
  v_dob date; v_age int; v_note text; v_id uuid; v_token text;
begin
  -- bots fill the hidden field; pretend success so they don't retry
  if coalesce(p->>'website', '') <> '' then
    return jsonb_build_object('id', gen_random_uuid(), 'token', '');
  end if;
  -- 20 per network per hour, 120 across the site per 10 minutes
  if (select count(*) from public.submission_log where ip_hash = v_ip and at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many registrations from your network. Please try again in an hour.' using errcode = 'P0001', hint = 'rate';
  end if;
  if (select count(*) from public.submission_log where at > now() - interval '10 minutes') >= 120 then
    raise exception 'We''re getting a lot of registrations right now. Please try again in 10 minutes.' using errcode = 'P0001', hint = 'rate';
  end if;

  if v_handle !~ '^[a-z0-9._]{1,30}$' then
    raise exception 'Enter your Instagram handle, e.g. @yourname' using errcode = '22023', hint = 'handle';
  end if;
  if exists (select 1 from public.creators where handle = v_handle) then
    raise exception 'This Instagram handle is already registered. Message us on Instagram to update your profile.' using errcode = '23505', hint = 'handle';
  end if;

  select * into ig from public.ig_lookups where handle = v_handle;
  if ig.status = 'not_found' then
    raise exception 'We couldn''t find @% on Instagram. Check the spelling, or switch to a Creator or Business account.', v_handle
      using errcode = '22023', hint = 'handle';
  end if;

  if ig.status = 'found' then
    -- Instagram's own numbers win over anything typed
    v_verified  := true;
    v_name      := coalesce(public._clean_text(ig.name, 80), public._clean_text(p->>'name', 80), v_handle);
    if char_length(v_name) < 2 then v_name := v_handle; end if;
    v_followers := coalesce(ig.followers, 0);
    v_bio       := public._clean_text(ig.bio, 600);
    v_posts     := array(select x->>'url' from jsonb_array_elements(ig.top_posts) x
                         where x->>'url' ~ '^https://www\.instagram\.com/' limit 3);
    if ig.pic_path is not null and public._upload_ok(ig.pic_path)
       and not exists (select 1 from public.creators where photo_path = ig.pic_path) then
      v_photo := ig.pic_path;                         -- an older copy made at lookup time
    elsif coalesce(ig.pic_url, '') <> '' then
      v_pic_later := true;                            -- saved right after Join (see header)
    end if;
  else
    -- no lookup result (Instagram or our server didn't answer): the creator typed these.
    -- The lookup may also have been cleaned up while the page stayed open: the form then looks again and retries.
    v_name      := public._clean_text(p->>'name', 80);
    v_followers := public._clean_count(p->'ig_followers');
    if char_length(coalesce(v_name, '')) < 2 then
      raise exception 'Enter your name' using errcode = '22023', hint = 'name';
    end if;
    if v_followers is null or v_followers <= 0 then
      raise exception 'Enter your follower count' using errcode = '22023', hint = 'ig_followers';
    end if;
  end if;

  if v_photo is null and not v_pic_later then
    v_photo := nullif(p->>'photo_path', '');
    if v_photo is null or not public._upload_ok(v_photo)
       or exists (select 1 from public.creators where photo_path = v_photo) then
      raise exception 'Add a profile photo' using errcode = '22023', hint = 'photo';
    end if;
  end if;

  if v_wa !~ '^\+?[0-9]{10,15}$' then
    raise exception 'Enter your WhatsApp number with the country code' using errcode = '22023', hint = 'whatsapp';
  end if;
  if char_length(v_country) < 2 then
    raise exception 'Choose your country' using errcode = '22023', hint = 'country';
  end if;
  if v_country = 'India' and not (coalesce(v_state, '') = any(public._indian_states())) then
    raise exception 'Choose your state' using errcode = '22023', hint = 'state';
  end if;
  if char_length(coalesce(v_city, '')) < 2 then
    raise exception 'Enter your city or town' using errcode = '22023', hint = 'city';
  end if;
  if cardinality(v_niches) = 0 then
    raise exception 'Pick at least one niche' using errcode = '22023', hint = 'niches';
  end if;
  if v_band is null or v_band not in ('not_yet', 'under_2k', '2k_5k', '5k_10k', '10k_25k', '25k_50k', '50k_plus') then
    raise exception 'Choose your usual rate' using errcode = '22023', hint = 'rates';
  end if;
  begin
    if coalesce(p->>'date_of_birth', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad'; end if;
    v_dob := (p->>'date_of_birth')::date;
  exception when others then
    raise exception 'Enter your date of birth' using errcode = '22023', hint = 'date_of_birth';
  end;
  v_age := extract(year from age(current_date, v_dob));
  if v_age < 13 or v_age > 100 then
    raise exception 'Check your date of birth' using errcode = '22023', hint = 'date_of_birth';
  end if;
  if v_age < 18 then v_note := 'Under 18: get a parent/guardian''s consent before any collaboration'; end if;
  if public._bool(p->>'consent') is not true then
    raise exception 'Please accept the consent statement' using errcode = '22023', hint = 'consent';
  end if;

  begin
    insert into public.creators (handle, name, city, state, country, niches, platforms, ig_followers, bio, best_posts,
                                 photo_path, source, ig_verified, ops_notes)
    values (v_handle, v_name, v_city, v_state, v_country, v_niches, '{Instagram}', v_followers, v_bio, v_posts,
            v_photo, 'website', v_verified, v_note)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'This Instagram handle is already registered. Message us on Instagram to update your profile.'
      using errcode = '23505', hint = 'handle';
  end;

  -- 64 random hex characters; only its hash is stored
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.creator_private (creator_id, email, phone, whatsapp, date_of_birth, rates, rate_band,
                                      consent_at, consent_version, edit_token_hash, edit_until)
  values (v_id, null, v_wa, v_wa, v_dob, '{}'::jsonb, v_band,
          now(), coalesce(public._clean_text(p->>'consent_version', 20), 'v3'),
          encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), now() + interval '2 hours');

  insert into public.submission_log (ip_hash) values (v_ip);
  delete from public.submission_log where at < now() - interval '2 days';
  return jsonb_build_object('id', v_id, 'token', v_token, 'verified', v_verified, 'picture_pending', v_pic_later);
end $$;

-- ---------------------------------------------------------------- stage 2: allow a longer language list
-- (same as 20261208000000_short_form.sql, except langs keeps up to 20 entries instead of 12)
create or replace function public.add_creator_details(p_id uuid, p_token text, p jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  pr public.creator_private;
  v_email text; v_ins text[]; v_yt_ins text[]; v_rates jsonb; v_n int;
begin
  select * into pr from public.creator_private where creator_id = p_id;
  if pr.creator_id is null or pr.edit_token_hash is null or pr.edit_until < now()
     or pr.edit_token_hash <> encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     or not exists (select 1 from public.creators where id = p_id and status = 'submitted') then
    raise exception 'This page has expired. Message us on Instagram to add more details.' using errcode = '42501', hint = 'token';
  end if;
  if jsonb_typeof(p) <> 'object' then return 0; end if;

  if p ? 'email' and coalesce(btrim(p->>'email'), '') <> '' then
    v_email := lower(btrim(p->>'email'));
    if v_email !~* '^[a-z0-9][^@\s]*@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
      raise exception 'Enter a valid email address' using errcode = '22023', hint = 'email';
    end if;
  end if;
  v_ins    := array(select jsonb_array_elements_text(case when jsonb_typeof(p->'insights_paths') = 'array' then p->'insights_paths' else '[]' end) limit 3);
  v_yt_ins := array(select jsonb_array_elements_text(case when jsonb_typeof(p->'yt_insights_paths') = 'array' then p->'yt_insights_paths' else '[]' end) limit 2);
  if exists (select 1 from unnest(v_ins || v_yt_ins) x where not public._upload_ok(x)) then
    raise exception 'One of the screenshots didn''t upload. Please choose it again.' using errcode = '22023', hint = 'insights';
  end if;
  v_rates := (select jsonb_object_agg(k, v) from jsonb_each_text(
      case when jsonb_typeof(p->'rates') = 'object' then p->'rates' else '{}'::jsonb end) e(k, v)
    where k in ('story', 'reel', 'post', 'yt_short', 'yt_long', 'collab') and v ~ '^\d{1,9}$' and v::bigint > 0);
  if (select public._clean_count(p->'yt_subscribers')) is null then
    raise exception 'YouTube subscribers must be a whole number' using errcode = '22023', hint = 'yt_subscribers';
  end if;

  update public.creator_private set
    email             = case when p ? 'email' then v_email else email end,
    gender            = case when p ? 'gender' then public._clean_text(p->>'gender', 30) else gender end,
    rates             = case when v_rates is not null then v_rates else rates end,
    insights_paths    = case when p ? 'insights_paths' then v_ins else insights_paths end,
    yt_insights_paths = case when p ? 'yt_insights_paths' then v_yt_ins else yt_insights_paths end
  where creator_id = p_id;

  update public.creators set
    langs              = case when p ? 'langs' then public._clean_list(p->'langs', 20) else langs end,
    platforms          = case when p ? 'platforms' then array(select distinct x from unnest('{Instagram}'::text[] || public._clean_list(p->'platforms')) x) else platforms end,
    roles              = case when p ? 'roles' then public._clean_list(p->'roles') else roles end,
    collabs            = case when p ? 'collabs' then public._clean_list(p->'collabs') else collabs end,
    yt_link            = case when p ? 'yt_link' then public._clean_url(p->>'yt_link') else yt_link end,
    yt_subscribers     = case when p ? 'yt_subscribers' then coalesce(public._clean_count(p->'yt_subscribers'), 0) else yt_subscribers end,
    portfolio_link     = case when p ? 'portfolio_link' then public._clean_url(p->>'portfolio_link') else portfolio_link end,
    other_link         = case when p ? 'other_link' then public._clean_url(p->>'other_link') else other_link end,
    open_to_travel     = case when p ? 'open_to_travel' then public._bool(p->>'open_to_travel') else open_to_travel end,
    worked_with_brands = case when p ? 'worked_with_brands' then public._bool(p->>'worked_with_brands') else worked_with_brands end,
    brands             = case when p ? 'brands' then public._clean_text(p->>'brands', 300) else brands end,
    style              = case when p ? 'style' then public._clean_text(p->>'style', 600) else style end,
    audience_in        = case when p ? 'audience_in' then public._clean_text(p->>'audience_in', 60) else audience_in end
  where id = p_id;

  v_n := (select count(*) from jsonb_object_keys(p) k
          where k in ('email', 'gender', 'rates', 'insights_paths', 'yt_insights_paths', 'langs', 'platforms', 'roles',
                      'collabs', 'yt_link', 'yt_subscribers', 'portfolio_link', 'other_link', 'open_to_travel',
                      'worked_with_brands', 'brands', 'style', 'audience_in'));
  insert into public.events (source, name, props)
  values ('server', 'server.creator.details', jsonb_build_object('count', v_n, 'score', (public._creator_quality(p_id) ->> 'score')::int));
  return v_n;
end $$;

-- ---------------------------------------------------------------- pictures saved after Join
-- Creators whose Instagram picture still has to be copied into our storage.
-- p_id = one creator (the form's call right after Join, only within an hour of joining);
-- p_id null = the hourly job's list (joined in the last 14 days, oldest first).
create or replace function public.ig_pictures_due(p_id uuid default null, p_limit int default 10)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'handle', x.handle, 'pic_url', x.pic_url)), '[]'::jsonb) from (
    select c.id, c.handle, l.pic_url
    from public.creators c join public.ig_lookups l on l.handle = c.handle
    where c.photo_path is null and c.ig_verified and c.status <> 'rejected'
      and coalesce(l.pic_url, '') ~ '^https://'
      and (case when p_id is null then c.submitted_at > now() - interval '14 days'
                else c.id = p_id and c.submitted_at > now() - interval '1 hour' end)
    order by c.submitted_at
    limit least(greatest(p_limit, 1), 50)
  ) x
$$;

-- Attach the saved copy. Only fills an empty photo, only with an uploaded file in pending/.
create or replace function public.set_creator_photo(p_id uuid, p_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_path !~ '^pending/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$' or not public._upload_ok(p_path) then
    return false;
  end if;
  update public.creators set photo_path = p_path where id = p_id and photo_path is null;
  return found;
end $$;

-- ---------------------------------------------------------------- 30-hour cleanup
-- Lookups of handles that never registered (and aren't on the Google Form watch list) are deleted
-- 30 hours after the last check. Returns how many rows went. At most 1 000 per call.
create or replace function public.purge_stale_lookups(p_hours int default 30)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  delete from public.ig_lookups l
  where l.handle in (
    select x.handle from public.ig_lookups x
    where x.checked_at < now() - make_interval(hours => greatest(p_hours, 24))
      and not exists (select 1 from public.creators c where c.handle = x.handle)
      and not exists (select 1 from public.ig_watch w where w.handle = x.handle)
    order by x.checked_at
    limit 1000);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------- grants
revoke all on function public.join_creator(jsonb), public.add_creator_details(uuid, text, jsonb),
  public.ig_pictures_due(uuid, int), public.set_creator_photo(uuid, text), public.purge_stale_lookups(int)
  from public, anon, authenticated;
grant execute on function public.join_creator(jsonb), public.add_creator_details(uuid, text, jsonb) to anon, authenticated;
grant execute on function public.ig_pictures_due(uuid, int), public.set_creator_photo(uuid, text), public.purge_stale_lookups(int)
  to service_role;

-- check: what you should see
select to_regprocedure('public.purge_stale_lookups(int)') is not null as cleanup_ready,
       to_regprocedure('public.ig_pictures_due(uuid,int)') is not null as pictures_ready,
       (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'creators' and column_name = 'country') as country_column;
