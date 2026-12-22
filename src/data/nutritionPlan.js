// Nutrition & Recovery plan: shape, defaults and the "Today" rules.
// Shared by the coach editor and the athlete portal.

/**
 * @typedef {{ protein_g_min?: number|null, protein_g_max?: number|null,
 *   carbs_high_day_g_per_kg?: number|null, carbs_low_day_g_per_kg?: number|null,
 *   water_l?: number|null, kcal_high_day?: number|null, kcal_low_day?: number|null,
 *   fat_g?: string, goal?: string }} NutritionTargets  fat_g is text: a range such as "70-85"
 * @typedef {'pre_training'|'post_training'|null} MealSlot
 * @typedef {{ time: string, label: string, foods: string, notes: string,
 *   high_day_only: boolean, slot?: MealSlot }} Meal
 * @typedef {'daily'|'high_days'|'race_only'} SupplementDays
 * @typedef {{ name: string, dose: string, timing: string, days: SupplementDays,
 *   purpose: string, evidence: 'A'|'B'|'', certified_required: boolean,
 *   est_monthly_cost_egp: number|null, notes: string }} Supplement
 * @typedef {{ frequency: string, rules: string, next_dates: string[] }} MassagePlan
 * @typedef {{ target_hours: number|null, bedtime: string, wake_time: string, rules: string[] }} SleepPlan
 * @typedef {{ body_weight_kg: number|null, targets: NutritionTargets, daily_schedule: Meal[],
 *   supplements: Supplement[], massage: MassagePlan, sleep: SleepPlan, notes: string }} NutritionPlan
 */

export const NUTRITION_TABLE = 'track_athlete_nutrition_plans';

export const SUPPLEMENT_DAYS = [
  { value: 'daily', label: 'Daily' },
  { value: 'high_days', label: 'HIGH days' },
  { value: 'race_only', label: 'Race days only' },
];

export const MEAL_SLOTS = [
  { value: '', label: '—' },
  { value: 'pre_training', label: 'Pre-training' },
  { value: 'post_training', label: 'Post-training' },
];

/** @returns {Meal} */
export const emptyMeal = () => ({ time: '', label: '', foods: '', notes: '', high_day_only: false, slot: null });

/** @returns {Supplement} */
export const emptySupplement = () => ({
  name: '', dose: '', timing: '', days: 'daily', purpose: '', evidence: '',
  certified_required: false, est_monthly_cost_egp: null, notes: '',
});

/** @returns {NutritionPlan} */
export const emptyPlan = () => ({
  body_weight_kg: null,
  targets: {
    protein_g_min: null, protein_g_max: null, carbs_high_day_g_per_kg: null, carbs_low_day_g_per_kg: null, water_l: null,
    kcal_high_day: null, kcal_low_day: null, fat_g: '', goal: '',
  },
  daily_schedule: [],
  supplements: [],
  massage: { frequency: '', rules: '', next_dates: [] },
  sleep: { target_hours: null, bedtime: '', wake_time: '', rules: [] },
  notes: '',
});

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (v === null || v === undefined ? '' : String(v));
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Turns a DB row (or anything partial / null) into a full plan with every
 * field present, so the UI never has to guard against missing keys.
 * @returns {NutritionPlan}
 */
export function normalizePlan(row) {
  const base = emptyPlan();
  if (!row) return base;
  const t = obj(row.targets);
  const m = obj(row.massage);
  const s = obj(row.sleep);
  return {
    body_weight_kg: num(row.body_weight_kg),
    targets: {
      ...t, // keep keys this version doesn't know, so saving never deletes them
      protein_g_min: num(t.protein_g_min),
      protein_g_max: num(t.protein_g_max),
      carbs_high_day_g_per_kg: num(t.carbs_high_day_g_per_kg),
      carbs_low_day_g_per_kg: num(t.carbs_low_day_g_per_kg),
      water_l: num(t.water_l),
      kcal_high_day: num(t.kcal_high_day),
      kcal_low_day: num(t.kcal_low_day),
      fat_g: str(t.fat_g),
      goal: str(t.goal),
    },
    daily_schedule: arr(row.daily_schedule).map((x) => {
      const r = obj(x);
      return {
        time: str(r.time), label: str(r.label), foods: str(r.foods), notes: str(r.notes),
        high_day_only: !!r.high_day_only,
        slot: r.slot === 'pre_training' || r.slot === 'post_training' ? r.slot : null,
      };
    }),
    supplements: arr(row.supplements).map((x) => {
      const r = obj(x);
      return {
        name: str(r.name), dose: str(r.dose), timing: str(r.timing),
        days: ['daily', 'high_days', 'race_only'].includes(r.days) ? r.days : 'daily',
        purpose: str(r.purpose),
        evidence: r.evidence === 'A' || r.evidence === 'B' ? r.evidence : '',
        certified_required: !!r.certified_required,
        est_monthly_cost_egp: num(r.est_monthly_cost_egp),
        notes: str(r.notes),
      };
    }),
    massage: {
      frequency: str(m.frequency),
      rules: str(m.rules),
      next_dates: arr(m.next_dates).map(str).filter(Boolean),
    },
    sleep: {
      target_hours: num(s.target_hours),
      bedtime: str(s.bedtime),
      wake_time: str(s.wake_time),
      rules: arr(s.rules).map(str).filter((r) => r.trim()),
    },
    notes: str(row.notes),
  };
}

