// Safe saving of program days (track_athlete_workouts).
//
// The planner writes a whole day at a time, so a page that has been open for a
// while could erase a newer version written elsewhere (another device, Claude).
// This module:
//  - remembers each day as it was last seen and re-reads it right before
//    writing; if it changed in between, nothing is written and the day is
//    reported as a conflict for the coach to settle
//  - writes one day in order, latest edit only
//  - keeps every edit on this device until the database confirms it
//  - throws on a failed read, so it can never be mistaken for an empty week
// The re-read and the write are two requests: a change landing between them
// (a fraction of a second) is not detected.

const TABLE = 'track_athlete_workouts';
const PREFIX = 'trackUnsavedDay:';
const EMPTY = { title: '', drills: [] };
const SAVE_DELAY_MS = 500;
const RETRY_MS = 15000;

const sorted = (v) => {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]));
  }
  return v;
};
// Postgres does not keep the key order of a drill, so compare without it.
const fingerprint = (day) => JSON.stringify(sorted(JSON.parse(JSON.stringify(day))));
export const isSameDay = (a, b) => fingerprint(a) === fingerprint(b);

const fromRow = (row) => (row ? { title: row.workout_title || '', drills: row.drills || [] } : EMPTY);
const toRow = (athleteId, date, day) => ({
  athlete_id: athleteId,
  workout_date: date,
  workout_title: day.title,
  drills: day.drills,
});
const keyOf = (athleteId, date) => `${athleteId}|${date}`;
const splitKey = (key) => {
  const cut = key.lastIndexOf('|');
  return { key, athleteId: key.slice(0, cut), date: key.slice(cut + 1) };
};

