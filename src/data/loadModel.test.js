import { describe, it, expect } from 'vitest';
import {
  calculateSessionBiometrics,
  calculateGymDrillLoad,
  getWeekLoadStatus,
  calculateWeekLoad,
  parseCount,
  isMainLift,
  classifySprintDistance,
  getIntensityBand,
  weightedMeters,
  addMeterBands,
  emptyMeterBands,
  classifyContactIntensity,
  contactTagFromDetails,
  classifyPlyoContacts,
} from './loadModel.js';
import { SAMPLE_WEEK } from './__fixtures__/sampleWeek.js';

const load = (drills) => calculateSessionBiometrics(drills).totalVolumeScore;


const FLYS = { title: 'Flying Sprints 20m', type: 'speed_max_velocity', sets: '3', reps: '1', distance: '20', percentage: 95, unit: 'meters' };
const SQUAT = { title: 'Barbell Back Squat', type: 'strength_double_leg', sets: '4', reps: '4', percentage: 75, unit: 'reps' };
const TIBIALIS = { title: 'Tibialis Raises', type: 'strength_single_leg', sets: '2', reps: '15', unit: 'reps' };
const SOLEUS_ISO = { title: 'Soleus Isometric Hold', type: 'isometric', sets: '3', reps: '30', unit: 'sec', percentage: 60 };

describe('parseCount', () => {
  it('reads plain, multiplied and ranged values', () => {
    expect(parseCount('4')).toBe(4);
    expect(parseCount('2x15')).toBe(30);
    expect(parseCount('8-10')).toBe(8);
    expect(parseCount('30s')).toBe(30);
    expect(parseCount('')).toBe(0);
    expect(parseCount(null)).toBe(0);
    expect(parseCount(12)).toBe(12);
  });
});

describe('sanity targets', () => {
  it('3x20 m flys @95% is in the same range as 4x4 back squat @75%', () => {
    const flys = load([FLYS]);
    const squat = load([SQUAT]);
    expect(flys).toBeGreaterThan(0);
    const ratio = squat / flys;
    expect(ratio).toBeGreaterThanOrEqual(0.67);
    expect(ratio).toBeLessThanOrEqual(1.5);
  });

  it('2x15 tibialis raises are < 25% of the flys', () => {
    expect(load([TIBIALIS])).toBeLessThan(0.25 * load([FLYS]));
  });

  it('isometric holds use hold time, not seconds-as-reps', () => {
    const iso = load([SOLEUS_ISO]);
    expect(iso).toBeLessThan(0.25 * load([FLYS]));
    expect(calculateGymDrillLoad(SOLEUS_ISO).kind).toBe('isometric');
  });

  it('core / mobility stay ~0', () => {
    const core = calculateSessionBiometrics([
      { title: 'Plank Hold on Ball', type: 'core_anti_extension', sets: '3', reps: '60', unit: 'sec' },
      { title: 'Deadbugs', type: 'core_anti_extension', sets: '3', reps: '12' },
      { title: 'Leg Swings', type: 'mobility_warmup', sets: '2', reps: '10' },
    ]);
    expect(core.totalVolumeScore).toBeLessThanOrEqual(3);
    expect(core.trackLoad).toBe(0);
  });

  it('a high sprint/jump day scores a higher CNS level than a gym-accessory-only day', () => {
    const rank = { Rest: 0, Low: 1, Med: 2, High: 3 };
    const monday = calculateSessionBiometrics(SAMPLE_WEEK.Monday);
    const accessoryDay = calculateSessionBiometrics(
      SAMPLE_WEEK.Thursday.filter((d) => !d.type.startsWith('plyo'))
    );
    expect(rank[monday.cnsLevel]).toBeGreaterThan(rank[accessoryDay.cnsLevel]);
    expect(monday.cnsScore).toBeGreaterThan(accessoryDay.cnsScore);
  });

  it('an upper-body accessory day scores below a high-CNS sprint day', () => {
    const upper = load(SAMPLE_WEEK.Tuesday.filter((d) => d.type === 'strength_upper'));
    expect(upper).toBeLessThan(load(SAMPLE_WEEK.Wednesday));
  });
});

