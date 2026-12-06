import { describe, it, expect } from 'vitest';
import {
  buildToday, copyPlan, emptyPlan, emptySupplement, isHighDay, isMassageDrill, isPlanEmpty, mealSlot, normalizePlan, planForSave,
  totalMonthlyCost, unnamedSupplements,
} from './nutritionPlan.js';

const plan = normalizePlan({
  body_weight_kg: 75,
  targets: { protein_g_min: 120, protein_g_max: 150, carbs_high_day_g_per_kg: 6, carbs_low_day_g_per_kg: 3.5, water_l: 3 },
  daily_schedule: [
    { time: '08:00', label: 'Breakfast', foods: 'Oats, eggs' },
    { time: '14:00', label: 'Pre-training snack', foods: 'Banana' },
    { time: '17:30', label: 'Recovery shake', foods: 'Whey + dextrose', slot: 'post_training' },
    { time: '21:00', label: 'Extra carbs', foods: 'Rice', high_day_only: true },
  ],
  supplements: [
    { name: 'Creatine', dose: '5 g', days: 'daily', est_monthly_cost_egp: 400 },
    { name: 'Caffeine', dose: '3 mg/kg', days: 'high_days', est_monthly_cost_egp: '150' },
    { name: 'Beta-alanine', days: 'race_only', est_monthly_cost_egp: null },
  ],
  massage: { frequency: 'every 2 weeks', next_dates: ['2026-12-24', '2026-12-10'] },
});

describe('isHighDay', () => {
  it('matches HIGH as a word, any case', () => {
    expect(isHighDay('HIGH – Acceleration')).toBe(true);
    expect(isHighDay('high day speed')).toBe(true);
    expect(isHighDay('LOW tempo')).toBe(false);
    expect(isHighDay('Highlands run')).toBe(false);
    expect(isHighDay(null)).toBe(false);
  });
});

describe('mealSlot', () => {
  it('uses the explicit slot first, then the label', () => {
    expect(mealSlot({ label: 'Breakfast', slot: 'pre_training' })).toBe('pre_training');
    expect(mealSlot({ label: 'Pre-training snack' })).toBe('pre_training');
    expect(mealSlot({ label: 'Post workout meal' })).toBe('post_training');
    expect(mealSlot({ label: 'Meal after training' })).toBe('post_training');
    expect(mealSlot({ label: 'Lunch' })).toBe(null);
    expect(mealSlot({ label: 'Pre-bed casein' })).toBe(null);
  });
});

describe('buildToday', () => {
  it('on a HIGH day highlights training meals, high-only meals and high-day supplements', () => {
    const t = buildToday(plan, { workoutTitle: 'HIGH Speed', hasMassage: false, today: '2026-12-06' });
    expect(t.high).toBe(true);
    expect(t.meals.map((m) => [m.label, m.highlight])).toEqual([
      ['Breakfast', false],
      ['Pre-training snack', true],
      ['Recovery shake', true],
      ['Extra carbs', true],
    ]);
    expect(t.supplements.map((s) => [s.name, s.highlight])).toEqual([['Creatine', false], ['Caffeine', true]]);
    expect(t.carbsPerKg).toBe(6);
    expect(t.carbsG).toBe(450);
  });

  it('on a non-HIGH day hides high-only meals and high-day supplements', () => {
    const t = buildToday(plan, { workoutTitle: 'LOW Tempo', today: '2026-12-06' });
    expect(t.high).toBe(false);
    expect(t.meals.map((m) => m.label)).toEqual(['Breakfast', 'Pre-training snack', 'Recovery shake']);
    expect(t.meals.every((m) => !m.highlight)).toBe(true);
    expect(t.supplements.map((s) => s.name)).toEqual(['Creatine']);
    expect(t.carbsG).toBe(263);
  });

  it('flags massage from the workout drill or from the planned dates', () => {
    expect(buildToday(plan, { workoutTitle: '', hasMassage: true, today: '2026-12-06' }).massageToday).toBe(true);
    expect(buildToday(plan, { workoutTitle: '', today: '2026-12-10' }).massageToday).toBe(true);
    const t = buildToday(plan, { workoutTitle: '', today: '2026-12-11' });
    expect(t.massageToday).toBe(false);
    expect(t.nextMassage).toBe('2026-12-24');
    expect(t.hasWorkout).toBe(false);
  });
});

describe('helpers', () => {
  it('sums monthly cost, treating blanks as 0', () => {
    expect(totalMonthlyCost(plan.supplements)).toBe(550);
    expect(totalMonthlyCost(undefined)).toBe(0);
  });

  it('normalizes null / partial rows', () => {
    expect(normalizePlan(null)).toEqual(emptyPlan());
    expect(isPlanEmpty(null)).toBe(true);
    expect(isPlanEmpty({ notes: 'x' })).toBe(false);
    const p = normalizePlan({ supplements: [{ name: 'X', days: 'weird', evidence: 'C' }] });
    expect(p.supplements[0].days).toBe('daily');
    expect(p.supplements[0].evidence).toBe('');
  });

  it('cleans a plan for saving', () => {
    const saved = planForSave({
      daily_schedule: [{ label: '  Lunch ' }, { label: '' }],
      supplements: [{ name: ' ' }, { name: 'Zinc ' }],
      massage: { next_dates: ['2026-12-24', 'bad', '2026-12-10', '2026-12-24'] },
      sleep: { rules: ['No screens', ' '] },
    });
    expect(saved.daily_schedule.map((m) => m.label)).toEqual(['Lunch']);
    expect(saved.supplements.map((s) => s.name)).toEqual(['Zinc']);
    expect(saved.massage.next_dates).toEqual(['2026-12-10', '2026-12-24']);
    expect(saved.sleep.rules).toEqual(['No screens']);
  });
});

describe('copyPlan', () => {
  it("copies the template but keeps this athlete's body weight and massage dates", () => {
    const mine = normalizePlan({ body_weight_kg: 60, massage: { next_dates: ['2026-12-15'] } });
    const copied = copyPlan(plan, mine);
    expect(copied.supplements).toEqual(plan.supplements);
    expect(copied.massage.frequency).toBe('every 2 weeks');
    expect(copied.body_weight_kg).toBe(60);
    expect(copied.massage.next_dates).toEqual(['2026-12-15']);
  });

  it('leaves the dates empty for an athlete without any', () => {
    expect(copyPlan(plan, emptyPlan()).massage.next_dates).toEqual([]);
    expect(copyPlan(plan, emptyPlan()).body_weight_kg).toBe(null);
  });
});

describe('unnamedSupplements', () => {
  it('finds filled-in supplements without a name and ignores blank ones', () => {
    const list = [
      { ...emptySupplement(), name: 'Creatine', dose: '5 g' },
      { ...emptySupplement(), name: ' ', dose: '3 mg/kg' },
      emptySupplement(),
      { ...emptySupplement(), est_monthly_cost_egp: 200 },
    ];
    expect(unnamedSupplements(list)).toEqual([2, 4]);
    expect(unnamedSupplements([])).toEqual([]);
  });
});

describe('isMassageDrill', () => {
  it('accepts "Sports Massage" and "Massage", any case', () => {
    expect(isMassageDrill({ title: 'Sports Massage' })).toBe(true);
    expect(isMassageDrill({ title: ' massage ' })).toBe(true);
    expect(isMassageDrill({ name: 'Massage' })).toBe(true);
    expect(isMassageDrill({ title: 'Massage gun warm-up' })).toBe(false);
    expect(isMassageDrill(null)).toBe(false);
  });
});
