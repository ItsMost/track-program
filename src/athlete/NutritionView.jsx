import { useEffect, useState } from 'react';
import { BedDouble, Flame, HandHeart, Loader2, Pill, ShieldCheck, StickyNote, Utensils } from 'lucide-react';
import { getMyNutrition } from './api';
import { shortDate } from './cairoDate';
import { buildToday, isPlanEmpty, normalizePlan, SUPPLEMENT_DAYS } from '../data/nutritionPlan.js';

// The athlete's own Nutrition & Recovery plan, read-only (code-checked RPC only).
// Top: what matters today (HIGH day highlights, massage reminder).
// Below: the full plan.

const DAYS_LABEL = Object.fromEntries(SUPPLEMENT_DAYS.map((d) => [d.value, d.label]));
const SLOT_LABEL = { pre_training: 'Pre-training', post_training: 'Post-training' };
const fmtNum = (n) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(n);

export default function NutritionView({ code, version }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });

  useEffect(() => {
    let active = true;
    getMyNutrition(code)
      .then((d) => active && setState({ loading: false, error: '', data: d }))
      .catch((e) => active && setState({ loading: false, error: e.message, data: null }));
    return () => { active = false; };
  }, [code, version]);

  if (state.loading) return <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 text-orange-500 animate-spin" aria-label="Loading" /></div>;
  if (state.error) return <p role="alert" className="text-sm text-rose-600 dark:text-rose-400 py-4">{state.error}</p>;

  const { data } = state;
  if (!data.plan || isPlanEmpty(data.plan)) {
    return (
      <div className="space-y-3">
        <h2 className="text-base font-semibold">Nutrition & Recovery</h2>
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-8 text-center">
          <Utensils className="w-6 h-6 mx-auto text-slate-400" />
          <p className="mt-2 text-sm font-semibold">No plan yet</p>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">Your coach hasn't set up your nutrition plan yet.</p>
        </div>
      </div>
    );
  }

  const plan = normalizePlan(data.plan);
  const today = buildToday(plan, { workoutTitle: data.today_workout_title, hasMassage: data.today_has_massage, today: data.today });
  const t = plan.targets;

  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold">Nutrition & Recovery</h2>

      {/* TODAY */}
      <section className={`rounded-2xl border bg-white dark:bg-slate-900 ${today.high ? 'border-orange-400 dark:border-orange-500' : 'border-slate-200 dark:border-slate-800'}`}>
        <div className="px-4 pt-3 pb-2 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">Today · {shortDate(data.today)}</p>
            <h3 className="text-[15px] font-semibold leading-tight">{data.today_workout_title || 'No workout today'}</h3>
          </div>
          {today.hasWorkout && (
            <span className={`shrink-0 px-2 py-1 rounded-lg text-[11px] font-bold ${today.high ? 'bg-orange-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
              {today.high ? 'HIGH day' : 'Normal day'}
            </span>
          )}
        </div>

        {today.massageToday && (
          <div role="note" className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-[13px] font-semibold text-emerald-800 dark:text-emerald-300">
            <HandHeart className="w-4 h-4 shrink-0" /> Sports massage today
          </div>
        )}

        <div className="px-4 pb-3 grid grid-cols-3 gap-2 text-center">
          <Stat label="Carbs" value={today.carbsG !== null ? `${today.carbsG} g` : today.carbsPerKg !== null ? `${fmtNum(today.carbsPerKg)} g/kg` : '—'} />
          <Stat label="Protein" value={rangeText(t.protein_g_min, t.protein_g_max, ' g')} />
          <Stat label="Water" value={t.water_l !== null ? `${fmtNum(t.water_l)} L` : '—'} />
          {today.kcal !== null && <Stat label="Calories" value={`${fmtNum(today.kcal)} kcal`} />}
          {t.fat_g.trim() && <Stat label="Fat" value={/\d$/.test(t.fat_g.trim()) ? `${t.fat_g.trim()} g` : t.fat_g} />}
        </div>
        {t.goal.trim() && (
          <div className="px-4 pb-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Goal</p>
            <p dir="auto" className="text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-line break-words leading-snug">{t.goal.trim()}</p>
          </div>
        )}

        {today.high && (today.meals.some((m) => m.highlight) || today.supplements.some((s) => s.highlight)) && (
          <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-3 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1"><Flame className="w-3.5 h-3.5 text-orange-500" /> Key for today</p>
            <ul className="space-y-1.5">
              {today.meals.filter((m) => m.highlight).map((m, i) => (
                <li key={`m${i}`} className="text-[13px]">
                  <span className="font-semibold tabular-nums">{m.time && `${m.time} · `}{m.label || SLOT_LABEL[m.slotResolved] || 'Meal'}</span>
                  {m.foods && (m.foods.includes('\n')
                    ? <p dir="auto" className="mt-0.5 text-slate-600 dark:text-slate-300 whitespace-pre-line break-words leading-snug">{m.foods}</p>
                    : <span className="text-slate-600 dark:text-slate-300 break-words"> — {m.foods}</span>)}
                </li>
              ))}
              {today.supplements.filter((s) => s.highlight).map((s, i) => (
                <li key={`s${i}`} className="text-[13px]">
                  <span className="font-semibold">{s.name}</span>
                  <span className="text-slate-600 dark:text-slate-300">{[s.dose, s.timing].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* SCHEDULE */}
      {today.meals.length > 0 && (
        <Card icon={Utensils} title="Daily schedule" subtitle={today.high ? 'HIGH day' : undefined}>
          <ol className="relative ml-1 border-l-2 border-slate-200 dark:border-slate-800 space-y-3 py-1">
            {today.meals.map((m, i) => (
              <li key={i} className="relative pl-4">
                <span className={`absolute -left-[7px] top-1.5 w-3 h-3 rounded-full border-2 ${m.highlight ? 'bg-orange-500 border-orange-500' : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'}`} />
                <div className={m.highlight ? 'rounded-xl bg-orange-50 dark:bg-orange-950/30 -mx-2 px-2 py-1' : ''}>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    {m.time && <span className="text-[13px] font-bold tabular-nums">{m.time}</span>}
                    <span className="text-[14px] font-semibold">{m.label || SLOT_LABEL[m.slotResolved] || 'Meal'}</span>
                    {m.slotResolved && <Tag>{SLOT_LABEL[m.slotResolved]}</Tag>}
                    {m.high_day_only && <Tag tone="orange">HIGH days</Tag>}
                  </div>
                  {m.foods && <p dir="auto" className="text-[13px] text-slate-700 dark:text-slate-200 leading-snug whitespace-pre-line break-words">{m.foods}</p>}
                  {m.notes && <p dir="auto" className="text-[12.5px] text-slate-500 dark:text-slate-400 leading-snug whitespace-pre-line break-words">{m.notes}</p>}
                </div>
              </li>
            ))}
          </ol>
          {!today.high && plan.daily_schedule.some((m) => m.high_day_only) && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Extra meals for HIGH days are hidden today.</p>
          )}
        </Card>
      )}

      {/* SUPPLEMENTS */}
      {plan.supplements.length > 0 && (
        <Card icon={Pill} title="Supplements">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 -mx-4">
            {plan.supplements.map((s, i) => {
              const hl = today.high && s.days === 'high_days';
              return (
                <li key={i} className={`px-4 py-2.5 ${hl ? 'bg-orange-50 dark:bg-orange-950/30' : ''}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="text-[14px] font-semibold leading-snug flex items-center gap-1.5">
                      {s.name}
                      {s.certified_required && <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Use a certified product" />}
                    </p>
                    {s.dose && <span className="min-w-0 text-[13px] font-semibold tabular-nums">{s.dose}</span>}
                  </div>
                  <p className="text-[13px] text-slate-600 dark:text-slate-300">
                    {[s.timing.trim() !== '-' && s.timing, DAYS_LABEL[s.days]].filter(Boolean).join(' · ')}
                  </p>
                  {s.purpose && <p dir="auto" className="text-[12.5px] text-slate-500 dark:text-slate-400">{s.purpose}</p>}
                  {s.notes && <p dir="auto" className="text-[12.5px] text-slate-500 dark:text-slate-400 whitespace-pre-line">{s.notes}</p>}
                  {s.certified_required && <p className="text-[12px] text-emerald-700 dark:text-emerald-400">Use a batch-tested / certified product only.</p>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {/* SLEEP */}
      {(plan.sleep.target_hours !== null || plan.sleep.bedtime || plan.sleep.wake_time || plan.sleep.rules.length > 0) && (
        <Card icon={BedDouble} title="Sleep">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Target" value={plan.sleep.target_hours !== null ? `${fmtNum(plan.sleep.target_hours)} h` : '—'} />
            <Stat label="Bedtime" value={plan.sleep.bedtime || '—'} />
            <Stat label="Wake up" value={plan.sleep.wake_time || '—'} />
          </div>
          {plan.sleep.rules.length > 0 && (
            <ul className="mt-3 space-y-1 list-disc pl-5 text-[13px] text-slate-700 dark:text-slate-200">
              {plan.sleep.rules.map((r, i) => <li key={i} dir="auto">{r}</li>)}
            </ul>
          )}
        </Card>
      )}

      {/* MASSAGE */}
      {(plan.massage.frequency || plan.massage.rules || plan.massage.next_dates.length > 0) && (
        <Card icon={HandHeart} title="Massage" subtitle={plan.massage.frequency || undefined}>
          {plan.massage.next_dates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {plan.massage.next_dates.map((d) => (
                <span
                  key={d}
                  className={`px-2.5 py-1 rounded-lg text-[12.5px] font-semibold tabular-nums ${
                    d === data.today
                      ? 'bg-emerald-600 text-white'
                      : d === today.nextMassage
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                      : d < data.today
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 line-through'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {shortDate(d)}{d === data.today ? ' · today' : d === today.nextMassage ? ' · next' : ''}
                </span>
              ))}
            </div>
          )}
          {plan.massage.rules && <p dir="auto" className="mt-2 text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-line">{plan.massage.rules}</p>}
        </Card>
      )}

      {/* NOTES */}
      {plan.notes && (
        <Card icon={StickyNote} title="Coach notes">
          <p dir="auto" className="text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">{plan.notes}</p>
        </Card>
      )}
    </div>
  );
}

function rangeText(min, max, unit) {
  if (min !== null && max !== null) return min === max ? `${fmtNum(min)}${unit}` : `${fmtNum(min)}–${fmtNum(max)}${unit}`;
  if (min !== null) return `≥ ${fmtNum(min)}${unit}`;
  if (max !== null) return `≤ ${fmtNum(max)}${unit}`;
  return '—';
}

function Card({ icon: Icon, title, subtitle, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className="shrink-0 text-[15px] font-semibold flex items-center gap-2"><Icon className="w-4 h-4 text-orange-500" /> {title}</h3>
        {subtitle && <span className="min-w-0 text-right text-xs text-slate-500 dark:text-slate-400">{subtitle}</span>}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-2 py-2">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-[14px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Tag({ children, tone }) {
  return (
    <span className={`px-1.5 rounded-md text-[11px] font-semibold ${tone === 'orange' ? 'bg-orange-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
      {children}
    </span>
  );
}
