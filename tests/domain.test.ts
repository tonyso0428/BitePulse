import assert from 'node:assert/strict';
import test from 'node:test';
import type { NutritionFacts, UserProfile, WeightLog } from '../src/types/models.ts';
import {
  deduplicateWeightLogsByDate,
  isValidBodyFatPct,
  reconcileProfileBodyMetrics,
} from '../src/domain/bodyMetrics.ts';
import {
  calculateAdaptiveTDEE,
  calculateBMR,
  calculateDailyTargets,
  calculateGoalProgressForecast,
  calculatePeriodEnergyBalance,
  calculateWeightMovingAverage,
  getActiveBmrFormula,
} from '../src/domain/metabolism.ts';
import {
  isSuspectedSodiumSugarSwap,
  SALT_GRAM_TO_SODIUM_MG,
  scaleNutrition,
  sumNutrition,
} from '../src/domain/nutrition.ts';
import { applyOrderModifiers, getOrderModifierGroups } from '../src/services/orderModifiers.ts';
import { parseOffProductToFood } from '../src/services/openFoodFacts.ts';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 1,
    nickname: 'Tester',
    height_cm: 175,
    birth_year: 1996,
    sex: 'male',
    current_weight_kg: 72,
    target_weight_kg: 66,
    body_fat_pct: 18,
    activity_level: 'light',
    goal_type: 'cut',
    workout_calorie_ratio: 0.8,
    daily_water_goal_ml: 2000,
    language: 'zh-HK',
    theme_mode: 'system',
    gemini_api_key: null,
    ai_provider: 'qwen_intl',
    ai_api_key: null,
    ai_base_url: null,
    ai_model: 'qwen3.8-flash',
    has_onboarded: 1,
    cloud_sync_url: null,
    cloud_username: null,
    cloud_auth_token: null,
    cloud_last_sync_at: null,
    health_auto_sync_enabled: 0,
    health_last_sync_at: null,
    dietary_exclusions: null,
    updated_at: '2026-12-12T00:00:00.000Z',
    ...overrides,
  };
}

test('isValidBodyFatPct validates [4, 60] bounds strictly', () => {
  assert.equal(isValidBodyFatPct(18.5), true);
  assert.equal(isValidBodyFatPct(4), true);
  assert.equal(isValidBodyFatPct(60), true);
  assert.equal(isValidBodyFatPct(3.9), false);
  assert.equal(isValidBodyFatPct(60.1), false);
  assert.equal(isValidBodyFatPct(null), false);
  assert.equal(isValidBodyFatPct(undefined), false);
});

test('reconcileProfileBodyMetrics NEVER erases existing body_fat_pct when logging weight without body fat', () => {
  const logs: WeightLog[] = [
    {
      id: 'w2',
      log_date: '2026-12-12',
      weight_kg: 71.2,
      body_fat_pct: null,
      note: null,
      created_at: '2026-12-12T08:00:00Z',
    },
    {
      id: 'w1',
      log_date: '2026-12-10',
      weight_kg: 72.0,
      body_fat_pct: null,
      note: null,
      created_at: '2026-12-10T08:00:00Z',
    },
  ];

  const patchUndefined = reconcileProfileBodyMetrics({
    currentProfile: { current_weight_kg: 72.0, body_fat_pct: 18.5 },
    weightLogs: logs,
    explicitBodyFatPct: undefined,
    editedLogDate: '2026-12-12',
    mode: 'upsert_log',
  });
  assert.equal(patchUndefined.current_weight_kg, 71.2);
  assert.equal(patchUndefined.body_fat_pct, 18.5);
});