describe('follow-up calibration', () => {
  const HIP_THRUST = { title: 'Barbell Hip Thrust', type: 'strength_double_leg', sets: '3', reps: '10', unit: 'reps' };

  it('3x10 hip thrust (no %) is 40-50% of 4x4 back squat @75%', () => {
    const ratio = load([HIP_THRUST]) / load([SQUAT]);
    expect(ratio).toBeGreaterThanOrEqual(0.4);
    expect(ratio).toBeLessThanOrEqual(0.5);
  });

  it('isolation work stays low (tibialis, calf) and isometrics/core stay low', () => {
    expect(load([TIBIALIS])).toBeLessThan(0.25 * load([FLYS]));
    expect(load([SOLEUS_ISO])).toBeLessThan(0.25 * load([FLYS]));
  });

  it("a normal high day (Saturday) scores 70-85 CNS, not the 100 cap", () => {
    const sat = calculateSessionBiometrics(SAMPLE_WEEK.Saturday);
    expect(sat.cnsScore).toBeGreaterThanOrEqual(70);
    expect(sat.cnsScore).toBeLessThanOrEqual(85);
    expect(sat.cnsLevel).toBe('High');
  });

  it('max-velocity work has the highest CNS cost per meter', () => {
    const perMeter = (d) => calculateSessionBiometrics([d]).cnsLoad / (parseCount(d.sets) * parseCount(d.reps) * parseCount(d.distance));
    const flys95 = perMeter(FLYS);
    const accel100 = perMeter({ title: '20m Acceleration', type: 'speed_acceleration', sets: '1', reps: '2', distance: '20', percentage: 100 });
    const sled100 = perMeter({ title: 'Sled Sprints', type: 'speed_resisted', sets: '2', reps: '2', distance: '15', percentage: 100 });
    const se95 = perMeter({ title: '150m Speed Endurance', type: 'speed_endurance', sets: '1', reps: '2', distance: '150', percentage: 95 });
    expect(flys95).toBeGreaterThan(accel100);
    expect(flys95).toBeGreaterThan(sled100);
    expect(flys95).toBeGreaterThan(se95);
  });

  it('flys + 40 contacts + hang clean scores at least the CNS of sled + 100 m accel + back squat', () => {
    const mon = SAMPLE_WEEK.Monday;
    const flysDay = calculateSessionBiometrics([
      mon.find((d) => d.title.startsWith('Flying')),
      ...mon.filter((d) => /pop-up|short-approach|hurdle|bounding/i.test(d.title)),
      mon.find((d) => d.title === 'Hang Clean'),
    ]);
    expect(flysDay.totalContacts).toBe(40);
    const sledDay = calculateSessionBiometrics(
      SAMPLE_WEEK.Saturday.filter((d) => /sled|acceleration|back squat/i.test(d.title))
    );
    expect(sledDay.accelMeters + 0).toBeGreaterThanOrEqual(100);
    expect(flysDay.cnsScore).toBeGreaterThanOrEqual(sledDay.cnsScore);
  });

  it('100 is reserved for an extreme day (double Saturday)', () => {
    const extreme = calculateSessionBiometrics([...SAMPLE_WEEK.Saturday, ...SAMPLE_WEEK.Saturday]);
    expect(extreme.cnsScore).toBe(100);
  });

  it('weeks without saved exercises (null) do not count as history', () => {
    const s = getWeekLoadStatus(2000, [null, 1900, null, 2100]);
    expect(s.status).toBe('baseline');
    expect(s.ratio).toBeNull();
    expect(s.weeksOfHistory).toBe(2);
    expect(getWeekLoadStatus(2000, [null, null, null, null]).label).toBe('Building baseline');
  });
});

