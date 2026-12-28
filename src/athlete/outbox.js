// What the athlete logged without internet, waiting on this phone to be sent.
// One entry per athlete, day and exercise (or check-in): the last edit wins.
const KEY = 'tracklab_outbox';
const listeners = new Set();

const read = () => {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; }
};
// Throws when the phone refuses to store, so nobody is told "saved" by mistake.
const write = (rows) => {
  localStorage.setItem(KEY, JSON.stringify(rows));
  listeners.forEach((fn) => fn());
};

export const subscribeOutbox = (fn) => {
  const onStorage = (e) => { if (e.key === KEY) fn(); };
  listeners.add(fn);
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
};
export const outboxText = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };

export const listOutbox = (athleteId) => read().filter((e) => e.athleteId === athleteId);
export const entryId = (athleteId, fn, args) => [athleteId, fn, args.p_date, args.p_drill_id || ''].join('|');
export const findWaiting = (id) => read().find((e) => e.id === id && !e.refused) || null;

export const putEntry = (entry) => {
  const rows = read();
  const old = rows.find((e) => e.id === entry.id);
  const next = { ...entry, rev: (old?.rev || 0) + 1, queuedAt: new Date().toISOString() };
  write([...rows.filter((e) => e.id !== entry.id), next]);
  return next;
};

// `rev` guards an entry that was edited while its older version was being sent.
export const removeEntry = (id, rev) => {
  const rows = read();
  const left = rows.filter((e) => !(e.id === id && (rev === undefined || e.rev === rev)));
  if (left.length !== rows.length) write(left);
};
export const refuseEntry = (id, rev, reason) =>
  write(read().map((e) => (e.id === id && e.rev === rev ? { ...e, refused: reason } : e)));
