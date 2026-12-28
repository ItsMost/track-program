// Whether the athlete page is working from the phone's copy right now.
const QUIET_MS = 15000; // after a failed call, use the phone's copy at once for a while

let lastFail = 0;
let snapshot = { offline: false, savedAt: null };
const listeners = new Set();

const publish = (next) => {
  if (next.offline === snapshot.offline && next.savedAt === snapshot.savedAt) return;
  snapshot = next;
  listeners.forEach((fn) => fn());
};

export const deviceOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
export const likelyOffline = () => deviceOffline() || Date.now() - lastFail < QUIET_MS;

export const markOnline = () => { lastFail = 0; publish({ offline: false, savedAt: null }); };
export const markOffline = (savedAt = null) => publish({ offline: true, savedAt: savedAt || snapshot.savedAt });
export const noteFailure = () => { lastFail = Date.now(); };
// The phone says internet is back: try the network on the next call.
export const resetConnection = () => { lastFail = 0; };

export const subscribeConnection = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const getConnection = () => snapshot;
