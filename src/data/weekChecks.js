// Week checks for the coach (never shown in the athlete portal, preview, print
// or exports): Achilles tendon dose, under-18 lifts above 80%, and more than
// one increase in the same week. They only point at things to look at; nothing
// in the program is changed.
import { fastMetersByMethod } from './dayChecks.js';
import { resolveLiftMax } from './liftMapping.js';
import { calculateSessionBiometrics, getHold, isMainLift, parseCount } from './loadModel.js';

// 180 s/week of ~90% holds did as well as 300 s (Tsai 2024, men, 16 weeks).
// 2 x 3 sets of 4 x 3 s = 72 s/week is the in-season maintenance (coach practice).
export const DOSE_FULL_S = 180;
export const DOSE_MIN_S = 72;
const SHORT_HOLD_S = 10; // the 180 s ceiling was tested with short holds
const RAISE_S_PER_REP = 3; // heavy slow raise: about 3 s under load per rep
const HEAVY_PCT = 70; // lighter loads do not build tendon (Bohm 2015)

export const YOUTH_MAX_PCT = 80; // Lloyd 2014 consensus
const LIGHT_WEEK = /\b(deload|race|taper|test(s|ing)?)\b/i;

const text = (d) => `${d?.title || ''} ${d?.details || ''}`.toLowerCase();
const isMobility = (d) => String(d?.type || '').toLowerCase().startsWith('mobility');

const isCalfDrill = (d) =>
  /\b(calf|calves|soleus|heel raises?|achilles)\b/i.test(d?.title || '') &&
  !/stretch|check|rehab test/i.test(d.title) &&
  !isMobility(d) && !/^(plyo|speed|tempo)/i.test(d.type || '');

const kneeOf = (d) => {
  const angle = parseFloat(d.kneeAngle);
  if (Number.isFinite(angle)) return angle >= 30 ? 'bent' : 'straight';
  if (/\b(soleus|seated)\b/i.test(d.title || '')) return 'bent';
  const bent = /knees? (slightly )?bent|bent[- ]knee/.test(text(d));
  const straight = /straight[- ]knees?|knees? straight|\bstanding\b/.test(text(d));
  return bent === straight ? null : bent ? 'bent' : 'straight';
};

// Heavy calf seconds per leg in the week (a two-leg hold loads both legs, so
// the sides are never added together).
export function achillesDose(days = []) {
  const out = { seconds: 0, shortSeconds: 0, knees: new Set(), unknownKnee: false, missing: [] };
  for (const d of days.flatMap((day) => day?.drills || [])) {
    if (!d || !isCalfDrill(d)) continue;
    const pct = parseFloat(d.percentage) || 0;
    if (/\b(light|easy|bodyweight)\b/i.test(d.title) || (pct > 0 && pct < HEAVY_PCT)) continue;
    const sets = parseCount(d.sets) || 1;
    const hold = getHold(d);
    let seconds = 0;
    if (hold?.missing) {
      out.missing.push(d.title);
    } else if (hold) {
      seconds = sets * hold.reps * hold.sec;
      if (hold.sec <= SHORT_HOLD_S) out.shortSeconds += seconds;
    } else if (pct >= HEAVY_PCT || /\bheavy\b|\d ?s (down|up)\b/.test(text(d))) {
      seconds = sets * parseCount(d.reps) * RAISE_S_PER_REP;
    }
    if (!seconds) continue;
    out.seconds += seconds;
    const knee = kneeOf(d);
    if (knee) out.knees.add(knee);
    else out.unknownKnee = true;
  }
  return out;
}

const weekTotals = (days, athlete) => {
  const dose = achillesDose(days);
  const t = { fast: 0, tempo: 0, contacts: 0, high: 0, full: 0, nordic: 0, holds: dose.seconds, holdsKnown: !dose.missing.length, lifts: {} };
  for (const { drills = [] } of days.filter(Boolean)) {
    const m = fastMetersByMethod(drills);
    t.fast += m.accel + m.maxVel + m.sse + m.se;
    const bio = calculateSessionBiometrics(drills, athlete);
    t.tempo += bio.tempoMeters || 0;
    t.contacts += (bio.contactBands?.low || 0) + (bio.contactBands?.med || 0);
    t.high += bio.contactBands?.high || 0;
    t.full += bio.fullApproachJumps || 0;
    for (const d of drills) {
      if (!d) continue;
      const reps = (parseCount(d.sets) || 1) * parseCount(d.reps);
      if (/\bnordic/i.test(d.title || '')) t.nordic += reps;
      const { liftName } = isMainLift(d) && !/\bjumps?\b/i.test(d.title) ? resolveLiftMax(d.title, athlete) : {};
      if (!liftName) continue;
      const lift = (t.lifts[liftName] ||= { pct: 0, reps: 0 });
      lift.pct = Math.max(lift.pct, parseFloat(d.percentage) || 0);
      lift.reps += reps;
    }
  }
  return t;
};

// [key, label, unit, smallest rise that counts, smallest rise in %]
const MEASURES = [
  ['fast', 'Fast metres', ' m', 30, 10],
  ['tempo', 'Tempo', ' m', 200, 15],
  ['high', 'High-impact contacts', '', 5, 20],
  ['full', 'Full-approach jumps', '', 2, 20],
  ['contacts', 'Low/medium contacts', '', 20, 25],
  ['nordic', 'Nordics', ' reps', 3, 20],
  ['holds', 'Heavy calf work', ' s', 24, 20],
];
const rose = (from, to, min, pct) => to - from >= min && to >= from * (1 + pct / 100);
const HISTORY_WEEKS = 3;
const trained = (days) => (days || []).some((day) => day?.drills?.length > 0);

