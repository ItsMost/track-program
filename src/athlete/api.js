// Athlete portal calls. Every call goes through a code-checked RPC; the
// athlete never queries a table directly.
import { supabase } from '../supabaseClient';
import { isMassageDrill } from '../data/nutritionPlan.js';
import { addDays, cairoToday, weekStartOf } from './cairoDate';
import { deviceOffline, likelyOffline, markOffline, markOnline, noteFailure } from './connection';
import { clearCopies, readCopy, writeCopy } from './offlineCopy';
import { entryId, findWaiting, listOutbox, putEntry, refuseEntry, removeEntry } from './outbox';

const MESSAGES = {
  invalid_code: 'That code is not valid. Check it with your coach.',
  rate_limited: 'Too many wrong codes. Wait 15 minutes and try again.',
  date_not_allowed: 'You can only save a check-in for today or yesterday.',
  value_out_of_range: 'One of the values is out of range. Check the numbers and try again.',
  result_date_not_allowed: 'You can only log results for today or yesterday.',
  drill_not_found: 'This exercise was changed by your coach. Reload the week and try again.',
  not_saved: "This week isn't saved on this phone. Open it once with internet.",
};

export class PortalError extends Error {
  constructor(code, message) {
    super(message || MESSAGES[code] || 'Something went wrong. Try again.');
    this.code = code;
  }
}

const NETWORK_TEXT = "Can't reach the server. Check your internet connection.";
const NETWORK_ERROR = /fetch|network|load failed/i; // Chrome, Firefox and Safari wording
const GATEWAY = [502, 503, 504];
const READ_WAIT_MS = 5000; // when a copy is on the phone
const FIRST_WAIT_MS = 20000;
const WRITE_WAIT_MS = 10000;

const withTimeout = (promise, ms) => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

const networkError = () => {
  noteFailure();
  return new PortalError('network', NETWORK_TEXT);
};

const call = async (fn, args, waitMs = FIRST_WAIT_MS) => {
  let res;
  try {
    res = await withTimeout(supabase.rpc(fn, args), waitMs);
  } catch {
    throw networkError();
  }
  const { data, error, status } = res;
  if (error) {
    if (NETWORK_ERROR.test(error.message || '') || GATEWAY.includes(status)) throw networkError();
    throw new PortalError('server', error.message);
  }
  markOnline();
  if (!data?.ok) throw new PortalError(data?.error || 'unknown');
  return data;
};

// Network first; without internet, the copy this phone kept.
const read = async (code, name, fn, args) => {
  const copy = readCopy(code, name);
  const fromPhone = () => {
    markOffline(copy.savedAt);
    return { ...copy.data, offline: true, savedAt: copy.savedAt };
  };
  if (copy && likelyOffline()) return fromPhone();
  try {
    const data = await call(fn, args, copy ? READ_WAIT_MS : FIRST_WAIT_MS);
    writeCopy(code, name, data);
    return data;
  } catch (e) {
    if (e.code === 'invalid_code') clearCopies(code);
    if (e.code !== 'network') throw e;
    markOffline(copy?.savedAt);
    if (copy) return fromPhone();
    throw e;
  }
};

const athleteIdOf = (code) => readCopy(code, 'profile')?.data?.athlete?.id || null;
const waitingFor = (code, fn) => {
  const id = athleteIdOf(code);
  return id ? listOutbox(id).filter((e) => e.fn === fn && !e.refused) : [];
};

export const getMyProfile = async (code) => {
  const data = await read(code, 'profile', 'get_my_profile', { p_code: code });
  if (!data.offline) return data;
  const today = cairoToday();
  return { ...data, today, current_week_start: weekStartOf(today) };
};

export const getMyWeek = async (code, weekStart) => {
  try {
    return await read(code, `week:${weekStart}`, 'get_my_week', { p_code: code, p_week_start: weekStart });
  } catch (e) {
    throw e.code === 'network' ? new PortalError('not_saved') : e;
  }
};

export const getMyHistory = (code, from) => read(code, 'history', 'get_my_history', { p_code: code, p_from: from });

export const getMyNutrition = async (code) => {
  const data = await read(code, 'nutrition', 'get_my_nutrition', { p_code: code });
  const today = cairoToday();
  if (!data.offline || data.today === today) return data;
  // The copy is from another day: take today's session from the saved week.
  const week = readCopy(code, `week:${weekStartOf(today)}`)?.data;
  const day = (week?.workouts || []).find((w) => w.workout_date === today);
  return {
    ...data,
    today,
    today_workout_title: day?.workout_title?.trim() || null,
    today_has_massage: (day?.drills || []).some(isMassageDrill),
  };
};

// Entries that are not sent yet are shown on top of what the server has.
export const getMyCheckins = async (code, from, to) => {
  let data;
  try {
    data = await read(code, `checkins:${from}:${to}`, 'get_my_checkins', { p_code: code, p_from: from, p_to: to });
  } catch (e) {
    if (e.code !== 'network' || !athleteIdOf(code)) throw e;
    data = { checkins: [], offline: true };
  }
  const byDate = new Map((data.checkins || []).map((r) => [r.date, r]));
  waitingFor(code, 'submit_checkin').forEach(({ args: { p_date: date, ...rest } }) => {
    if (date < from || date > to) return;
    const fields = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k.slice(2), v]));
    byDate.set(date, { ...byDate.get(date), ...fields, date, pending: true });
  });
  return { ...data, checkins: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)) };
};

