import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown, ArrowUp, BedDouble, Copy, Droplets, HandHeart, Loader2, Pill, Plus, Save, StickyNote, Trash2, Utensils,
} from 'lucide-react';
import { supabase } from '../../supabaseClient';
import {
  copyPlan, emptyMeal, emptySupplement, MEAL_SLOTS, normalizePlan, NUTRITION_TABLE, planForSave, SUPPLEMENT_DAYS, totalMonthlyCost,
  unnamedSupplements,
} from '../../data/nutritionPlan.js';

// Coach editor for one athlete's Nutrition & Recovery plan
// (table track_athlete_nutrition_plans, coach-only RLS).

const inputCls =
  'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white font-semibold text-xs outline-none focus:ring-2 focus:ring-orange-500';
const labelCls = 'block text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-1.5';
const iconBtn =
  'p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 disabled:hover:bg-transparent';

const toNum = (v) => (v === '' ? null : Number(v));
const numVal = (v) => (v === null || v === undefined ? '' : v);
const egp = (n) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n)} EGP`;

const move = (list, i, dir) => {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

export default function NutritionPlanEditor({ athlete, athletes = [], onDirtyChange, onSaved }) {
  const athleteWeight = Number(athlete.weight) > 0 ? Number(athlete.weight) : null;
  const [plan, setPlan] = useState(null);
  const [exists, setExists] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { kind: 'ok'|'error', text }
  const [dirty, setDirty] = useState(false);
  const [copyFrom, setCopyFrom] = useState('');
  const [copying, setCopying] = useState(false);

  useEffect(() => {
    // loads once per athlete; the parent remounts this editor (key) for another athlete
    let active = true;
    supabase
      .from(NUTRITION_TABLE)
      .select('*')
      .eq('athlete_id', athlete.id)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setLoadError(error.message || 'Could not load the plan.');
          setPlan(null);
        } else {
          const row = (data || [])[0] || null;
          const p = normalizePlan(row);
          if (!row && p.body_weight_kg === null) p.body_weight_kg = athleteWeight;
          setPlan(p);
          setExists(!!row);
        }
        setLoading(false);
      });
    return () => { active = false; };
  }, [athlete.id, athleteWeight]);

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  const update = (fn) => {
    setPlan((prev) => fn(prev));
    setDirty(true);
    setMessage(null);
  };
  const setField = (key, value) => update((p) => ({ ...p, [key]: value }));
  const setIn = (section, key, value) => update((p) => ({ ...p, [section]: { ...p[section], [key]: value } }));
  const setListItem = (key, i, field, value) =>
    update((p) => ({ ...p, [key]: p[key].map((x, idx) => (idx === i ? { ...x, [field]: value } : x)) }));

  const otherAthletes = useMemo(
    () => athletes.filter((a) => a.id !== athlete.id).sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [athletes, athlete.id],
  );
  const monthlyCost = plan ? totalMonthlyCost(plan.supplements) : 0;

  const handleCopy = async () => {
    const source = otherAthletes.find((a) => a.id === copyFrom);
    if (!source) return;
    setCopying(true);
    setMessage(null);
    const { data, error } = await supabase.from(NUTRITION_TABLE).select('*').eq('athlete_id', source.id);
    setCopying(false);
    if (error) { setMessage({ kind: 'error', text: error.message || 'Could not load that plan.' }); return; }
    const row = (data || [])[0];
    if (!row) { setMessage({ kind: 'error', text: `${source.name} has no plan yet.` }); return; }
    if (!window.confirm(`Replace the form with ${source.name}'s plan? Nothing is saved until you click Save plan.`)) return;
    update((p) => copyPlan(row, { ...p, body_weight_kg: p.body_weight_kg ?? athleteWeight }));
    setMessage({ kind: 'ok', text: `Copied from ${source.name} (without goal or massage dates). Review it, then click Save plan.` });
    setCopyFrom('');
  };

  const handleSave = async () => {
    const unnamed = unnamedSupplements(plan.supplements);
    if (unnamed.length > 0) {
      setMessage({ kind: 'error', text: `Not saved: add a name to supplement ${unnamed.join(', ')}, or remove it.` });
      return;
    }
    setSaving(true);
    setMessage(null);
    const clean = planForSave(plan);
    const { error } = await supabase
      .from(NUTRITION_TABLE)
      .upsert({ athlete_id: athlete.id, ...clean }, { onConflict: 'athlete_id' });
    setSaving(false);
    if (error) {
      setMessage({ kind: 'error', text: error.message || 'Could not save the plan.' });
      return;
    }
    setPlan(normalizePlan(clean));
    setExists(true);
    setDirty(false);
    setMessage({ kind: 'ok', text: 'Plan saved.' });
    onSaved?.();
  };

  if (loading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 text-orange-500 animate-spin" aria-label="Loading plan" /></div>;
  }
  if (loadError) {
    return <p role="alert" className="p-6 text-sm text-rose-600 dark:text-rose-400">{loadError}</p>;
  }

  return (
    <div>
      <div className="p-6 max-h-[60vh] overflow-y-auto space-y-6">
        {/* Status + copy */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {exists ? 'Editing the saved plan.' : `${athlete.name || 'This athlete'} has no plan yet. Fill it in or copy one.`}
          </p>
          <div className="flex items-end gap-2">
            <div>
              <label htmlFor="copy-plan-from" className={labelCls}>Copy plan from another athlete</label>
              <select id="copy-plan-from" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className={`${inputCls} min-w-[12rem]`}>
                <option value="">Choose athlete…</option>
                {otherAthletes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!copyFrom || copying}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-xs font-bold flex items-center gap-1.5"
            >
              {copying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />} Copy
            </button>
          </div>
        </div>

        {/* Targets */}
        <Section icon={Droplets} title="Daily targets">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <NumField label="Body weight (kg)" value={plan.body_weight_kg} step="0.1" onChange={(v) => setField('body_weight_kg', v)} />
            <NumField label="Protein min (g)" value={plan.targets.protein_g_min} onChange={(v) => setIn('targets', 'protein_g_min', v)} />
            <NumField label="Protein max (g)" value={plan.targets.protein_g_max} onChange={(v) => setIn('targets', 'protein_g_max', v)} />
            <NumField label="Carbs HIGH day (g/kg)" value={plan.targets.carbs_high_day_g_per_kg} step="0.1" onChange={(v) => setIn('targets', 'carbs_high_day_g_per_kg', v)} />
            <NumField label="Carbs LOW day (g/kg)" value={plan.targets.carbs_low_day_g_per_kg} step="0.1" onChange={(v) => setIn('targets', 'carbs_low_day_g_per_kg', v)} />
            <NumField label="Water (L)" value={plan.targets.water_l} step="0.1" onChange={(v) => setIn('targets', 'water_l', v)} />
            <NumField label="Calories HIGH day (kcal)" value={plan.targets.kcal_high_day} onChange={(v) => setIn('targets', 'kcal_high_day', v)} />
            <NumField label="Calories LOW day (kcal)" value={plan.targets.kcal_low_day} onChange={(v) => setIn('targets', 'kcal_low_day', v)} />
            <TextField label="Fat (g)" value={plan.targets.fat_g} placeholder="70-85" onChange={(v) => setIn('targets', 'fat_g', v)} />
          </div>
          <TextArea label="Goal" value={plan.targets.goal} onChange={(v) => setIn('targets', 'goal', v)} />
        </Section>

        {/* Daily schedule */}
        <Section
          icon={Utensils}
          title="Daily schedule"
          action={<AddButton onClick={() => update((p) => ({ ...p, daily_schedule: [...p.daily_schedule, emptyMeal()] }))} label="Add meal" />}
        >
          {plan.daily_schedule.length === 0 && <Empty text="No meals yet." />}
          <div className="space-y-3">
            {plan.daily_schedule.map((m, i) => (
              <ItemCard
                key={i}
                index={i}
                count={plan.daily_schedule.length}
                onMove={(dir) => update((p) => ({ ...p, daily_schedule: move(p.daily_schedule, i, dir) }))}
                onRemove={() => update((p) => ({ ...p, daily_schedule: p.daily_schedule.filter((_, idx) => idx !== i) }))}
                title={m.label || `Meal ${i + 1}`}
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <TextField label="Time" value={m.time} placeholder="13:00 or 13:00-15:00" onChange={(v) => setListItem('daily_schedule', i, 'time', v)} />
                  <TextField label="Label" value={m.label} placeholder="Breakfast" onChange={(v) => setListItem('daily_schedule', i, 'label', v)} />
                  <div>
                    <label className={labelCls}>Training meal</label>
                    <select value={m.slot || ''} onChange={(e) => setListItem('daily_schedule', i, 'slot', e.target.value || null)} className={inputCls}>
                      {MEAL_SLOTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                  <Check label="HIGH days only" checked={m.high_day_only} onChange={(v) => setListItem('daily_schedule', i, 'high_day_only', v)} />
                </div>
                <TextArea label="Foods" value={m.foods} placeholder="Oats 80 g, 3 eggs, banana" onChange={(v) => setListItem('daily_schedule', i, 'foods', v)} />
                <TextArea label="Notes" value={m.notes} onChange={(v) => setListItem('daily_schedule', i, 'notes', v)} />
              </ItemCard>
            ))}
          </div>
        </Section>

        {/* Supplements */}
        <Section
          icon={Pill}
          title="Supplements"
          action={<AddButton onClick={() => update((p) => ({ ...p, supplements: [...p.supplements, emptySupplement()] }))} label="Add supplement" />}
        >
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Estimated monthly cost: <span className="text-orange-600 dark:text-orange-400">{egp(monthlyCost)}</span>
          </p>
          {plan.supplements.length === 0 && <Empty text="No supplements yet." />}
          <div className="space-y-3">
            {plan.supplements.map((s, i) => (
              <ItemCard
                key={i}
                index={i}
                count={plan.supplements.length}
                onMove={(dir) => update((p) => ({ ...p, supplements: move(p.supplements, i, dir) }))}
                onRemove={() => update((p) => ({ ...p, supplements: p.supplements.filter((_, idx) => idx !== i) }))}
                title={s.name || `Supplement ${i + 1}`}
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <TextField label="Name" value={s.name} placeholder="Creatine" onChange={(v) => setListItem('supplements', i, 'name', v)} />
                  <TextField label="Dose" value={s.dose} placeholder="5 g" onChange={(v) => setListItem('supplements', i, 'dose', v)} />
                  <TextField label="Timing" value={s.timing} placeholder="With breakfast" onChange={(v) => setListItem('supplements', i, 'timing', v)} />
                  <div>
                    <label className={labelCls}>Days</label>
                    <select value={s.days} onChange={(e) => setListItem('supplements', i, 'days', e.target.value)} className={inputCls}>
                      {SUPPLEMENT_DAYS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                  <TextField label="Purpose" value={s.purpose} onChange={(v) => setListItem('supplements', i, 'purpose', v)} />
                  <div>
                    <label className={labelCls}>Evidence</label>
                    <select value={s.evidence} onChange={(e) => setListItem('supplements', i, 'evidence', e.target.value)} className={inputCls}>
                      <option value="">—</option>
                      <option value="A">A</option>
                      <option value="B">B</option>
                    </select>
                  </div>
                  <NumField label="Monthly cost (EGP)" value={s.est_monthly_cost_egp} onChange={(v) => setListItem('supplements', i, 'est_monthly_cost_egp', v)} />
                  <Check label="Certified product required" checked={s.certified_required} onChange={(v) => setListItem('supplements', i, 'certified_required', v)} />
                </div>
                <TextArea label="Notes" value={s.notes} onChange={(v) => setListItem('supplements', i, 'notes', v)} />
              </ItemCard>
            ))}
          </div>
        </Section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Massage */}
          <Section icon={HandHeart} title="Massage">
            <TextField label="Frequency" value={plan.massage.frequency} placeholder="Every 2 weeks" onChange={(v) => setIn('massage', 'frequency', v)} />
            <TextArea label="Rules" value={plan.massage.rules} placeholder="Not within 48 h of a HIGH session" onChange={(v) => setIn('massage', 'rules', v)} />
            <ListField
              label="Next dates"
              items={plan.massage.next_dates}
              type="date"
              addLabel="Add date"
              onChange={(list) => setIn('massage', 'next_dates', list)}
            />
          </Section>

          {/* Sleep */}
          <Section icon={BedDouble} title="Sleep">
            <div className="grid grid-cols-3 gap-3">
              <NumField label="Target (h)" value={plan.sleep.target_hours} step="0.5" onChange={(v) => setIn('sleep', 'target_hours', v)} />
              <TextField label="Bedtime" type="time" value={plan.sleep.bedtime} onChange={(v) => setIn('sleep', 'bedtime', v)} />
              <TextField label="Wake time" type="time" value={plan.sleep.wake_time} onChange={(v) => setIn('sleep', 'wake_time', v)} />
            </div>
            <ListField
              label="Rules"
              items={plan.sleep.rules}
              placeholder="No screens 30 min before bed"
              addLabel="Add rule"
              onChange={(list) => setIn('sleep', 'rules', list)}
            />
          </Section>
        </div>

        <Section icon={StickyNote} title="Notes">
          <TextArea label="Notes for the athlete" value={plan.notes} rows={4} onChange={(v) => setField('notes', v)} />
        </Section>
      </div>

      <div className="p-5 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-3">
        <p
          role={message?.kind === 'error' ? 'alert' : 'status'}
          className={`text-xs font-semibold ${message?.kind === 'error' ? 'text-rose-600 dark:text-rose-400' : message ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
        >
          {message?.text || (dirty ? 'Unsaved changes' : '')}
        </p>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !dirty}
          className="px-6 py-2 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white rounded-xl shadow-md shadow-orange-500/10 font-bold text-sm flex items-center gap-2"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save plan
        </button>
      </div>
    </div>
  );
}

function Section({ icon: Icon, title, action, children }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-700 pb-2">
        <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
          <Icon className="w-4 h-4 text-orange-500" /> {title}
        </h4>
        {action}
      </div>
      {children}
    </section>
  );
}

function ItemCard({ index, count, onMove, onRemove, title, children }) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-3 bg-white dark:bg-slate-800">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{title}</span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button type="button" className={iconBtn} disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move up"><ArrowUp className="w-3.5 h-3.5" /></button>
          <button type="button" className={iconBtn} disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Move down"><ArrowDown className="w-3.5 h-3.5" /></button>
          <button type="button" className={`${iconBtn} hover:!text-rose-500`} onClick={onRemove} aria-label="Remove"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      </div>
      {children}
    </div>
  );
}

function AddButton({ onClick, label }) {
  return (
    <button type="button" onClick={onClick} className="px-2.5 py-1 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400 hover:bg-orange-500/20 text-[11px] font-bold flex items-center gap-1">
      <Plus className="w-3.5 h-3.5" /> {label}
    </button>
  );
}

function Empty({ text }) {
  return <p className="text-xs text-slate-400 dark:text-slate-500 italic">{text}</p>;
}

function TextField({ label, value, onChange, type = 'text', placeholder }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={inputCls} />
    </div>
  );
}

function NumField({ label, value, onChange, step = '1' }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <input type="number" min="0" step={step} value={numVal(value)} onChange={(e) => onChange(toNum(e.target.value))} className={inputCls} />
    </div>
  );
}

function TextArea({ label, value, onChange, placeholder, rows = 2 }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <textarea rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`${inputCls} font-medium resize-y`} />
    </div>
  );
}

function Check({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 self-end pb-2 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 accent-orange-500" />
      {label}
    </label>
  );
}

function ListField({ label, items, onChange, type = 'text', placeholder, addLabel }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className={`${labelCls} mb-0`}>{label}</span>
        <AddButton onClick={() => onChange([...items, ''])} label={addLabel} />
      </div>
      {items.length === 0 && <Empty text="None yet." />}
      {items.map((v, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <input
            type={type}
            value={v}
            placeholder={placeholder}
            aria-label={`${label} ${i + 1}`}
            onChange={(e) => onChange(items.map((x, idx) => (idx === i ? e.target.value : x)))}
            className={inputCls}
          />
          <button type="button" className={`${iconBtn} hover:!text-rose-500`} onClick={() => onChange(items.filter((_, idx) => idx !== i))} aria-label="Remove">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
