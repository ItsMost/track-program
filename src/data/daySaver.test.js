import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFakeSupabase } from '../testing/fakeSupabase.js';
import { createDaySaver } from './daySaver.js';

const A = 'salah';
const D = '2026-12-30';
const drill = (id, extra = {}) => ({ id, title: id, sets: '3', ...extra });
const row = (title, drills, date = D) => ({ id: `r-${date}`, athlete_id: A, workout_date: date, workout_title: title, drills });
const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
};
let fake, storage, online;
const make = () => createDaySaver({ supabase: fake.supabase, storage, isOnline: () => online });

beforeEach(() => {
  vi.useFakeTimers();
  online = true;
  storage = memory();
  fake = createFakeSupabase({ track_athlete_workouts: [row('High', [drill('squat')])] });
});
afterEach(() => vi.useRealTimers());

test('a failed read is an error, never an empty week', async () => {
  fake.db.offline = true;
  await expect(make().loadDays(A, [D])).rejects.toThrow('Failed to fetch');
});

test('quick edits to one day are written once, latest version', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  s.queue(A, D, { title: 'H', drills: [drill('squat')] });
  s.queue(A, D, { title: 'Hi', drills: [drill('squat')] });
  await vi.advanceTimersByTimeAsync(600);
  expect(fake.db.log).toHaveLength(1);
  expect(fake.day(A, D).workout_title).toBe('Hi');
  expect(s.getState()).toEqual({ unsaved: [], conflicts: [] });
});

test('an edit does not overwrite a day changed elsewhere', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  Object.assign(fake.day(A, D), { workout_title: 'By Claude', drills: [drill('nordic')] });
  s.queue(A, D, { title: 'Mine', drills: [drill('squat')] });
  await s.flushAll();
  expect(fake.day(A, D).workout_title).toBe('By Claude');
  expect(s.getState().conflicts).toEqual([{ key: `${A}|${D}`, athleteId: A, date: D }]);
});

test('keeping my version after a conflict writes it', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  fake.day(A, D).workout_title = 'By Claude';
  s.queue(A, D, { title: 'Mine', drills: [] });
  await s.flushAll();
  await s.resolve(`${A}|${D}`, 'mine');
  expect(fake.day(A, D).workout_title).toBe('Mine');
  expect(s.getState().conflicts).toEqual([]);
});

test('taking the newer version drops my edit and allows new edits', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  fake.day(A, D).workout_title = 'By Claude';
  s.queue(A, D, { title: 'Mine', drills: [] });
  await s.flushAll();
  const day = await s.resolve(`${A}|${D}`, 'theirs');
  expect(day).toEqual({ title: 'By Claude', drills: [drill('squat')] });
  s.queue(A, D, { ...day, title: 'By Claude 2' });
  await s.flushAll();
  expect(fake.day(A, D).workout_title).toBe('By Claude 2');
});

test('saving twice in a row is not seen as a conflict (jsonb key order)', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  s.queue(A, D, { title: 'One', drills: [drill('a', { percentage: 90, rest: undefined })] });
  await s.flushAll();
  s.queue(A, D, { title: 'Two', drills: [drill('a', { percentage: 90 })] });
  await s.flushAll();
  expect(fake.day(A, D).workout_title).toBe('Two');
});

test('a failed save is kept and sent when the internet returns', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  fake.db.offline = true;
  s.queue(A, D, { title: 'Offline edit', drills: [] });
  expect(await s.flushAll()).toBe(false);
  expect(s.getState().unsaved).toHaveLength(1);
  fake.db.offline = false;
  await vi.advanceTimersByTimeAsync(16000);
  expect(fake.day(A, D).workout_title).toBe('Offline edit');
  expect(s.getState().unsaved).toEqual([]);
});

test('an unsaved edit survives closing the page, still protected against newer changes', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  fake.db.offline = true;
  s.queue(A, D, { title: 'Before closing', drills: [] });
  await s.flushAll();
  s.stop();
  fake.db.offline = false;
  const reopened = make();
  expect((await reopened.loadDays(A, [D]))[D].title).toBe('Before closing');
  fake.day(A, D).workout_title = 'By Claude';
  await reopened.flushAll();
  expect(fake.day(A, D).workout_title).toBe('By Claude');
  expect(reopened.getState().conflicts).toHaveLength(1);
});

