import type {
  ActivityLevel,
  DailyNutritionTarget,
  GoalType,
  UserProfile,
  WeightLog,
} from '../types/models.ts';
import { shiftDateISO } from '../utils/date.ts';
import { deduplicateWeightLogsByDate, isValidBodyFatPct } from './bodyMetrics.ts';

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const GOAL_PROTEIN_PER_KG_TOTAL: Record<GoalType, number> = {
  cut: 1.8,
  recomp: 1.8,
  bulk: 1.6,
  maintain: 1.4,
};

const GOAL_PROTEIN_PER_KG_LBM: Record<GoalType, number> = {
  cut: 2.1,
  recomp: 2.1,
  bulk: 1.9,
  maintain: 1.7,
};

export type ActiveBmrFormula = 'katch_mcardle' | 'mifflin_st_jeor';

export function getActiveBmrFormula(
  profile: Pick<UserProfile, 'body_fat_pct'>
): ActiveBmrFormula {
  return isValidBodyFatPct(profile.body_fat_pct) ? 'katch_mcardle' : 'mifflin_st_jeor';
}

export function getAgeFromBirthYear(
  birthYear: number,
  referenceYear = new Date().getFullYear()
): number {
  return Math.max(12, Math.min(100, referenceYear - birthYear));
}

/**
 * 計算基礎代謝率 (BMR)
 * - 若用戶提供了有效體脂率（4%–60%），使用基於瘦體重 (LBM) 的 Katch-McArdle 公式
 * - 否則使用 Mifflin-St Jeor 公式
 */
export function calculateBMR(profile: UserProfile): number {
  const { current_weight_kg, height_cm, birth_year, sex, body_fat_pct } = profile;

  if (isValidBodyFatPct(body_fat_pct)) {
    const leanBodyMass = current_weight_kg * (1 - body_fat_pct / 100);
    return Math.round(370 + 21.6 * leanBodyMass);
  }

  const age = getAgeFromBirthYear(birth_year);
  const sexOffset = sex === 'male' ? 5 : -161;
  return Math.round(10 * current_weight_kg + 6.25 * height_cm - 5 * age + sexOffset);
}

/**
 * 動態計算每日熱量與「4+3」完整營養目標
 * - 體脂率全面參與：除了驅動 Katch-McArdle BMR 外，高體脂者（男 > 22%、女 > 30%）蛋白質改按瘦體重 LBM 精準配比，避免總體重乘係數導致蛋白質虛高
 */
export function calculateDailyTargets(
  profile: UserProfile,
  workoutCaloriesBurned = 0
): DailyNutritionTarget {
  const bmr = calculateBMR(profile);
  const tdee = Math.round(bmr * ACTIVITY_MULTIPLIERS[profile.activity_level]);

  let goalDelta = 0;
  if (profile.goal_type === 'cut') {
    goalDelta = -Math.min(500, Math.round(tdee * 0.18));
  } else if (profile.goal_type === 'bulk') {
    goalDelta = 250;
  } else if (profile.goal_type === 'recomp') {
    goalDelta = -100;
  }

  const minSafeCalories = profile.sex === 'male' ? 1500 : 1200;
  const baseCalories = Math.max(minSafeCalories, tdee + goalDelta);
  const workoutBonus = Math.round(workoutCaloriesBurned * profile.workout_calorie_ratio);
  const totalCalories = baseCalories + workoutBonus;

  // 蛋白質（g）：結合體脂率瘦體重 (LBM) 動態校準
  const totalWeightProtein = Math.round(
    profile.current_weight_kg * GOAL_PROTEIN_PER_KG_TOTAL[profile.goal_type]
  );
  let proteinGrams = totalWeightProtein;
  if (isValidBodyFatPct(profile.body_fat_pct)) {
    const highBfThreshold = profile.sex === 'male' ? 22 : 30;
    const lbm = profile.current_weight_kg * (1 - profile.body_fat_pct / 100);
    const lbmProtein = Math.round(lbm * GOAL_PROTEIN_PER_KG_LBM[profile.goal_type]);
    if (profile.body_fat_pct > highBfThreshold) {
      proteinGrams = Math.min(totalWeightProtein, lbmProtein);
    }
  }
  const proteinCalories = proteinGrams * 4;

  // 脂肪（g）：佔總熱量 25%
  const fatCalories = Math.round(totalCalories * 0.25);
  const fatGrams = Math.round(fatCalories / 9);

  // 碳水（g）：剩餘熱量
  const remainingCalories = Math.max(200, totalCalories - proteinCalories - fatGrams * 9);
  const carbsGrams = Math.round(remainingCalories / 4);

  // 3 項關鍵健康指標
  const fiberGrams = Math.max(25, Math.round((totalCalories / 1000) * 14));
  const sodiumMg = 2000;
  const sugarGrams = Math.min(50, Math.round((totalCalories * 0.1) / 4));

  return {
    bmr,
    tdee,
    base_calories: baseCalories,
    workout_bonus_calories: workoutBonus,
    calories: totalCalories,
    protein: proteinGrams,
    carbs: carbsGrams,
    fat: fatGrams,
    fiber: fiberGrams,
    sodium: sodiumMg,
    sugar: sugarGrams,
  };
}