describe('track / gym split', () => {
  it('puts runs, plyos and jumps in track and lifts in gym', () => {
    const sat = calculateSessionBiometrics(SAMPLE_WEEK.Saturday);
    expect(sat.trackLoad).toBeGreaterThan(0);
    expect(sat.gymLoad).toBeGreaterThan(0);
    expect(sat.trackLoad + sat.gymLoad).toBe(sat.totalVolumeScore);
  });

  it('in the sample week, track load is larger than gym load', () => {
    const week = calculateWeekLoad(Object.values(SAMPLE_WEEK));
    expect(week.track).toBeGreaterThan(week.gym);
    expect(week.total).toBe(week.track + week.gym);
  });

  it('approach / rhythm runs without takeoff are runs, not contacts', () => {
    const run = calculateSessionBiometrics([SAMPLE_WEEK.Wednesday[2]]);
    expect(run.totalContacts).toBe(0);
    expect(run.trackLoad).toBeGreaterThan(0);
  });

  it('only main lifts with a % count at full weight', () => {
    expect(isMainLift(SQUAT)).toBe(true);
    expect(isMainLift({ ...SQUAT, percentage: '' })).toBe(false);
    expect(isMainLift({ title: 'Bulgarian Split Squat', percentage: 75 })).toBe(false);
    expect(isMainLift({ title: 'Romanian Deadlift (RDL)', percentage: 70 })).toBe(false);
    expect(isMainLift({ title: 'Incline Bench Press', percentage: 70 })).toBe(false);
    expect(isMainLift({ title: 'Trap Bar Deadlift (High Force)', percentage: 80 })).toBe(true);
    expect(isMainLift({ title: 'Hang Clean', percentage: 75 })).toBe(true);
    expect(isMainLift({ title: 'Bench Press', percentage: 75 })).toBe(true);
  });
});

describe('old saved data', () => {
  it('reads meters stored in reps when unit is "meters" and there is no distance', () => {
    const bio = calculateSessionBiometrics([
      { title: '60m Max Velocity Sprints', type: 'speed', sets: '2', reps: '60', unit: 'meters', percentage: 100 },
    ]);
    expect(bio.totalSprintMeters).toBe(120);
    expect(bio.trackLoad).toBeGreaterThan(0);
  });

  it('handles missing percentages without crashing', () => {
    const bio = calculateSessionBiometrics([
      { title: 'Sprint', type: 'speed', sets: '3', reps: '1', distance: '30' },
      { title: 'Squat', type: 'strength', sets: '3', reps: '5' },
      { title: 'Unknown', type: 'physical', sets: '1', reps: '1' },
      null,
    ]);
    expect(Number.isFinite(bio.totalVolumeScore)).toBe(true);
    expect(bio.totalVolumeScore).toBeGreaterThan(0);
  });
});

describe('week label (acute:chronic)', () => {
  const sampleTotal = calculateWeekLoad(Object.values(SAMPLE_WEEK)).total;

  it('the sample week is NOT labelled peak / spike, with or without history', () => {
    expect(getWeekLoadStatus(sampleTotal, []).status).toBe('baseline');
    const s = getWeekLoadStatus(sampleTotal, [sampleTotal, sampleTotal * 0.95, sampleTotal * 1.05, sampleTotal]);
    expect(s.status).toBe('normal');
  });

  it('shows "Building baseline" with fewer than 3 weeks of history', () => {
    const s = getWeekLoadStatus(2000, [1800, 0, 0, 1900]);
    expect(s.status).toBe('baseline');
    expect(s.label).toBe('Building baseline');
    expect(s.ratio).toBeNull();
  });

  it('applies the ratio bands', () => {
    const hist = [1000, 1000, 1000, 1000];
    expect(getWeekLoadStatus(700, hist).status).toBe('low');
    expect(getWeekLoadStatus(1000, hist).status).toBe('normal');
    expect(getWeekLoadStatus(1300, hist).status).toBe('normal');
    expect(getWeekLoadStatus(1400, hist).status).toBe('high');
    expect(getWeekLoadStatus(1600, hist).status).toBe('spike');
    expect(getWeekLoadStatus(1600, hist).isWarning).toBe(true);
  });
});

