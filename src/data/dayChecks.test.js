import { describe, it, expect } from 'vitest';
import { checkSprintDay, fastMetersByMethod, athleteAge } from './dayChecks.js';

const run = (title, type, sets, reps, distance, percentage, extra = {}) => ({ title, type, sets, reps, distance, percentage, unit: 'meters', ...extra });
const FLY = run('Fly 30m (30m build)', 'speed_max_velocity', 1, 3, 30, 100, { buildUp: 30 });
const WICKETS = run('Wickets (20m run-in)', 'speed_max_velocity', 2, 1, 40, 95);
const FULL60 = run('60m from 3-point start', 'speed_acceleration', 1, 2, 60, 100);

describe('sprint day checks', () => {
  it('counts fly zone only and flags a pure max-V day over 150 m', () => {
    const r = checkSprintDay([FLY, WICKETS, run('Extra fly', 'speed_max_velocity', 1, 2, 30, 98)]);
    expect(r.meters).toEqual({ accel: 0, maxVel: 230, sse: 0, se: 0 });
    expect(r.checks[0]).toMatchObject({ key: 'maxVel', meters: 230, max: 150, status: 'over' });
    expect(r.issues[0].short).toBe('Max velocity 230/150 m');
  });

  it('uses the ~220 m cap when max velocity is mixed with full sprints', () => {
    const r = checkSprintDay([run('In-and-Out', 'speed_max_velocity', 1, 2, 30, 100, { buildUp: 30 }), FULL60, run('50m', 'speed_acceleration', 1, 2, 50, 100)]);
    expect(r.checks).toEqual([{ key: 'mixed', label: 'Max velocity + accel / full sprints', meters: 280, min: 0, max: 220, status: 'over' }]);
  });

  it('is quiet inside the range and ignores tempo and sub-max work', () => {
    const r = checkSprintDay([
      run('Fly 30', 'speed_max_velocity', 1, 4, 30, 100),
      run('Tempo 100', 'tempo_extensive', 1, 10, 100, 70),
      run('Strides', 'speed', 1, 4, 60, 80),
    ]);
    expect(r.issues).toEqual([]);
    expect(r.meters.maxVel).toBe(120);
  });

  it('only flags "below range" for the main method of the day', () => {
    const r = checkSprintDay([run('Starts', 'speed_acceleration', 1, 3, 20, 100), run('150s', 'speed_endurance', 1, 3, 150, 96)]);
    expect(r.checks.map((c) => c.status)).toEqual(['ok', 'ok']);
    const thin = checkSprintDay([run('150', 'speed_endurance', 1, 1, 150, 96)]);
    expect(thin.issues[0]).toMatchObject({ level: 'under' });
  });

  it('caps special endurance at 600 m for athletes 20 or younger', () => {
    const drills = [run('150s', 'speed_endurance', 1, 5, 150, 96)];
    expect(checkSprintDay(drills, { birth_year: 2007 }, { year: 2026 }).issues[0].short).toBe('Special endurance 750/600 m');
    expect(checkSprintDay(drills, { birth_year: 2000 }, { year: 2026 }).issues).toEqual([]);
  });

  it('flags too many drills on a High day (10 for under-18)', () => {
    const drills = Array.from({ length: 11 }, (_, i) => ({ title: `Drill ${i}`, type: 'strength_upper', sets: 3, reps: 5 }));
    expect(checkSprintDay(drills, { birth_year: 2010 }, { isHighDay: true, year: 2026 }).issues[0].short).toBe('11/10 drills');
    expect(checkSprintDay(drills, { birth_year: 2000 }, { isHighDay: true, year: 2026 }).issues).toEqual([]);
    expect(checkSprintDay(drills, { birth_year: 2010 }, { isHighDay: false, year: 2026 }).issues).toEqual([]);
  });

  it('reads age from either birth year field', () => {
    expect(athleteAge({ birthYear: '2004' }, 2026)).toBe(22);
    expect(athleteAge({}, 2026)).toBe(null);
    expect(fastMetersByMethod([])).toEqual({ accel: 0, maxVel: 0, sse: 0, se: 0 });
  });
});
