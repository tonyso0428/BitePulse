export type AppLanguage = 'zh-HK' | 'zh-CN' | 'en';

export type ThemeMode = 'system' | 'light' | 'dark';

export type AIProvider =
  | 'invite_proxy'
  | 'qwen_intl'
  | 'qwen_hk'
  | 'qwen_cn'
  | 'gemini'
  | 'custom_openai';

export type BiologicalSex = 'male' | 'female';

export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';

export type GoalType = 'cut' | 'bulk' | 'recomp' | 'maintain';

// 运动消耗折算比例（0 ~ 1，例如 0.8 代表计入 80% 运动消耗）
export type WorkoutCalorieRatio = number;

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type FoodSource = 'seed_hk' | 'custom' | 'open_food_facts' | 'ai_estimate' | 'ocr' | 'data_pack';

export type ConfidenceTier = 'L1' | 'L2' | 'L3';

export type UnitMode = 'serving' | 'grams';

export type WorkoutMode = 'duration' | 'direct_calories';

/**
 * 统一「4+3」完整营养模型
 * 4 项基础宏量：热量、蛋白质、碳水化合物、脂肪
 * 3 项关键健康指标：膳食纤维、钠、糖
 */
export interface NutritionFacts {
  calories: number; // kcal
  protein: number;  // g
  carbs: number;    // g
  fat: number;      // g
  fiber: number;    // g
  sodium: number;   // mg
  sugar: number;    // g
}

export interface UserProfile {
  id: number;
  nickname: string;
  height_cm: number;
  birth_year: number;
  sex: BiologicalSex;
  current_weight_kg: number;
  target_weight_kg: number;
  body_fat_pct: number | null;
  activity_level: ActivityLevel;
  goal_type: GoalType;
  workout_calorie_ratio: WorkoutCalorieRatio;
  daily_water_goal_ml: number;
  language: AppLanguage;
  theme_mode: ThemeMode;
  gemini_api_key: string | null;
  ai_provider: AIProvider;
  ai_api_key: string | null;
  ai_base_url: string | null;
  ai_model: string | null;
  has_onboarded: number; // 0 | 1
  cloud_sync_url: string | null;
  cloud_username: string | null;
  cloud_auth_token: string | null;
  cloud_last_sync_at: string | null;
  health_auto_sync_enabled: number; // 0 | 1
  health_last_sync_at: string | null;
  dietary_exclusions: string | null; // JSON: { presetIds: string[], customKeywords: string[] }
  updated_at: string;
}

export interface FoodItem {
  id: string;
  name_tc: string;
  name_sc: string;
  name_en: string;
  search_key: string;
  brand_or_chain: string | null;
  category: string;
  custom_group: string | null;
  barcode: string | null;
  serving_label: string;
  serving_grams: number;
  // 以下 7 项营养数据均为「每份 (serving_grams)」的标准值
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
  is_pinned: number; // 0 | 1
  is_one_off: number; // 0 | 1
  use_count: number;
  source: FoodSource;
  confidence_tier: ConfidenceTier;
  source_ref: string | null;
  created_at: string;
  updated_at: string;
}

export interface FoodLog {
  id: string;
  log_date: string; // YYYY-MM-DD
  meal_type: MealType;
  food_id: string | null;
  food_name_snapshot: string;
  brand_snapshot: string | null;
  quantity: number; // 份数 或 克数
  unit_mode: UnitMode;
  serving_label: string;
  serving_grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
  created_at: string;
}

export interface WorkoutLog {
  id: string;
  log_date: string; // YYYY-MM-DD
  name: string;
  mode: WorkoutMode;
  duration_min: number | null;
  calories_burned: number;
  source: 'manual' | 'health_connect';
  created_at: string;
}

export interface WeightLog {
  id: string;
  log_date: string; // YYYY-MM-DD
  weight_kg: number;
  body_fat_pct: number | null;
  note: string | null;
  created_at: string;
}

export interface DailyNutritionTarget extends NutritionFacts {
  bmr: number;
  tdee: number;
  base_calories: number;
  workout_bonus_calories: number;
}

export interface WaterLog {
  id: string;
  log_date: string; // YYYY-MM-DD
  amount_ml: number;
  created_at: string;
}

export interface MealPresetItem {
  food_id: string | null;
  food_name_snapshot: string;
  brand_snapshot: string | null;
  quantity: number;
  unit_mode: UnitMode;
  serving_label: string;
  serving_grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
}

export interface MealPreset {
  id: string;
  name: string;
  items_json: string;
  total_calories: number;
  use_count: number;
  created_at: string;
}

export interface CheckInStats {
  currentStreak: number;
  longestStreak: number;
  totalDays: number;
  totalLogs: number;
}

export type FoodTabFilter = 'all' | 'favorites' | 'custom' | 'recent';
