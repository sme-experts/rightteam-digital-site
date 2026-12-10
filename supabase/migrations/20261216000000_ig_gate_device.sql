-- Instagram check: limits per device and per IP, so "not found" no longer has to be reused.
--
-- Until now the Edge Function reused a "not found" answer for 10 minutes, to protect Meta's
-- lookup budget (~200 an hour for the whole site). A creator who switched to a Creator account
-- and pressed Check again kept getting the old answer. Now every Check of a handle that wasn't
-- found asks Meta again, and these limits protect the budget instead:
--   per device   10 lookups in 10 minutes   (a random id the form keeps in the browser, hashed)
--   per IP       60 lookups an hour         (mobile networks put many people behind one IP)
--   whole site  170 lookups an hour         (unchanged, under Meta's limit)
-- Only real calls to Meta count: a profile found in the last 24 hours is reused and costs nothing.
--
-- Release order (each step works with the old version of the others):
--   1. run this file   2. deploy the function: supabase functions deploy instagram --no-verify-jwt
--   3. push the site (join.js v19 sends the device id)
-- The old ig_gate(text, boolean) stays until the new function is deployed everywhere.
-- Safe to run more than once.

alter table public.ig_check_log add column if not exists device_hash text;
create index if not exists ig_check_log_ip_idx on public.ig_check_log (ip_hash, at);
create index if not exists ig_check_log_device_idx on public.ig_check_log (device_hash, at) where device_hash is not null;

-- {"result": "ok"}                       go ahead (the call is counted)
-- {"result": "device", "wait": seconds}  this device checked too often: wait, then try again
-- {"result": "ip",     "wait": seconds}  this IP checked too often
-- {"result": "busy"}                     the whole site is near Meta's hourly limit
-- p_public false (reviewers' refresh, the hourly job): only the site limit applies.
create or replace function public.ig_check_gate(p_ip_hash text, p_device_hash text, p_public boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c_device_max    constant int      := 10;
  c_device_window constant interval := interval '10 minutes';
  c_ip_max        constant int      := 60;
  c_ip_window     constant interval := interval '1 hour';
  c_site_max      constant int      := 170;
  v_ip     text := left(coalesce(p_ip_hash, ''), 80);
  v_device text := nullif(left(coalesce(p_device_hash, ''), 80), '');
  v_oldest timestamptz;
begin
  -- one check at a time, so two taps at once can't both slip under a limit
  perform pg_advisory_xact_lock(hashtext('public.ig_check_gate'));
  delete from public.ig_check_log where at < now() - interval '2 hours';

  if p_public then
    if v_device is not null then
      select min(at) into v_oldest from (
        select at from public.ig_check_log
         where device_hash = v_device and at > now() - c_device_window
         order by at desc limit c_device_max) recent
       having count(*) >= c_device_max;
      if v_oldest is not null then
        return jsonb_build_object('result', 'device',
          'wait', greatest(1, ceil(extract(epoch from v_oldest + c_device_window - now())))::int);
      end if;
    end if;
    select min(at) into v_oldest from (
      select at from public.ig_check_log
       where ip_hash = v_ip and at > now() - c_ip_window
       order by at desc limit c_ip_max) recent
     having count(*) >= c_ip_max;
    if v_oldest is not null then
      return jsonb_build_object('result', 'ip',
        'wait', greatest(1, ceil(extract(epoch from v_oldest + c_ip_window - now())))::int);
    end if;
  end if;

  if (select count(*) from public.ig_check_log where at > now() - interval '1 hour') >= c_site_max then
    return jsonb_build_object('result', 'busy');
  end if;
  insert into public.ig_check_log (ip_hash, device_hash) values (v_ip, v_device);
  return jsonb_build_object('result', 'ok');
end $$;

revoke all on function public.ig_check_gate(text, text, boolean) from public, anon, authenticated;
grant execute on function public.ig_check_gate(text, text, boolean) to service_role;