// What went up against the highest of the last 3 weeks (so coming back from a
// deload is not an increase).
export function weekIncreases(days, history = [], athlete = null) {
  const past = history.slice(-HISTORY_WEEKS).filter(trained).map((w) => weekTotals(w, athlete));
  if (!past.length) return [];
  const now = weekTotals(days, athlete);
  const best = (pick) => Math.max(...past.map((w) => pick(w) || 0));
  const items = [];
  const addMeasure = ([key, label, unit, min, pct]) => {
    const from = best((w) => w[key]);
    if (rose(from, now[key], min, pct)) items.push(`${label} ${from} → ${now[key]}${unit}`);
  };
  addMeasure(MEASURES[0]);
  // Lifts that go up together are one increase in gym load, not one per lift.
  const load = [];
  const volume = [];
  for (const [name, lift] of Object.entries(now.lifts)) {
    const pct = best((w) => w.lifts[name]?.pct);
    if (!pct) continue; // no earlier % to compare with
    if (lift.pct - pct >= 2) load.push(`${name} ${pct} → ${lift.pct}%`);
    const reps = best((w) => w.lifts[name]?.reps);
    if (rose(reps, lift.reps, 4, 20)) volume.push(`${name} ${reps} → ${lift.reps} reps`);
  }
  if (load.length) items.push(`Lift load: ${load.join(', ')}`);
  if (volume.length) items.push(`Lift volume: ${volume.join(', ')}`);
  const holdsKnown = [now, ...past].every((w) => w.holdsKnown);
  MEASURES.slice(1).filter(([key]) => key !== 'holds' || holdsKnown).forEach(addMeasure);
  return items;
}

const yearOfDay = (weekStart, index) => {
  const d = new Date(`${weekStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + index);
  return d.getUTCFullYear();
};
const DAY_NAMES = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

// days: 7 x { title, drills } from Saturday; history: earlier weeks, oldest first.
// -> { warnings: [{ key, level: 'over'|'under'|'note', text, items? }], dose }
export function checkWeek({ days = [], history = [], athlete = null, weekStart }) {
  const warnings = [];
  const add = (key, level, message, items) => warnings.push({ key, level, text: message, ...(items && { items }) });
  const dose = achillesDose(days);
  if (!trained(days)) return { warnings, dose };

  // 1. Lifts above 80% under 18. With the birth year only, the year an athlete
  // turns 18 is uncertain, so it gets a softer note.
  const birthYear = parseInt(athlete?.birth_year ?? athlete?.birthYear, 10);
  if (birthYear > 1900) {
    const heavy = { over: [], note: [] };
    days.forEach((day, i) => (day?.drills || []).forEach((d) => {
      const pct = parseFloat(d?.percentage) || 0;
      if (!isMainLift(d) || pct <= YOUTH_MAX_PCT) return;
      const age = yearOfDay(weekStart, i) - birthYear;
      if (age <= 18) heavy[age < 18 ? 'over' : 'note'].push(`${d.title} ${pct}% (${DAY_NAMES[i]})`);
    }));
    if (heavy.over.length) add('youth-lift', 'over', `Under 18: keep lifts at ${YOUTH_MAX_PCT}% or less. ${heavy.over.join(', ')}.`);
    if (heavy.note.length) add('youth-lift', 'note', `May still be 17 (check the birthday): lifts above ${YOUTH_MAX_PCT}%. ${heavy.note.join(', ')}.`);
  }

  // 2. More than one thing going up.
  const items = weekIncreases(days, history, athlete);
  if (items.length > 1) {
    add('progress', 'over', `${items.length} increases in one week (compared with the highest of the last ${HISTORY_WEEKS} weeks). Raise one at a time.`, items);
  }

  // 3. Achilles dose, for weeks with running or jumping.
  const runsOrJumps = days.some((day) => (day?.drills || []).some((d) => /^(speed|tempo|plyo|long|triple|endurance|anaerobic)/i.test(d?.type || '')));
  if (runsOrJumps) {
    const light = days.some((day) => LIGHT_WEEK.test(day?.title || ''));
    const min = light ? DOSE_MIN_S / 2 : DOSE_MIN_S;
    if (dose.missing.length) {
      add('tendon-seconds', 'note', `Hold seconds are missing, so the tendon dose is not complete: ${[...new Set(dose.missing)].join(', ')}.`);
    }
    if (!dose.seconds && !dose.missing.length) {
      add('tendon-none', 'under', 'No heavy calf work this week. The Achilles loses its gains after about a month without it.');
    } else if (dose.seconds < min && !dose.missing.length) {
      add('tendon-low', 'under', `Heavy calf work ${dose.seconds} s per leg, below the ${min} s that keeps the tendon${light ? ' in a light week' : ''} (full dose ${DOSE_FULL_S} s).`);
    } else if (dose.shortSeconds > DOSE_FULL_S) {
      add('tendon-over', 'over', `Short heavy calf holds ${dose.shortSeconds} s per leg. More than ${DOSE_FULL_S} s a week is not better.`);
    }
    if (dose.knees.size === 1 && !dose.unknownKnee && !dose.missing.length) {
      const only = [...dose.knees][0];
      add('tendon-knee', 'note', `Heavy calf work is ${only}-knee only. Add one ${only === 'bent' ? 'straight' : 'bent'}-knee session.`);
    }
  }
  return { warnings, dose };
}
