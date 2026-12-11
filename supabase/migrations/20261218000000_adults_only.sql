-- Creators must be 18 or older (decision 11 Dec 2026; privacy policy and terms say "18 or older").
-- submit_creator still refuses under-13s itself; this check, on the table that stores the date of birth,
-- refuses 13-17 too, so a sign-up can't get in by calling the database directly. The whole sign-up
-- rolls back (the creators row with it). Same errcode and hint as submit_creator's own date checks,
-- so join.js marks the date-of-birth field with the message below.
-- Ages are counted on the India date, like the form, so nobody is refused on their 18th birthday.
-- Only new sign-ups: profiles already in the database are not touched (see the count query at the end).
-- Order: run this once in the SQL Editor (safe to run again), then push the site.

create or replace function public._require_adult()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.date_of_birth is not null
     and new.date_of_birth > ((now() at time zone 'Asia/Kolkata')::date - interval '18 years')::date then
    raise exception 'You need to be 18 or older to join.' using errcode = '22023', hint = 'date_of_birth';
  end if;
  return new;
end $$;
revoke all on function public._require_adult() from public, anon, authenticated;

drop trigger if exists require_adult on public.creator_private;
create trigger require_adult before insert on public.creator_private
  for each row execute function public._require_adult();

-- Check: the trigger exists, and how many profiles already on file are under 18 today.
select
  exists (select 1 from pg_trigger where tgname = 'require_adult' and not tgisinternal) as adults_only_on,
  (select count(*) from public.creator_private p
     where p.date_of_birth > ((now() at time zone 'Asia/Kolkata')::date - interval '18 years')::date) as under_18_on_file;
