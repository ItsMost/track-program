// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const DAY = '2026-12-29';
const drills = [
  { id: 'a', title: 'Calf Iso', type: 'isometric_overcoming', sets: '5', reps: '4', holdSec: '3', unit: 'sec', percentage: 90, kneeAngle: '0', rest: '3s / 2m' },
  { id: 'b', title: 'Side Plank', type: 'core_anti_rotation', sets: '2', reps: '30', unit: 'sec' },
  { id: 'c', title: 'Back Squat', type: 'strength_double_leg', sets: '4', reps: '5', unit: 'reps', percentage: 80 },
];
vi.mock('./api', () => ({
  getMyWeek: async () => ({ workouts: [{ workout_date: DAY, workout_title: 'Gym', drills }] }),
  getMyDrillResults: async () => ({ results: [] }),
  submitDrillResult: async () => ({}),
}));
import WeekView from './WeekView.jsx';

afterEach(cleanup);

test('the athlete reads reps, seconds, effort and knee angle of a hold', async () => {
  render(<WeekView code="x" today={DAY} currentWeekStart="2026-12-26" onStartSession={() => {}} />);
  await screen.findByText('Calf Iso');
  const text = document.body.textContent;
  expect(text).toContain('5 × 4 × 3 s · Knee 0°');
  expect(text).toContain('90% effort');
  expect(text).toContain('2 × 30 s');
  expect(text).toContain('4 × 5');
});
