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
