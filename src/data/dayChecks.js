// Sprint-day range check (coach only; never shown in the athlete portal,
// preview mode, print or exports).
// Fast meters are summed by method and compared with the usual session range
// (Haugen et al. 2019 best-practice review; mixed-day cap is coach practice).
// Build-up meters are sub-max and never counted here.
import { classifySprintDistance, isApproachRun, isCoreOrAccessory, parseCount } from './loadModel.js';

export const FAST_PCT = 90; // accel / max-velocity work at >= 90% counts as fast
export const SSE_PCT = 95; // sprint-specific endurance: >= 95%

export const DAY_RANGES = {
  accel: { label: 'Acceleration', min: 100, max: 300 },
  maxVel: { label: 'Max velocity', min: 50, max: 150 },
  mixed: { label: 'Max velocity + accel / full sprints', min: 0, max: 220 },
  sse: { label: 'Special endurance (>=95%)', min: 300, max: 900, maxYoung: 600 },
  se: { label: 'Speed endurance (85-94%)', min: 600, max: 2000 },
};

export const DRILL_CAP = 12;
export const DRILL_CAP_YOUTH = 10;

export const athleteAge = (athlete, year = new Date().getFullYear()) => {
  const by = parseInt(athlete?.birth_year ?? athlete?.birthYear, 10);
  return by > 1900 ? year - by : null;
};

// Fast meters per method for one day.
export function fastMetersByMethod(drills = []) {
  const m = { accel: 0, maxVel: 0, sse: 0, se: 0 };
  for (const d of drills || []) {
    if (!d || isCoreOrAccessory(d) || isApproachRun(d)) continue;
    const type = (d.type || '').toLowerCase();
    const base = type.split('_')[0];
    if (!['speed', 'endurance', 'anaerobic'].includes(base)) continue;
    if (d.unit && d.unit !== 'meters') continue;
    const s = parseCount(d.sets) || 1;
    const r = parseCount(d.reps) || 1;
    const dist = parseCount(d.distance);
    const meters = dist > 0 ? s * r * dist : d.unit === 'meters' ? s * r : 0;
    if (meters <= 0) continue;
    const pct = parseFloat(d.percentage) || 0;
    const cat = classifySprintDistance(d);
    if (cat === 'accel' && pct >= FAST_PCT) m.accel += meters;
    else if (cat === 'maxVel' && pct >= FAST_PCT) m.maxVel += meters;
    else if (cat === 'speedEndurance' && pct >= SSE_PCT) m.sse += meters;
    else if (cat === 'speedEndurance' && pct >= 85) m.se += meters;
  }
  return m;
}

// { checks: [{ key, label, meters, min, max, status: 'ok'|'under'|'over' }], issues: [...] }
// isHighDay: the day counts as High (e.g. CNS level High) for the drill cap.
export function checkSprintDay(drills = [], athlete = null, { isHighDay = false, year } = {}) {
  const m = fastMetersByMethod(drills);
  const age = athleteAge(athlete, year);
  const young = age !== null && age <= 20;
  const checks = [];
  const add = (key, meters) => {
    const range = DAY_RANGES[key];
    const max = young && range.maxYoung ? range.maxYoung : range.max;
    const status = meters > max ? 'over' : meters < range.min ? 'under' : 'ok';
    checks.push({ key, label: range.label, meters, min: range.min, max, status });
  };

  if (m.maxVel > 0 && m.accel > 0) add('mixed', m.maxVel + m.accel);
  else if (m.maxVel > 0) add('maxVel', m.maxVel);
  else if (m.accel > 0) add('accel', m.accel);
  if (m.sse > 0) add('sse', m.sse);
  if (m.se > 0) add('se', m.se);

  // "Below the range" only matters for the day's main method (e.g. 60 m of
  // starts before special endurance is not an under-dosed acceleration day).
  const main = checks.reduce((a, c) => (!a || c.meters > a.meters ? c : a), null);
  checks.forEach((c) => { if (c.status === 'under' && c !== main) c.status = 'ok'; });

  const drillCount = (drills || []).filter(Boolean).length;
  const cap = age !== null && age < 18 ? DRILL_CAP_YOUTH : DRILL_CAP;
  const drillCapOver = isHighDay && drillCount > cap;

  const issues = checks
    .filter((c) => c.status !== 'ok')
    .map((c) => ({
      level: c.status,
      short: `${c.key === 'mixed' ? 'Fast' : c.label.split(' (')[0]} ${c.meters}/${c.status === 'over' ? c.max : c.min} m`,
      text:
        c.status === 'over'
          ? `${c.label}: ${c.meters} m, above the usual max of ${c.max} m${young && c.key === 'sse' ? ' (athlete 20 or younger)' : ''}.`
          : `${c.label}: ${c.meters} m, below the usual min of ${c.min} m for a ${c.label.toLowerCase().split(' (')[0]} day.`,
    }));
  if (drillCapOver) {
    issues.push({
      level: 'over',
      short: `${drillCount}/${cap} drills`,
      text: `High day with ${drillCount} drills (cap ${cap}${cap === DRILL_CAP_YOUTH ? ' for under-18' : ''}, warm-up included).`,
    });
  }
  return { meters: m, checks, issues, drillCount, cap };
}
