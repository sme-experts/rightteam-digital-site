-- Join form, step 1: the creator proves the WhatsApp number is theirs with a 6-digit code.
--   Indian numbers (+91): a code on WhatsApp (Supabase phone sign-in, sent by the send-sms function).
--   Other countries:      a code by email (Supabase email sign-in); that email is saved as theirs.
-- The page signs the creator in with that code, then calls join_creator() with that sign-in.
-- This file adds, without copying join_creator():
--   feature flag join_code_required   off at first; while on, joining without a matching code is refused
--   trigger on creator_private        checks the sign-in against the number being saved, refuses a number
--                                     (or sign-in) that has already joined, and links the new profile to
--                                     the sign-in (creators.user_id), so /account only asks for a password
--   join_options()                    anyone: { code_required }
--   join_status()                     the signed-in visitor: has this number/email already joined?
-- Safe to run more than once.

insert into public.feature_flags (key, enabled, note, payload) values
  ('join_code_required', false, 'Join form: verify the WhatsApp number (or email, outside India) with a code', '{}'::jsonb)
on conflict (key) do nothing;

-- the sign-in's confirmed number ("+91…") and email, or nulls
create or replace function public._join_identity(p_uid uuid, out wa text, out email text)
language sql stable security definer set search_path = '' as $$
  select case when u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '' then '+' || ltrim(u.phone, '+') end,
         case when u.email_confirmed_at is not null and coalesce(u.email, '') <> '' then lower(u.email) end
  from auth.users u where u.id = p_uid
$$;

create or replace function public._join_code_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  v_uid  uuid := auth.uid();
  v_req  boolean := public._flag_on('join_code_required');
  me record;
begin
  -- only rows the website saves through the API; migrations, the dashboard and reviewers are left alone
  if v_role not in ('anon', 'authenticated') or public.is_admin() then return new; end if;

  select * into me from public._join_identity(v_uid);   -- no sign-in: wa and email are null

  if v_req then
    if v_uid is null or (me.wa is null and me.email is null) then
      raise exception 'Verify your WhatsApp number with the code we send.' using errcode = '42501', hint = 'whatsapp_code';
    end if;
    if new.whatsapp like '+91%' then
      if me.wa is distinct from new.whatsapp then
        raise exception 'Verify this WhatsApp number with the code we send.' using errcode = '42501', hint = 'whatsapp_code';
      end if;
    elsif me.email is null then
      raise exception 'Verify your email with the code we send.' using errcode = '42501', hint = 'whatsapp_code';
    end if;
    if exists (select 1 from public.creator_private p join public.creators c on c.id = p.creator_id
               where p.creator_id <> new.creator_id and c.deletion_requested_at is null
                 and (p.whatsapp = new.whatsapp or p.phone = new.whatsapp)) then
      raise exception 'This WhatsApp number has already joined. Sign in at rightteam.in/account to manage your profile.'
        using errcode = '23505', hint = 'already_joined';
    end if;
  end if;

  -- a verified sign-in that matches: keep its email, and link the new profile to it
  if v_uid is not null and (me.wa = new.whatsapp or (new.whatsapp not like '+91%' and me.email is not null)) then
    if exists (select 1 from public.creators where user_id = v_uid and id <> new.creator_id) then
      raise exception 'You''ve already joined. Sign in at rightteam.in/account to manage your profile.'
        using errcode = '23505', hint = 'already_joined';
    end if;
    if new.email is null and me.email is not null then new.email := me.email; end if;
    update public.creators set user_id = v_uid, linked_at = now(), last_seen_at = now()
    where id = new.creator_id and user_id is null;
    insert into public.account_events (user_id, creator_id, kind, props)
    values (v_uid, new.creator_id, 'join_linked', jsonb_build_object('by', case when me.wa = new.whatsapp then 'whatsapp' else 'email' end));
  end if;
  return new;
end $$;

drop trigger if exists creator_private_join_code on public.creator_private;
create trigger creator_private_join_code before insert on public.creator_private
  for each row execute function public._join_code_guard();

create or replace function public.join_options()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code_required', public._flag_on('join_code_required'))
$$;

-- for the visitor who has just entered a code: is this number (or email) already in the network?
create or replace function public.join_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me record; v_handle text;
begin
  if auth.uid() is null then return jsonb_build_object('joined', false); end if;
  select * into me from public._join_identity(auth.uid());
  select c.handle into v_handle from public.creators c
  where c.deletion_requested_at is null
    and (c.user_id = auth.uid()
      or exists (select 1 from public.creator_private p where p.creator_id = c.id
                 and ((me.wa is not null and (p.whatsapp = me.wa or p.phone = me.wa))
                   or (me.email is not null and lower(p.email) = me.email))))
  order by c.submitted_at desc limit 1;
  return jsonb_build_object('joined', v_handle is not null, 'handle', v_handle);
end $$;

revoke all on function public._join_identity(uuid), public._join_code_guard(), public.join_options(), public.join_status()
  from public, anon, authenticated;
grant execute on function public.join_options() to anon, authenticated;
grant execute on function public.join_status() to authenticated;

select (select enabled from public.feature_flags where key = 'join_code_required') as code_required_now,
       exists (select 1 from pg_trigger where tgname = 'creator_private_join_code') as guard_ready;
