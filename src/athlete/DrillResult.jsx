import { useState } from 'react';
import { Check, Clock, Loader2, Pencil } from 'lucide-react';
import { submitDrillResult } from './api';

const base = (type) => String(type || '').toLowerCase().split('_')[0];
const RUN = ['speed', 'tempo', 'endurance', 'anaerobic'];
const JUMP = ['plyo', 'long', 'triple'];

export const canLogDrill = (drill) => !!drill?.id && base(drill.type) !== 'mobility';

const placeholderFor = (drill) => {
  const b = base(drill?.type);
  if (RUN.includes(b)) return 'Times per rep, e.g. 3.10, 3.12, 3.20 (hand)';
  if (JUMP.includes(b)) return 'Best distance / height, e.g. 2.70 m';
  if (b === 'strength' || b === 'power') return 'kg x reps per set, e.g. 15 kg x 8, 8, 7';
  return 'What you did, e.g. 3 x 30 s';
};

// One drill's result: the coach's record (read-only) and the athlete's own log.
// `canLog` is true for today and yesterday (the server checks this too).
export default function DrillResult({ code, date, drill, saved, canLog, onSaved }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(saved?.result || '');
  const [rpe, setRpe] = useState(saved?.rpe ?? '');
  const [state, setState] = useState({ busy: false, error: '' });

  const startEdit = () => {
    setResult(saved?.result || '');
    setRpe(saved?.rpe ?? '');
    setState({ busy: false, error: '' });
    setOpen(true);
  };

  const save = async (clear = false) => {
    setState({ busy: true, error: '' });
    try {
      const data = await submitDrillResult(code, date, drill.id, clear ? '' : result.trim(), clear ? null : rpe);
      onSaved(drill.id, data.result);
      setOpen(false);
      setState({ busy: false, error: '' });
    } catch (e) {
      setState({ busy: false, error: e.message });
    }
  };

  const hasSaved = saved && (saved.result || saved.rpe != null);

  return (
    <div className="mt-1.5 space-y-1">
      {drill.actual && (
        <p dir="auto" className="text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
          Coach: {drill.actual}
        </p>
      )}
      {hasSaved && !open && (
        <p dir="auto" className="text-[12.5px] text-teal-700 dark:text-teal-300 tabular-nums flex items-center gap-1">
          {saved.pending ? <Clock className="w-3.5 h-3.5 shrink-0" /> : <Check className="w-3.5 h-3.5 shrink-0" />}
          <span className="min-w-0">{saved.result || '—'}{saved.rpe != null ? ` · RPE ${saved.rpe}` : ''}{saved.pending ? ' · Waiting to send' : ''}</span>
        </p>
      )}
      {canLog && canLogDrill(drill) && !open && (
        <button
          type="button"
          onClick={startEdit}
          className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline"
        >
          <Pencil className="w-3 h-3" /> {hasSaved ? 'Edit result' : 'Log result'}
        </button>
      )}
      {open && (
        <form
          onSubmit={(e) => { e.preventDefault(); save(false); }}
          className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 bg-slate-50 dark:bg-slate-800/50"
        >
          <input
            type="text"
            dir="auto"
            value={result}
            maxLength={300}
            onChange={(e) => setResult(e.target.value)}
            placeholder={placeholderFor(drill)}
            aria-label={`Result for ${drill.title}`}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-orange-400"
          />
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400" htmlFor={`rpe-${date}-${drill.id}`}>RPE</label>
            <select
              id={`rpe-${date}-${drill.id}`}
              value={rpe}
              onChange={(e) => setRpe(e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="">–</option>
              {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </select>
            <div className="ml-auto flex items-center gap-1.5">
              {hasSaved && (
                <button type="button" disabled={state.busy} onClick={() => save(true)} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400">
                  Clear
                </button>
              )}
              <button type="button" disabled={state.busy} onClick={() => setOpen(false)} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500">
                Cancel
              </button>
              <button
                type="submit"
                disabled={state.busy || (!result.trim() && rpe === '')}
                className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1"
              >
                {state.busy && <Loader2 className="w-3 h-3 animate-spin" />} Save
              </button>
            </div>
          </div>
          {state.error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{state.error}</p>}
        </form>
      )}
    </div>
  );
}