describe('contact intensity', () => {
  const c = (title, type = 'plyo_fast_ssc', details = '', extra = {}) => classifyContactIntensity({ title, type, details, ...extra });

  it('reads titles from the live library', () => {
    expect(c('Ankle Pogo Hops (in place)')).toBe('low');
    expect(c('Pogo Hops Front on Box', 'plyometrics')).toBe('low');
    expect(c('Single-Leg Pogo Hops')).toBe('med');
    expect(c('Hurdle Hops (40 cm)')).toBe('med');
    expect(c('Alternate Leg Bounding', 'plyometrics')).toBe('med');
    expect(c('Standing Broad Jump', 'plyo_slow_ssc')).toBe('med');
    expect(c('Double-Leg Broad Jump to Sand Pit', 'long_jump')).toBe('med');
    expect(c('CMJ Test (OVR Jump)', 'plyo_slow_ssc')).toBe('med');
    expect(c('Drop Jumps (30cm)')).toBe('high');
    expect(c('Depth Drop to Broad Jump', 'plyometrics')).toBe('high');
    expect(c('Single-Leg Hurdle Hops', 'plyometrics')).toBe('high');
    expect(c('Pop-Up Takeoff from 4 Strides', 'long_jump_takeoff')).toBe('high');
    expect(c('Triple Jump - Short Approach (6-8 Strides)', 'triple_jump')).toBe('high');
    expect(c('Standing Hop-Step-Jump into Pit', 'triple_jump')).toBe('med');
  });

  it('counts full-approach take-offs on their own, not 10-stride ones', () => {
    expect(c('Full-Approach Long Jump', 'long_jump')).toBe('full');
    expect(c('Full-Approach Triple Jump', 'jumps')).toBe('full');
    expect(c('Full Approach from 10 Strides', 'long_jump_approach')).toBe('high');
    expect(c('Full Jump from 6-Stride Approach', 'long_jump_approach')).toBe('high');
  });

  it("uses the coach's tag in the details, then the drill field", () => {
    expect(c('Mini Hurdle Hops (30 cm, rebound)', 'plyo_fast_ssc', '[HIGH] 5 hurdles in a row')).toBe('high');
    expect(c('Single-Leg Lateral Hop + Stick', 'plyo_slow_ssc', 'MED. Each leg')).toBe('med');
    expect(c('Hurdle Hops (double-leg, 50cm)', 'plyo_fast_ssc', 'MED-HIGH. Stiff')).toBe('high');
    expect(c('Pogo Jumps', 'plyo_fast_ssc', 'Low contacts. Stiff ankles')).toBe('low');
    expect(c('Landing Drill: Standing Jump to Mat', 'plyo_slow_ssc', 'LOW-MED. Legs extend')).toBe('med');
    expect(c('Drop Jumps (20cm)', 'plyo_fast_ssc', '[HIGH]', { contactIntensity: 'med' })).toBe('med');
    expect(contactTagFromDetails('Stiff ankles, minimal GCT')).toBe(null);
  });

  it('splits a session into bands and keeps total contacts unchanged', () => {
    const drills = [
      { title: 'Ankle Pogo Hops', type: 'plyo_fast_ssc', sets: 2, reps: 10, unit: 'contacts' },
      { title: 'Alternate Leg Bounding', type: 'plyo_slow_ssc', sets: 3, reps: 8, unit: 'contacts' },
      { title: 'Drop Jumps (30cm)', type: 'plyo_fast_ssc', sets: 2, reps: 5, unit: 'contacts' },
      { title: 'Full-Approach Long Jump', type: 'long_jump', sets: 1, reps: 4 },
    ];
    const bio = calculateSessionBiometrics(drills);
    expect(bio.contactBands).toEqual({ low: 20, med: 24, high: 10 });
    expect(bio.fullApproachJumps).toBe(4);
    expect(bio.totalContacts).toBe(20 + 24 + 10 + 4);
  });
});

