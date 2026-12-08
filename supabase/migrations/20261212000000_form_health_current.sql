-- Form health: count only the join form that is live now.
-- Run once in the SQL Editor, after 20261211000000_quality_v2.sql. Safe to run again.
-- Then push the site (join.js v17 tags its events "steps3", admin.js v10 names the steps).
--
-- Why: admin_form_health (20261205000000_observability.sql) grouped every "form.step.view" of the last
-- 14 days by step number, whatever form logged it. Four join forms were live in that window, and
-- "Step 2" or "Step 3" meant something different in each:
--   4 Dec 18:26 -> 7 Dec 11:33   no tag     v2, Instagram first, 3 steps
--   7 Dec 11:33 -> 16:19         "short"    1 = the one-screen form, 2 = thank-you screen
--   7 Dec 16:19 -> 17:20         "end"      1 = form, 3 = done screen
--   7 Dec 17:20 -> now           "end", then "steps3" (join.js v17)
--                                           1 Contact, 2 Your content, 3 Instagram, 4 You're in
-- Now only the current form counts: the window starts when it went live (or 14 days ago, if later),
-- and form events (steps, field errors, submits, Instagram lookups) must carry its tag. Registrations,
-- quality and page errors have no tag, so they are filtered by time only.
--
-- NEXT TIME THE JOIN FORM'S STEPS CHANGE: give join.js a new VARIANT, then change the four lines
-- marked "current form" below (tags, live since, label, step names) and run this file again.

create or replace function public.admin_form_health(p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  -- current form ----------------------------------------------------------------------------------
  c_tags  constant text[]      := array['end', 'steps3'];          -- "end" until join.js v17, then "steps3"
  c_live  constant timestamptz := '2026-12-07 17:20:09+05:30';     -- the 3-step form went live (commit 38b09e3)
  c_label constant text        := 'Join form in 3 steps';
  c_steps constant text[]      := array['Contact', 'Your content', 'Instagram', 'You''re in'];
  -- -----------------------------------------------------------------------------------------------
  v_since timestamptz := greatest(now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 90)), c_live);
  v_views int; v_submitted int; v_attempts int; v_ok int; v_ig_all int; v_ig_good int; v_js int;
  r jsonb;
