-- ============================================================================
-- Track Lab: coaching profile fields on track_athletes.
-- ----------------------------------------------------------------------------
-- Run after 20261213150000_track_athlete_tests.sql. Adds nullable columns
-- only; no existing value changes. The athlete portal RPCs return named
-- fields, so none of these reach the athlete.
--
--   main_event / second_event : e.g. '100m', '400m', 'Long jump'
--   sex                       : 'male' | 'female'
--   profile_type              : 'unknown' | 'speed' | 'balanced' | 'endurance'
--   profile_type_date         : date of the tests the type is based on
--   training_status           : 'normal' | 'returning' | 'detrained'
--   status_note               : injury type/side/date, current pain, cleared by
--   races                     : [{ "date": "2027-02-14", "name": "...", "priority": "A"|"B"|"C" }]
-- ============================================================================

begin;

alter table public.track_athletes
  add column if not exists main_event text check (main_event is null or char_length(main_event) <= 40),
  add column if not exists second_event text check (second_event is null or char_length(second_event) <= 40),
  add column if not exists sex text check (sex is null or sex in ('male', 'female')),
  add column if not exists profile_type text check (profile_type is null or profile_type in ('unknown', 'speed', 'balanced', 'endurance')),
  add column if not exists profile_type_date date,
  add column if not exists training_status text check (training_status is null or training_status in ('normal', 'returning', 'detrained')),
  add column if not exists status_note text check (status_note is null or char_length(status_note) <= 500),
  add column if not exists races jsonb not null default '[]'::jsonb check (jsonb_typeof(races) = 'array');

commit;