const resultKey = (r) => `${r.workout_date}|${r.drill_id}`;
export const getMyDrillResults = async (code, from, to) => {
  let data;
  try {
    data = await read(code, `results:${from}`, 'get_my_drill_results', { p_code: code, p_from: from, p_to: to });
  } catch (e) {
    if (e.code !== 'network' || !athleteIdOf(code)) throw e;
    data = { results: [], offline: true };
  }
  const byDrill = new Map((data.results || []).map((r) => [resultKey(r), r]));
  waitingFor(code, 'submit_drill_result').forEach((e) => {
    if (e.args.p_date < from || e.args.p_date > to) return;
    const row = pendingResult(e);
    if (row.result === null && row.rpe === null) byDrill.delete(resultKey(row));
    else byDrill.set(resultKey(row), row);
  });
  return { ...data, results: [...byDrill.values()] };
};
const pendingResult = (e) => ({
  workout_date: e.args.p_date, drill_id: e.args.p_drill_id, result: e.args.p_result, rpe: e.args.p_rpe,
  updated_at: e.queuedAt, pending: true,
});

// Keep the phone's copy in step with what was just saved on the server.
const rememberSaved = (code, fn, args, data) => {
  if (fn === 'submit_checkin') {
    const name = `checkins:${args.p_date}:${args.p_date}`;
    if (data.checkin?.date) writeCopy(code, name, { ok: true, checkins: [data.checkin] });
    return;
  }
  const name = `results:${weekStartOf(args.p_date)}`;
  const copy = readCopy(code, name)?.data;
  if (!copy) return;
  const rest = (copy.results || []).filter((r) => !(r.workout_date === args.p_date && r.drill_id === args.p_drill_id));
  writeCopy(code, name, { ...copy, results: data.result ? [...rest, data.result] : rest });
};

// Send now; without internet, keep it on the phone and say so with `queued`.
const submit = async (code, fn, fields) => {
  const athleteId = athleteIdOf(code);
  const id = athleteId && entryId(athleteId, fn, fields);
  const waiting = id && findWaiting(id);
  // A check-in is saved in parts (morning, then after the session): join them.
  const args = waiting && fn === 'submit_checkin' ? { ...waiting.args, ...fields } : fields;
  try {
    if (id && deviceOffline()) throw networkError();
    const data = await call(fn, { p_code: code, ...args }, WRITE_WAIT_MS);
    if (id) removeEntry(id, waiting ? waiting.rev : undefined);
    rememberSaved(code, fn, args, data);
    return data;
  } catch (e) {
    if (e.code !== 'network' || !id) throw e;
    markOffline();
    // Read again: another part may have been kept while this one was trying.
    const now = fn === 'submit_checkin' ? findWaiting(id) : null;
    let entry;
    try {
      entry = putEntry({ id, athleteId, fn, args: { ...now?.args, ...args } });
    } catch {
      throw e;
    }
    return { ok: true, queued: true, result: fn === 'submit_drill_result' ? pendingResult(entry) : undefined };
  }
};

// Empty result and no RPE clears the entry.
export const submitDrillResult = async (code, date, drillId, result, rpe) => {
  const data = await submit(code, 'submit_drill_result', {
    p_date: date,
    p_drill_id: drillId,
    p_result: result || null,
    p_rpe: rpe === '' || rpe === null || rpe === undefined ? null : Number(rpe),
  });
  if (!data.queued || result || data.result.rpe !== null) return data;
  return { ...data, result: null };
};

// Only fields that are set are sent; the server keeps the others.
export const submitCheckin = (code, date, fields) => {
  const args = { p_date: date };
  Object.entries(fields || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') args[`p_${k}`] = v;
  });
  return submit(code, 'submit_checkin', args);
};

// Answers that will not change by trying again.
const FINAL = ['date_not_allowed', 'result_date_not_allowed', 'drill_not_found', 'value_out_of_range'];
export const refusedText = (reason) =>
  /date_not_allowed$/.test(reason) ? 'Too late to send: only today and yesterday are accepted.' : MESSAGES[reason] || 'The server did not accept it.';

let sending = null;
export const sendOutbox = (code) => {
  sending ??= sendAll(code).finally(() => { sending = null; });
  return sending;
};
const sendAll = async (code) => {
  const athleteId = athleteIdOf(code);
  const out = { sent: 0, left: 0, refused: 0 };
  if (!athleteId) return out;
  for (const e of listOutbox(athleteId).filter((x) => !x.refused)) {
    try {
      const data = await call(e.fn, { p_code: code, ...e.args }, WRITE_WAIT_MS);
      removeEntry(e.id, e.rev);
      rememberSaved(code, e.fn, e.args, data);
      out.sent += 1;
    } catch (err) {
      if (FINAL.includes(err.code)) {
        refuseEntry(e.id, e.rev, err.code);
        out.refused += 1;
      } else if (err.code !== 'server') {
        if (err.code === 'network') markOffline();
        break;
      }
    }
  }
  out.left = listOutbox(athleteId).filter((x) => !x.refused).length;
  return out;
};

// After an online visit: keep all that the athlete needs at training.
export const saveForOffline = async (code, { today, current_week_start: week }) => {
  const yesterday = addDays(today, -1);
  const weeks = [...new Set([week, weekStartOf(yesterday)])];
  await Promise.allSettled([
    ...weeks.flatMap((w) => [getMyWeek(code, w), getMyDrillResults(code, w, addDays(w, 6))]),
    getMyCheckins(code, today, today),
    getMyCheckins(code, yesterday, yesterday),
    getMyNutrition(code),
    getMyHistory(code, addDays(today, -182)),
  ]);
};