export interface WeightTrendPoint {
  id: string;
  log_date: string;
  weight_kg: number;
  body_fat_pct: number | null;
  moving_avg_7d: number;
}

/**
 * 計算體重 7 日自然日移動平均線（7-Calendar-Day Trend Weight）
 * 1. 先按 log_date 單日唯一化（解決同日多筆重複權重與圖表 key 衝突）
 * 2. 每個點僅取 [log_date - 6 天, log_date] 自然日視窗內的記錄求平均（解決斷更數週後舊體重污染當前均線）
 */
export function calculateWeightMovingAverage(logs: WeightLog[]): WeightTrendPoint[] {
  const deduped = deduplicateWeightLogsByDate(logs);
  return deduped.map((item, idx) => {
    const windowStartIso = shiftDateISO(item.log_date, -6);
    let sum = 0;
    let count = 0;
    for (let j = idx; j >= 0; j--) {
      if (deduped[j].log_date < windowStartIso) break;
      sum += deduped[j].weight_kg;
      count += 1;
    }
    const avg = count > 0 ? sum / count : item.weight_kg;
    return {
      id: item.id,
      log_date: item.log_date,
      weight_kg: item.weight_kg,
      body_fat_pct: item.body_fat_pct ?? null,
      moving_avg_7d: Math.round(avg * 100) / 100,
    };
  });
}

export interface AdaptiveTDEEResult {
  ready: boolean;
  estimatedTdee: number;
  formulaTdee: number;
  deltaFromFormula: number;
  avgDailyIntake: number;
  weightDeltaKg: number;
  spanDays: number;
  loggedFoodDays: number;
  reason: string;
}

/**
 * 自適應真實 TDEE（對齊 28 自然日視窗 + 過濾未記完飲食日）
 */
export function calculateAdaptiveTDEE(params: {
  dailyIntakeRows: Array<{ log_date: string; calories: number }>;
  weightTrend: WeightTrendPoint[];
  formulaTdee: number;
  windowEndDate?: string;
  minValidDailyCalories?: number;
}): AdaptiveTDEEResult {
  const {
    dailyIntakeRows,
    weightTrend,
    formulaTdee,
    minValidDailyCalories = 600,
  } = params;

  const anchorEnd =
    params.windowEndDate ||
    (dailyIntakeRows.length > 0
      ? dailyIntakeRows[dailyIntakeRows.length - 1].log_date
      : weightTrend.length > 0
      ? weightTrend[weightTrend.length - 1].log_date
      : '');

  const windowStart = anchorEnd ? shiftDateISO(anchorEnd, -27) : '';

  const validIntakeRows = dailyIntakeRows.filter(
    (r) =>
      r.calories >= minValidDailyCalories &&
      (!windowStart || (r.log_date >= windowStart && r.log_date <= anchorEnd))
  );

  const windowedWeights = windowStart
    ? weightTrend.filter((w) => w.log_date >= windowStart && w.log_date <= anchorEnd)
    : weightTrend.slice(-28);

  const loggedFoodDays = validIntakeRows.length;

  if (loggedFoodDays < 7 || windowedWeights.length < 3) {
    return {
      ready: false,
      estimatedTdee: formulaTdee,
      formulaTdee,
      deltaFromFormula: 0,
      avgDailyIntake: 0,
      weightDeltaKg: 0,
      spanDays: 0,
      loggedFoodDays,
      reason: `需近 28 天內累計至少 7 天完整飲食（≥${minValidDailyCalories} kcal）與 3 筆體重記錄（目前有效飲食 ${loggedFoodDays}/7 天、體重 ${windowedWeights.length}/3 筆）。`,
    };
  }

  const firstPoint = windowedWeights[0];
  const lastPoint = windowedWeights[windowedWeights.length - 1];

  const msPerDay = 24 * 60 * 60 * 1000;
  const spanDays = Math.round(
    (new Date(lastPoint.log_date).getTime() - new Date(firstPoint.log_date).getTime()) / msPerDay
  );

  if (spanDays < 7) {
    return {
      ready: false,
      estimatedTdee: formulaTdee,
      formulaTdee,
      deltaFromFormula: 0,
      avgDailyIntake: 0,
      weightDeltaKg: 0,
      spanDays,
      loggedFoodDays,
      reason: `近 28 天內體重記錄跨度需達 7 天以上才可過濾水分波動（目前跨度 ${spanDays} 天）。`,
    };
  }

  const avgDailyIntake = Math.round(
    validIntakeRows.reduce((sum, r) => sum + r.calories, 0) / loggedFoodDays
  );
  const weightDeltaKg =
    Math.round((lastPoint.moving_avg_7d - firstPoint.moving_avg_7d) * 100) / 100;
  const dailyEnergyImbalance = (weightDeltaKg * 7700) / spanDays;

  const rawAdaptive = Math.round(avgDailyIntake - dailyEnergyImbalance);
  const clampedAdaptive = Math.max(
    formulaTdee - 600,
    Math.min(formulaTdee + 600, rawAdaptive)
  );

  return {
    ready: true,
    estimatedTdee: clampedAdaptive,
    formulaTdee,
    deltaFromFormula: clampedAdaptive - formulaTdee,
    avgDailyIntake,
    weightDeltaKg,
    spanDays,
    loggedFoodDays,
    reason: `基於近 ${spanDays} 天體重趨勢（${weightDeltaKg >= 0 ? '+' : ''}${weightDeltaKg} kg）與 ${loggedFoodDays} 天完整飲食反推`,
  };
}

