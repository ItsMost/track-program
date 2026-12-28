import { describe, expect, it } from 'vitest';
import { achillesDose, checkWeek } from './weekChecks.js';

const iso = (sets, reps, holdSec, extra = {}) => ({ title: 'Overcoming Iso Calf Push', type: 'isometric_overcoming', sets: String(sets), reps: String(reps), holdSec: String(holdSec), unit: 'sec', percentage: 90, kneeAngle: '0', ...extra });
const soleus = (sets, sec, extra = {}) => ({ title: 'Seated Soleus Isometric (heavy)', type: 'isometric_yielding', sets: String(sets), reps: String(sec), unit: 'sec', ...extra });
const squat = (percentage, sets = 4, reps = 3) => ({ title: 'Back Squat', type: 'strength_double_leg', sets, reps, unit: 'reps', percentage });
const fly = (reps) => ({ title: 'Fly 30', type: 'speed_max_velocity', sets: 1, reps, distance: 30, unit: 'meters', percentage: 100 });
const tempo = (reps) => ({ title: 'Tempo 100', type: 'tempo_extensive', sets: 1, reps, distance: 100, unit: 'meters', percentage: 65 });
const nordic = (sets, reps) => ({ title: 'Nordic Hamstring Curl', type: 'strength_hamstrings_knee', sets, reps, unit: 'reps' });
const drop = (sets) => ({ title: 'Drop Jump 30 cm', type: 'plyo_fast_ssc', sets, reps: 5, unit: 'contacts' });
const day = (...drills) => ({ title: 'HIGH', drills });
const adult = { birth_year: 2000 };
const run = (days, opts = {}) => checkWeek({ days, athlete: adult, weekStart: '2026-12-26', ...opts });
const keys = (r) => r.warnings.map((w) => w.key);
const enough = [soleus(4, 30), iso(3, 4, 3)];

describe('Achilles dose', () => {
  it('adds seconds per leg, not both legs together', () => {
    const d = achillesDose([day(iso(5, 4, 3, { perSide: true })), day(iso(5, 4, 3)), day(iso(5, 4, 3))]);
    expect(d).toMatchObject({ seconds: 180, shortSeconds: 180 });
  });
  it('counts heavy slow raises at 3 s a rep and skips light, easy and other holds', () => {
    const raise = (details) => ({ title: 'Seated Soleus Raise', type: 'strength_single_leg', sets: 4, reps: 10, unit: 'reps', details });
    expect(achillesDose([day(raise('Heavy, 3 s down'))]).seconds).toBe(120);
    expect(achillesDose([day(raise('Easy pump'))]).seconds).toBe(0);
    expect(achillesDose([day(
      iso(5, 4, 3, { percentage: 50 }),
      { ...soleus(3, 30), title: 'Heel Raise Hold - LIGHT (bodyweight)' },
      { ...soleus(3, 30), title: 'Copenhagen Plank' },
      { title: 'Calf stretch', type: 'mobility_recovery', sets: 2, reps: 60, unit: 'sec' },
    )]).seconds).toBe(0);
  });
  it('warns above 180 s of short 90% holds, not for long holds', () => {
    expect(keys(run([day(fly(3), iso(6, 4, 3)), day(iso(6, 4, 3)), day(iso(5, 4, 3, { kneeAngle: '90' }))]))).toContain('tendon-over');
    expect(keys(run([day(fly(3), soleus(4, 30)), day(soleus(4, 30)), day(iso(1, 4, 3))]))).not.toContain('tendon-over');
  });
  it('warns when there is none, or less than the maintenance dose', () => {
    expect(keys(run([day(fly(3)), day(tempo(10))]))).toEqual(['tendon-none']);
    expect(keys(run([day(fly(3), iso(3, 4, 3))]))).toContain('tendon-low');
  });
  it('accepts half the maintenance dose in a deload or race week', () => {
    const w = [day(fly(3), iso(2, 4, 3), iso(2, 4, 3, { kneeAngle: '90' }))];
    expect(keys(run(w))).toContain('tendon-low');
    expect(keys(run([{ ...w[0], title: 'WEEK 4 - DELOAD | HIGH' }]))).not.toContain('tendon-low');
  });
  it('is quiet for an empty week and a week with no running or jumping', () => {
    expect(run([day()]).warnings).toEqual([]);
    expect(run([day({ title: 'Bench', type: 'strength_upper', sets: 3, reps: 5 })]).warnings).toEqual([]);
  });
  it('names the missing knee position only when every calf drill is known', () => {
    expect(run([day(fly(3), soleus(4, 30))]).warnings[0]).toMatchObject({ key: 'tendon-knee', level: 'note' });
    expect(keys(run([day(fly(3), ...enough)]))).toEqual([]);
    expect(keys(run([day(fly(3), soleus(3, 30), { ...soleus(3, 30), title: 'Heavy Calf Isometric' })]))).toEqual([]);
  });
  it('says when the seconds of a calf hold are missing', () => {
    const r = run([day(fly(3), ...enough, iso(3, 4, ''))]);
    expect(r.warnings[0]).toMatchObject({ key: 'tendon-seconds' });
  });
});

