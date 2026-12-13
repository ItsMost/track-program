// Dated speed tests (table track_athlete_tests) and which time feeds target paces.
// Rule: per distance, the latest VALID test wins; with none, the profile PB
// (track_athletes.m100 ... m400) is used and marked "profile, no date".
// Times are used in the timing they were taken in (no hand/electronic
// conversion): the source and its timing are shown next to the target.

export const TEST_KEYS = [
  { key: 'accel_10m', label: '10 m accel', dist: 10 },
  { key: 'fly_30m', label: '30 m fly', dist: 30 },
  { key: 'm60', label: '60 m', dist: 60 },
  { key: 'm100', label: '100 m', dist: 100, profileField: 'm100' },
  { key: 'm150', label: '150 m', dist: 150, profileField: 'm150' },
  { key: 'm200', label: '200 m', dist: 200, profileField: 'm200' },
  { key: 'm300', label: '300 m', dist: 300, profileField: 'm300' },
  { key: 'm400', label: '400 m', dist: 400, profileField: 'm400' },
];

export const TIMING_METHODS = [
  { key: 'hand', label: 'Hand' },
  { key: 'video', label: 'Video' },
  { key: 'laser', label: 'Laser' },
  { key: 'fat', label: 'FAT' },
];

// Distances the pace model interpolates between (standing-start race distances).
export const PACE_KEYS = TEST_KEYS.filter((t) => t.profileField);

export const STALE_DAYS = 365;

const DAY_MS = 86400000;
export const daysBetween = (fromIso, toIso) =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS);

const newer = (a, b) =>
  a.test_date !== b.test_date ? a.test_date > b.test_date : String(a.created_at || '') > String(b.created_at || '');

// { [test_key]: latest valid test row }
export function latestValidTests(tests = []) {
  const out = {};
  for (const t of tests) {
    if (!t || t.valid === false) continue;
    const v = parseFloat(t.value);
    if (!(v > 0)) continue;
    const cur = out[t.test_key];
    if (!cur || newer(t, cur)) out[t.test_key] = t;
  }
  return out;
}

// { [test_key]: best valid value } (lowest time).
export function bestValidTests(tests = []) {
  const out = {};
  for (const t of tests) {
    if (!t || t.valid === false) continue;
    const v = parseFloat(t.value);
    if (!(v > 0)) continue;
    if (!out[t.test_key] || v < parseFloat(out[t.test_key].value)) out[t.test_key] = t;
  }
  return out;
}

// Times the pace model uses: [{ dist, time, source: 'test'|'profile', date, timing, stale }]
export function paceSources(athlete, tests = [], todayIso = new Date().toISOString().slice(0, 10)) {
  const latest = latestValidTests(tests);
  const out = [];
  for (const k of PACE_KEYS) {
    const t = latest[k.key];
    if (t) {
      out.push({
        dist: k.dist,
        time: parseFloat(t.value),
        source: 'test',
        date: t.test_date,
        timing: t.timing || 'hand',
        stale: daysBetween(t.test_date, todayIso) > STALE_DAYS,
      });
      continue;
    }
    const pb = parseFloat(athlete?.[k.profileField]);
    if (pb > 0) out.push({ dist: k.dist, time: pb, source: 'profile', date: null, timing: null, stale: false });
  }
  return out;
}

export const describeSource = (s) =>
  s.source === 'test'
    ? `${s.dist} m ${s.time.toFixed(2)} s (${s.timing}, test ${s.date}${s.stale ? ', over 12 months old' : ''})`
    : `${s.dist} m ${s.time.toFixed(2)} s (profile PB, no date)`;