export interface GoalProgressForecast {
  startWeightKg: number;
  currentWeightKg: number;
  targetWeightKg: number;
  movedKg: number;
  remainingKg: number;
  progressRatio: number;
  isAchieved: boolean;
  isCutDirection: boolean;
  weeklyRateKg: number | null;
  estimatedDays: number | null;
  estimatedDateStr: string | null;
  basisNote: string;
}

export function calculateGoalProgressForecast(params: {
  profile: UserProfile;
  weightTrend: WeightTrendPoint[];
  tdee: number;
  avgDailyCalories?: number;
  loggedDays?: number;
  initialWeightKg?: number;
}): GoalProgressForecast {
  const { profile, weightTrend, tdee, avgDailyCalories, loggedDays = 0, initialWeightKg } = params;
  const targetWeightKg = profile.target_weight_kg;
  const currentWeightKg =
    weightTrend.length > 0
      ? weightTrend[weightTrend.length - 1].moving_avg_7d
      : profile.current_weight_kg;
  const startWeightKg =
    initialWeightKg ??
    (weightTrend.length > 0 ? weightTrend[0].weight_kg : profile.current_weight_kg);

  const isCutDirection = targetWeightKg <= startWeightKg;
  const totalDistance = Math.abs(startWeightKg - targetWeightKg);
  const rawRemaining = isCutDirection
    ? currentWeightKg - targetWeightKg
    : targetWeightKg - currentWeightKg;
  const isAchieved = rawRemaining <= 0.1;
  const remainingKg = Math.max(0, Math.round(rawRemaining * 10) / 10);
  const movedKg = Math.round(
    (isCutDirection ? startWeightKg - currentWeightKg : currentWeightKg - startWeightKg) * 10
  ) / 10;

  const progressRatio = isAchieved
    ? 1
    : totalDistance > 0.1
    ? Math.max(0, Math.min(1, movedKg / totalDistance))
    : 0;

  if (isAchieved) {
    return {
      startWeightKg: Math.round(startWeightKg * 10) / 10,
      currentWeightKg: Math.round(currentWeightKg * 10) / 10,
      targetWeightKg: Math.round(targetWeightKg * 10) / 10,
      movedKg,
      remainingKg: 0,
      progressRatio: 1,
      isAchieved: true,
      isCutDirection,
      weeklyRateKg: null,
      estimatedDays: 0,
      estimatedDateStr: null,
      basisNote: '恭喜！目前 7 日均線體重已達成設定目標。',
    };
  }

  let dailyProgressKg = 0;
  let basisNote = '';

  const recent = weightTrend.slice(-21);
  if (recent.length >= 3) {
    const first = recent[0];
    const last = recent[recent.length - 1];
    const spanDays = Math.round(
      (new Date(last.log_date).getTime() - new Date(first.log_date).getTime()) /
        (24 * 60 * 60 * 1000)
    );
    if (spanDays >= 5) {
      const signedDelta = isCutDirection
        ? first.moving_avg_7d - last.moving_avg_7d
        : last.moving_avg_7d - first.moving_avg_7d;
      if (signedDelta > 0.05) {
        dailyProgressKg = Math.min(0.22, signedDelta / spanDays);
        basisNote = `依近 ${spanDays} 天真實體重趨勢推算（約 ${(dailyProgressKg * 7).toFixed(2)} kg/週）`;
      }
    }
  }

  if (dailyProgressKg <= 0 && avgDailyCalories && avgDailyCalories >= 600 && loggedDays >= 2) {
    const dailyImbalance = isCutDirection ? tdee - avgDailyCalories : avgDailyCalories - tdee;
    if (dailyImbalance >= 80) {
      dailyProgressKg = Math.min(0.18, dailyImbalance / 7700);
      basisNote = `依近 ${loggedDays} 天平均熱量${isCutDirection ? '缺口' : '盈餘'} ${Math.round(dailyImbalance)} kcal/日推算`;
    }
  }

  if (dailyProgressKg <= 0) {
    const plannedDaily = isCutDirection ? Math.min(450, Math.round(tdee * 0.16)) : 250;
    dailyProgressKg = Math.max(0.03, plannedDaily / 7700);
    basisNote = `依設定目標節奏（約 ${(dailyProgressKg * 7).toFixed(2)} kg/週）估算，持續記錄體重將自動校準`;
  }

  const estimatedDays = Math.max(1, Math.min(540, Math.round(remainingKg / dailyProgressKg)));
  const targetDate = new Date(Date.now() + estimatedDays * 24 * 60 * 60 * 1000);
  const estimatedDateStr = `${targetDate.getFullYear()} 年 ${targetDate.getMonth() + 1} 月 ${targetDate.getDate()} 日`;

  return {
    startWeightKg: Math.round(startWeightKg * 10) / 10,
    currentWeightKg: Math.round(currentWeightKg * 10) / 10,
    targetWeightKg: Math.round(targetWeightKg * 10) / 10,
    movedKg,
    remainingKg,
    progressRatio,
    isAchieved: false,
    isCutDirection,
    weeklyRateKg: Math.round(dailyProgressKg * 7 * 100) / 100,
    estimatedDays,
    estimatedDateStr,
    basisNote,
  };
}

