import { round1 } from './nutrition.ts';

export type StatsRangePreset = '7d' | '14d' | '30d' | 'custom';

export interface DailyMetricRow {
  log_date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
  workout_calories: number;
}

export interface RangeDetailMetrics {
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  totalFiber: number;
  totalSodium: number;
  totalSugar: number;
  totalBaseTdee: number;
  totalDynamicTarget: number;
  avgWorkoutAllDays: number;
  avgWorkoutOnWorkoutDays: number;
  highestIntakeDay: { log_date: string; calories: number } | null;
  lowestIntakeDay: { log_date: string; calories: number } | null;
  macroPct: { protein: number; carbs: number; fat: number };
}

export function formatRangeLabel(preset: StatsRangePreset, calendarDays: number): string {
  if (preset === '7d') return '近 7 天';
  if (preset === '14d') return '近 14 天';
  if (preset === '30d') return '近 30 天';
  return `所選區間（${Math.max(1, calendarDays)} 天）`;
}

export function buildRangeDetailMetrics(params: {
  dailyBreakdown: DailyMetricRow[];
  calendarDays: number;
  loggedDays: number;
  baseTdeeCalories: number;
  avgDynamicTargetCalories: number;
  workoutDays: number;
  totalWorkoutCalories: number;
}): RangeDetailMetrics {
  const loggedRows = params.dailyBreakdown.filter((r) => r.calories > 0);

  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFat = 0;
  let totalFiber = 0;
  let totalSodium = 0;
  let totalSugar = 0;

  let highestIntakeDay: { log_date: string; calories: number } | null = null;
  let lowestIntakeDay: { log_date: string; calories: number } | null = null;

  for (const r of loggedRows) {
    const kcal = Math.round(r.calories);
    totalCalories += kcal;
    totalProtein += r.protein;
    totalCarbs += r.carbs;
    totalFat += r.fat;
    totalFiber += r.fiber;
    totalSodium += Math.round(r.sodium);
    totalSugar += r.sugar;

    if (!highestIntakeDay || kcal > highestIntakeDay.calories) {
      highestIntakeDay = { log_date: r.log_date, calories: kcal };
    }
    if (!lowestIntakeDay || kcal < lowestIntakeDay.calories) {
      lowestIntakeDay = { log_date: r.log_date, calories: kcal };
    }
  }

  const pKcal = totalProtein * 4;
  const cKcal = totalCarbs * 4;
  const fKcal = totalFat * 9;
  const macroSum = pKcal + cKcal + fKcal;

  let proteinPct = 0;
  let carbsPct = 0;
  let fatPct = 0;
  if (macroSum > 0) {
    proteinPct = Math.round((pKcal / macroSum) * 100);
    carbsPct = Math.round((cKcal / macroSum) * 100);
    fatPct = Math.max(0, 100 - proteinPct - carbsPct);
  }

  const denomDays = Math.max(1, params.calendarDays);
  const avgWorkoutAllDays = Math.round(params.totalWorkoutCalories / denomDays);
  const avgWorkoutOnWorkoutDays =
    params.workoutDays > 0 ? Math.round(params.totalWorkoutCalories / params.workoutDays) : 0;

  return {
    totalCalories: Math.round(totalCalories),
    totalProtein: round1(totalProtein),
    totalCarbs: round1(totalCarbs),
    totalFat: round1(totalFat),
    totalFiber: round1(totalFiber),
    totalSodium: Math.round(totalSodium),
    totalSugar: round1(totalSugar),
    totalBaseTdee: Math.round(params.baseTdeeCalories * params.loggedDays),
    totalDynamicTarget: Math.round(params.avgDynamicTargetCalories * params.loggedDays),
    avgWorkoutAllDays,
    avgWorkoutOnWorkoutDays,
    highestIntakeDay,
    lowestIntakeDay,
    macroPct: { protein: proteinPct, carbs: carbsPct, fat: fatPct },
  };
}