test('a save whose reply was lost does not conflict with itself', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  fake.db.loseReplies = true;
  s.queue(A, D, { title: 'v1', drills: [] });
  await s.flushAll();
  fake.db.loseReplies = false;
  s.queue(A, D, { title: 'v2', drills: [] });
  await s.flushAll();
  expect(fake.day(A, D).workout_title).toBe('v2');
  expect(s.getState().conflicts).toEqual([]);
});

test('replaceDays writes every day in one request', async () => {
  const s = make();
  const dates = [D, '2026-12-31'];
  await s.loadDays(A, dates);
  await s.replaceDays(A, dates.map((date) => ({ date, title: 'Block', drills: [drill(date)] })));
  expect(fake.db.log).toHaveLength(1);
  expect(fake.day(A, '2026-12-31').workout_title).toBe('Block');
});

test('replaceDays and deleteDays refuse a day changed since it was seen', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  fake.day(A, D).workout_title = 'By Claude';
  await expect(s.replaceDays(A, [{ date: D, title: 'Block', drills: [] }])).rejects.toThrow(/changed/);
  await expect(s.deleteDays(A, [D])).rejects.toThrow(/changed/);
  expect(fake.day(A, D).workout_title).toBe('By Claude');
});

test('peekDays shows the server without weakening protection of the open week', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  fake.day(A, D).workout_title = 'By Claude';
  const seen = await s.peekDays(A, [D]);
  expect(seen[D].title).toBe('By Claude');
  s.queue(A, D, { title: 'Mine', drills: [] });
  await s.flushAll();
  expect(fake.day(A, D).workout_title).toBe('By Claude');
});

test('deleteDays reports a failure and keeps the days', async () => {
  const s = make();
  await s.loadDays(A, [D]);
  fake.db.failNext = (_t, op) => op.type === 'delete' && 'denied';
  await expect(s.deleteDays(A, [D])).rejects.toThrow('denied');
  expect(fake.day(A, D)).toBeTruthy();
});

test('renaming a day outside the open week never touches its exercises', async () => {
  const s = make();
  s.queueTitle(A, D, 'Renamed');
  await vi.advanceTimersByTimeAsync(1200);
  expect(fake.day(A, D)).toMatchObject({ workout_title: 'Renamed', drills: [drill('squat')] });

  const onError = vi.fn();
  fake.db.failNext = (_t, op) => op.type === 'select' && 'read failed';
  s.queueTitle(A, D, 'Again', onError);
  await vi.advanceTimersByTimeAsync(1200);
  fake.db.failNext = null;
  await vi.advanceTimersByTimeAsync(20000);
  expect(onError).toHaveBeenCalled();
  expect(fake.day(A, D).drills).toEqual([drill('squat')]);
});

test('works with the local demo database (no Supabase project)', async () => {
  vi.useRealTimers();
  vi.stubGlobal('localStorage', storage);
  vi.stubEnv('VITE_SUPABASE_URL', '');
  vi.resetModules();
  const { supabase, isRealSupabase } = await import('../supabaseClient.js');
  expect(isRealSupabase).toBeFalsy();
  const s = createDaySaver({ supabase, storage: memory(), isOnline: () => true });
  await s.loadDays(A, [D]);
  await s.replaceDays(A, [{ date: D, title: 'Demo', drills: [] }]);
  expect((await s.loadDays(A, [D]))[D].title).toBe('Demo');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('a browser that wrongly reports "offline" can still load and save', async () => {
  online = false;
  const s = make();
  expect((await s.loadDays(A, [D]))[D].title).toBe('High');
  s.queue(A, D, { title: 'Saved', drills: [] });
  expect(await s.flushAll()).toBe(true);
  expect(fake.day(A, D).workout_title).toBe('Saved');
});