export interface DailyEnergyInput {
  log_date: string;
  calories: number;
  workout_calories?: number;
}

export interface ComputedDailyEnergy {
  log_date: string;
  intakeCalories: number;
  workoutCalories: number;
  workoutBonus: number;
  effectiveTarget: number;
  totalBurn: number;
  deficit: number;
  deltaFromEffectiveTarget: number;
  isLoggedDietDay: boolean;
  isOnDynamicTarget: boolean;
}

export interface PeriodEnergyBalanceSummary {
  calendarDays: number;
  loggedDays: number;
  onTargetDays: number;
  overBaseButSavedByWorkoutDays: number;
  baseTargetCalories: number;
  baseTdeeCalories: number;
  avgIntakeCalories: number;
  avgWorkoutCalories: number;
  avgDynamicTargetCalories: number;
  avgDailyBurnCalories: number;
  avgDailyDeficitCalories: number;
  totalIntakeCalories: number;
  totalWorkoutCalories: number;
  totalBurnCalories: number;
  totalDeficitCalories: number;
  estimatedFatDeltaKg: number;
  days: ComputedDailyEnergy[];
}

/**
 * 統一計算區間「攝入 × 運動配額動態目標 × 每日總消耗 × 日均與累計熱量缺口」
 * - 每日動態可攝入目標 = baseTargetCalories + round(workoutCalories * workoutCalorieRatio)
 * - 每日總消耗 = baseTdeeCalories + workoutCalories
 * - 缺口與日均比較僅統計有飲食記錄之日（intakeCalories > 0），避免漏記飲食日（0 kcal）虛增數千大卡假缺口
 */
