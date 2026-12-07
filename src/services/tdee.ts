import {
  ActivityLevel,
  DailyNutritionTarget,
  FoodItem,
  GoalType,
  NutritionFacts,
  UnitMode,
  UserProfile,
  WeightLog,
} from '@/src/types/models';

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const GOAL_PROTEIN_PER_KG: Record<GoalType, number> = {
  cut: 1.8,
  recomp: 1.8,
  bulk: 1.6,
  maintain: 1.4,
};

export function getAgeFromBirthYear(birthYear: number, referenceYear = new Date().getFullYear()): number {
  return Math.max(12, Math.min(100, referenceYear - birthYear));
}

/**
 * 计算基础代谢率 (BMR)
 * - 若用户提供了体脂率，使用更精准的 Katch-McArdle 公式
 * - 否则使用 Mifflin-St Jeor 公式
 */
export function calculateBMR(profile: UserProfile): number {
  const { current_weight_kg, height_cm, birth_year, sex, body_fat_pct } = profile;

  if (body_fat_pct !== null && body_fat_pct > 3 && body_fat_pct < 65) {
    const leanBodyMass = current_weight_kg * (1 - body_fat_pct / 100);
    return Math.round(370 + 21.6 * leanBodyMass);
  }

  const age = getAgeFromBirthYear(birth_year);
  const sexOffset = sex === 'male' ? 5 : -161;
  return Math.round(10 * current_weight_kg + 6.25 * height_cm - 5 * age + sexOffset);
}

/**
 * 动态计算每日热量与「4+3」完整营养目标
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

  // 蛋白质（g）
  const proteinGrams = Math.round(profile.current_weight_kg * GOAL_PROTEIN_PER_KG[profile.goal_type]);
  const proteinCalories = proteinGrams * 4;

  // 脂肪（g）：占总热量 25%
  const fatCalories = Math.round(totalCalories * 0.25);
  const fatGrams = Math.round(fatCalories / 9);

  // 碳水（g）：剩余热量
  const remainingCalories = Math.max(200, totalCalories - proteinCalories - fatGrams * 9);
  const carbsGrams = Math.round(remainingCalories / 4);

  // 3 项关键健康指标
  const fiberGrams = Math.max(25, Math.round((totalCalories / 1000) * 14));
  const sodiumMg = 2000; // WHO 建议每日钠上限 2000mg（香港外食重点预警）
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

/**
 * 按份（serving）或克数（grams）换算 7 项营养数据
 */
export function scaleNutrition(
  food: Pick<
    FoodItem,
    'serving_grams' | 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sodium' | 'sugar'
  >,
  quantity: number,
  unitMode: UnitMode
): NutritionFacts {
  const ratio =
    unitMode === 'serving'
      ? quantity
      : food.serving_grams > 0
      ? quantity / food.serving_grams
      : 0;

  const round1 = (val: number) => Math.round(val * 10) / 10;

  return {
    calories: Math.round(food.calories * ratio),
    protein: round1(food.protein * ratio),
    carbs: round1(food.carbs * ratio),
    fat: round1(food.fat * ratio),
    fiber: round1(food.fiber * ratio),
    sodium: Math.round(food.sodium * ratio),
    sugar: round1(food.sugar * ratio),
  };
}

export function sumNutrition(items: NutritionFacts[]): NutritionFacts {
  const totals = items.reduce<NutritionFacts>(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: acc.protein + item.protein,
      carbs: acc.carbs + item.carbs,
      fat: acc.fat + item.fat,
      fiber: acc.fiber + item.fiber,
      sodium: acc.sodium + item.sodium,
      sugar: acc.sugar + item.sugar,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0, sugar: 0 }
  );

  const round1 = (val: number) => Math.round(val * 10) / 10;
  return {
    calories: Math.round(totals.calories),
    protein: round1(totals.protein),
    carbs: round1(totals.carbs),
    fat: round1(totals.fat),
    fiber: round1(totals.fiber),
    sodium: Math.round(totals.sodium),
    sugar: round1(totals.sugar),
  };
}

export interface WeightTrendPoint {
  log_date: string;
  weight_kg: number;
  moving_avg_7d: number;
}

/**
 * 计算体重 7 日移动平均线（Trend Weight）
 * 按日期升序排列，每个点取此前最多 7 条有效记录的均值
 */
