import { useMemo, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, CloudUpload, Loader2, WifiOff } from 'lucide-react';
import { refusedText } from './api';
import { getConnection, subscribeConnection } from './connection';
import { shortDate } from './cairoDate';
import { outboxText, removeEntry, subscribeOutbox } from './outbox';

const savedLabel = (ms) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));

const LABELS = {
  sleep: 'Sleep', soreness: 'Soreness', ankle_pain: 'Ankle pain', hamstring_pain: 'Hamstring pain', cmj_cm: 'CMJ (cm)',
  broad_jump_m: 'Broad jump (m)', sprint_test: 'Sprint test', sprint_time_s: 'Time (s)', session_rpe: 'Session RPE',
  session_minutes: 'Minutes', athlete_note: 'Note',
};
const entryText = ({ fn, args }) => {
  if (fn === 'submit_drill_result') return [args.p_result, args.p_rpe != null && `RPE ${args.p_rpe}`].filter(Boolean).join(' · ') || 'Cleared';
  return Object.entries(args).filter(([k]) => k !== 'p_date').map(([k, v]) => `${LABELS[k.slice(2)] || k.slice(2)}: ${v}`).join(' · ');
};

export const useOutbox = (athleteId) => {
  const text = useSyncExternalStore(subscribeOutbox, outboxText);
  return useMemo(() => {
    let rows = [];
    try { rows = JSON.parse(text || '[]').filter((e) => e.athleteId === athleteId); } catch { /* unreadable: nothing to show */ }
    return { waiting: rows.filter((e) => !e.refused), refused: rows.filter((e) => e.refused) };
  }, [text, athleteId]);
};

export const useConnection = () => useSyncExternalStore(subscribeConnection, getConnection);

// Tells the athlete when the page works from the phone, and what is not sent yet.
export default function SyncBanner({ athleteId, drillTitle, onSend }) {
  const { offline, savedAt } = useConnection();
  const { waiting, refused } = useOutbox(athleteId);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await onSend(); } finally { setBusy(false); }
  };
  if (!offline && !waiting.length && !refused.length) return null;
  return (
    <div className="max-w-md mx-auto px-4 pt-3 space-y-2">
      {(offline || waiting.length > 0) && (
        <div role="status" className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[13px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
          {offline ? <WifiOff className="w-4 h-4 shrink-0" /> : <CloudUpload className="w-4 h-4 shrink-0" />}
          <div className="min-w-0 flex-1">
            {offline && <p className="font-semibold">No internet. {savedAt ? `Program saved ${savedLabel(savedAt)}.` : ''}</p>}
            {waiting.length > 0 && <p>{waiting.length} {waiting.length === 1 ? 'entry' : 'entries'} waiting on this phone, sent when internet is back.</p>}
          </div>
          {waiting.length > 0 && (
            <button type="button" onClick={send} disabled={busy} className="shrink-0 px-2.5 py-2 rounded-lg bg-amber-200 dark:bg-amber-800 text-xs font-semibold flex items-center gap-1">
              {busy && <Loader2 className="w-3 h-3 animate-spin" />} Send now
            </button>
          )}
        </div>
      )}
      {refused.map((e) => (
        <div key={e.id} role="alert" className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-[13px] text-rose-900 dark:text-rose-200">
          <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> Entry not accepted</p>
          <p>{refusedText(e.refused)} Send it to your coach, then remove it.</p>
          <p dir="auto" className="mt-1 font-medium break-words">
            {shortDate(e.args.p_date)} · {e.fn === 'submit_drill_result' ? drillTitle(e.args.p_date, e.args.p_drill_id) : 'Check-in'} · {entryText(e)}
          </p>
          <button
            type="button"
            onClick={() => { if (window.confirm('Remove this entry from the phone? It was not sent to your coach.')) removeEntry(e.id, e.rev); }}
            className="mt-1 py-1 text-xs font-semibold underline"
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