describe('intensity bands', () => {
  it('maps % to bands with 85 and 95 in the upper band', () => {
    expect(getIntensityBand(65)).toBe('lt70');
    expect(getIntensityBand(70)).toBe('b70_85');
    expect(getIntensityBand(84.9)).toBe('b70_85');
    expect(getIntensityBand(85)).toBe('b85_95');
    expect(getIntensityBand(95)).toBe('ge95');
    expect(getIntensityBand('')).toBe('noPct');
  });

  it('splits a session by band, build-up in its sub-max band, no-% kept apart', () => {
    const bio = calculateSessionBiometrics([
      { title: 'Fly 30m', type: 'speed_max_velocity', sets: 1, reps: 4, distance: 30, buildUp: 30, percentage: 100, unit: 'meters' },
      { title: 'Extensive Tempo 100m', type: 'tempo_extensive', sets: 1, reps: 10, distance: 100, percentage: 65, unit: 'meters' },
      { title: 'Intensive Tempo 80m', type: 'tempo_intensive', sets: 1, reps: 6, distance: 80, percentage: 85, unit: 'meters' },
      { title: 'Strides', type: 'speed', sets: 1, reps: 4, distance: 60, unit: 'meters' },
    ]);
    expect(bio.meterBands).toEqual({ lt70: 1000, b70_85: 0, b85_95: 480 + 120, ge95: 120, noPct: 240 });
    // 1000 x1 + 600 x4.4 + 120 x4.4
    expect(bio.weightedMeters).toBe(Math.round(1000 + 600 * 4.4 + 120 * 4.4));
  });

  it('build-up of a drill below 90% stays in the drill band', () => {
    const bio = calculateSessionBiometrics([
      { title: 'Run', type: 'speed_max_velocity', sets: 1, reps: 2, distance: 40, buildUp: 20, percentage: 80, unit: 'meters' },
    ]);
    expect(bio.meterBands.b70_85).toBe(120);
  });

  it('adds bands across days', () => {
    expect(addMeterBands({ lt70: 100, ge95: 50 }, { lt70: 20, noPct: 5 })).toEqual({ lt70: 120, b70_85: 0, b85_95: 0, ge95: 50, noPct: 5 });
    expect(weightedMeters(emptyMeterBands())).toBe(0);
  });
});

describe('sprint classification', () => {
  const cls = (d) => classifySprintDistance({ unit: 'meters', sets: 1, reps: 3, ...d });

  it('uses the drill type before the distance rule', () => {
    expect(cls({ type: 'speed_max_velocity', title: 'Fly 30m (30m build)', distance: 30, percentage: 100 })).toBe('maxVel');
    expect(cls({ type: 'speed_max_velocity', title: 'In-and-Out', distance: 30, percentage: 100 })).toBe('maxVel');
    expect(cls({ type: 'speed_acceleration', title: 'Block Starts 40m', distance: 40, percentage: 98 })).toBe('accel');
    expect(cls({ type: 'speed_endurance', title: 'Split 60m + 60m', distance: 60, percentage: 95 })).toBe('speedEndurance');
    expect(cls({ type: 'tempo_extensive', title: 'Extensive Tempo 100m', distance: 100, percentage: 70 })).toBe('tempo');
  });

  it('uses the title, then distance, for generic types', () => {
    expect(cls({ type: 'speed', title: '20m Fly Sprints', distance: 20, percentage: 100 })).toBe('maxVel');
    expect(cls({ type: 'speed', title: 'Sprint', distance: 20, percentage: 100 })).toBe('accel');
    expect(cls({ type: 'speed', title: 'Sprint', distance: 50, percentage: 95 })).toBe('maxVel');
    expect(cls({ type: 'speed_resisted', title: 'Sled 20m', distance: 20, percentage: 90 })).toBe('accel');
    expect(cls({ type: 'endurance_400', title: '200m Fast', distance: 200, percentage: 90 })).toBe('speedEndurance');
  });

  it('puts the timed 30 m of a fly in max-velocity meters', () => {
    const bio = calculateSessionBiometrics([{ title: 'Fly 30m (30m build)', type: 'speed_max_velocity', sets: 1, reps: 4, distance: 30, percentage: 100, unit: 'meters', buildUp: 30 }]);
    expect(bio.maxVelMeters).toBe(120);
    expect(bio.accelMeters).toBe(0);
    expect(bio.buildUpMeters).toBe(120);
  });
});

