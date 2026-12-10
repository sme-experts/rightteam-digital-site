-- Form health for the join form with a welcome screen before step 1 (join.js VARIANT "welcome1", v20).
-- Same function and output as 20261215000000_form_health_steps3b.sql, plus step 0 "Welcome":
--   * the funnel starts at Welcome, so it shows how many visitors tapped "Build my creator card";
--   * "sessions" (people who opened the form) counts anyone who saw Welcome or step 1, so the finish rate
--     stays comparable with steps3b, where step 1 was the first screen. A saved draft skips Welcome.
-- Order: push the site first, then run this once in the SQL Editor (safe to run again). Until it runs,
-- Form health keeps showing "steps3b" and new visits wait, already tagged.
--
-- NEXT TIME THE JOIN FORM CHANGES: give join.js a new VARIANT, then change the lines marked
-- "current form" below (tags, label, step names) and run this file again.

create or replace function public.admin_form_health(p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  -- current form ----------------------------------------------------------------------------------
  c_tags  constant text[]      := array['welcome1'];               -- welcome screen before step 1, join.js v20
  c_live  timestamptz          := coalesce((select min(ev.at) from public.events ev where ev.props->>'variant' = 'welcome1'), now());  -- first visit to this version
  c_label constant text        := 'Join form with a welcome screen, 3 steps and the creator card';
  c_steps constant text[]      := array['Contact', 'Your content', 'Instagram', 'You''re in'];
  c_step0 constant text        := 'Welcome';                         -- step 0, before Contact
  -- -----------------------------------------------------------------------------------------------
  v_since timestamptz := greatest(now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 90)), c_live);
  v_views int; v_submitted int; v_attempts int; v_ok int; v_ig_all int; v_ig_good int; v_js int;
  r jsonb;
begin
  perform public._require_admin();

  select count(distinct session_id) filter (where name = 'form.step.view' and props->>'step' in ('0', '1')),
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
    'funnel', (select coalesce(jsonb_agg(jsonb_build_object('step', s, 'name', case when s = 0 then c_step0 else c_steps[s] end, 'sessions', n) order by s), '[]'::jsonb) from (
        select (props->>'step')::int as s, count(distinct session_id) as n from public.events ev where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags) and
        name = 'form.step.view' and props->>'step' ~ '^\d$' group by 1) f),
    'field_errors', (select coalesce(jsonb_agg(jsonb_build_object('field', fld, 'step', st, 'count', n, 'people', p) order by p desc, n desc), '[]'::jsonb) from (
        select fld, max((props->>'step')::int) filter (where props->>'step' ~ '^\d$') as st,
               count(*) as n, count(distinct session_id) as p from public.events ev, jsonb_array_elements_text(case when jsonb_typeof(props->'fields') = 'array' then props->'fields' else '[]'::jsonb end) fld
        where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags)
          and name = 'form.step.invalid' group by 1 order by 4 desc limit 15) f),
    -- where each visitor stopped (the last step they saw, if they never reached "You're in"), and whether
    -- we saw them type: a "left after typing" event, or a Continue/Join press that showed an error.
    -- Phones don't always send the leaving event, so "typed" is a lower bound.
    'leavers', (select coalesce(jsonb_agg(jsonb_build_object('step', last_step, 'name', case when last_step = 0 then c_step0 else c_steps[last_step] end, 'left', n, 'typed', t) order by last_step), '[]'::jsonb) from (
        select last_step, count(*) as n, count(*) filter (where typed) as t from (
          select session_id,
                 max((props->>'step')::int) filter (where name = 'form.step.view' and props->>'step' ~ '^\d$') as last_step,
                 bool_or(name in ('form.abandon', 'form.step.invalid')) as typed,
                 bool_or(name = 'form.submit.ok') as joined
          from public.events ev
          where ev.at >= v_since and ev.source <> 'server' and ev.props->>'variant' = any(c_tags) and session_id is not null
          group by session_id) s
        where not joined and last_step between 0 and array_length(c_steps, 1) - 1
        group by last_step) f),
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
    'error_groups', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'message', msg, 'page', page, 'count', n, 'first_at', f1, 'last_at', f2) order by f2 desc), '[]'::jsonb) from (
        select name, coalesce(props->>'message', props->>'hint', '') as msg, coalesce(props->>'page', '') as page,
               count(*) as n, min(at) as f1, max(at) as f2
        from public.events where at >= v_since and level = 'error'
        group by 1, 2, 3 order by max(at) desc limit 12) f),
    'quality', (select jsonb_build_object(
          'average', round(avg((props->>'score')::numeric), 1),
          'count', count(*))
        from public.events where at >= v_since and name = 'server.creator.submitted' and props->>'score' ~ '^\d+$'),
    'approval_by_quality', (select coalesce(jsonb_agg(jsonb_build_object('band', band, 'reviewed', n, 'approved', a, 'rejected', rj) order by band), '[]'::jsonb) from (
        select case when q < 50 then '0-49' when q < 75 then '50-74' else '75-100' end as band,
               count(*) as n, count(*) filter (where st in ('approved', 'live')) as a, count(*) filter (where st = 'rejected') as rj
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

-- check: the new fields are in the function (run as a reviewer in the app for real numbers;
-- in the SQL Editor _require_admin() refuses, so check the definition instead)
select position('''leavers''' in pg_get_functiondef('public.admin_form_health'::regproc)) > 0 as has_leavers,
       position('''error_groups''' in pg_get_functiondef('public.admin_form_health'::regproc)) > 0 as has_error_groups;
