-- Quality score v2: no more insight screenshots.
-- Run once in the SQL Editor, after 20261210000000_input_rules.sql. Safe to run again.
-- Then push the site (join.js v16 no longer asks for screenshots).
--
-- Why: the join form stopped collecting Instagram insights and YouTube Studio screenshots (team decision,
-- December 2026). Audience proof (reach, age, top cities) is asked for on WhatsApp when a brand pitch needs it,
-- and Instagram Login will read it from Instagram later. The screenshot check (10 points) is dropped and the
-- other checks keep their weights; they now add up to 90, so the score is scaled back to 0-100:
--   score = round(points / 90 * 100)      e.g. 72 of 90 points -> 80
-- The bands used by /admin and Form health (75+, 50-74, below 50) stay the same.
--
-- Unchanged on purpose: add_creator_details() still saves insights_paths / yt_insights_paths, so a page still
-- open on the old form doesn't fail; old screenshots stay in storage and still show in /admin.

do $$ begin
  if to_regprocedure('public._creator_quality(uuid)') is null then
    raise exception 'Run 20261205000000_observability.sql first. Nothing was changed.';
  end if;
end $$;

-- 0-100 from things we can check. If high scores aren't approved more often than low ones
-- (see admin_form_health -> approval_by_quality), change the weights here (and MAX_POINTS with them).
create or replace function public._creator_quality(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (select * from public.creators where id = p_id),
       ig as (select l.* from public.ig_lookups l join c on l.handle = c.handle),
       checks as (
    select jsonb_build_object(
      'ig_found',        coalesce((select status = 'found' from ig), false),
      'followers_match', coalesce((select abs(c.ig_followers - ig.followers) <= greatest(ig.followers * 0.15, 50)
                                   from c, ig where ig.status = 'found' and ig.followers is not null), false),
      'photo',           coalesce((select photo_path is not null from c), false),
      'bio',             coalesce((select char_length(coalesce(bio, '')) >= 60 from c), false),
      'best_posts',      coalesce((select cardinality(best_posts) >= 2 from c), false),
      'niches',          coalesce((select cardinality(niches) between 1 and 3 from c), false),
      'langs',           coalesce((select cardinality(langs) >= 1 from c), false),
      'location',        coalesce((select state is not null and city is not null from c), false),
      'links',           coalesce((select coalesce(portfolio_link, yt_link, other_link) is not null from c), false)
    ) as j),
       points as (
    select j,
        (case when (j->>'ig_found')::boolean then 25 else 0 end)
      + (case when (j->>'followers_match')::boolean then 15 else 0 end)
      + (case when (j->>'photo')::boolean then 10 else 0 end)
      + (case when (j->>'bio')::boolean then 10 else 0 end)
      + (case when (j->>'best_posts')::boolean then 10 else 0 end)
      + (case when (j->>'niches')::boolean then 5 else 0 end)
      + (case when (j->>'langs')::boolean then 5 else 0 end)
      + (case when (j->>'location')::boolean then 5 else 0 end)
      + (case when (j->>'links')::boolean then 5 else 0 end) as pts   -- MAX_POINTS = 90
    from checks)
  select jsonb_build_object('score', round(pts * 100.0 / 90)::int, 'checks', j)
  from points
  where exists (select 1 from c)
$$;

revoke all on function public._creator_quality(uuid) from public, anon, authenticated;