test('reconcileProfileBodyMetrics keeps explicit null body_fat_pct cleared across subsequent weight logs and deletes', () => {
  const logsWithHistoricalBf: WeightLog[] = [
    {
      id: 'w-today',
      log_date: '2026-12-13',
      weight_kg: 70.8,
      body_fat_pct: null,
      note: null,
      created_at: '2026-12-13T08:00:00Z',
    },
    {
      id: 'w-oct',
      log_date: '2026-10-15',
      weight_kg: 74.0,
      body_fat_pct: 23.5,
      note: 'old onboarding',
      created_at: '2026-10-15T08:00:00Z',
    },
  ];

  // 1. User explicitly cleared body fat in Body Profile settings -> stays null
  const cleared = reconcileProfileBodyMetrics({
    currentProfile: { current_weight_kg: 71.0, body_fat_pct: null },
    weightLogs: logsWithHistoricalBf,
    explicitBodyFatPct: null,
    editedLogDate: '2026-12-13',
    mode: 'upsert_log',
  });
  assert.equal(cleared.current_weight_kg, 70.8);
  assert.equal(cleared.body_fat_pct, null);

  // 2. Next day user logs weight without body fat (undefined) -> MUST stay null, NEVER resurrect 23.5% from Oct!
  const nextLog = reconcileProfileBodyMetrics({
    currentProfile: { current_weight_kg: 70.8, body_fat_pct: null },
    weightLogs: logsWithHistoricalBf,
    explicitBodyFatPct: undefined,
    editedLogDate: '2026-12-13',
    mode: 'upsert_log',
  });
  assert.equal(nextLog.current_weight_kg, 70.8);
  assert.equal(nextLog.body_fat_pct, null);

  // 3. Deleting a weight log when profile body_fat_pct is null -> MUST stay null!
  const afterDelete = reconcileProfileBodyMetrics({
    currentProfile: { current_weight_kg: 70.8, body_fat_pct: null },
    weightLogs: logsWithHistoricalBf,
    mode: 'delete_log',
  });
  assert.equal(afterDelete.body_fat_pct, null);
});

test('reconcileProfileBodyMetrics never clobbers newer profile body_fat_pct with stale historical weight_logs on delete or excel import', () => {
  const logs: WeightLog[] = [
    {
      id: 'w-dec',
      log_date: '2026-12-12',
      weight_kg: 70.5,
      body_fat_pct: null,
      note: null,
      created_at: '2026-12-12T08:00:00Z',
    },
    {
      id: 'w-oct',
      log_date: '2026-10-01',
      weight_kg: 75.0,
      body_fat_pct: 24.0,
      note: '2 months ago',
      created_at: '2026-10-01T08:00:00Z',
    },
  ];

  // Delete log: preserves currentProfile 18.5%, does NOT walk back to Oct 24.0%
  const afterDelete = reconcileProfileBodyMetrics({
    currentProfile: { current_weight_kg: 70.5, body_fat_pct: 18.5 },
    weightLogs: logs,
    mode: 'delete_log',
  });
  assert.equal(afterDelete.current_weight_kg, 70.5);
  assert.equal(afterDelete.body_fat_pct, 18.5);

  // Excel import where newest imported weight has null body fat: preserves 18.5%, does NOT walk back to Oct 24.0%
  const afterExcelNoNewBf = reconcileProfileBodyMetrics({
    currentProfile: { current_weight_kg: 71.0, body_fat_pct: 18.5 },
    weightLogs: logs,
    mode: 'excel_import',
  });
  assert.equal(afterExcelNoNewBf.current_weight_kg, 70.5);
  assert.equal(afterExcelNoNewBf.body_fat_pct, 18.5);
});

test('reconcileProfileBodyMetrics protects current_weight_kg & body_fat_pct when logging a backdated weight', () => {
  const logs: WeightLog[] = [
    {
      id: 'w-new',
      log_date: '2026-12-12',
      weight_kg: 71.0,
      body_fat_pct: 17.8,
      note: null,
      created_at: '2026-12-12T08:00:00Z',
    },
    {
      id: 'w-old',
      log_date: '2026-11-01',
      weight_kg: 74.5,
      body_fat_pct: 20.0,
      note: 'backdated',
      created_at: '2026-12-12T09:00:00Z',
    },
  ];

  const patch = reconcileProfileBodyMetrics({
    currentProfile: { current_weight_kg: 71.0, body_fat_pct: 17.8 },
    weightLogs: logs,
    explicitBodyFatPct: 20.0,
    editedLogDate: '2026-11-01',
  });
  assert.equal(patch.current_weight_kg, 71.0);
  assert.equal(patch.body_fat_pct, 17.8);
});

