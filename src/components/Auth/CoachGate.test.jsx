// @vitest-environment jsdom
import { useEffect } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

const fake = vi.hoisted(() => ({ current: null }));
vi.mock('../../supabaseClient', () => ({
  isRealSupabase: true,
  get supabase() { return fake.current.supabase; },
}));
import { createFakeSupabase } from '../../testing/fakeSupabase.js';
import CoachGate from './CoachGate.jsx';

const coach = (id = 'coach-1') => ({ user: { id, email: `${id}@x.test` } });
let mounts;
function Planner() {
  useEffect(() => { mounts += 1; }, []);
  return <p>PLANNER</p>;
}
const open = () => render(<CoachGate><Planner /></CoachGate>);
const authEvent = (event, session) => act(async () => { fake.current.db.authCallbacks.forEach((cb) => cb(event, session)); });

beforeEach(() => {
  mounts = 0;
  fake.current = createFakeSupabase();
  fake.current.db.session = coach();
});
afterEach(cleanup);

test('returning to the tab does not reopen the planner', async () => {
  open();
  await screen.findByText('PLANNER');
  await authEvent('SIGNED_IN', coach());
  await authEvent('TOKEN_REFRESHED', coach());
  expect(screen.queryByText('PLANNER')).not.toBeNull();
  expect(mounts).toBe(1);
});

test('returning to the tab with no internet keeps the planner open', async () => {
  open();
  await screen.findByText('PLANNER');
  fake.current.db.offline = true;
  await authEvent('SIGNED_IN', coach());
  expect(screen.queryByText('PLANNER')).not.toBeNull();
});

test('a different account is checked again', async () => {
  open();
  await screen.findByText('PLANNER');
  fake.current.db.rpcResult = { data: false, error: null };
  await authEvent('SIGNED_IN', coach('someone-else'));
  expect(await screen.findByText('This account is not the coach')).toBeTruthy();
  expect(screen.queryByText('PLANNER')).toBeNull();
});

test('signing out closes the planner', async () => {
  open();
  await screen.findByText('PLANNER');
  await authEvent('SIGNED_OUT', null);
  expect(screen.queryByText('PLANNER')).toBeNull();
  expect(screen.getByText('Coach sign-in')).toBeTruthy();
});

test('opening with no internet offers a retry instead of denying the coach', async () => {
  fake.current.db.offline = true;
  open();
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(screen.queryByText('This account is not the coach')).toBeNull();
  fake.current.db.offline = false;
  await act(async () => { retry.click(); });
  expect(await screen.findByText('PLANNER')).toBeTruthy();
});
