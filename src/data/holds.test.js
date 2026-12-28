import { describe, expect, it } from 'vitest';
import { calculateGymDrillLoad, getHold } from './loadModel.js';
import { fromLibraryReps, holdText, holdTotalSec, toHoldDrill, toLibraryReps, toRepsDrill } from './holds.js';

const ISO = { title: 'Straight-Knee Calf Iso', type: 'isometric_overcoming', sets: '5', percentage: 90 };
const NEW = { ...ISO, reps: '4', holdSec: '3', unit: 'sec' };

describe('getHold', () => {
  it('reads reps and seconds from their own fields', () => {
    expect(getHold(NEW)).toMatchObject({ reps: 4, sec: 3, sides: 1, missing: false });
  });
  it('still reads the old way of writing: seconds in the reps field', () => {
    expect(getHold({ ...ISO, reps: '30', unit: 'sec' })).toMatchObject({ reps: 1, sec: 30 });
    expect(getHold({ ...ISO, reps: '4x3s', unit: 'reps' })).toMatchObject({ reps: 4, sec: 3 });
    expect(getHold({ ...ISO, reps: '30-45', unit: 'sec' })).toMatchObject({ reps: 1, sec: 30 });
    expect(getHold({ ...ISO, reps: '30', unit: 'BW' })).toMatchObject({ reps: 1, sec: 30 });
    expect(getHold({ title: 'Copenhagen Plank', type: 'core_anti_rotation', reps: '20', unit: 'sec' })).toMatchObject({ reps: 1, sec: 20 });
  });
  it('reports missing seconds and never reads reps as seconds', () => {
    expect(getHold({ ...ISO, reps: '4', unit: 'reps' })).toMatchObject({ reps: 4, sec: 0, missing: true });
    expect(getHold({ ...NEW, holdSec: '' })).toMatchObject({ reps: 4, sec: 0, missing: true });
  });
  it('is null for work counted in reps, runs and jumps', () => {
    expect(getHold({ title: 'Single-Leg Calf Raise', type: 'isometric_yielding', reps: '12', unit: 'reps' })).toBeNull();
    expect(getHold({ title: 'Back Squat', type: 'strength_double_leg', reps: '5', unit: 'reps' })).toBeNull();
    expect(getHold({ title: 'RDL', type: 'strength_hamstrings_hip', reps: '8 (3s down)', unit: 'reps' })).toBeNull();
    expect(getHold({ title: 'Run', type: 'tempo_extensive', reps: '30', unit: 'sec' })).toBeNull();
    expect(getHold({ title: 'Iso switches', type: 'isometric_switch', reps: '6', unit: 'reps' })).toBeNull();
    expect(getHold(null)).toBeNull();
  });
  it('counts both sides', () => {
    expect(getHold({ ...NEW, perSide: true }).sides).toBe(2);
    expect(getHold({ ...NEW, details: 'Each leg.' }).sides).toBe(2);
    expect(getHold({ ...NEW, details: 'Each leg.', perSide: false }).sides).toBe(1);
  });
});

describe('load of holds', () => {
  const load = (d) => calculateGymDrillLoad(d).load;
  it('uses the full time under tension: 5 x 4 x 3 s = 60 s', () => {
    expect(load(NEW)).toBeCloseTo(load({ ...ISO, sets: '2', reps: '30', unit: 'sec' }), 6);
    expect(calculateGymDrillLoad(NEW).kind).toBe('isometric');
  });
  it('doubles when done on each side', () => {
    expect(load({ ...NEW, perSide: true })).toBeCloseTo(2 * load(NEW), 6);
  });
  it('counts a hold under a strength type as time, not as reps', () => {
    const d = { title: 'Split Squat Bottom', type: 'strength_single_leg', sets: '3', reps: '30', unit: 'sec', perSide: false };
    expect(load(d)).toBeCloseTo(3 * 30 * 0.2 * 0.6, 6);
  });
  it('counts a calf raise filed under isometrics as reps', () => {
    expect(calculateGymDrillLoad({ title: 'Single-Leg Calf Raise', type: 'isometric_yielding', sets: '2', reps: '12', unit: 'reps' }).kind).toBe('isolation');
  });
});

describe('writing and editing', () => {
  it('shows holds in one clear form', () => {
    expect(holdText(getHold(NEW))).toBe('4 × 3 s');
    expect(holdText(getHold({ ...ISO, reps: '30', unit: 'sec' }))).toBe('30 s');
    expect(holdText(getHold({ ...ISO, reps: '4', unit: 'reps' }))).toBe('4');
    expect(holdTotalSec({ ...NEW, perSide: true })).toBe(120);
  });
  it('moves an old hold to the new fields without changing it', () => {
    const old = { ...ISO, reps: '30', unit: 'sec', actual: 'ok' };
    const d = toHoldDrill(old);
    expect(d).toEqual({ ...old, reps: '1', holdSec: '30', unit: 'sec' });
    expect(load2(d)).toBe(load2(old));
    expect(toHoldDrill(NEW)).toBe(NEW);
  });
  it('goes back to plain reps without leaving hold fields behind', () => {
    expect(toRepsDrill({ ...NEW, kneeAngle: '90' }, 'reps')).toEqual({ ...ISO, reps: '4', unit: 'reps' });
  });
  it('keeps reps and seconds in the library, which has no seconds column', () => {
    expect(toLibraryReps(NEW)).toBe('4x3s');
    expect(toLibraryReps({ reps: '1', holdSec: '30' })).toBe('30');
    expect(toLibraryReps({ reps: '10' })).toBe('10');
    expect(fromLibraryReps({ ...ISO, reps: '4x3s', unit: 'sec' })).toMatchObject({ reps: '4', holdSec: '3' });
    const squat = { type: 'strength_double_leg', reps: '5', unit: 'reps' };
    expect(fromLibraryReps(squat)).toBe(squat);
  });
});
function load2(d) { return calculateGymDrillLoad(d).load; }
