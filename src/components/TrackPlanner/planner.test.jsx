// @vitest-environment jsdom
// Whole-planner checks that a coach's or Claude's work on a day is never lost.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const fake = vi.hoisted(() => ({ current: null }));
vi.mock('../../supabaseClient.js', () => ({
  isRealSupabase: true,
  get supabase() { return fake.current.supabase; },
}));
import { createFakeSupabase } from '../../testing/fakeSupabase.js';
import TrackFieldPlanner from './index.jsx';

const A = 'salah';
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const weekDay = (i, weeks = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7) + i + weeks * 7);
  return iso(d);
};
const SAT = weekDay(0);
const MON = weekDay(2);
const drill = (id) => ({ id, title: id, type: 'strength_double_leg', sets: '3', reps: '5', unit: 'reps' });
const row = (date, title, drills) => ({ id: `r-${date}`, athlete_id: A, workout_date: date, workout_title: title, drills });
const focus = (day) => screen.findByLabelText(`${day} session focus`);
const writes = () => fake.current.db.log.filter((l) => l.table === 'track_athlete_workouts');
const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)));
const headerButton = (icon) => document.querySelector(`header .lucide-${icon}`).closest('button');
const setOnline = (v) => Object.defineProperty(window.navigator, 'onLine', { value: v, configurable: true });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setOnline(true);
  window.innerWidth = 1400;
  window.confirm = () => true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('lastSelectedAthlete', A);
  fake.current = createFakeSupabase({
    track_athletes: [{ id: A, name: 'Salah', created_at: '2026-01-01' }],
    track_athlete_workouts: [row(SAT, 'Accel', [drill('Back Squat')]), row(MON, 'Max V', [drill('Hang Clean')])],
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('a week that fails to load is never shown as empty', async () => {
  fake.current.db.failNext = (t, op) => t === 'track_athlete_workouts' && op.type === 'select' && 'Failed to fetch';
  render(<TrackFieldPlanner />);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(screen.queryByLabelText('Saturday session focus')).toBeNull();
  fake.current.db.failNext = null;
  fireEvent.click(retry);
  expect((await focus('Saturday')).value).toBe('Accel');
});

test('editing an open page does not erase what was written elsewhere', async () => {
  render(<TrackFieldPlanner />);
  const input = await focus('Saturday');
  await waitFor(() => expect(input.value).toBe('Accel'));
  Object.assign(fake.current.day(A, SAT), { workout_title: 'By Claude', drills: [drill('Nordic')] });
  fireEvent.change(input, { target: { value: 'Accel 2' } });
  const newer = await screen.findByRole('button', { name: 'Load the newer version' }, { timeout: 3000 });
  expect(fake.current.day(A, SAT).workout_title).toBe('By Claude');
  await act(async () => { fireEvent.click(newer); });
  await waitFor(async () => expect((await focus('Saturday')).value).toBe('By Claude'));
  expect(screen.queryByRole('button', { name: 'Load the newer version' })).toBeNull();
});

test('undo rewrites only the day that changed', async () => {
  render(<TrackFieldPlanner />);
  const input = await focus('Saturday');
  await waitFor(() => expect(input.value).toBe('Accel'));
  fireEvent.change(input, { target: { value: 'Accel 2' } });
  await waitFor(() => expect(fake.current.day(A, SAT).workout_title).toBe('Accel 2'), { timeout: 3000 });
  fake.current.db.log.length = 0;
  fireEvent.click(screen.getAllByTitle('Undo (Ctrl+Z)')[0]);
  await waitFor(() => expect(fake.current.day(A, SAT).workout_title).toBe('Accel'), { timeout: 3000 });
  await wait(700);
  expect(writes().flatMap((w) => w.records.map((r) => r.workout_date))).toEqual([SAT]);
});

test('an edit made with no internet is shown as unsaved, then sent', async () => {
  render(<TrackFieldPlanner />);
  const input = await focus('Saturday');
  await waitFor(() => expect(input.value).toBe('Accel'));
  setOnline(false);
  fake.current.db.offline = true;
  fireEvent.change(input, { target: { value: 'Offline' } });
  expect(await screen.findByText(/not saved yet/i, {}, { timeout: 3000 })).toBeTruthy();
  setOnline(true);
  fake.current.db.offline = false;
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await waitFor(() => expect(fake.current.day(A, SAT).workout_title).toBe('Offline'));
  await waitFor(() => expect(screen.queryByText(/not saved yet/i)).toBeNull());
});

test('leaving the page sends a pending edit right away', async () => {
  render(<TrackFieldPlanner />);
  const input = await focus('Saturday');
  await waitFor(() => expect(input.value).toBe('Accel'));
  fireEvent.change(input, { target: { value: 'Quick' } });
  await act(async () => { window.dispatchEvent(new Event('pagehide')); await new Promise((r) => setTimeout(r, 100)); });
  expect(fake.current.day(A, SAT).workout_title).toBe('Quick');
});

test('a failed "clear day" keeps the exercises on screen and in the database', async () => {
  render(<TrackFieldPlanner />);
  await waitFor(async () => expect((await focus('Saturday')).value).toBe('Accel'));
  fake.current.db.failNext = (_t, op) => op.type === 'delete' && 'denied';
  fireEvent.click(screen.getAllByTitle('Delete Entire Day')[0]);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Clear' })); });
  expect((await focus('Saturday')).value).toBe('Accel');
  expect(fake.current.day(A, SAT)).toBeTruthy();
});

test('reopening a page the phone closed returns to the week that was open', async () => {
  fake.current.db.tables.track_athlete_workouts.push(row(weekDay(0, 1), 'Next week', []));
  const first = render(<TrackFieldPlanner />);
  await focus('Saturday');
  const next = first.container.querySelector('header .lucide-chevron-right').closest('button');
  fireEvent.click(next);
  await waitFor(async () => expect((await focus('Saturday')).value).toBe('Next week'));
  first.unmount();
  render(<TrackFieldPlanner />);
  await waitFor(async () => expect((await focus('Saturday')).value).toBe('Next week'));
});

test('a block that cannot be saved completely changes nothing', async () => {
  fake.current.db.tables.track_macro_programs = [
    { id: 'p1', program_name: 'My block', weeks: [{ title: 'Block W1', drills: { Saturday: [drill('Bench')] } }] },
  ];
  render(<TrackFieldPlanner />);
  await waitFor(async () => expect((await focus('Saturday')).value).toBe('Accel'));
  fake.current.db.failNext = (t, op) => t === 'track_athlete_workouts' && op.records?.some((r) => r.workout_date === weekDay(4)) && 'dropped';
  fireEvent.click(headerButton('library'));
  fireEvent.click(await screen.findByRole('button', { name: 'Blocks' }));
  fireEvent.change(screen.getByPlaceholderText('Search programs...'), { target: { value: 'My block' } });
  fireEvent.click(await screen.findByRole('button', { name: /Deploy to Timeline/ }));
  expect(await screen.findByText(/dropped/, {}, { timeout: 3000 })).toBeTruthy();
  expect(fake.current.day(A, SAT).workout_title).toBe('Accel');
});

test('copying a week forward stops when the following weeks cannot be checked', async () => {
  const later = weekDay(0, 1);
  fake.current.db.tables.track_athlete_workouts.push(row(later, 'Next week', [drill('Sled')]));
  render(<TrackFieldPlanner />);
  await waitFor(async () => expect((await focus('Saturday')).value).toBe('Accel'));
  fake.current.db.failNext = (t, op) => t === 'track_athlete_workouts' && op.type === 'select' && 'dropped';
  fireEvent.click(screen.getByTitle('Save Block Range (Multi-Week)'));
  fireEvent.change(screen.getByPlaceholderText(/4-Week Block/), { target: { value: 'Copy' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Range' }));
  await wait(600);
  expect(fake.current.day(A, later).workout_title).toBe('Next week');
});

test('renaming a day in the month view keeps its exercises when the read fails', async () => {
  const now = new Date();
  const inWeek = [0, 1, 2, 3, 4, 5, 6].map((i) => weekDay(i));
  const date = [1, 14, 28].map((n) => iso(new Date(now.getFullYear(), now.getMonth(), n))).find((d) => !inWeek.includes(d));
  fake.current.db.tables.track_athlete_workouts.push(row(date, 'Old title', [drill('Sled')]));
  render(<TrackFieldPlanner />);
  await waitFor(async () => expect((await focus('Saturday')).value).toBe('Accel'));
  fireEvent.click(screen.getByTitle('Open Month Calendar Overview'));
  const input = await screen.findByDisplayValue('Old title');
  fake.current.db.failNext = (t, op) => t === 'track_athlete_workouts' && op.type === 'select' && 'dropped';
  fireEvent.change(input, { target: { value: 'New title' } });
  await wait(900);
  expect(fake.current.day(A, date).drills).toHaveLength(1);
});

test('an earlier message does not cut a later one short', async () => {
  render(<TrackFieldPlanner />); // shows the "Live Sync" message for 3 s
  await waitFor(async () => expect((await focus('Saturday')).value).toBe('Accel'));
  await wait(2000);
  fireEvent.click(screen.getByTitle('Copy Current Week Parameters'));
  await wait(1500);
  expect(screen.queryByText('Full week copied')).not.toBeNull();
}, 10000);

const openDrill = async (d) => {
  fake.current.day(A, SAT).drills = [d];
  render(<TrackFieldPlanner />);
  fireEvent.click((await screen.findAllByTitle('Edit Parameters'))[0]);
};
const saved = () => fake.current.day(A, SAT).drills[0];
const saveDrill = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

test('a hold is written in separate fields', async () => {
  await openDrill({ id: 'iso', title: 'Calf Iso', type: 'isometric_overcoming', sets: '5', reps: '30', unit: 'sec', rest: '2m' });
  expect(screen.getByLabelText('Hold (seconds)').value).toBe('30');
  fireEvent.change(screen.getByLabelText('Reps per set'), { target: { value: '4' } });
  fireEvent.change(screen.getByLabelText('Hold (seconds)'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('Rest between reps (s)'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('Knee angle (°)'), { target: { value: '0' } });
  expect(screen.getByText(/60 s under tension/)).toBeTruthy();
  saveDrill();
  await waitFor(() => expect(saved()).toMatchObject({ sets: '5', reps: '4', holdSec: '3', unit: 'sec', rest: '3s / 2m', kneeAngle: '0' }), { timeout: 3000 });
});

test('changing the effort unit does not turn a hold into reps', async () => {
  await openDrill({ id: 'iso', title: 'Wall Sit', type: 'isometric_yielding', sets: '3', reps: '30', unit: 'sec', percentage: 60 });
  fireEvent.change(screen.getByDisplayValue('%'), { target: { value: 'BW' } });
  saveDrill();
  await waitFor(() => expect(saved()).toMatchObject({ reps: '1', holdSec: '30', unit: 'sec', intensityUnit: 'BW' }), { timeout: 3000 });
});

test('editing a plank keeps its seconds', async () => {
  await openDrill({ id: 'pl', title: 'Copenhagen Plank', type: 'core_anti_rotation', sets: '2', reps: '20', unit: 'sec' });
  fireEvent.change(screen.getByLabelText('Hold (seconds)'), { target: { value: '25' } });
  saveDrill();
  await waitFor(() => expect(saved()).toMatchObject({ reps: '1', holdSec: '25', unit: 'sec' }), { timeout: 3000 });
});

test('moving a hold to a strength category returns it to reps', async () => {
  await openDrill({ id: 'iso', title: 'Calf Iso', type: 'isometric_overcoming', sets: '5', reps: '4', holdSec: '3', unit: 'sec' });
  fireEvent.change(screen.getByDisplayValue('Isometric (Stability)'), { target: { value: 'strength' } });
  expect(screen.queryByLabelText('Hold (seconds)')).toBeNull();
  saveDrill();
  await waitFor(() => expect(saved()).toMatchObject({ type: 'strength_single_leg', reps: '4', unit: 'reps' }), { timeout: 3000 });
  expect(saved()).not.toHaveProperty('holdSec');
});

test('the card tells the coach when hold seconds are missing', async () => {
  fake.current.day(A, SAT).drills = [{ id: 'iso', title: 'Overcoming Iso Calf Push', type: 'isometric_overcoming', sets: '5', reps: '4', unit: 'reps' }];
  render(<TrackFieldPlanner />);
  expect(await screen.findByText('Hold seconds missing')).toBeTruthy();
});

test('a library hold keeps reps and seconds, and opens again in separate fields', async () => {
  fake.current.db.tables.track_library_drills = [{ id: 'lib1', title: 'Lib Iso', type: 'isometric_overcoming', sets: '5', reps: '30', unit: 'sec', rest: '2m' },
    // fewer than 100 drills would make the planner reload its starter library
    ...Array.from({ length: 100 }, (_, i) => ({ id: 'x' + i, title: 'Run ' + i, type: 'tempo_extensive', reps: '1' }))];
  render(<TrackFieldPlanner />);
  fireEvent.click((await screen.findAllByTitle('Toggle Exercise Library'))[0]);
  await screen.findAllByText('Lib Iso');
  fireEvent.click(screen.getAllByTitle('Edit')[0]);
  fireEvent.change(screen.getByLabelText('Reps per set'), { target: { value: '4' } });
  fireEvent.change(screen.getByLabelText('Hold (seconds)'), { target: { value: '3' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
  const lib = () => fake.current.db.tables.track_library_drills[0];
  await waitFor(() => expect(lib()).toMatchObject({ reps: '4x3s', unit: 'sec' }));
  expect(lib()).not.toHaveProperty('holdSec');
  fireEvent.click(screen.getAllByTitle('Edit')[0]);
  expect(screen.getByLabelText('Hold (seconds)').value).toBe('3');
});

test('the coach sees the program warnings of the week, not in preview', async () => {
  const lift = (percentage) => ({ ...drill('Back Squat'), percentage });
  const fly = (reps) => ({ id: 'fly', title: 'Fly 30', type: 'speed_max_velocity', sets: '1', reps, distance: '30', unit: 'meters', percentage: 100 });
  fake.current = createFakeSupabase({
    track_athletes: [{ id: A, name: 'Demo Youth', birth_year: new Date().getFullYear() - 15, created_at: '2026-01-01' }],
    track_athlete_workouts: [row(weekDay(0, -1), 'Last', [lift(80), fly('3')]), row(SAT, 'Now', [lift(85), fly('6')])],
  });
  render(<TrackFieldPlanner />);
  const box = await screen.findByRole('region', { name: 'Program checks' });
  await waitFor(() => expect(box.textContent).toContain('2 increases in one week'));
  expect(box.textContent).toContain('Under 18');
  expect(box.textContent).toContain('Lift load: Squat 80 → 85%');
  expect(box.textContent).toContain('No heavy calf work');
  expect(writes()).toEqual([]);
  fireEvent.click(document.querySelector('.lucide-eye, .lucide-eye-off').closest('button'));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Program checks' })).toBeNull());
});
