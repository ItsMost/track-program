-- ============================================================================
-- Track Lab: dated speed tests per athlete (date, timing method, valid/INVALID).
-- ----------------------------------------------------------------------------
-- Run after 20261213120000_track_drill_results.sql. New objects only; no
-- existing row changes. The PB fields on track_athletes (m100 ... m400,
-- accel_10m, fly_30m) stay as they are and are still used when an athlete has
-- no valid test for a distance.
--
-- Target paces use the latest VALID test per distance. A test run while hurt,
-- after a knock or not all-out is kept with valid = false and a reason in
-- note, so it is on record but never feeds a target.
-- Coach only (RLS); the athlete portal does not read this table.
-- ============================================================================

begin;

create table if not exists public.track_athlete_tests (
  id uuid primary key default gen_random_uuid(),
  athlete_id text not null references public.track_athletes(id) on delete cascade,
  test_date date not null,
  test_key text not null check (test_key in ('accel_10m', 'fly_30m', 'm60', 'm100', 'm150', 'm200', 'm300', 'm400')),
  value numeric(6, 2) not null check (value > 0 and value < 600),
  timing text not null default 'hand' check (timing in ('hand', 'video', 'laser', 'fat')),
  valid boolean not null default true,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists track_athlete_tests_lookup
  on public.track_athlete_tests (athlete_id, test_key, test_date desc);

alter table public.track_athlete_tests enable row level security;
revoke all on public.track_athlete_tests from anon;

drop policy if exists "Coach full access to track_athlete_tests" on public.track_athlete_tests;
create policy "Coach full access to track_athlete_tests" on public.track_athlete_tests
  for all to authenticated using (public.track_is_coach()) with check (public.track_is_coach());

commit;
