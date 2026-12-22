import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Timer, Plus, Trash2, Loader2 } from 'lucide-react';
import { TEST_KEYS, TIMING_METHODS, latestValidTests } from '../../data/speedTests.js';
import { fetchAthleteTests, addAthleteTest, updateAthleteTest, deleteAthleteTest } from './testsApi.js';
import { cairoToday } from '../Readiness/coachReadiness.js';

const LABEL = Object.fromEntries(TEST_KEYS.map((t) => [t.key, t.label]));
const inputCls =
  'w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white text-xs outline-none focus:ring-2 focus:ring-orange-500';

const emptyForm = () => ({ test_date: cairoToday(), test_key: 'm100', value: '', timing: 'hand', valid: true, note: '' });

// Dated speed tests. Saved straight to the database (not with the profile's
// Save button). Target paces use the latest valid test per distance.
export default function SpeedTestHistory({ athleteId, onTestsChanged }) {
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const formId = useId();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchAthleteTests(athleteId)
      .then((rows) => alive && setTests(rows))
      .catch((e) => alive && setError(e.message || 'Could not load tests'))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [athleteId]);

  const publish = (rows) => {
    setTests(rows);
    onTestsChanged?.(rows);
  };

  const latest = useMemo(() => latestValidTests(tests), [tests]);

  const add = async (e) => {
    e.preventDefault();
    e.stopPropagation(); // React would pass it on to the profile form and save the profile
    const value = parseFloat(form.value);
    if (!(value > 0)) { setError('Enter a time in seconds'); return; }
    if (!form.valid && !form.note.trim()) { setError('Write why the test is invalid'); return; }
    setBusy(true); setError('');
    try {
      const row = await addAthleteTest(athleteId, { ...form, value });
      const rows = [row, ...tests].sort((a, b) => (a.test_date === b.test_date ? String(b.created_at).localeCompare(String(a.created_at)) : b.test_date.localeCompare(a.test_date)));
      publish(rows);
      setForm((f) => ({ ...emptyForm(), test_date: f.test_date, timing: f.timing }));
    } catch (err) {
      setError(err.message || 'Could not save the test');
    } finally {
      setBusy(false);
    }
  };

  const toggleValid = async (t) => {
    let note = t.note || '';
    if (t.valid) {
      const reason = window.prompt('Why is this test invalid? (e.g. small knock, headwind, not all-out)', note);
      if (reason === null) return;
      if (!reason.trim()) { setError('Write why the test is invalid'); return; }
      note = reason.trim();
    }
    setError('');
    try {
      const row = await updateAthleteTest(t.id, { valid: !t.valid, note: note || null });
      publish(tests.map((x) => (x.id === t.id ? row : x)));
    } catch (err) {
      setError(err.message || 'Could not update the test');
    }
  };

  const remove = async (t) => {
    if (!window.confirm(`Delete the ${LABEL[t.test_key]} test of ${t.test_date} (${t.value} s)? Mark it invalid instead if it really happened.`)) return;
    setError('');
    try {
      await deleteAthleteTest(t.id);
      publish(tests.filter((x) => x.id !== t.id));
    } catch (err) {
      setError(err.message || 'Could not delete the test');
    }
  };

  return (
    <div className="border border-slate-100 dark:border-slate-700/60 rounded-2xl p-4 space-y-3 bg-white dark:bg-slate-800">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
          <Timer className="w-3.5 h-3.5 text-orange-500" /> Speed test history
        </h4>
        <span className="text-[10px] text-slate-400">Saved right away. Target paces use the latest valid test.</span>
      </div>

      {/* This block sits inside the profile form, and a form inside a form breaks:
          the browser reloads the page instead of saving. So the form element lives
          in <body> and the fields point to it. */}
      {createPortal(<form id={formId} onSubmit={add} />, document.body)}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
        <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Date
          <input form={formId} type="date" className={inputCls} value={form.test_date} onChange={(e) => setForm({ ...form, test_date: e.target.value })} required />
        </label>
        <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Test
          <select form={formId} className={inputCls} value={form.test_key} onChange={(e) => setForm({ ...form, test_key: e.target.value })}>
            {TEST_KEYS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
        <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Time (s)
          <input form={formId} type="number" step="0.01" min="0" className={inputCls} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} placeholder="e.g. 10.75" required />
        </label>
        <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Timing
          <select form={formId} className={inputCls} value={form.timing} onChange={(e) => setForm({ ...form, timing: e.target.value })}>
            {TIMING_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 pb-1.5">
          <input form={formId} type="checkbox" checked={!form.valid} onChange={(e) => setForm({ ...form, valid: !e.target.checked })} />
          Invalid
        </label>
        <button type="submit" form={formId} disabled={busy} className="flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-orange-500 text-white text-xs font-bold disabled:opacity-60">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Add
        </button>
        <input
          form={formId}
          className={`${inputCls} col-span-2 sm:col-span-6`}
          value={form.note}
          maxLength={300}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          placeholder={form.valid ? 'Note (wind, surface, splits…), optional' : 'Why is it invalid? (required)'}
        />
      </div>

      {error && <p className="text-[11px] font-semibold text-rose-600">{error}</p>}

      {loading ? (
        <p className="text-[11px] text-slate-400 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading tests…</p>
      ) : tests.length === 0 ? (
        <p className="text-[11px] text-slate-400">No tests yet. Until there is one, target paces use the PBs above.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[11.5px]">
            <thead>
              <tr className="text-left text-[9px] uppercase tracking-widest text-slate-400">
                <th className="py-1 pr-2">Date</th><th className="pr-2">Test</th><th className="pr-2">Time</th><th className="pr-2">Timing</th><th className="pr-2">Status</th><th className="pr-2">Note</th><th />
              </tr>
            </thead>
            <tbody>
              {tests.map((t) => {
                const inUse = latest[t.test_key]?.id === t.id;
                return (
                  <tr key={t.id} className={`border-t border-slate-100 dark:border-slate-700/60 ${t.valid ? '' : 'text-slate-400'}`}>
                    <td className="py-1 pr-2 tl-num whitespace-nowrap">{t.test_date}</td>
                    <td className="pr-2 whitespace-nowrap">{LABEL[t.test_key] || t.test_key}</td>
                    <td className={`pr-2 tl-num font-semibold ${t.valid ? 'text-slate-800 dark:text-slate-100' : 'line-through'}`}>{Number(t.value).toFixed(2)} s</td>
                    <td className="pr-2 capitalize">{t.timing}</td>
                    <td className="pr-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleValid(t)}
                        className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${t.valid ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400' : 'border-rose-300 text-rose-600'}`}
                        title={t.valid ? 'Click to mark INVALID' : 'Click to mark valid'}
                      >
                        {t.valid ? 'Valid' : 'INVALID'}
                      </button>
                      {inUse && <span className="ml-1 text-[10px] font-bold text-orange-600" title="Latest valid test for this distance: used for target paces">● in use</span>}
                    </td>
                    <td className="pr-2 text-slate-500 dark:text-slate-400 max-w-[180px] truncate" title={t.note || ''}>{t.note}</td>
                    <td>
                      <button type="button" onClick={() => remove(t)} className="p-1 text-slate-400 hover:text-rose-600" title="Delete test" aria-label="Delete test">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
