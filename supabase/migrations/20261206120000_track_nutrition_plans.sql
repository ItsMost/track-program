-- ============================================================================
-- Track Lab: per-athlete Nutrition & Recovery plans
-- ----------------------------------------------------------------------------
-- Run after 20261106130000_track_athlete_portal.sql (needs track_is_coach(),
-- track_resolve_code() and track_cairo_today()).
--
-- Creates one new table and one new function. No existing table, column, row
-- or policy is changed. RLS is on from the start:
--   - the coach (track_is_coach()) can read and write every row
--   - the publishable / anon key has no table privileges at all
--   - an athlete reads only their own plan through get_my_nutrition(p_code),
--     which checks the athlete's code like every other portal function
-- The whole script runs in one transaction: if any step fails, nothing changes.
-- ============================================================================

begin;

-- 1. Table ---------------------------------------------------------------------
create table if not exists public.track_athlete_nutrition_plans (
  id uuid primary key default gen_random_uuid(),
  athlete_id text not null unique references public.track_athletes(id) on delete cascade,
  body_weight_kg numeric check (body_weight_kg is null or (body_weight_kg > 0 and body_weight_kg < 300)),
  -- {protein_g_min, protein_g_max, carbs_high_day_g_per_kg, carbs_low_day_g_per_kg, water_l}
  targets jsonb not null default '{}'::jsonb check (jsonb_typeof(targets) = 'object'),
  -- [{time, label, foods, notes, high_day_only, slot: "pre_training"|"post_training"|null}]
  daily_schedule jsonb not null default '[]'::jsonb check (jsonb_typeof(daily_schedule) = 'array'),
  -- [{name, dose, timing, days: "daily"|"high_days"|"race_only", purpose, evidence: "A"|"B",
  --   certified_required, est_monthly_cost_egp, notes}]
  supplements jsonb not null default '[]'::jsonb check (jsonb_typeof(supplements) = 'array'),
  -- {frequency, rules, next_dates: ["YYYY-MM-DD", ...]}
  massage jsonb not null default '{}'::jsonb check (jsonb_typeof(massage) = 'object'),
  -- {target_hours, bedtime, wake_time, rules: [text, ...]}
  sleep jsonb not null default '{}'::jsonb check (jsonb_typeof(sleep) = 'object'),
  notes text check (notes is null or char_length(notes) <= 5000),
  updated_at timestamptz default now(),
  updated_by text
);

-- 2. updated_at / updated_by are set by the database, not by the client ----------
create or replace function public.track_nutrition_plans_stamp()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid()::text, new.updated_by);
  return new;
end $$;
revoke all on function public.track_nutrition_plans_stamp() from public, anon, authenticated;

drop trigger if exists track_nutrition_plans_stamp on public.track_athlete_nutrition_plans;
create trigger track_nutrition_plans_stamp
  before insert or update on public.track_athlete_nutrition_plans
  for each row execute function public.track_nutrition_plans_stamp();

-- 3. RLS: coach-only on the table, nothing for anon ------------------------------
alter table public.track_athlete_nutrition_plans enable row level security;
revoke all on public.track_athlete_nutrition_plans from anon;

drop policy if exists "Coach full access to track_athlete_nutrition_plans" on public.track_athlete_nutrition_plans;
create policy "Coach full access to track_athlete_nutrition_plans"
  on public.track_athlete_nutrition_plans
  for all to authenticated
  using (public.track_is_coach())
  with check (public.track_is_coach());
grant select, insert, update, delete on public.track_athlete_nutrition_plans to authenticated;

-- 4. Athlete RPC: own plan + what today looks like (Cairo time) ------------------
create or replace function public.get_my_nutrition(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_id text := public.track_resolve_code(p_code);
  v_today date := public.track_cairo_today();
  v_plan jsonb;
  v_title text;
  v_massage boolean := false;
begin
  if v_id = 'RATE_LIMITED' then return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_code'); end if;

  select jsonb_build_object(
           'body_weight_kg', p.body_weight_kg,
           'targets', p.targets,
           'daily_schedule', p.daily_schedule,
           'supplements', p.supplements,
           'massage', p.massage,
           'sleep', p.sleep,
           'notes', p.notes,
           'updated_at', p.updated_at)
    into v_plan
    from public.track_athlete_nutrition_plans p
   where p.athlete_id = v_id;

  -- today's workout(s): title(s) and whether a "Sports Massage" / "Massage" drill is in it
  select string_agg(nullif(trim(w.workout_title), ''), ' / '),
         coalesce(bool_or(exists (
           select 1 from jsonb_array_elements(
             case when jsonb_typeof(w.drills) = 'array' then w.drills else '[]'::jsonb end) d
            where lower(trim(coalesce(d ->> 'title', d ->> 'name', ''))) in ('sports massage', 'massage')
         )), false)
    into v_title, v_massage
    from public.track_athlete_workouts w
   where w.athlete_id = v_id and w.workout_date = v_today;

  return jsonb_build_object(
    'ok', true,
    'today', v_today,
    'today_workout_title', v_title,
    'today_has_massage', coalesce(v_massage, false),
    'plan', v_plan
  );
end $$;

revoke all on function public.get_my_nutrition(text) from public;
grant execute on function public.get_my_nutrition(text) to anon, authenticated;

commit;

-- ============================================================================
-- Rollback (deletes every nutrition plan):
--   begin;
--   drop function if exists public.get_my_nutrition(text);
--   drop table if exists public.track_athlete_nutrition_plans;
--   drop function if exists public.track_nutrition_plans_stamp();
--   commit;
-- ============================================================================
