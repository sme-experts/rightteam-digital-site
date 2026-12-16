-- Creator accounts, step 2: passwords are required (docs/CREATOR_ACCOUNTS_PRD.md R36-R41).
-- Run once in the SQL Editor, after 20261219000000_creator_accounts.sql. Safe to run again.
--
-- A creator signs in the first time with a code (WhatsApp/SMS or email), then must set a
-- password before any profile function answers. The password itself lives in Supabase Auth
-- (hashed there); this file only checks that one exists.
--
--   account_options()  anyone: is sign-in open, which code channels are on (the page asks first)
--   account_state()    signed in: has a password yet? linked to a profile? (picks the first-time screen)
--   _me()              now also refuses with hint 'set_password' until a password is set
--   my_profile()       adds featured, joined_at, published_at, verified_at, avg_views (stats, badges, milestones)

do $$ begin
  if to_regprocedure('public.update_my_profile(text,jsonb)') is null then
    raise exception 'Run 20261219000000_creator_accounts.sql first. Nothing was changed.';
  end if;
end $$;

create or replace function public._has_password(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select u.encrypted_password is not null and u.encrypted_password <> ''
                   from auth.users u where u.id = p_uid), false)
$$;

create or replace function public._me()
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in again.' using errcode = '42501', hint = 'signin';
  end if;
  if not public._flag_on('accounts_open') then
    raise exception 'Profile management isn''t open yet.' using errcode = '42501', hint = 'closed';
  end if;
  if not public._has_password(auth.uid()) then
    raise exception 'Create a password first.' using errcode = '42501', hint = 'set_password';
  end if;
  return auth.uid();
end $$;

create or replace function public.account_options()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('open', public._flag_on('accounts_open'),
                            'phone', public._flag_on('accounts_signin_phone'),
                            'email', public._flag_on('accounts_signin_email'))
$$;

create or replace function public.account_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record;
begin
  if auth.uid() is null then return jsonb_build_object('signed_in', false); end if;
  select handle, name, photo_url, avatar_url into c from public.creators where user_id = auth.uid();
  return jsonb_build_object('signed_in', true, 'open', public._flag_on('accounts_open'),
    'has_password', public._has_password(auth.uid()),
    'linked', c.handle is not null, 'handle', c.handle, 'name', c.name,
    'avatar', coalesce(c.avatar_url, c.photo_url, ''));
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
    'featured', c.featured, 'joined_at', c.submitted_at, 'published_at', c.published_at,
    'verified_at', c.ig_verified_at, 
    'can_edit_public', c.ig_verified_at is not null and c.deletion_requested_at is null,
    'profile', jsonb_build_object(
      'name', c.name, 'bio', c.bio, 'photo', coalesce(c.photo_url, ''), 'avatar', coalesce(c.avatar_url, ''),
      'has_photo_upload', c.photo_path is not null,
      'niches', c.niches, 'langs', c.langs, 'country', c.country, 'state', c.state, 'city', c.city,
      'open_to_travel', c.open_to_travel, 'collabs', c.collabs, 'roles', c.roles, 'platforms', c.platforms,
      'yt_link', c.yt_link, 'portfolio_link', c.portfolio_link, 'other_link', c.other_link, 'best_posts', c.best_posts,
      'followers', c.ig_followers, 'yt_subscribers', c.yt_subscribers, 'avg_views', c.avg_views),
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

revoke all on function public._has_password(uuid) from public, anon, authenticated;
revoke all on function public.account_options(), public.account_state() from public;
grant execute on function public.account_options() to anon, authenticated;
grant execute on function public.account_state() to authenticated;

-- check: what you should see
select to_regprocedure('public.account_state()') is not null as account_state_ready,
       public.account_options() as options_now;
