-- ============================================================================
-- Track Lab: per-drill results logged by the athlete (rep times, distances,
-- kg, RPE) from the athlete portal.
-- ----------------------------------------------------------------------------
-- Run after 20261106140000_track_readiness_dashboard.sql. New objects only;
-- no existing row changes.
--
-- Results live in their own table, not inside track_athlete_workouts.drills:
-- the coach planner saves the whole drills array of a day, so a result written
-- into that JSON could be overwritten by a coach who has the week open.
-- The coach's own note stays in the drill JSON as "actual".
-- ============================================================================

begin;

-- 1. Table ---------------------------------------------------------------------
create table if not exists public.track_drill_results (
  athlete_id text not null references public.track_athletes(id) on delete cascade,
  workout_date date not null,
  drill_id text not null check (char_length(drill_id) between 1 and 100),
  result text check (char_length(result) <= 300),
  rpe smallint check (rpe between 0 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  coach_seen_at timestamptz,
  primary key (athlete_id, workout_date, drill_id)
);

-- 2. RLS: coach only; athletes go through the functions below -------------------
alter table public.track_drill_results enable row level security;
revoke all on public.track_drill_results from anon;
drop policy if exists "Coach full access to track_drill_results" on public.track_drill_results;
create policy "Coach full access to track_drill_results" on public.track_drill_results
  for all to authenticated using (public.track_is_coach()) with check (public.track_is_coach());
grant select, insert, update, delete on public.track_drill_results to authenticated;

-- 3. Athlete saves (or clears) the result of one drill, today or yesterday -------
-- The drill must exist in that day's workout. Empty result and no RPE = clear.
create or replace function public.submit_drill_result(
  p_code text,
  p_date date,
  p_drill_id text,
  p_result text default null,
  p_rpe int default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_id text := public.track_resolve_code(p_code);
  v_today date := public.track_cairo_today();
  v_result text := nullif(trim(p_result), '');
  v_row public.track_drill_results;
begin
  if v_id = 'RATE_LIMITED' then return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_code'); end if;
  if p_date is null or p_date not in (v_today, v_today - 1) then
    return jsonb_build_object('ok', false, 'error', 'result_date_not_allowed');
  end if;
  if not exists (
    select 1
      from public.track_athlete_workouts w,
           jsonb_array_elements(case when jsonb_typeof(w.drills) = 'array' then w.drills else '[]'::jsonb end) d
     where w.athlete_id = v_id and w.workout_date = p_date and d->>'id' = p_drill_id
  ) then
    return jsonb_build_object('ok', false, 'error', 'drill_not_found');
  end if;

  if v_result is null and p_rpe is null then
    delete from public.track_drill_results
     where athlete_id = v_id and workout_date = p_date and drill_id = p_drill_id;
    return jsonb_build_object('ok', true, 'result', null);
  end if;

  insert into public.track_drill_results as r (athlete_id, workout_date, drill_id, result, rpe)
  values (v_id, p_date, p_drill_id, v_result, p_rpe)
  on conflict (athlete_id, workout_date, drill_id) do update set
    result = excluded.result,
    rpe = excluded.rpe,
    coach_seen_at = case
      when excluded.result is distinct from r.result or excluded.rpe is distinct from r.rpe then null
      else r.coach_seen_at end,
    updated_at = now()
  returning * into v_row;

  return jsonb_build_object('ok', true, 'result',
    jsonb_build_object('workout_date', v_row.workout_date, 'drill_id', v_row.drill_id,
                       'result', v_row.result, 'rpe', v_row.rpe, 'updated_at', v_row.updated_at));
exception when check_violation then
  return jsonb_build_object('ok', false, 'error', 'value_out_of_range');
end $$;

-- 4. Athlete reads their own results for a date range (max 31 days) ------------
create or replace function public.get_my_drill_results(p_code text, p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare v_id text := public.track_resolve_code(p_code); v_rows jsonb;
begin
  if v_id = 'RATE_LIMITED' then return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_code'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'workout_date', r.workout_date, 'drill_id', r.drill_id,
           'result', r.result, 'rpe', r.rpe, 'updated_at', r.updated_at) order by r.workout_date), '[]'::jsonb)
    into v_rows
    from public.track_drill_results r
   where r.athlete_id = v_id
     and r.workout_date between p_from and least(p_to, p_from + 31);
  return jsonb_build_object('ok', true, 'results', v_rows);
end $$;

-- 5. Permissions ---------------------------------------------------------------
revoke all on function public.submit_drill_result(text, date, text, text, int) from public;
revoke all on function public.get_my_drill_results(text, date, date) from public;
grant execute on function public.submit_drill_result(text, date, text, text, int) to anon, authenticated;
grant execute on function public.get_my_drill_results(text, date, date) to anon, authenticated;

commit;