test('deduplicateWeightLogsByDate merges same-day entries keeping latest weight and non-null body fat', () => {
  const logs: WeightLog[] = [
    {
      id: 'morning',
      log_date: '2026-12-12',
      weight_kg: 71.6,
      body_fat_pct: 18.2,
      note: 'morning',
      created_at: '2026-12-12T07:00:00Z',
    },
    {
      id: 'evening',
      log_date: '2026-12-12',
      weight_kg: 71.9,
      body_fat_pct: null,
      note: 'evening',
      created_at: '2026-12-12T21:00:00Z',
    },
  ];

  const dedup = deduplicateWeightLogsByDate(logs);
  assert.equal(dedup.length, 1);
  assert.equal(dedup[0].weight_kg, 71.9);
  assert.equal(dedup[0].body_fat_pct, 18.2);
});

test('calculateWeightMovingAverage uses strict 7-calendar-day window instead of last 7 array slots', () => {
  const logs: WeightLog[] = [
    {
      id: 'nov',
      log_date: '2026-11-10',
      weight_kg: 78.0,
      body_fat_pct: null,
      note: null,
      created_at: '2026-11-10T08:00:00Z',
    },
    {
      id: 'dec10',
      log_date: '2026-12-10',
      weight_kg: 71.0,
      body_fat_pct: 18.0,
      note: null,
      created_at: '2026-12-10T08:00:00Z',
    },
    {
      id: 'dec12',
      log_date: '2026-12-12',
      weight_kg: 70.6,
      body_fat_pct: null,
      note: null,
      created_at: '2026-12-12T08:00:00Z',
    },
  ];

  const trend = calculateWeightMovingAverage(logs);
  assert.equal(trend.length, 3);
  // 2026-12-10 is 30 days after 2026-11-10, so Nov 78kg MUST NOT pollute Dec 10's 7-day average!
  assert.equal(trend[1].moving_avg_7d, 71.0);
  assert.equal(trend[1].body_fat_pct, 18.0);
  assert.equal(trend[2].moving_avg_7d, 70.8);
});

test('calculateBMR & calculateDailyTargets use Katch-McArdle and LBM-adjusted protein for high body fat', () => {
  const pWithBf = makeProfile({ current_weight_kg: 72, body_fat_pct: 18 });
  assert.equal(getActiveBmrFormula(pWithBf), 'katch_mcardle');
  // LBM = 72 * 0.82 = 59.04 -> 370 + 21.6 * 59.04 = 1645.264 -> 1645
  assert.equal(calculateBMR(pWithBf), 1645);

  const pNoBf = makeProfile({ current_weight_kg: 72, body_fat_pct: null });
  assert.equal(getActiveBmrFormula(pNoBf), 'mifflin_st_jeor');

  // High body-fat male (100kg, 35% BF -> LBM = 65kg, cut): LBM protein = round(65 * 2.1) = 137g (instead of 180g)
  const highBfTargets = calculateDailyTargets(
    makeProfile({ current_weight_kg: 100, body_fat_pct: 35, sex: 'male', goal_type: 'cut' }),
    0
  );
  assert.equal(highBfTargets.protein, 137);
});

