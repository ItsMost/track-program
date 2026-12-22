# Nutrition & Recovery plans

Each athlete can have one Nutrition & Recovery plan. The coach edits it in the
planner; the athlete reads it in the portal (**Fuel** tab).

## Setup (once)
1. The earlier migrations must already be in place (`track_is_coach()`,
   `track_resolve_code()`, `track_cairo_today()`).
2. Open **SQL Editor → New query**, paste
   `supabase/migrations/20261206120000_track_nutrition_plans.sql`, click **Run**.
   It creates one table (`track_athlete_nutrition_plans`) and one function
   (`get_my_nutrition`). No existing table, row or policy changes. It is safe
   to run twice.
3. Optional: `RUN_LIVE_RLS=1 npm run test:rls` — the new table is in the
   "publishable key is blocked" checks.

## Who can see what
| Who | Access |
|---|---|
| Coach (signed in, listed in `track_coaches`) | read / write every plan (RLS policy) |
| Any other signed-in user | nothing (RLS) |
| Publishable / anon key | no table privileges |
| Athlete | only their own plan, through `get_my_nutrition(p_code)`, which checks their code |

`updated_at` and `updated_by` (the coach's auth user id) are set by a trigger.

## Coach: editing a plan
Planner → athlete menu → **View Athletic Metrics** → **Nutrition & Recovery** tab.
- Targets (including calories, fat and goal), daily schedule, supplements,
  massage, sleep and notes.
- Line breaks in a meal's foods and notes are kept: write one option per line.
- Meals and supplements: **Add**, move up/down, remove.
- **Training meal** on a meal marks it as the pre- or post-training meal
  (otherwise a label like "Pre-training snack" is recognised).
- **Copy plan from another athlete** fills the form with that athlete's plan
  (body weight, goal and massage dates stay this athlete's). Nothing is saved until
  **Save plan**.
- A supplement with details but no name blocks saving until it is named or removed.
- The estimated monthly supplement cost is the sum of each supplement's
  "Monthly cost (EGP)".

## Athlete: the Fuel tab
- **Today:** if today's workout title contains the word **HIGH**, the day is a
  HIGH day: carbs use the HIGH g/kg, calories use the HIGH kcal, and the pre-/post-training meals,
  HIGH-only meals and HIGH-day supplements are highlighted. A
  **Sports massage today** reminder shows when today's workout has a drill
  titled "Sports Massage" or "Massage" (or today is one of the planned massage dates).
- Calories, fat and the goal text show on the Today card only when they are filled in.
- Meal options written on separate lines show on separate lines.
- Below: schedule timeline, supplements, sleep, massage dates, coach notes.
- No plan yet → "Your coach hasn't set up your nutrition plan yet."

## JSON shapes
```jsonc
targets:        { "protein_g_min": 120, "protein_g_max": 150, "carbs_high_day_g_per_kg": 6, "carbs_low_day_g_per_kg": 3.5, "water_l": 3.5,
                  "kcal_high_day": 3200, "kcal_low_day": 2700, "fat_g": "70-85", "goal": "..." }
daily_schedule: [{ "time": "15:00", "label": "Pre-training snack", "foods": "...", "notes": "...", "high_day_only": false, "slot": "pre_training" }]
supplements:    [{ "name": "Caffeine", "dose": "3 mg/kg", "timing": "60 min before", "days": "high_days", "purpose": "...", "evidence": "A", "certified_required": true, "est_monthly_cost_egp": 150, "notes": "" }]
massage:        { "frequency": "every 2 weeks", "rules": "...", "next_dates": ["2026-12-10", "2026-12-24"] }
sleep:          { "target_hours": 9, "bedtime": "22:30", "wake_time": "07:30", "rules": ["..."] }
```
`fat_g` is text, so it can hold a range. Any other key found in `targets` is kept
as it is when the plan is saved.

`slot` is optional (`"pre_training"`, `"post_training"` or `null`). `days` is
`"daily"`, `"high_days"` or `"race_only"`.