begin
  perform public._require_admin();

  select count(distinct session_id) filter (where name = 'form.step.view' and props->>'step' = '1'),
         count(*) filter (where name = 'form.submit.start'),
         count(*) filter (where name = 'form.submit.ok'),
         count(*) filter (where name = 'ig.lookup.result'),
         count(*) filter (where name = 'ig.lookup.result' and props->>'status' in ('found', 'not_found'))
    into v_views, v_attempts, v_ok, v_ig_all, v_ig_good
  from public.events ev
  where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags);   -- events this form logged
  -- page errors carry no form tag: count them for the same time window
  select count(*) into v_js from public.events
   where at >= v_since and source <> 'server' and name like 'js.%';
  select count(*) into v_submitted from public.events
   where at >= v_since and name = 'server.creator.submitted' and props->>'kind' = 'website';

  r := jsonb_build_object(
    'form', jsonb_build_object('label', c_label, 'live_since', c_live, 'tags', to_jsonb(c_tags), 'steps', to_jsonb(c_steps)),
    'since', v_since,
    'sessions', v_views,
    'submitted', v_submitted,
    'funnel', (select coalesce(jsonb_agg(jsonb_build_object('step', s, 'name', c_steps[s], 'sessions', n) order by s), '[]'::jsonb) from (
        select (props->>'step')::int as s, count(distinct session_id) as n from public.events ev where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags) and
        name = 'form.step.view' and props->>'step' ~ '^\d$' group by 1) f),
    'field_errors', (select coalesce(jsonb_agg(jsonb_build_object('field', fld, 'count', n) order by n desc), '[]'::jsonb) from (
        select fld, count(*) as n from public.events ev, jsonb_array_elements_text(case when jsonb_typeof(props->'fields') = 'array' then props->'fields' else '[]'::jsonb end) fld
        where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags)
          and name = 'form.step.invalid' group by 1 order by 2 desc limit 15) f),
    'ig_lookups', (select coalesce(jsonb_object_agg(st, n), '{}'::jsonb) from (
        select coalesce(props->>'status', 'unknown') as st, count(*) as n from public.events ev where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags) and
        name = 'ig.lookup.result' group by 1) f),
    'submit_failures', (select coalesce(jsonb_object_agg(h, n), '{}'::jsonb) from (
        select coalesce(props->>'hint', 'network') as h, count(*) as n from public.events ev where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags) and
        name = 'form.submit.fail' group by 1) f),
    'median_ms_to_submit', (select percentile_cont(0.5) within group (order by (props->>'ms')::numeric)
        from public.events ev where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags) and name = 'form.submit.ok' and props->>'ms' ~ '^\d+$'),
    'recent_errors', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'name', name, 'props', props) order by at desc), '[]'::jsonb) from (
        select at, name, props from public.events
        where at >= v_since and level = 'error' order by at desc limit 20) f),
    'quality', (select jsonb_build_object(
          'average', round(avg((props->>'score')::numeric), 1),
          'count', count(*))
        from public.events where at >= v_since and name = 'server.creator.submitted' and props->>'score' ~ '^\d+$'),
    'approval_by_quality', (select coalesce(jsonb_agg(jsonb_build_object('band', band, 'reviewed', n, 'approved', a) order by band), '[]'::jsonb) from (
        select case when q < 50 then '0-49' when q < 75 then '50-74' else '75-100' end as band,
               count(*) as n, count(*) filter (where st in ('approved', 'live')) as a
        from (select (public._creator_quality(c.id) ->> 'score')::int as q, c.status::text as st
              from public.creators c
              where c.source = 'website' and c.status in ('approved', 'live', 'rejected', 'paused')
                and c.reviewed_at >= v_since) x
        where q is not null group by 1) f)
  );

  -- evals: weights and thresholds from docs/PLATFORM_PLAN.md (unchanged). "ok": null = not enough data yet.
  r := r || jsonb_build_object('evals', jsonb_build_array(
    jsonb_build_object('name', 'submit_success', 'weight', 0.35, 'threshold', 0.95,
      'value', case when v_attempts > 0 then round(v_ok::numeric / v_attempts, 3) end,
      'ok', case when v_attempts >= 5 then v_ok::numeric / v_attempts >= 0.95 end),
    jsonb_build_object('name', 'funnel_completion', 'weight', 0.25, 'threshold', 0.35,
      'value', case when v_views > 0 then round(v_submitted::numeric / v_views, 3) end,
      'ok', case when v_views >= 20 then v_submitted::numeric / v_views >= 0.35 end),
    jsonb_build_object('name', 'ig_lookup_health', 'weight', 0.20, 'threshold', 0.90,
      'value', case when v_ig_all > 0 then round(v_ig_good::numeric / v_ig_all, 3) end,
      'ok', case when v_ig_all >= 5 then v_ig_good::numeric / v_ig_all >= 0.90 end),
    jsonb_build_object('name', 'client_errors_per_100', 'weight', 0.20, 'threshold', 2,
      'value', case when v_views > 0 then round(v_js * 100.0 / v_views, 2) end,
      'ok', case when v_views >= 20 then v_js * 100.0 / v_views <= 2 end)));

  -- weighted score over the evals that have enough data; passes at 0.7
  r := r || jsonb_build_object('eval_score', (
    select case when sum((e->>'weight')::numeric) > 0
                then round(sum(case when (e->>'ok')::boolean then (e->>'weight')::numeric else 0 end)
                           / sum((e->>'weight')::numeric), 2) end
    from jsonb_array_elements(r->'evals') e where e->>'ok' is not null));
  return r;
end $$;

revoke all on function public.admin_form_health(int) from public, anon;
grant execute on function public.admin_form_health(int) to authenticated;

-- check: the current form and how many of its visitors are counted (run as a reviewer in the app;
-- in the SQL Editor _require_admin() refuses, so check the definition instead)
select pg_get_function_identity_arguments('public.admin_form_health'::regproc) as args,
       position('steps3' in pg_get_functiondef('public.admin_form_health'::regproc)) > 0 as counts_current_form_only;