test('calculateAdaptiveTDEE aligns 28-day weight window and ignores < 600 kcal partial-log days', () => {
  const intake = [
    { log_date: '2026-12-01', calories: 1800 },
    { log_date: '2026-12-02', calories: 95 }, // partial day (coffee only) -> must be ignored!
    { log_date: '2026-12-03', calories: 1800 },
    { log_date: '2026-12-04', calories: 1800 },
    { log_date: '2026-12-05', calories: 1800 },
    { log_date: '2026-12-06', calories: 1800 },
    { log_date: '2026-12-07', calories: 1800 },
    { log_date: '2026-12-08', calories: 1800 },
  ];

  // Include a 90-day-old point (2026-09-01) that used to distort slice(-28)
  const trend = [
    { id: 'old', log_date: '2026-09-01', weight_kg: 82, body_fat_pct: null, moving_avg_7d: 82 },
    { id: 'd1', log_date: '2026-12-01', weight_kg: 72.7, body_fat_pct: null, moving_avg_7d: 72.7 },
    { id: 'd5', log_date: '2026-12-05', weight_kg: 72.3, body_fat_pct: null, moving_avg_7d: 72.3 },
    { id: 'd8', log_date: '2026-12-08', weight_kg: 72.0, body_fat_pct: null, moving_avg_7d: 72.0 },
  ];

  const res = calculateAdaptiveTDEE({
    dailyIntakeRows: intake,
    weightTrend: trend,
    formulaTdee: 2400,
    windowEndDate: '2026-12-08',
  });

  assert.equal(res.ready, true);
  assert.equal(res.loggedFoodDays, 7); // 95 kcal day excluded!
  assert.equal(res.avgDailyIntake, 1800);
  assert.equal(res.spanDays, 7); // Dec 1 -> Dec 8 (Sept 1 excluded!)
  // -0.7 kg in 7 days = -0.1 kg/day = -770 kcal/day -> TDEE = 1800 - (-770) = 2570
  assert.equal(res.estimatedTdee, 2570);
});

test('applyOrderModifiers scales fixed portion deltas proportionally with servingMultiplier', () => {
  const baseTwoBowls: NutritionFacts = {
    calories: 1300,
    protein: 64,
    carbs: 170,
    fat: 36,
    fiber: 4,
    sodium: 1900,
    sugar: 8,
  };
  const riceFood = {
    id: 'r1',
    name_tc: '叉燒白飯',
    name_sc: '叉烧白饭',
    name_en: 'Char Siu Rice',
    category: '港式燒味',
  } as Parameters<typeof getOrderModifierGroups>[0];

  const groups = getOrderModifierGroups(riceFood);
  const res = applyOrderModifiers(baseTwoBowls, groups, ['rice_less'], 2);
  // 1 bowl rice_less = -95 kcal, so 2 bowls = -190 kcal -> 1110 kcal
  assert.equal(res.deltaCalories, -190);
  assert.equal(res.nutrition.calories, 1110);
});

test('parseOffProductToFood uses 393.4mg Na/g salt and preserves explicit 0 values on zero-sugar drinks', () => {
  assert.equal(SALT_GRAM_TO_SODIUM_MG, 393.4);
  const parsed = parseOffProductToFood('4900000000012', {
    product_name_zh: '無糖烏龍茶',
    brands: 'Suntory',
    serving_quantity: 500,
    serving_size: '500ml',
    nutriments: {
      'energy-kcal_100g': 4,
      'energy-kcal_serving': 0,
      sugars_100g: 0.4,
      sugars_serving: 0,
      salt_100g: 0.2,
    },
  });

  // Explicit 0 on *_serving must NOT fall back to *_100g * 5!
  assert.equal(parsed.calories, 0);
  assert.equal(parsed.sugar, 0);
  // salt_100g = 0.2g * 393.4 = 78.68 mg/100ml * 5 = 393 mg
  assert.equal(parsed.sodium, 393);
});

test('nutrition helpers scale, sum, and detect sodium/sugar swap', () => {
  const scaled = scaleNutrition(
    {
      serving_grams: 200,
      calories: 400,
      protein: 30,
      carbs: 40,
      fat: 12,
      fiber: 4,
      sodium: 800,
      sugar: 6,
    },
    100,
    'grams'
  );
  assert.equal(scaled.calories, 200);
  assert.equal(scaled.protein, 15);
  assert.equal(sumNutrition([scaled, scaled]).calories, 400);
  assert.equal(isSuspectedSodiumSugarSwap(4, 2900), true);
  assert.equal(isSuspectedSodiumSugarSwap(2900, 4), false);

  const forecast = calculateGoalProgressForecast({
    profile: makeProfile({ current_weight_kg: 71, target_weight_kg: 66 }),
    weightTrend: [
      { id: '1', log_date: '2026-12-01', weight_kg: 73, body_fat_pct: 18, moving_avg_7d: 73 },
      { id: '2', log_date: '2026-12-12', weight_kg: 71, body_fat_pct: 18, moving_avg_7d: 71 },
    ],
    tdee: 2250,
  });
  assert.equal(forecast.movedKg, 2);
  assert.equal(forecast.remainingKg, 5);
});

