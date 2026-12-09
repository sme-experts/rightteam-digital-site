begin;

create table public.daily_registration_counts (
  registration_day date primary key,
  registrations bigint not null check (registrations > 0)
);
alter table public.daily_registration_counts enable row level security;
revoke all on public.daily_registration_counts from public, anon, authenticated;

create function public._count_website_registration() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.daily_registration_counts values
    ((new.submitted_at at time zone 'Asia/Kolkata')::date, 1)
  on conflict (registration_day) do update
    set registrations = public.daily_registration_counts.registrations + 1;
  return new;
end;
$$;
revoke all on function public._count_website_registration() from public, anon, authenticated;

-- Installing the trigger locks out concurrent inserts until the backfill commits.
create trigger count_website_registration after insert on public.creators
for each row when (new.source = 'website' and not starts_with(new.handle, 'rt_test_'))
execute function public._count_website_registration();

insert into public.daily_registration_counts
select (submitted_at at time zone 'Asia/Kolkata')::date, count(*)
from public.creators
where source = 'website' and not starts_with(handle, 'rt_test_')
group by 1;

create function public.admin_daily_registrations()
returns table (day date, registrations bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  perform public._require_admin();
  return query
    select today - n, coalesce(c.registrations, 0::bigint)
    from generate_series(29, 0, -1) as days(n)
    left join public.daily_registration_counts c on c.registration_day = today - n
    order by n desc;
end;
$$;
revoke all on function public.admin_daily_registrations() from public, anon, authenticated;
grant execute on function public.admin_daily_registrations() to authenticated;
commit;
