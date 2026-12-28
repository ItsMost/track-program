// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, test, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../supabaseClient', () => ({ supabase: { rpc: (...a) => rpc(...a) } }));

import * as api from './api';
import { listOutbox } from './outbox';
import { resetConnection } from './connection';

const CODE = 'AAAA2222';
const TODAY = '2026-12-29'; // a Tuesday
const ok = (data) => ({ data: { ok: true, ...data }, error: null, status: 200 });
const refuse = (error) => ({ data: { ok: false, error }, error: null, status: 200 });
const profile = { athlete: { id: 'a1', name: 'Test' }, today: TODAY, current_week_start: '2026-12-26' };
let server;
const online = (extra = {}) => {
  server = {
    get_my_profile: () => ok(profile),
    get_my_week: () => ok({ workouts: [{ workout_date: TODAY, workout_title: 'HIGH day', drills: [{ id: 'd1', title: 'Fly 30' }] }] }),
    get_my_drill_results: () => ok({ results: [] }),
    get_my_checkins: () => ok({ checkins: [] }),
    get_my_nutrition: () => ok({ today: TODAY, today_workout_title: 'HIGH day', today_has_massage: false, plan: null }),
    get_my_history: () => ok({ checkins: [], profile: {} }),
    submit_drill_result: (a) => ok({ result: { workout_date: a.p_date, drill_id: a.p_drill_id, result: a.p_result, rpe: a.p_rpe } }),
    submit_checkin: () => ok({ checkin: {} }),
    ...extra,
  };
  rpc.mockImplementation(async (fn, args) => server[fn](args));
};
const offline = (message = 'TypeError: Failed to fetch') =>
  rpc.mockImplementation(async () => ({ data: null, error: { message }, status: 0 }));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T12:00:00Z'));
  localStorage.clear();
  resetConnection();
  rpc.mockReset();
  online();
  await api.getMyProfile(CODE);
});
afterEach(() => vi.useRealTimers());

describe('opening without internet', () => {
  test('the week opened before is shown from the phone', async () => {
    await api.getMyWeek(CODE, '2026-12-26');
    offline();
    const week = await api.getMyWeek(CODE, '2026-12-26');
    expect(week.workouts[0].workout_title).toBe('HIGH day');
    expect(week.offline).toBe(true);
  });

  test('Safari words its offline error differently', async () => {
    offline('TypeError: Load failed');
    expect((await api.getMyProfile(CODE)).athlete.name).toBe('Test');
  });

  test('today follows the phone date, not the day the copy was saved', async () => {
    offline();
    vi.setSystemTime(new Date('2027-01-02T12:00:00Z'));
    const p = await api.getMyProfile(CODE);
    expect(p.today).toBe('2027-01-02');
    expect(p.current_week_start).toBe('2027-01-02');
  });

  test('a week that was never opened says so', async () => {
    offline();
    await expect(api.getMyWeek(CODE, '2026-12-19')).rejects.toMatchObject({ code: 'not_saved' });
  });

  test('a code that was never used on this phone does not open', async () => {
    offline();
    await expect(api.getMyProfile('BBBB3333')).rejects.toMatchObject({ code: 'network' });
  });

  test('a refused code removes the copy on the phone', async () => {
    online({ get_my_profile: () => refuse('invalid_code') });
    await expect(api.getMyProfile(CODE)).rejects.toMatchObject({ code: 'invalid_code' });
    offline();
    await expect(api.getMyProfile(CODE)).rejects.toMatchObject({ code: 'network' });
  });

  test('one online visit saves everything needed for the day', async () => {
    await api.saveForOffline(CODE, profile);
    offline();
    expect((await api.getMyWeek(CODE, '2026-12-26')).workouts).toHaveLength(1);
    expect((await api.getMyNutrition(CODE)).today_workout_title).toBe('HIGH day');
    expect((await api.getMyHistory(CODE, '2026-06-30')).offline).toBe(true);
  });

  test('the nutrition day title moves with the date', async () => {
    await api.saveForOffline(CODE, profile);
    offline();
    vi.setSystemTime(new Date('2026-12-30T12:00:00Z'));
    const n = await api.getMyNutrition(CODE);
    expect(n.today).toBe('2026-12-30');
    expect(n.today_workout_title).toBe(null);
  });
});

