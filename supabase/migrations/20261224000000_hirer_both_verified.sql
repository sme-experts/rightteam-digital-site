-- Hirers confirm BOTH a WhatsApp number and an email (rightteam.in/hire).
-- Run once in the Supabase SQL Editor, after 20261223000000_hirer_accounts.sql. Safe to run again.
--
-- What changes:
--   _hirer_contacts_ok(uid)  true only when the login has a confirmed phone AND a confirmed email
--   _hirer_ok()              full profiles (creator_profiles, public_ig_counts) now also need both
--   my_hirer()               adds the login's own phone and email with phone_ok / email_ok; verified = both
--   save_my_hirer()          refuses (hint 'verify') until both are confirmed
-- Credits are left exactly as they were (not part of this step).

do $$ begin
  if to_regprocedure('public.my_hirer()') is null or to_regprocedure('public.save_my_hirer(jsonb)') is null then
    raise exception 'Run 20261223000000_hirer_accounts.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------- helper
create or replace function public._hirer_contacts_ok(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select u.phone is not null and u.phone <> '' and u.phone_confirmed_at is not null
                      and u.email is not null and u.email <> '' and u.email_confirmed_at is not null
                   from auth.users u where u.id = p_uid), false)
$$;

create or replace function public._hirer_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public._flag_on('hirers_open')
     and public._hirer_contacts_ok(auth.uid())
     and exists (select 1 from public.hirers h where h.user_id = auth.uid() and h.status = 'active')
$$;

-- ---------------------------------------------------------------- my_hirer: what this login has confirmed
create or replace function public.my_hirer()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare h public.hirers; v_open boolean := public._flag_on('hirers_open'); v_is boolean;
        u record;
begin
  if auth.uid() is null then return jsonb_build_object('signed_in', false, 'open', v_open); end if;
  select * into h from public.hirers where user_id = auth.uid();
  v_is := found;                       -- kept: the update below changes FOUND
  if v_is and v_open then
    update public.hirers set last_seen_at = now() where user_id = auth.uid()
      and (last_seen_at is null or last_seen_at < now() - interval '10 minutes');
  end if;
  select coalesce(x.phone, '') as phone, coalesce(x.email, '') as email,
         (x.phone is not null and x.phone <> '' and x.phone_confirmed_at is not null) as phone_ok,
         (x.email is not null and x.email <> '' and x.email_confirmed_at is not null) as email_ok
    into u from auth.users x where x.id = auth.uid();
  return jsonb_build_object(
    'signed_in', true, 'open', v_open,
    'phone', case when u.phone_ok then '+' || regexp_replace(u.phone, '\D', '', 'g') else '' end,
    'email', case when u.email_ok then lower(u.email) else '' end,
    'phone_ok', coalesce(u.phone_ok, false), 'email_ok', coalesce(u.email_ok, false),
    'verified', coalesce(u.phone_ok and u.email_ok, false),
    'is_creator', exists (select 1 from public.creators c where c.user_id = auth.uid()),
    'hirer', case when v_is then jsonb_build_object(
      'kind', h.kind, 'name', h.name, 'brand_name', coalesce(h.brand_name, ''), 'city', h.city,
      'hiring_for', to_jsonb(h.hiring_for), 'status', h.status, 'since', h.created_at) end,
    'credits', case when v_is then (select coalesce(sum(l.delta), 0) from public.credit_ledger l where l.user_id = auth.uid()) end);
end $$;

-- ---------------------------------------------------------------- save_my_hirer: both confirmed first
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
  if not public._hirer_contacts_ok(v_uid) then
    raise exception 'Confirm your WhatsApp number and your email with a code first.' using errcode = '42501', hint = 'verify';
  end if;
  v_identity := public._login_identity(v_uid);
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

  -- unchanged from 20261223000000 (credits are not part of this step)
  if v_new then
    insert into public.welcome_grants (identity_hash, user_id) values (v_identity, v_uid) on conflict do nothing;
    if found then
      insert into public.credit_ledger (user_id, delta, reason, note) values (v_uid, 5, 'welcome', 'Free credits on sign-up');
    end if;
  end if;
  return public.my_hirer();
end $$;

revoke all on function public._hirer_contacts_ok(uuid), public._hirer_ok() from public, anon, authenticated;
revoke all on function public.my_hirer(), public.save_my_hirer(jsonb) from public, anon;
grant execute on function public.my_hirer(), public.save_my_hirer(jsonb) to authenticated;

-- check: both rows should say true
select to_regprocedure('public._hirer_contacts_ok(uuid)') is not null as helper_ready,
       position('_hirer_contacts_ok' in pg_get_functiondef('public._hirer_ok()'::regprocedure)) > 0 as full_profiles_need_both;
