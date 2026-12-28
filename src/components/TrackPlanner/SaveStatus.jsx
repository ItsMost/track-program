import { CloudOff, GitCompareArrows } from 'lucide-react';

const label = ({ athleteId, date }, athletes) => {
  const name = athletes.find((a) => a.id === athleteId)?.name || 'Athlete';
  const day = new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${name}, ${day}`;
};

// Edits the database has not accepted: still waiting, or stopped because the
// day was changed somewhere else while this page was open.
export default function SaveStatus({ unsaved, conflicts, athletes, onRetry, onResolve }) {
  if (unsaved.length === 0 && conflicts.length === 0) return null;
  const button = 'px-3 py-2 rounded-lg text-xs font-bold';
  return (
    <div className="fixed bottom-24 md:bottom-6 left-3 right-3 md:left-24 md:right-auto md:w-96 z-[110] space-y-2 print:hidden" role="status">
      {conflicts.map((c) => (
        <div key={c.key} className="p-3 rounded-xl shadow-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100">
          <p className="text-sm font-semibold flex items-start gap-2">
            <GitCompareArrows className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
            <span>{label(c, athletes)} was changed somewhere else. Your edit is not saved.</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => onResolve(c, 'theirs')} className={`${button} bg-amber-600 hover:bg-amber-700 text-white`}>
              Load the newer version
            </button>
            <button type="button" onClick={() => onResolve(c, 'mine')} className={`${button} border border-slate-300 dark:border-slate-600 hover:bg-white dark:hover:bg-slate-800`}>
              Overwrite it with mine
            </button>
          </div>
        </div>
      ))}
      {unsaved.length > 0 && (
        <div className="p-3 rounded-xl shadow-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 flex items-center gap-3">
          <CloudOff className="w-4 h-4 shrink-0 text-rose-500" />
          <p className="text-sm flex-1" title={unsaved[0].error}>
            <span className="font-semibold">Not saved yet: </span>
            {unsaved.map((u) => label(u, athletes)).join(' · ')}. Kept on this device and sent when the connection is back.
          </p>
          <button type="button" onClick={onRetry} className={`${button} bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900`}>
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