export function calculateWeightMovingAverage(logs: WeightLog[]): WeightTrendPoint[] {
  const sorted = [...logs].sort((a, b) => a.log_date.localeCompare(b.log_date));
  return sorted.map((item, idx) => {
    const start = Math.max(0, idx - 6);
    const windowSlice = sorted.slice(start, idx + 1);
    const avg =
      windowSlice.reduce((sum, entry) => sum + entry.weight_kg, 0) / windowSlice.length;
    return {
      log_date: item.log_date,
      weight_kg: item.weight_kg,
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
 * 自适应真实 TDEE（对标 MacroFactor 核心算法）
 * 原理：真实日均消耗 = 区间日均热量摄入 - (趋势体重变化 kg × 7700 kcal / 跨度天数)
 * - 至少需要 7 天有效饮食记录，且体重趋势跨度 ≥ 7 天，否则返回保守提示
 * - 对单次结果做合理边界钳制（相对公式 TDEE 最多浮动 ±600 kcal），防止极端误录导致漂移
 */
export function calculateAdaptiveTDEE(params: {
  dailyIntakeRows: Array<{ log_date: string; calories: number }>;
  weightTrend: WeightTrendPoint[];
  formulaTdee: number;
}): AdaptiveTDEEResult {
  const { dailyIntakeRows, weightTrend, formulaTdee } = params;
  const loggedFoodDays = dailyIntakeRows.length;

  if (loggedFoodDays < 7 || weightTrend.length < 3) {
    return {
      ready: false,
      estimatedTdee: formulaTdee,
      formulaTdee,
      deltaFromFormula: 0,
      avgDailyIntake: 0,
      weightDeltaKg: 0,
      spanDays: 0,
      loggedFoodDays,
      reason: `需累計至少 7 天飲食與連續體重記錄以啟用自適應算法（目前飲食 ${loggedFoodDays}/7 天、體重 ${weightTrend.length} 筆）。`,
    };
  }

  const recentTrend = weightTrend.slice(-28);
  const firstPoint = recentTrend[0];
  const lastPoint = recentTrend[recentTrend.length - 1];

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
      reason: `體重記錄時間跨度需達 7 天以上才可過濾水分波動（目前跨度 ${spanDays} 天）。`,
    };
  }

  const avgDailyIntake = Math.round(
    dailyIntakeRows.reduce((sum, r) => sum + r.calories, 0) / loggedFoodDays
  );
  const weightDeltaKg = Math.round((lastPoint.moving_avg_7d - firstPoint.moving_avg_7d) * 100) / 100;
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
    reason: `基於近 ${spanDays} 天體重趨勢（${weightDeltaKg >= 0 ? '+' : ''}${weightDeltaKg} kg）與 ${loggedFoodDays} 天真實攝取反推`,
  };
}

export interface GoalProgressForecast {
  startWeightKg: number;
  currentWeightKg: number;
  targetWeightKg: number;
  movedKg: number;
  remainingKg: number;
  progressRatio: number; // 0 ~ 1
  isAchieved: boolean;
  isCutDirection: boolean;
  weeklyRateKg: number | null; // 正值代表朝目標推進的每週速率
  estimatedDays: number | null;
  estimatedDateStr: string | null;
  basisNote: string;
}

/**
 * 計算減脂 / 增肌進度條與預計達標日期
 */
export function calculateGoalProgressForecast(params: {
  profile: UserProfile;
  weightTrend: WeightTrendPoint[];
  tdee: number;
  avgDailyCalories?: number;
  loggedDays?: number;
}): GoalProgressForecast {
  const { profile, weightTrend, tdee, avgDailyCalories, loggedDays = 0 } = params;
  const targetWeightKg = profile.target_weight_kg;
  const currentWeightKg =
    weightTrend.length > 0
      ? weightTrend[weightTrend.length - 1].moving_avg_7d
      : profile.current_weight_kg;
  const startWeightKg =
    weightTrend.length > 0 ? weightTrend[0].weight_kg : profile.current_weight_kg;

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

  // 優先使用近 14~28 天真實體重趨勢速度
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
        dailyProgressKg = Math.min(0.22, signedDelta / spanDays); // 安全上限每週 ~1.5kg
        basisNote = `依近 ${spanDays} 天真實體重趨勢推算（約 ${(dailyProgressKg * 7).toFixed(2)} kg/週）`;
      }
    }
  }

  // 次選：依近期平均熱量缺口 / 盈餘推算（1 kg 脂肪 ≈ 7700 kcal）
  if (dailyProgressKg <= 0 && avgDailyCalories && avgDailyCalories > 0 && loggedDays >= 2) {
    const dailyImbalance = isCutDirection ? tdee - avgDailyCalories : avgDailyCalories - tdee;
    if (dailyImbalance >= 80) {
      dailyProgressKg = Math.min(0.18, dailyImbalance / 7700);
      basisNote = `依近 ${loggedDays} 天平均熱量${isCutDirection ? '缺口' : '盈餘'} ${Math.round(dailyImbalance)} kcal/日推算`;
    }
  }

  // 保底：使用計劃基準熱量缺口推算理論預期
  if (dailyProgressKg <= 0) {
    const plannedDaily = isCutDirection ? Math.min(450, Math.round(tdee * 0.16)) : 250;
    dailyProgressKg = Math.max(0.03, plannedDaily / 7700);
    basisNote = `依設定目標節奏（約 ${(dailyProgressKg * 7).toFixed(2)} kg/週）估算，持續記錄體重將自動校準`;
  }

  const estimatedDays = Math.max(1, Math.min(540, Math.round(remainingKg / dailyProgressKg)));
  const targetDate = new Date(Date.now() + estimatedDays * 24 * 60 * 60 * 1000);
  const y = targetDate.getFullYear();
  const m = targetDate.getMonth() + 1;
  const d = targetDate.getDate();
  const estimatedDateStr = `${y} 年 ${m} 月 ${d} 日`;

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
