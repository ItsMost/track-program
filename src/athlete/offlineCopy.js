// Copies of what the server sent, kept on this phone per access code.
const PREFIX = 'tracklab_offline:';
const MAX_WEEKS = 6;

const keyOf = (code, name) => `${PREFIX}${code}:${name}`;
const allKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));

export const readCopy = (code, name) => {
  try { return JSON.parse(localStorage.getItem(keyOf(code, name))) || null; } catch { return null; }
};

export const writeCopy = (code, name, data) => {
  try {
    localStorage.setItem(keyOf(code, name), JSON.stringify({ savedAt: Date.now(), data }));
    // Dated copies (weeks, results, check-ins): keep the newest few of each kind.
    const [kind, date] = name.split(':');
    if (!date) return;
    allKeys().filter((k) => k?.startsWith(keyOf(code, `${kind}:`))).sort().slice(0, -MAX_WEEKS)
      .forEach((k) => localStorage.removeItem(k));
  } catch { /* storage full or blocked: the page still works online */ }
};

export const clearCopies = (code) => {
  try { allKeys().filter((k) => k?.startsWith(keyOf(code, ''))).forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
};