describe('build-up meters', () => {
  const FLY = { title: 'Fly 30m (30m build)', type: 'speed_max_velocity', sets: '1', reps: '4', distance: '30', percentage: 100, unit: 'meters' };

  it('changes nothing when buildUp is missing, empty or 0', () => {
    const base = calculateSessionBiometrics([FLY]);
    for (const buildUp of [undefined, '', null, 0, '0']) {
      expect(calculateSessionBiometrics([{ ...FLY, buildUp }])).toEqual(base);
    }
  });

  it('adds build-up to total meters but never to max-velocity meters', () => {
    const base = calculateSessionBiometrics([FLY]);
    const bu = calculateSessionBiometrics([{ ...FLY, buildUp: 30 }]);
    expect(base.totalSprintMeters).toBe(120);
    expect(bu.totalSprintMeters).toBe(240);
    // the max-speed buckets keep only the timed 120 m
    expect(bu.accelMeters + bu.maxVelMeters + bu.speedEnduranceMeters).toBe(120);
    expect(bu.accelMeters).toBe(base.accelMeters);
    expect(bu.maxVelMeters).toBe(base.maxVelMeters);
    expect(bu.buildUpMeters).toBe(120);
  });

  it('loads build-up at 90%, below the same meters at max', () => {
    const base = calculateSessionBiometrics([FLY]);
    const bu = calculateSessionBiometrics([{ ...FLY, buildUp: 30 }]);
    // 120 m @100% vs +120 m @90% -> build-up adds 0.81x the main part
    const exact = (d) => {
      const s = 4 * 30 * 2.0; // meters x multiplier at 100%
      return s + (d ? 4 * 30 * 0.81 * 2.0 : 0);
    };
    expect(base.trackLoad).toBe(Math.round(exact(false)));
    expect(bu.trackLoad).toBe(Math.round(exact(true)));
  });

  it('charges build-up CNS at the accel cost per meter, not max velocity', () => {
    const base = calculateSessionBiometrics([FLY]);
    const bu = calculateSessionBiometrics([{ ...FLY, buildUp: 30 }]);
    expect(base.cnsLoad).toBe(Math.round(120 * 2.6)); // 120 m @100% max velocity
    expect(bu.cnsLoad).toBe(Math.round(120 * 2.6 + 120 * 0.81 * 1.5)); // + 120 m @90% accel cost
  });

  it('never loads build-up above the drill own %', () => {
    const slow = { ...FLY, percentage: 80, buildUp: 30 };
    const same = { ...FLY, percentage: 80, distance: '60' };
    expect(calculateSessionBiometrics([slow]).trackLoad).toBe(calculateSessionBiometrics([same]).trackLoad);
  });

  it('ignores build-up on non-meter units', () => {
    const plyo = { title: 'Pogo', type: 'plyo_fast_ssc', sets: '3', reps: '10', unit: 'contacts', buildUp: 30 };
    expect(calculateSessionBiometrics([plyo])).toEqual(calculateSessionBiometrics([{ ...plyo, buildUp: undefined }]));
  });
});

