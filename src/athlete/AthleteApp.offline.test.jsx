// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const rpc = vi.fn();
vi.mock('../supabaseClient', () => ({ supabase: { rpc: (...a) => rpc(...a) } }));
import AthleteApp from './AthleteApp.jsx';
import { cairoToday, weekStartOf } from './cairoDate';
import { markOnline } from './connection';

const today = cairoToday();
const ok = (data) => ({ data: { ok: true, ...data }, error: null, status: 200 });
let title;
const online = (extra = {}) => rpc.mockImplementation(async (fn, a) => ({
  get_my_profile: () => ok({ athlete: { id: 'a1', name: 'Demo Runner' }, today, current_week_start: weekStartOf(today) }),
  get_my_week: () => ok({ workouts: a.p_week_start === weekStartOf(today) ? [{ workout_date: today, workout_title: title, drills: [{ id: 'd1', title: 'Fly 30', type: 'speed_max_velocity', sets: '1', reps: '4', distance: '30' }] }] : [] }),
  get_my_drill_results: () => ok({ results: [] }),
  get_my_checkins: () => ok({ checkins: [] }),
  get_my_nutrition: () => ok({ today, plan: null }),
  get_my_history: () => ok({ checkins: [], profile: {} }),
  submit_drill_result: () => ok({ result: { workout_date: today, drill_id: 'd1', result: a.p_result, rpe: a.p_rpe, updated_at: 'x' } }),
  ...extra,
}[fn]()));
const offline = () => rpc.mockImplementation(async () => ({ data: null, error: { message: 'TypeError: Load failed' }, status: 0 }));
const start = async () => { render(<AthleteApp />); await screen.findByText('Fly 30'); };
const log = async (value) => {
  fireEvent.click(await screen.findByText(/Log result|Edit result/));
  fireEvent.change(screen.getByLabelText('Result for Fly 30'), { target: { value } });
  fireEvent.click(screen.getByText('Save'));
};

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem('tracklab_athlete_code', 'AAAA2222');
  markOnline();
  title = 'Speed day';
  online();
  await start();
  await waitFor(() => expect(localStorage.getItem('tracklab_offline:AAAA2222:history')).toBeTruthy());
  cleanup();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('opens, logs and later sends by itself when internet returns', async () => {
  offline();
  await start();
  expect(await screen.findByText(/No internet/)).toBeTruthy();
  await log('3.02, 2.98');
  expect(await screen.findByText(/Waiting to send/)).toBeTruthy();
  expect(screen.getByText(/1 entry waiting/)).toBeTruthy();
  online();
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await waitFor(() => expect(screen.queryByText(/entry waiting/)).toBeNull());
  await waitFor(() => expect(screen.queryByText(/No internet/)).toBeNull());
  expect(rpc.mock.calls.filter(([fn, a]) => fn === 'submit_drill_result' && a.p_result === '3.02, 2.98').length).toBeGreaterThan(0);
});

test("the coach's new version of the week appears when internet returns", async () => {
  offline();
  await start();
  title = 'Changed by coach';
  online();
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(await screen.findByText(/Changed by coach/)).toBeTruthy();
});

test('a refused entry stays readable until the athlete removes it', async () => {
  offline();
  await start();
  await log('3.02');
  await screen.findByText(/Waiting to send/);
  online({ submit_drill_result: () => ({ data: { ok: false, error: 'result_date_not_allowed' }, error: null }) });
  await act(async () => { window.dispatchEvent(new Event('online')); });
  const box = await screen.findByText(/not accepted/i);
  expect(box.closest('div').textContent).toContain('3.02');
  expect(box.closest('div').textContent).toContain('Fly 30');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByText('Remove'));
  await waitFor(() => expect(screen.queryByText(/not accepted/i)).toBeNull());
});

test('changing the code asks first when offline, and keeps unsent entries', async () => {
  offline();
  await start();
  await log('3.02');
  await screen.findByText(/Waiting to send/);
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(screen.getByText('Change code'));
  expect(ask).toHaveBeenCalled();
  expect(screen.getByText('Fly 30')).toBeTruthy();
  ask.mockReturnValue(true);
  fireEvent.click(screen.getByText('Change code'));
  expect(await screen.findByText('Your access code')).toBeTruthy();
  expect(localStorage.getItem('tracklab_offline:AAAA2222:profile')).toBeNull();
  expect(localStorage.getItem('tracklab_outbox')).toContain('3.02');
});
