import type { FoodItem, NutritionFacts, UnitMode } from '../types/models.ts';

export const SALT_GRAM_TO_SODIUM_MG = 393.4;
export const KJ_TO_KCAL_DIVISOR = 4.184;

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * 按份（serving）或克數（grams）換算 7 項營養數據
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

/**
 * 偵測用戶是否將「鈉 (mg)」與「糖 (g)」填反（例如鈉填 4、糖填 2900）
 */
export function isSuspectedSodiumSugarSwap(sodiumMg: number, sugarG: number): boolean {
  return Number.isFinite(sugarG) && Number.isFinite(sodiumMg) && sugarG > 150 && sodiumMg < 100;
}