test('calculatePeriodEnergyBalance credits workout bonus toward dynamic target and computes daily burn & weekly total deficit', () => {
  // Base target = 1700 kcal, Base TDEE = 2100 kcal, workoutCalorieRatio = 0.8
  // Day 1: high workout (600 kcal -> +480 bonus -> dynamic target 2180, total burn 2700), ate 2050 kcal (NOT over target!)
  // Day 2: rest day (0 workout -> dynamic target 1700, total burn 2100), ate 1650 kcal
  const summary = calculatePeriodEnergyBalance({
    dailyBreakdown: [
      { log_date: '2026-12-12', calories: 2050, workout_calories: 600 },
      { log_date: '2026-12-13', calories: 1650, workout_calories: 0 },
    ],
    startDate: '2026-12-12',
    endDate: '2026-12-13',
    baseTargetCalories: 1700,
    baseTdeeCalories: 2100,
    workoutCalorieRatio: 0.8,
  });

  assert.equal(summary.calendarDays, 2);
  assert.equal(summary.loggedDays, 2);
  assert.equal(summary.onTargetDays, 2);
  assert.equal(summary.overBaseButSavedByWorkoutDays, 1);
  assert.equal(summary.days[0].effectiveTarget, 2180);
  assert.equal(summary.days[0].isOnDynamicTarget, true);
  assert.equal(summary.days[0].totalBurn, 2700);
  assert.equal(summary.days[0].deficit, 650);
  // Avg intake = (2050 + 1650) / 2 = 1850
  assert.equal(summary.avgIntakeCalories, 1850);
  // Avg dynamic target = (2180 + 1700) / 2 = 1940
  assert.equal(summary.avgDynamicTargetCalories, 1940);
  // Avg daily burn = (2700 + 2100) / 2 = 2400
  assert.equal(summary.avgDailyBurnCalories, 2400);
  // Avg daily deficit = (650 + 450) / 2 = 550
  assert.equal(summary.avgDailyDeficitCalories, 550);
  // Total deficit = 1100 kcal (~0.14 kg fat)
  assert.equal(summary.totalDeficitCalories, 1100);
  assert.equal(summary.estimatedFatDeltaKg, 0.14);
});

test('calculatePeriodEnergyBalance excludes unlogged 0-kcal diet days from creating fake BMR starvation deficits', () => {
  const summary = calculatePeriodEnergyBalance({
    dailyBreakdown: [
      { log_date: '2026-12-08', calories: 1700, workout_calories: 300 },
      { log_date: '2026-12-09', calories: 0, workout_calories: 200 }, // workout synced, food unlogged
    ],
    startDate: '2026-12-07',
    endDate: '2026-12-13',
    baseTargetCalories: 1700,
    baseTdeeCalories: 2100,
    workoutCalorieRatio: 0.8,
  });

  assert.equal(summary.calendarDays, 7);
  assert.equal(summary.loggedDays, 1);
  // Only 2026-12-08 counts toward verified deficit: burn (2100 + 300) - intake (1700) = 700 kcal
  assert.equal(summary.avgIntakeCalories, 1700);
  assert.equal(summary.avgDailyBurnCalories, 2400);
  assert.equal(summary.avgDailyDeficitCalories, 700);
  assert.equal(summary.totalDeficitCalories, 700);
  // Total workout across all 7 days still reflects both workouts (300 + 200 = 500)
  assert.equal(summary.totalWorkoutCalories, 500);
});
