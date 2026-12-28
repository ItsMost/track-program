// In-memory stand-in for the parts of supabase-js the planner uses (tests only).
// `offline` makes every request fail like a dropped connection; `log` records writes.
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
// Postgres jsonb does not keep key order; mimic that so comparisons are honest.
const jsonb = (v) => {
  if (Array.isArray(v)) return v.map(jsonb);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((k) => [k, jsonb(v[k])]));
  }
  return v;
};

export function createFakeSupabase(tables = {}) {
  const db = { tables: clone(tables), offline: false, log: [], reads: 0, authCallbacks: [], session: null, rpcResult: { data: true, error: null }, rpcCalls: 0, failNext: null, loseReplies: false };

  const from = (table) => {
    let op = { type: 'select' };
    const filters = [];
    let single = false;
    const q = {
      select: () => q,
      order: () => q,
      limit: () => q,
      retry: () => q,
      eq: (c, v) => (filters.push((r) => String(r[c]) === String(v)), q),
      in: (c, vs) => (filters.push((r) => vs.map(String).includes(String(r[c]))), q),
      gte: (c, v) => (filters.push((r) => r[c] >= v), q),
      lte: (c, v) => (filters.push((r) => r[c] <= v), q),
      maybeSingle: () => ((single = true), q),
      single: () => ((single = true), q),
      insert: (records) => ((op = { type: 'insert', records: [].concat(records) }), q),
      update: (values) => ((op = { type: 'update', values }), q),
      upsert: (records, { onConflict = 'id' } = {}) => ((op = { type: 'upsert', records: [].concat(records), keys: onConflict.split(',') }), q),
      delete: () => ((op = { type: 'delete' }), q),
      then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    };
    const run = () => {
      const fail = db.failNext?.(table, op);
      if (db.offline || fail) return { data: null, error: { message: fail || 'TypeError: Failed to fetch' } };
      const rows = (db.tables[table] ||= []);
      const hit = (r) => filters.every((f) => f(r));
      let out;
      if (op.type === 'select') {
        db.reads += 1;
        out = rows.filter(hit);
      } else {
        db.log.push({ table, type: op.type, records: clone(op.records) });
        if (op.type === 'delete') {
          out = rows.filter(hit);
          db.tables[table] = rows.filter((r) => !hit(r));
        } else if (op.type === 'update') {
          out = rows.filter(hit);
          out.forEach((r) => Object.assign(r, jsonb(clone(op.values))));
        } else {
          out = op.records.map((raw) => {
            const rec = jsonb(clone(raw));
            const old = op.type === 'upsert' && rows.find((r) => op.keys.every((k) => r[k] === rec[k]));
            if (old) return Object.assign(old, rec);
            const row = { id: `row-${rows.length + 1}`, ...rec };
            rows.push(row);
            return row;
          });
        }
        if (db.loseReplies) return { data: null, error: { message: 'TypeError: Failed to fetch' } };
      }
      return { data: single ? clone(out[0] ?? null) : clone(out), error: null };
    };
    return q;
  };

  const supabase = {
    from,
    rpc: () => {
      db.rpcCalls += 1;
      return Promise.resolve(db.offline ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : db.rpcResult);
    },
    auth: {
      getSession: () => Promise.resolve({ data: { session: db.session } }),
      onAuthStateChange: (cb) => {
        db.authCallbacks.push(cb);
        return { data: { subscription: { unsubscribe: () => { db.authCallbacks = db.authCallbacks.filter((c) => c !== cb); } } } };
      },
      signOut: () => Promise.resolve({ error: null }),
    },
  };
  const day = (athleteId, date) => db.tables.track_athlete_workouts?.find((r) => r.athlete_id === athleteId && r.workout_date === date);
  return { db, supabase, day };
}
