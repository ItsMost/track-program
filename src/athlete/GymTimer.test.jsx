// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import GymTimer from './GymTimer.jsx';

const iso = { id: 'd1', title: 'Calf Iso', type: 'isometric_overcoming', sets: '2', reps: '2', holdSec: '3', unit: 'sec', rest: '4s / 60s', perSide: false };
const start = (drills) => {
  render(<GymTimer code="x" date="2026-12-29" today="2026-12-29" drills={drills} athlete={null} onExit={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start session' }));
};
const pass = (sec) => act(() => { vi.advanceTimersByTime(sec * 1000); });

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

test('counts every hold and rest, then starts the rest between sets by itself', () => {
  start([iso]);
  fireEvent.click(screen.getByRole('button', { name: 'Start hold' }));
  expect(screen.getByText('Get ready')).toBeTruthy();
  pass(5.3);
  expect(screen.getByText('Hold 1 of 2')).toBeTruthy();
  pass(3);
  expect(screen.getByText('Relax')).toBeTruthy();
  pass(4);
  expect(screen.getByText('Hold 2 of 2')).toBeTruthy();
  pass(3);
  expect(screen.getByText('Rest')).toBeTruthy();
  expect(screen.getByText('1/2')).toBeTruthy();
  pass(61);
  expect(screen.getByRole('button', { name: 'Start hold' })).toBeTruthy();
});

test('stopping a hold returns to the same set without counting it', () => {
  start([iso]);
  fireEvent.click(screen.getByRole('button', { name: 'Start hold' }));
  pass(6);
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  expect(screen.getByRole('button', { name: 'Start hold' })).toBeTruthy();
  expect(screen.getByText('0/2')).toBeTruthy();
});

test('a normal lift has no hold countdown', () => {
  start([{ id: 'd2', title: 'Back Squat', type: 'strength_double_leg', sets: '1', reps: '5' }]);
  expect(screen.queryByRole('button', { name: 'Start hold' })).toBeNull();
});
