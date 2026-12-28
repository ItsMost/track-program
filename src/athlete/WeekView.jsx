import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Play } from 'lucide-react';
import { getMyDrillResults, getMyWeek } from './api';
import DrillResult from './DrillResult.jsx';
import { addDays, dayName, shortDate, weekDays } from './cairoDate';
import { getHold } from '../data/loadModel.js';
import { holdText } from '../data/holds.js';
import { dayHasGym, kneeLabel, parseRest, PROGRESS_MAX_AGE_MS } from './gymTimer';
import { readProgress } from './sessionProgress';
import ExerciseName from './ExerciseName.jsx';

const prescription = (d) => {
  const sets = String(d.sets ?? '').trim();
  const reps = String(d.reps ?? '').trim();
  const dist = String(d.distance ?? '').trim();
  const unit = String(d.unit || '').toLowerCase();
  const hold = getHold(d);
  if (hold) return [sets, holdText(hold)].filter(Boolean).join(' × ') + (kneeLabel(d) ? ` · ${kneeLabel(d)}` : '');
  const parts = [];
  if (sets) parts.push(sets);
  if (reps) parts.push(unit === 'sec' ? `${reps} s` : reps);
  let text = parts.join(' × ');
  if (dist) text += `${text ? ' × ' : ''}${dist} m`;
  else if (unit === 'meters' && reps && !dist) text += ' m';
  // Sub-max build-up meters (flys, in-and-outs): "4 × 30 m (+30 m build)".
  const buildUp = parseFloat(d.buildUp);
  if (dist && buildUp > 0 && (!unit || unit === 'meters')) text += ` (+${buildUp} m build)`;
  return text;
};

const intensity = (d) => {
  const unit = d.intensityUnit || d.unit;
  if (unit === 'BW') return 'Bodyweight';
  const pct = parseFloat(d.percentage);
  if (!(pct > 0)) return '';
  if (unit === 'x BW') return `${pct}x BW`;
  if (getHold(d)) return `${pct}% effort`;
  const base = String(d.type || '').split('_')[0];
  return ['speed', 'tempo', 'endurance', 'anaerobic'].includes(base) ? `${pct}% speed` : `${pct}%`;
};

const restLabel = (d) => {
  if (!d.rest) return '';
  const { repRestSec, setRestSec } = parseRest(d.rest);
  return repRestSec || setRestSec ? `Rest ${d.rest}` : '';
};

export default function WeekView({ code, today, currentWeekStart, version = 0, onStartSession }) {
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [state, setState] = useState({ loading: true, error: '', workouts: [] });

  const shown = useRef('');
  useEffect(() => {
    let active = true;
    // Another week shows the spinner; newer data for the same week replaces it quietly.
    const place = `${code}|${weekStart}`;
    if (shown.current !== place) setState((s) => ({ ...s, loading: true, error: '' }));
    shown.current = place;
    getMyWeek(code, weekStart)
      .then((data) => active && setState({ loading: false, error: '', workouts: data.workouts || [] }))
      .catch((e) => active && setState({ loading: false, error: e.message, workouts: [] }));
    return () => { active = false; };
  }, [code, weekStart, version]);

  // Results this athlete logged per drill, keyed "YYYY-MM-DD|drillId".
  const [results, setResults] = useState({});
  useEffect(() => { setResults({}); }, [code, weekStart]);
  useEffect(() => {
    let active = true;
    getMyDrillResults(code, weekStart, addDays(weekStart, 6))
      .then((data) => active && setResults(Object.fromEntries((data.results || []).map((r) => [`${r.workout_date}|${r.drill_id}`, r]))))
      .catch(() => { /* results not available yet: logging still works per drill */ });
    return () => { active = false; };
  }, [code, weekStart, version]);
  const yesterday = addDays(today, -1);

  const isCurrent = weekStart >= currentWeekStart;
  const byDate = Object.fromEntries(state.workouts.map((w) => [w.workout_date, w]));
  const days = weekDays(weekStart);
  // A gym session this athlete left mid-way on this phone (the timer asks to continue).
  const [inProgress] = useState(() => {
    const p = readProgress();
    return p && p.code === code && p.phase !== 'ready' && Date.now() - (p.savedAt || 0) < PROGRESS_MAX_AGE_MS ? p.date : null;
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setWeekStart(addDays(weekStart, -7))}
          className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          aria-label="Previous week"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-center">
          <p className="text-sm font-semibold tabular-nums">{shortDate(days[0])} – {shortDate(days[6])}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{isCurrent ? 'This week' : 'Past week'}</p>
        </div>
        <button
          type="button"
          onClick={() => setWeekStart(addDays(weekStart, 7))}
          disabled={isCurrent}
          className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-30"
          aria-label="Next week"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {state.loading && (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 text-orange-500 animate-spin" aria-label="Loading" /></div>
      )}
      {state.error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400 py-4">{state.error}</p>}

      {!state.loading && !state.error && days.map((iso) => {
        const w = byDate[iso];
        const drills = w?.drills || [];
        const isToday = iso === today;
        return (
          <section
            key={iso}
            className={`rounded-2xl border bg-white dark:bg-slate-900 ${isToday ? 'border-orange-400 dark:border-orange-500' : 'border-slate-200 dark:border-slate-800'}`}
          >
            <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold leading-tight">
                  {dayName(iso)} {isToday && <span className="ml-1 text-xs font-semibold text-orange-600 dark:text-orange-400">Today</span>}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{shortDate(iso)}{w?.workout_title ? ` · ${w.workout_title}` : ''}</p>
              </div>
              {dayHasGym(drills) && (
                <button
                  type="button"
                  onClick={() => onStartSession(iso, drills)}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" /> {inProgress === iso ? 'Continue session' : 'Start session'}
                </button>
              )}
            </div>
            {drills.length === 0 ? (
              <p className="px-4 pb-3 text-sm text-slate-500 dark:text-slate-400">Rest day</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {drills.map((d, i) => (
                  <li key={d.id || i} className="px-4 py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <p dir="auto" className="min-w-0 text-[14px] font-semibold leading-snug"><ExerciseName>{d.title}</ExerciseName></p>
                      {intensity(d) && <span className="shrink-0 text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">{intensity(d)}</span>}
                    </div>
                    <p className="text-[13px] text-slate-700 dark:text-slate-200 tabular-nums">
                      {prescription(d)}
                      {restLabel(d) && <span className="text-slate-500 dark:text-slate-400"> · {restLabel(d)}</span>}
                      {d.superSetNext && <span className="ml-1.5 px-1.5 rounded-md bg-indigo-500 text-white text-[11px] font-semibold">Superset</span>}
                    </p>
                    {d.details && <p dir="auto" className="mt-1 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">{d.details}</p>}
                    <DrillResult
                      key={`${iso}|${d.id}`}
                      code={code}
                      date={iso}
                      drill={d}
                      saved={results[`${iso}|${d.id}`]}
                      canLog={iso === today || iso === yesterday}
                      onSaved={(drillId, r) => setResults((prev) => {
                        const next = { ...prev };
                        if (r) next[`${iso}|${drillId}`] = r;
                        else delete next[`${iso}|${drillId}`];
                        return next;
                      })}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
