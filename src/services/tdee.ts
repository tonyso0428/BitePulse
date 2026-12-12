export {
  type ActiveBmrFormula,
  type AdaptiveTDEEResult,
  calculateAdaptiveTDEE,
  calculateBMR,
  calculateDailyTargets,
  calculateGoalProgressForecast,
  calculateWeightMovingAverage,
  getActiveBmrFormula,
  getAgeFromBirthYear,
  type GoalProgressForecast,
  type WeightTrendPoint,
} from '../domain/metabolism.ts';

export {
  isSuspectedSodiumSugarSwap,
  KJ_TO_KCAL_DIVISOR,
  SALT_GRAM_TO_SODIUM_MG,
  scaleNutrition,
  sumNutrition,
} from '../domain/nutrition.ts';

export {
  deduplicateWeightLogsByDate,
  isValidBodyFatPct,
  MAX_VALID_BODY_FAT_PCT,
  MIN_VALID_BODY_FAT_PCT,
  reconcileProfileBodyMetrics,
} from '../domain/bodyMetrics.ts';
