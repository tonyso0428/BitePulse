import { create } from 'zustand';
import i18n from '@/src/i18n';
import {
  addFoodLog,
  addWeightLog,
  addWorkoutLog,
  deleteFoodLog,
  deleteWorkoutLog,
  getFoodLogsByDate,
  getUserProfile,
  getWeightLogs,
  getWorkoutLogsByDate,
  updateUserProfile,
} from '@/src/db/database';
import { scaleNutrition } from '@/src/services/tdee';
import {
  AppLanguage,
  FoodItem,
  FoodLog,
  MealType,
  ThemeMode,
  UnitMode,
  UserProfile,
  WeightLog,
  WorkoutLog,
  WorkoutMode,
} from '@/src/types/models';
import { formatDateISO, shiftDateISO } from '@/src/utils/date';
import { getLocalizedFoodName } from '@/src/i18n';

interface AppState {
  isReady: boolean;
  selectedDate: string;
  selectedMealType: MealType;
  profile: UserProfile | null;
  foodLogs: FoodLog[];
  workoutLogs: WorkoutLog[];
  weightLogs: WeightLog[];

  bootstrap: () => Promise<void>;
  setSelectedDate: (date: string) => Promise<void>;
  shiftSelectedDate: (deltaDays: number) => Promise<void>;
  setSelectedMealType: (meal: MealType) => void;
  refreshDayData: (date?: string) => Promise<void>;

  logFoodItem: (params: {
    food: FoodItem;
    mealType?: MealType;
    quantity?: number;
    unitMode?: UnitMode;
  }) => Promise<void>;
  removeFoodLog: (id: string) => Promise<void>;

  logWorkout: (params: {
    name: string;
    mode: WorkoutMode;
    durationMin: number | null;
    caloriesBurned: number;
  }) => Promise<void>;
  removeWorkoutLog: (id: string) => Promise<void>;

  logWeight: (weightKg: number, bodyFatPct?: number | null, note?: string | null) => Promise<void>;
  patchProfile: (patch: Partial<Omit<UserProfile, 'id' | 'updated_at'>>) => Promise<void>;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  isReady: false,
  selectedDate: formatDateISO(),
  selectedMealType: 'lunch',
  profile: null,
  foodLogs: [],
  workoutLogs: [],
  weightLogs: [],

  bootstrap: async () => {
    const profile = await getUserProfile();
    await i18n.changeLanguage(profile.language);

    const today = get().selectedDate;
    const [foodLogs, workoutLogs, weightLogs] = await Promise.all([
      getFoodLogsByDate(today),
      getWorkoutLogsByDate(today),
      getWeightLogs(60),
    ]);

    set({
      isReady: true,
      profile,
      foodLogs,
      workoutLogs,
      weightLogs,
    });
  },

  setSelectedDate: async (date: string) => {
    set({ selectedDate: date });
    await get().refreshDayData(date);
  },

  shiftSelectedDate: async (deltaDays: number) => {
    const nextDate = shiftDateISO(get().selectedDate, deltaDays);
    await get().setSelectedDate(nextDate);
  },

  setSelectedMealType: (meal: MealType) => {
    set({ selectedMealType: meal });
  },

  refreshDayData: async (date?: string) => {
    const targetDate = date ?? get().selectedDate;
    const [foodLogs, workoutLogs] = await Promise.all([
      getFoodLogsByDate(targetDate),
      getWorkoutLogsByDate(targetDate),
    ]);
    set({ foodLogs, workoutLogs });
  },

  logFoodItem: async ({ food, mealType, quantity = 1, unitMode = 'serving' }) => {
    const state = get();
    const targetDate = state.selectedDate;
    const targetMeal = mealType ?? state.selectedMealType;
    const lang = state.profile?.language ?? 'zh-HK';
    const scaled = scaleNutrition(food, quantity, unitMode);

    await addFoodLog({
      log_date: targetDate,
      meal_type: targetMeal,
      food_id: food.id,
      food_name_snapshot: getLocalizedFoodName(food, lang),
      brand_snapshot: food.brand_or_chain,
      quantity,
      unit_mode: unitMode,
      serving_label: food.serving_label,
      serving_grams: food.serving_grams,
      ...scaled,
    });

    await get().refreshDayData(targetDate);
  },

  removeFoodLog: async (id: string) => {
    await deleteFoodLog(id);
    await get().refreshDayData();
  },

  logWorkout: async ({ name, mode, durationMin, caloriesBurned }) => {
    const targetDate = get().selectedDate;
    await addWorkoutLog({
      log_date: targetDate,
      name,
      mode,
      duration_min: durationMin,
      calories_burned: Math.round(caloriesBurned),
      source: 'manual',
    });
    await get().refreshDayData(targetDate);
  },

  removeWorkoutLog: async (id: string) => {
    await deleteWorkoutLog(id);
    await get().refreshDayData();
  },

  logWeight: async (weightKg: number, bodyFatPct = null, note = null) => {
    const targetDate = get().selectedDate;
    await addWeightLog({
      log_date: targetDate,
      weight_kg: weightKg,
      body_fat_pct: bodyFatPct,
      note,
    });
    const [profile, weightLogs] = await Promise.all([getUserProfile(), getWeightLogs(60)]);
    set({ profile, weightLogs });
  },

  patchProfile: async (patch) => {
    const updated = await updateUserProfile(patch);
    set({ profile: updated });
  },

  setLanguage: async (lang: AppLanguage) => {
    await i18n.changeLanguage(lang);
    const updated = await updateUserProfile({ language: lang });
    set({ profile: updated });
  },

  setThemeMode: async (mode: ThemeMode) => {
    const updated = await updateUserProfile({ theme_mode: mode });
    set({ profile: updated });
  },
}));