export function createDaySaver({
  supabase,
  storage = globalThis.localStorage,
  isOnline = () => globalThis.navigator?.onLine !== false,
  onChange = () => {},
}) {
  const lastSeen = new Map(); // key -> day as last read or written
  const entries = new Map(); // key -> edit the database has not confirmed yet
  const titleTimers = new Map();
  let retryTimer = null;
  let stopped = false;

  const notify = () => onChange(getState());

  function getState() {
    const unsaved = [];
    const conflicts = [];
    for (const [key, e] of entries) {
      if (e.conflict) conflicts.push(splitKey(key));
      else if (e.failed) unsaved.push({ ...splitKey(key), error: e.failed });
    }
    return { unsaved, conflicts };
  }

  const persist = (key, e) => {
    try {
      storage.setItem(PREFIX + key, JSON.stringify({ day: e.day, base: e.base, attempted: e.attempted }));
    } catch {
      // Storage full or blocked: the edit is still kept in memory.
    }
  };
  const forget = (key) => {
    const e = entries.get(key);
    if (e?.timer) clearTimeout(e.timer);
    entries.delete(key);
    try {
      storage.removeItem(PREFIX + key);
    } catch {
      // Nothing stored.
    }
  };

  // Edits left over from a closed page.
  try {
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i);
      if (!name?.startsWith(PREFIX)) continue;
      const { day, base, attempted } = JSON.parse(storage.getItem(name));
      entries.set(name.slice(PREFIX.length), { day, base, attempted: attempted || [], failed: 'Not sent yet' });
    }
  } catch {
    // Unreadable storage: start with what was read.
  }

  const readRows = async (athleteId, dates) => {
    const request = supabase
      .from(TABLE)
      .select('workout_date, workout_title, drills')
      .eq('athlete_id', athleteId)
      .in('workout_date', dates);
    // Always try, because browsers sometimes report "offline" wrongly; just
    // don't spend seconds on supabase-js's own retries in that case.
    const { data, error } = await (isOnline() ? request : request.retry(false));
    if (error) throw new Error(error.message);
    const byDate = new Map((data || []).map((row) => [row.workout_date, row]));
    return Object.fromEntries(dates.map((date) => [date, fromRow(byDate.get(date))]));
  };

  const writeRows = async (rows) => {
    const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'athlete_id,workout_date' });
    if (error) throw new Error(error.message);
  };

  const scheduleRetry = () => {
    if (retryTimer || stopped) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      flushAll();
    }, RETRY_MS);
  };

  const send = async (key) => {
    const e = entries.get(key);
    if (!e || e.conflict) return;
    const { athleteId, date } = splitKey(key);
    const day = e.day;
    try {
      const server = (await readRows(athleteId, [date]))[date];
      if (!isSameDay(server, day)) {
        // `attempted`: writes that may have arrived although their reply was lost.
        if (![e.base, ...e.attempted].some((known) => isSameDay(known, server))) {
          e.conflict = server;
          notify();
          return;
        }
        e.attempted.push(day);
        persist(key, e);
        await writeRows([toRow(athleteId, date, day)]);
      }
      lastSeen.set(key, day);
      e.base = day;
      e.attempted = [];
      e.failed = null;
      if (e.day === day) forget(key);
      else persist(key, e);
    } catch (err) {
      e.failed = err.message;
      scheduleRetry();
    }
    notify();
  };

  // One write at a time per day, always with the latest edit.
  const flush = (key) => {
    const e = entries.get(key);
    if (!e) return Promise.resolve();
    if (e.timer) clearTimeout(e.timer);
    e.timer = null;
    e.chain = (e.chain || Promise.resolve()).then(() => (entries.get(key) === e ? send(key) : undefined));
    return e.chain;
  };

  // Resolves to true when nothing is left unsaved.
  async function flushAll() {
    await Promise.all([...entries.keys()].map(flush));
    return entries.size === 0;
  }

  const queue = (athleteId, date, day) => {
    const key = keyOf(athleteId, date);
    let e = entries.get(key);
    if (!e) {
      e = { base: lastSeen.get(key) || EMPTY, attempted: [] };
      entries.set(key, e);
    }
    e.day = JSON.parse(JSON.stringify(day));
    persist(key, e);
    if (e.conflict) return;
    if (e.timer) clearTimeout(e.timer);
    e.timer = setTimeout(() => flush(key), SAVE_DELAY_MS);
  };

  // Days to show. An unsaved edit is shown instead of the database version.
  const loadDays = async (athleteId, dates) => {
    const server = await readRows(athleteId, dates);
    return Object.fromEntries(dates.map((date) => {
      const key = keyOf(athleteId, date);
      const e = entries.get(key);
      if (e) return [date, e.day];
      lastSeen.set(key, server[date]);
      return [date, server[date]];
    }));
  };

  // Every listed day must still be what the coach saw (`expected`, or the day
  // as last loaded), otherwise nothing is changed.
  const assertUnchanged = async (athleteId, dates, expected = {}) => {
    await Promise.all(dates.map((date) => flush(keyOf(athleteId, date))));
    if (dates.some((date) => entries.has(keyOf(athleteId, date)))) {
      throw new Error('some edits are not saved yet, try again in a moment');
    }
    const server = await readRows(athleteId, dates);
    const changed = dates.filter(
      (date) => !isSameDay(server[date], expected[date] || lastSeen.get(keyOf(athleteId, date)) || EMPTY)
    );
    if (changed.length > 0) {
      throw new Error(`${changed.join(', ')} changed somewhere else, refresh the page first`);
    }
  };

  // Overwrites whole days in a single request: all of them or none.
  const replaceDays = async (athleteId, rows, expected) => {
    await assertUnchanged(athleteId, rows.map((r) => r.date), expected);
    await writeRows(rows.map((r) => toRow(athleteId, r.date, r)));
    rows.forEach(({ date, title, drills }) => lastSeen.set(keyOf(athleteId, date), { title, drills }));
  };

  const deleteDays = async (athleteId, dates) => {
    await assertUnchanged(athleteId, dates);
    const { error } = await supabase.from(TABLE).delete().eq('athlete_id', athleteId).in('workout_date', dates);
    if (error) throw new Error(error.message);
    dates.forEach((date) => lastSeen.set(keyOf(athleteId, date), EMPTY));
  };

  // Rename a day that is not on screen: its exercises are read first.
  const queueTitle = (athleteId, date, title, onError = () => {}) => {
    const key = keyOf(athleteId, date);
    clearTimeout(titleTimers.get(key));
    titleTimers.set(key, setTimeout(async () => {
      titleTimers.delete(key);
      try {
        const day = (await loadDays(athleteId, [date]))[date];
        queue(athleteId, date, { ...day, title });
      } catch (err) {
        onError(err);
      }
    }, SAVE_DELAY_MS));
  };

  // Settle a conflict. 'mine' writes the coach's version over the one that was
  // found; 'theirs' drops it and returns the newer day.
  const resolve = async (key, choice) => {
    const e = entries.get(key);
    if (!e?.conflict) return null;
    const server = e.conflict;
    if (choice === 'theirs') {
      forget(key);
      lastSeen.set(key, server);
      notify();
      return server;
    }
    e.conflict = null;
    e.base = server;
    persist(key, e);
    await flush(key);
    notify();
    return null;
  };

  const start = () => {
    stopped = false;
  };
  const stop = () => {
    stopped = true;
    clearTimeout(retryTimer);
    retryTimer = null;
    entries.forEach((e) => clearTimeout(e.timer));
    titleTimers.forEach((t) => clearTimeout(t));
  };

  return { loadDays, peekDays: readRows, queue, queueTitle, flushAll, replaceDays, deleteDays, resolve, getState, hasUnsaved: () => entries.size > 0, start, stop };
}