/** True when the coach has not filled in anything yet. */
export function isPlanEmpty(plan) {
  const p = normalizePlan(plan);
  return (
    p.body_weight_kg === null &&
    Object.values(p.targets).every((v) => v === null || (typeof v === 'string' && !v.trim())) &&
    p.daily_schedule.length === 0 &&
    p.supplements.length === 0 &&
    !p.massage.frequency && !p.massage.rules && p.massage.next_dates.length === 0 &&
    p.sleep.target_hours === null && !p.sleep.bedtime && !p.sleep.wake_time && p.sleep.rules.length === 0 &&
    !p.notes.trim()
  );
}

/** Sum of est_monthly_cost_egp over all supplements (blank costs count as 0). */
export function totalMonthlyCost(supplements) {
  return arr(supplements).reduce((sum, s) => sum + (num(obj(s).est_monthly_cost_egp) || 0), 0);
}

/**
 * Cleans a plan for saving: trims text, drops empty meals / supplements /
 * dates / rules. The schedule keeps the coach's order; massage dates are
 * de-duplicated and sorted.
 */
export function planForSave(plan) {
  const p = normalizePlan(plan);
  const trim = (s) => s.trim();
  return {
    body_weight_kg: p.body_weight_kg,
    targets: { ...p.targets, fat_g: trim(p.targets.fat_g), goal: trim(p.targets.goal) },
    daily_schedule: p.daily_schedule
      .map((m) => ({ ...m, time: trim(m.time), label: trim(m.label), foods: trim(m.foods), notes: trim(m.notes) }))
      .filter((m) => m.time || m.label || m.foods || m.notes),
    supplements: p.supplements
      .map((s) => ({ ...s, name: trim(s.name), dose: trim(s.dose), timing: trim(s.timing), purpose: trim(s.purpose), notes: trim(s.notes) }))
      .filter((s) => s.name),
    massage: {
      frequency: trim(p.massage.frequency),
      rules: trim(p.massage.rules),
      next_dates: [...new Set(p.massage.next_dates.map(trim).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort(),
    },
    sleep: { ...p.sleep, bedtime: trim(p.sleep.bedtime), wake_time: trim(p.sleep.wake_time), rules: p.sleep.rules.map(trim).filter(Boolean) },
    notes: trim(p.notes),
  };
}

/**
 * Another athlete's plan as a starting point for this one. Body weight, goal
 * and massage dates are personal, so this athlete's own values are kept.
 * @returns {NutritionPlan}
 */
export function copyPlan(source, current) {
  const from = normalizePlan(source);
  const own = normalizePlan(current);
  return {
    ...from,
    body_weight_kg: own.body_weight_kg,
    targets: { ...own.targets, ...from.targets, goal: own.targets.goal },
    massage: { ...from.massage, next_dates: own.massage.next_dates },
  };
}

/**
 * Positions (1-based) of supplements that have details but no name. Saving
 * would drop them, so the editor asks for a name first. Blank ones are ignored.
 */
export function unnamedSupplements(supplements) {
  return normalizePlan({ supplements }).supplements.flatMap((s, i) => {
    const filled = [s.dose, s.timing, s.purpose, s.evidence, s.notes].some((v) => v.trim())
      || s.certified_required || s.est_monthly_cost_egp !== null;
    return filled && !s.name.trim() ? [i + 1] : [];
  });
}

/** Drill titled "Sports Massage" or "Massage". Keep in step with get_my_nutrition(). */
export function isMassageDrill(drill) {
  const d = obj(drill);
  return ['sports massage', 'massage'].includes(str(d.title ?? d.name).trim().toLowerCase());
}

/** HIGH day = the workout title contains the word HIGH (any case). */
export function isHighDay(workoutTitle) {
  return /\bhigh\b/i.test(str(workoutTitle));
}

/** Which training meal this is: the explicit slot, else a guess from the label. */
export function mealSlot(meal) {
  const m = obj(meal);
  if (m.slot === 'pre_training' || m.slot === 'post_training') return m.slot;
  const label = str(m.label).toLowerCase();
  if (!/(train|workout|session|practice)/.test(label)) return null;
  if (/\bpre\b|pre-|before/.test(label)) return 'pre_training';
  if (/\bpost\b|post-|after/.test(label)) return 'post_training';
  return null;
}

/**
 * Everything the athlete's "Today" card needs.
 * @param {NutritionPlan} plan
 * @param {{ workoutTitle?: string|null, hasMassage?: boolean, today: string }} day
 */
export function buildToday(plan, { workoutTitle, hasMassage, today }) {
  const p = normalizePlan(plan);
  const high = isHighDay(workoutTitle);
  const meals = p.daily_schedule
    .filter((m) => high || !m.high_day_only)
    .map((m) => {
      const slot = mealSlot(m);
      return { ...m, slotResolved: slot, highlight: high && (slot !== null || m.high_day_only) };
    });
  const supplements = p.supplements
    .filter((s) => s.days === 'daily' || (high && s.days === 'high_days'))
    .map((s) => ({ ...s, highlight: high && s.days === 'high_days' }));
  const nextMassage = p.massage.next_dates.filter((d) => d >= today).sort()[0] || null;
  const carbsPerKg = high ? p.targets.carbs_high_day_g_per_kg : p.targets.carbs_low_day_g_per_kg;
  const carbsG = carbsPerKg !== null && p.body_weight_kg !== null ? Math.round(carbsPerKg * p.body_weight_kg) : null;
  return {
    high,
    hasWorkout: !!str(workoutTitle).trim(),
    massageToday: !!hasMassage || p.massage.next_dates.includes(today),
    nextMassage,
    meals,
    supplements,
    carbsPerKg,
    carbsG,
    kcal: high ? p.targets.kcal_high_day : p.targets.kcal_low_day,
  };
}
