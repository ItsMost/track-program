import React from 'react';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import { cairoToday } from '../Readiness/coachReadiness.js';

export const EVENTS = ['60m', '100m', '200m', '400m', '800m', '100m/110m hurdles', '400m hurdles', 'Long jump', 'Triple jump', 'High jump', 'Other'];
const PROFILE_TYPES = [
  { key: 'unknown', label: 'Unknown (not tested)' },
  { key: 'speed', label: 'Speed type' },
  { key: 'balanced', label: 'Balanced' },
  { key: 'endurance', label: 'Endurance type' },
];
const STATUSES = [
  { key: 'normal', label: 'Normal training' },
  { key: 'returning', label: 'Returning from injury' },
  { key: 'detrained', label: 'Detrained (weeks of poor training)' },
];

const inputCls =
  'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white font-semibold text-xs outline-none focus:ring-2 focus:ring-orange-500';
const labelCls = 'block text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-1.5';

export const coachingProfileFromAthlete = (a = {}) => ({
  main_event: a.main_event || '',
  second_event: a.second_event || '',
  sex: a.sex || '',
  profile_type: a.profile_type || 'unknown',
  profile_type_date: a.profile_type_date || '',
  training_status: a.training_status || 'normal',
  status_note: a.status_note || '',
  races: Array.isArray(a.races) ? a.races : [],
});

// Coach-only profile fields (event, type, status, race calendar).
// Saved with the profile's Save button.
export default function CoachingProfileFields({ value, onChange }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  const races = value.races || [];
  const today = cairoToday();
  const setRace = (i, k, v) => set('races', races.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const sortedNext = races.filter((r) => r.date && r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const daysTo = sortedNext ? Math.round((Date.parse(`${sortedNext.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) : null;

  return (
    <div className="border border-slate-100 dark:border-slate-700/60 rounded-2xl p-4 space-y-3 bg-white dark:bg-slate-800">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
          <ClipboardList className="w-3.5 h-3.5 text-orange-500" /> Coaching profile
        </h4>
        <span className="text-[10px] text-slate-400">Coach only. The athlete never sees these.</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div>
          <label className={labelCls}>Main event</label>
          <select className={inputCls} value={value.main_event} onChange={(e) => set('main_event', e.target.value)}>
            <option value="">Not set</option>
            {EVENTS.map((ev) => <option key={ev} value={ev}>{ev}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>Second event</label>
          <select className={inputCls} value={value.second_event} onChange={(e) => set('second_event', e.target.value)}>
            <option value="">None</option>
            {EVENTS.map((ev) => <option key={ev} value={ev}>{ev}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>Sex</label>
          <select className={inputCls} value={value.sex} onChange={(e) => set('sex', e.target.value)}>
            <option value="">Not set</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Profile type</label>
          <select className={inputCls} value={value.profile_type} onChange={(e) => set('profile_type', e.target.value)}>
            {PROFILE_TYPES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls} title="Date of the tests the profile type is based on">Typed on</label>
          <input type="date" className={inputCls} value={value.profile_type_date} onChange={(e) => set('profile_type_date', e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>Training status</label>
          <select className={inputCls} value={value.training_status} onChange={(e) => set('training_status', e.target.value)}>
            {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>
      </div>

      {value.training_status !== 'normal' && (
        <div>
          <label className={labelCls}>Injury / status note</label>
          <textarea
            className={`${inputCls} font-medium`}
            rows={2}
            maxLength={500}
            value={value.status_note}
            onChange={(e) => set('status_note', e.target.value)}
            placeholder="Injury type and side, date, who cleared him, current pain (0-10), last normal week"
          />
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className={labelCls + ' mb-0'}>Race calendar</span>
          {sortedNext && (
            <span className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">
              Next: {sortedNext.name || 'race'} ({sortedNext.priority || 'B'}) in {daysTo} day{daysTo === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {races.map((r, i) => (
          <div key={i} className="grid grid-cols-[130px_1fr_70px_32px] gap-2 items-center">
            <input type="date" className={inputCls} value={r.date || ''} onChange={(e) => setRace(i, 'date', e.target.value)} aria-label="Race date" />
            <input className={inputCls} value={r.name || ''} maxLength={80} onChange={(e) => setRace(i, 'name', e.target.value)} placeholder="Race name, event" aria-label="Race name" />
            <select className={inputCls} value={r.priority || 'B'} onChange={(e) => setRace(i, 'priority', e.target.value)} aria-label="Priority" title="A = main race of the season">
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </select>
            <button type="button" onClick={() => set('races', races.filter((_, j) => j !== i))} className="p-1.5 text-slate-400 hover:text-rose-600" aria-label="Remove race">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => set('races', [...races, { date: '', name: '', priority: 'B' }])}
          className="flex items-center gap-1 text-[11px] font-bold text-orange-600 dark:text-orange-400"
        >
          <Plus className="w-3.5 h-3.5" /> Add race
        </button>
      </div>
    </div>
  );
}