describe('youth lifts above 80%', () => {
  const youth = (year, pct, weekStart = '2026-12-26') => checkWeek({ days: [day(squat(pct), ...enough)], athlete: { birth_year: year }, weekStart }).warnings;
  it('flags an under-18 above 80%, not at 80%', () => {
    expect(youth(2010, 85)[0]).toMatchObject({ key: 'youth-lift', level: 'over' });
    expect(youth(2010, 85)[0].text).toMatch(/Back Squat.*85%/);
    expect(youth(2010, 80)).toEqual([]);
    expect(youth(2000, 90)).toEqual([]);
  });
  it('is softer when the birth year alone cannot tell (may still be 17)', () => {
    expect(youth(2009, 85, '2027-01-02')[0]).toMatchObject({ key: 'youth-lift', level: 'note' });
    expect(youth(2008, 85, '2027-01-02')).toEqual([]);
  });
  it('uses the year of the day, not of the week start', () => {
    const days = Array.from({ length: 7 }, (_, i) => day(...(i === 2 ? [squat(85)] : [])));
    // 28 Dec 2026: 17 for sure
    expect(checkWeek({ days, athlete: { birth_year: 2009 }, weekStart: '2026-12-26' }).warnings[0].level).toBe('over');
  });
  it('covers cleans and ignores accessories', () => {
    const w = (d) => checkWeek({ days: [day(d)], athlete: { birth_year: 2010 }, weekStart: '2026-12-26' }).warnings.map((x) => x.key);
    expect(w({ ...squat(85), title: 'Hang Clean' })).toContain('youth-lift');
    expect(w({ ...squat(85), title: 'Bulgarian Split Squat' })).not.toContain('youth-lift');
  });
});

describe('more than one increase in a week', () => {
  const base = [day(fly(4), squat(80), nordic(2, 4), ...enough), day(tempo(15))];
  const next = (...days) => run(days, { history: [base] }).warnings.find((w) => w.key === 'progress');
  it('is quiet for one increase', () => {
    expect(next(day(fly(4), squat(82.5, 3, 3), nordic(2, 4), ...enough), day(tempo(15)))).toBeUndefined();
  });
  it('lists every increase with the old and new number', () => {
    const w = next(day(fly(5), squat(85), nordic(3, 5), ...enough), day(tempo(15)));
    expect(w.items).toEqual(['Fast metres 120 → 150 m', 'Lift load: Squat 80 → 85%', 'Nordics 8 → 15 reps']);
  });
  it('counts squat and clean going up together as one increase', () => {
    const clean = (pct) => ({ ...squat(pct), title: 'Hang Clean' });
    const w = run([day(fly(5), squat(82.5), clean(80), ...enough)], { history: [[day(fly(4), squat(80), clean(75), ...enough)]] }).warnings;
    expect(w[0].items).toEqual(['Fast metres 120 → 150 m', 'Lift load: Squat 80 → 82.5%, Clean 75 → 80%']);
  });
  it('does not compare a loaded jump with the heavy lift', () => {
    const bar = (title, pct) => ({ ...squat(pct), title });
    expect(run([day(fly(5), bar('Trap Bar Deadlift', 80), ...enough)], { history: [[day(fly(4), bar('Trap Bar Jump', 25), ...enough)]] }).warnings).toEqual([]);
  });
  it('does not read missing hold seconds in an older week as an increase', () => {
    expect(run([day(fly(5), ...enough)], { history: [[day(fly(4), soleus(1, 30), iso(3, 4, ''))]] }).warnings).toEqual([]);
  });
  it('ignores small changes', () => {
    expect(next(day(fly(4), squat(81), nordic(2, 4), ...enough), day(tempo(16)))).toBeUndefined();
  });
  it('counts a first drop-jump exposure as an increase', () => {
    expect(next(day(fly(5), squat(80), nordic(2, 4), drop(3), ...enough), day(tempo(15))).items).toContain('High-impact contacts 0 → 15');
  });
  it('compares with the best of the last 3 weeks, so a return from a deload is quiet', () => {
    const light = [day(fly(2), squat(75, 2, 2), ...enough), day(tempo(8))];
    expect(run(base, { history: [base, light] }).warnings).toEqual([]);
  });
  it('needs a trained week before it', () => {
    expect(run(base, { history: [null, [day()]] }).warnings).toEqual([]);
  });
});