describe('contact counting', () => {
  const contacts = (drill) => classifyPlyoContacts(drill).contacts;
  const BOUNDING = { title: 'Alternate-Leg Bounding 30m', type: 'plyo_slow_ssc', sets: 4, reps: 1, unit: 'contacts' };

  it('contactsPerRep multiplies distance-based plyos; empty keeps the old count', () => {
    expect(contacts({ ...BOUNDING, contactsPerRep: 11 })).toBe(44);
    expect(contacts(BOUNDING)).toBe(4);
    expect(contacts({ ...BOUNDING, contactsPerRep: '' })).toBe(4);
    expect(calculateSessionBiometrics([{ ...BOUNDING, contactsPerRep: 11 }]).totalContacts).toBe(44);
  });

  it('a triple jump is 3 high contacts per rep; take-offs are counted on their own', () => {
    const tj = { title: 'Triple Jump from 6 strides', type: 'triple_jump', sets: 1, reps: 4 };
    const bio = calculateSessionBiometrics([tj]);
    expect(bio.totalContacts).toBe(12);
    expect(bio.contactBands).toEqual({ low: 0, med: 0, high: 12 });
    expect(bio.takeoffs).toBe(4);
    expect(bio.fullApproachJumps).toBe(0);
  });

  it('a full-approach triple jump counts as full-approach jumps, not take-offs', () => {
    const full = calculateSessionBiometrics([{ title: 'Triple Jump', type: 'triple_jump', sets: 1, reps: 4, details: 'full approach' }]);
    expect(full.fullApproachJumps).toBe(4);
    expect(full.takeoffs).toBe(0);
    expect(full.totalContacts).toBe(12);
    // Existing rule: a stride count under 14 overrides "full approach".
    const short = calculateSessionBiometrics([{ title: 'Triple Jump from 6 strides', type: 'triple_jump', sets: 1, reps: 4, details: 'full approach' }]);
    expect(short.fullApproachJumps).toBe(0);
    expect(short.takeoffs).toBe(4);
  });

  it('standing triple jump is 3 contacts per rep but not a take-off; long jump stays 1', () => {
    const stj = calculateSessionBiometrics([{ title: 'Standing Triple Jump', type: 'plyo_slow_ssc', sets: 3, reps: 2 }]);
    expect(stj.totalContacts).toBe(18);
    expect(stj.takeoffs).toBe(0);
    const lj = calculateSessionBiometrics([{ title: 'Long Jump from 8 strides', type: 'long_jump', sets: 1, reps: 6 }]);
    expect(lj.totalContacts).toBe(6);
    expect(lj.takeoffs).toBe(6);
    expect(contacts({ title: 'Hop drill', type: 'triple_jump', sets: 1, reps: 4, contactsPerRep: 2 })).toBe(8);
  });

  it('only real triple jumps get 3 per rep, not every drill of the triple_jump type', () => {
    expect(contacts({ title: 'Alternate Leg Bounding to Pit (RLRL)', type: 'triple_jump', sets: 3, reps: 10 })).toBe(30);
    expect(contacts({ title: 'Triple Jump Bounds', type: 'plyometrics', sets: 3, reps: 6 })).toBe(18);
    expect(contacts({ title: 'Depth Drop to Triple Jump Takeoff', type: 'triple_jump', sets: 3, reps: 4 })).toBe(12);
    expect(contacts({ title: 'Standing Hop-Step-Jump into Pit', type: 'triple_jump', sets: 4, reps: 4 })).toBe(48);
  });

  it('per side: field wins, otherwise the text decides', () => {
    expect(contacts({ title: 'Single-Leg Hops', type: 'plyo_fast_ssc', sets: 3, reps: 5 })).toBe(30);
    expect(contacts({ title: 'Lateral Hops', type: 'plyo_fast_ssc', sets: 3, reps: 5, details: 'per leg' })).toBe(30);
    expect(contacts({ title: 'Lateral Hops', type: 'plyo_fast_ssc', sets: 3, reps: 5 })).toBe(15);
    expect(contacts({ title: 'Lateral Hops', type: 'plyo_fast_ssc', sets: 3, reps: 5, details: 'L/R' })).toBe(30);
    expect(contacts({ title: 'SL Hops', type: 'plyo_fast_ssc', sets: 3, reps: 5 })).toBe(30);
    expect(contacts({ title: 'Single-Leg Hops', type: 'plyo_fast_ssc', sets: 3, reps: 5, perSide: false })).toBe(15);
    expect(contacts({ title: 'Lateral Hops', type: 'plyo_fast_ssc', sets: 3, reps: 5, perSide: true })).toBe(30);
    expect(contacts({ title: 'Slalom Hops', type: 'plyo_fast_ssc', sets: 3, reps: 5 })).toBe(15);
  });
});