describe('logging without internet', () => {
  test('a result is kept on the phone, shown, then sent once', async () => {
    offline();
    const saved = await api.submitDrillResult(CODE, TODAY, 'd1', '2.95', 8);
    expect(saved.queued).toBe(true);
    expect((await api.getMyDrillResults(CODE, '2026-12-26', '2027-01-01')).results)
      .toEqual([expect.objectContaining({ drill_id: 'd1', result: '2.95', rpe: 8, pending: true })]);
    online();
    rpc.mockClear();
    expect(await api.sendOutbox(CODE)).toMatchObject({ sent: 1, left: 0 });
    expect(await api.sendOutbox(CODE)).toMatchObject({ sent: 0, left: 0 });
    const sends = rpc.mock.calls.filter(([fn]) => fn === 'submit_drill_result');
    expect(sends).toHaveLength(1);
    expect(sends[0][1]).toMatchObject({ p_date: TODAY, p_drill_id: 'd1', p_result: '2.95', p_rpe: 8 });
  });

  test('the last edit of a result wins', async () => {
    offline();
    await api.submitDrillResult(CODE, TODAY, 'd1', '2.95', 8);
    await api.submitDrillResult(CODE, TODAY, 'd1', '2.91', 9);
    expect(listOutbox('a1')).toHaveLength(1);
    expect(listOutbox('a1')[0].args).toMatchObject({ p_result: '2.91', p_rpe: 9 });
  });

  test('morning check-in and session RPE of one day are joined, zero included', async () => {
    offline();
    await api.submitCheckin(CODE, TODAY, { sleep: 4, hamstring_pain: 0 });
    await api.submitCheckin(CODE, TODAY, { session_rpe: 7 });
    expect(listOutbox('a1')).toHaveLength(1);
    expect(listOutbox('a1')[0].args).toMatchObject({ p_sleep: 4, p_hamstring_pain: 0, p_session_rpe: 7 });
    expect((await api.getMyCheckins(CODE, TODAY, TODAY)).checkins[0]).toMatchObject({ sleep: 4, session_rpe: 7 });
  });

  test('a newer direct save replaces the waiting one', async () => {
    offline();
    await api.submitDrillResult(CODE, TODAY, 'd1', 'old', 5);
    online();
    resetConnection();
    await api.submitDrillResult(CODE, TODAY, 'd1', 'new', 6);
    expect(listOutbox('a1')).toHaveLength(0);
  });

  test('an edit made while sending is not lost', async () => {
    offline();
    await api.submitDrillResult(CODE, TODAY, 'd1', 'first', 5);
    online();
    server.submit_drill_result = async () => {
      server.submit_drill_result = () => ({ data: null, error: { message: 'Failed to fetch' }, status: 0 });
      await api.submitDrillResult(CODE, TODAY, 'd1', 'second', 6);
      return ok({ result: {} });
    };
    await api.sendOutbox(CODE);
    expect(listOutbox('a1')[0].args.p_result).toBe('second');
  });

  test('an entry the server refuses is kept with the reason', async () => {
    offline();
    await api.submitDrillResult(CODE, TODAY, 'd1', '2.95', 8);
    online({ submit_drill_result: () => refuse('result_date_not_allowed') });
    expect(await api.sendOutbox(CODE)).toMatchObject({ sent: 0, left: 0, refused: 1 });
    expect(listOutbox('a1')[0]).toMatchObject({ refused: 'result_date_not_allowed' });
  });

  test('a server fault keeps the entry waiting', async () => {
    offline();
    await api.submitDrillResult(CODE, TODAY, 'd1', '2.95', 8);
    online({ submit_drill_result: () => ({ data: null, error: { message: 'boom' }, status: 500 }) });
    expect(await api.sendOutbox(CODE)).toMatchObject({ left: 1, refused: 0 });
  });

  test("another athlete's entries stay untouched on a shared phone", async () => {
    offline();
    await api.submitDrillResult(CODE, TODAY, 'd1', '2.95', 8);
    online({ get_my_profile: () => ok({ ...profile, athlete: { id: 'a2', name: 'Other' } }) });
    await api.getMyProfile('BBBB3333');
    expect(await api.sendOutbox('BBBB3333')).toMatchObject({ sent: 0 });
    expect(listOutbox('a1')).toHaveLength(1);
  });

  test('a new code for the same athlete still sends', async () => {
    offline();
    await api.submitDrillResult(CODE, TODAY, 'd1', '2.95', 8);
    online();
    await api.getMyProfile('CCCC4444');
    expect(await api.sendOutbox('CCCC4444')).toMatchObject({ sent: 1 });
  });

  test('a full phone storage is an error, never a false "saved"', async () => {
    offline();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    await expect(api.submitDrillResult(CODE, TODAY, 'd1', '2.95', 8)).rejects.toMatchObject({ code: 'network' });
    spy.mockRestore();
  });

  test('wrong values are still refused at once when online', async () => {
    online({ submit_checkin: () => refuse('value_out_of_range') });
    await expect(api.submitCheckin(CODE, TODAY, { cmj_cm: 999 })).rejects.toMatchObject({ code: 'value_out_of_range' });
    expect(listOutbox('a1')).toHaveLength(0);
  });
});