export function calculatePeriodEnergyBalance(params: {
  dailyBreakdown: DailyEnergyInput[];
  startDate: string;
  endDate: string;
  baseTargetCalories: number;
  baseTdeeCalories: number;
  workoutCalorieRatio?: number;
}): PeriodEnergyBalanceSummary {
  const {
    dailyBreakdown,
    startDate,
    endDate,
    baseTargetCalories,
    baseTdeeCalories,
    workoutCalorieRatio = 0.8,
  } = params;

  const byDate = new Map<string, DailyEnergyInput>();
  for (const row of dailyBreakdown) {
    byDate.set(row.log_date, row);
  }

  const dateList: string[] = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && startDate <= endDate) {
    let cursor = startDate;
    let guard = 0;
    while (cursor <= endDate && guard < 400) {
      dateList.push(cursor);
      cursor = shiftDateISO(cursor, 1);
      guard += 1;
    }
  } else {
    dateList.push(...Array.from(byDate.keys()).sort());
  }

  const baseCeiling = Math.round(baseTargetCalories * 1.03);
  const days: ComputedDailyEnergy[] = dateList.map((iso) => {
    const hit = byDate.get(iso);
    const intakeCalories = hit ? Math.max(0, Math.round(hit.calories ?? 0)) : 0;
    const workoutCalories = hit ? Math.max(0, Math.round(hit.workout_calories ?? 0)) : 0;
    const workoutBonus = Math.round(workoutCalories * workoutCalorieRatio);
    const effectiveTarget = baseTargetCalories + workoutBonus;
    const totalBurn = baseTdeeCalories + workoutCalories;
    const isLoggedDietDay = intakeCalories > 0;
    const isOnDynamicTarget =
      isLoggedDietDay && intakeCalories <= Math.round(effectiveTarget * 1.03);

    return {
      log_date: iso,
      intakeCalories,
      workoutCalories,
      workoutBonus,
      effectiveTarget,
      totalBurn,
      deficit: isLoggedDietDay ? totalBurn - intakeCalories : 0,
      deltaFromEffectiveTarget: intakeCalories - effectiveTarget,
      isLoggedDietDay,
      isOnDynamicTarget,
    };
  });

  const totalWorkoutCalories = days.reduce((sum, d) => sum + d.workoutCalories, 0);
  const logged = days.filter((d) => d.isLoggedDietDay);
  const loggedDays = logged.length;
  const onTargetDays = logged.filter((d) => d.isOnDynamicTarget).length;
  const overBaseButSavedByWorkoutDays = logged.filter(
    (d) => d.intakeCalories > baseCeiling && d.isOnDynamicTarget
  ).length;

  if (loggedDays === 0) {
    const avgWorkout = days.length > 0 ? Math.round(totalWorkoutCalories / days.length) : 0;
    return {
      calendarDays: days.length,
      loggedDays: 0,
      onTargetDays: 0,
      overBaseButSavedByWorkoutDays: 0,
      baseTargetCalories,
      baseTdeeCalories,
      avgIntakeCalories: 0,
      avgWorkoutCalories: avgWorkout,
      avgDynamicTargetCalories: baseTargetCalories + Math.round(avgWorkout * workoutCalorieRatio),
      avgDailyBurnCalories: baseTdeeCalories + avgWorkout,
      avgDailyDeficitCalories: 0,
      totalIntakeCalories: 0,
      totalWorkoutCalories,
      totalBurnCalories: 0,
      totalDeficitCalories: 0,
      estimatedFatDeltaKg: 0,
      days,
    };
  }

  const totalIntakeCalories = logged.reduce((sum, d) => sum + d.intakeCalories, 0);
  const loggedWorkoutCalories = logged.reduce((sum, d) => sum + d.workoutCalories, 0);
  const totalBurnCalories = logged.reduce((sum, d) => sum + d.totalBurn, 0);
  const totalDeficitCalories = totalBurnCalories - totalIntakeCalories;

  const avgIntakeCalories = Math.round(totalIntakeCalories / loggedDays);
  const avgWorkoutCalories = Math.round(loggedWorkoutCalories / loggedDays);
  const avgDynamicTargetCalories = Math.round(
    logged.reduce((sum, d) => sum + d.effectiveTarget, 0) / loggedDays
  );
  const avgDailyBurnCalories = Math.round(totalBurnCalories / loggedDays);
  const avgDailyDeficitCalories = Math.round(totalDeficitCalories / loggedDays);
  const estimatedFatDeltaKg = Math.round((totalDeficitCalories / 7700) * 100) / 100;

  return {
    calendarDays: days.length,
    loggedDays,
    onTargetDays,
    overBaseButSavedByWorkoutDays,
    baseTargetCalories,
    baseTdeeCalories,
    avgIntakeCalories,
    avgWorkoutCalories,
    avgDynamicTargetCalories,
    avgDailyBurnCalories,
    avgDailyDeficitCalories,
    totalIntakeCalories,
    totalWorkoutCalories,
    totalBurnCalories,
    totalDeficitCalories,
    estimatedFatDeltaKg,
    days,
  };
}
