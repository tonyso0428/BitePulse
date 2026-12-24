import { create } from 'zustand';
import i18n, { getLocalizedFoodName } from '@/src/i18n';
import {
  type DbMutationOptions,
  addFoodLog,
  addWaterLog,
  addWorkoutLog,
  applyMealPresetToDate,
  copyMealLogsFromDate,
  createMealPreset,
  deleteFoodLog,
  deleteMealPreset,
  deleteWeightLog,
  deleteWorkoutLog,
  getCheckInStats,
  getFoodLogsByDate,
  getMealPresets,
  getUserProfile,
  getWaterTotalByDate,
  getWeightLogs,
  getWorkoutLogsByDate,
  onDbMutation,
  updateFoodLogDetails,
  updateFoodLogMealType,
  updateFoodLogQuantity,
  updateUserProfile,
  upsertHealthConnectWorkoutLog,
  upsertWeightLog,
} from '@/src/db/database';
import { isValidBodyFatPct } from '@/src/domain/bodyMetrics';
import { inferMealTypeByTime } from '@/src/domain/mealInference';
import { AIScanDepth } from '@/src/services/ai';
import { scheduleAutoCloudSync } from '@/src/services/cloudSync';
import { syncHealthConnectToday } from '@/src/services/healthConnect';
import { scaleNutrition } from '@/src/services/tdee';
import {
  AppLanguage,
  CheckInStats,
  FoodItem,
  FoodLog,
  MealPreset,
  MealType,
  NutritionFacts,
  ThemeMode,
  UnitMode,
  UserProfile,
  WeightLog,
  WorkoutLog,
  WorkoutMode,
} from '@/src/types/models';
import { formatDateISO, shiftDateISO } from '@/src/utils/date';

export interface WatchSyncOutcome {
  ok: boolean;
  status: 'inserted' | 'updated' | 'unchanged' | 'no_data' | 'unsupported';
  stepsToday: number;
  caloriesBurned: number;
  prevSteps?: number;
  prevCalories?: number;
  message: string;
}

interface AppState {
  isReady: boolean;
  selectedDate: string;
  selectedMealType: MealType;
  mealTypeManuallyChosen: boolean;
  aiScanDepth: AIScanDepth;
  aiModelSelection: string;
  exhaustedAiModels: string[];
  profile: UserProfile | null;
  foodLogs: FoodLog[];
  workoutLogs: WorkoutLog[];
  weightLogs: WeightLog[];
  waterTotalMl: number;
  mealPresets: MealPreset[];
  checkInStats: CheckInStats;

  bootstrap: () => Promise<void>;
  setSelectedDate: (date: string) => Promise<void>;
  shiftSelectedDate: (deltaDays: number) => Promise<void>;
  setSelectedMealType: (meal: MealType) => void;
  syncMealTypeToCurrentTime: (force?: boolean) => void;
  setAiScanDepth: (depth: AIScanDepth) => void;
  setAiModelSelection: (modelId: string) => void;
  markAiModelExhausted: (modelId: string) => void;
  resetExhaustedAiModels: () => void;
  refreshDayData: (date?: string) => Promise<void>;

  logFoodItem: (params: {
    food: FoodItem;
    mealType?: MealType;
    quantity?: number;
    unitMode?: UnitMode;
    customNutrition?: NutritionFacts;
    customNameSuffix?: string;
  }) => Promise<void>;
  removeFoodLog: (id: string) => Promise<void>;
  editFoodLogQuantity: (id: string, newQuantity: number) => Promise<void>;
  editFoodLogDetails: (
    id: string,
    patch: {
      quantity: number;
      meal_type: MealType;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      fiber: number;
      sodium: number;
      sugar: number;
    }
  ) => Promise<void>;
  moveFoodLogMeal: (id: string, mealType: MealType) => Promise<void>;

  logWorkout: (params: {
    name: string;
    mode: WorkoutMode;
    durationMin: number | null;
    caloriesBurned: number;
  }) => Promise<void>;
  syncWatchWorkout: (options?: { silent?: boolean }) => Promise<WatchSyncOutcome>;
  removeWorkoutLog: (id: string) => Promise<void>;

  logWeight: (
    weightKg: number,
    bodyFatPct?: number | null,
    note?: string | null,
    logDate?: string
  ) => Promise<void>;
  removeWeightLog: (id: string) => Promise<void>;
  addWater: (deltaMl: number) => Promise<void>;
  copyYesterdayMeal: (mealType: MealType) => Promise<number>;
  saveMealAsPreset: (mealType: MealType, presetName: string) => Promise<boolean>;
  applyMealPreset: (presetId: string, mealType?: MealType) => Promise<number>;
  removeMealPreset: (presetId: string) => Promise<void>;
  patchProfile: (
    patch: Partial<Omit<UserProfile, 'id' | 'updated_at'>>,
    options?: DbMutationOptions
  ) => Promise<void>;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
}

let mutationBusSubscribed = false;

function ensureMutationBusSubscription(
  getState: () => AppState,
  setState: (partial: Partial<AppState>) => void
): void {
  if (mutationBusSubscribed) return;
  mutationBusSubscribed = true;

  onDbMutation((event) => {
    if (event.skipCloudSync) return;

    scheduleAutoCloudSync(
      () => getState().profile,
      (updatedAt) => {
        const latest = getState().profile;
        if (latest && latest.cloud_auth_token) {
          setState({ profile: { ...latest, cloud_last_sync_at: updatedAt } });
        }
      }
    );
  });
}

export const useAppStore = create<AppState>((set, get) => {
  ensureMutationBusSubscription(get, set);

  return {
    isReady: false,
    selectedDate: formatDateISO(),
    selectedMealType: inferMealTypeByTime(),
    mealTypeManuallyChosen: false,
    aiScanDepth: 'balanced',
    aiModelSelection: 'auto',
    exhaustedAiModels: [],
    profile: null,
    foodLogs: [],
    workoutLogs: [],
    weightLogs: [],
    waterTotalMl: 0,
    mealPresets: [],
    checkInStats: { currentStreak: 0, longestStreak: 0, totalDays: 0, totalLogs: 0 },

    bootstrap: async () => {
      const profile = await getUserProfile();
      await i18n.changeLanguage(profile.language);

      const activeDate = get().selectedDate;
      const [foodLogs, workoutLogs, weightLogs, waterTotalMl, mealPresets, checkInStats] =
        await Promise.all([
          getFoodLogsByDate(activeDate),
          getWorkoutLogsByDate(activeDate),
          getWeightLogs(365),
          getWaterTotalByDate(activeDate),
          getMealPresets(),
          getCheckInStats(),
        ]);

      set({
        isReady: true,
        selectedMealType: get().mealTypeManuallyChosen
          ? get().selectedMealType
          : inferMealTypeByTime(),
        profile,
        foodLogs,
        workoutLogs,
        weightLogs,
        waterTotalMl,
        mealPresets,
        checkInStats,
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
      set({ selectedMealType: meal, mealTypeManuallyChosen: true });
    },

    syncMealTypeToCurrentTime: (force = false) => {
      if (force || !get().mealTypeManuallyChosen) {
        set({ selectedMealType: inferMealTypeByTime(), mealTypeManuallyChosen: false });
      }
    },

    setAiScanDepth: (depth: AIScanDepth) => {
      set({ aiScanDepth: depth });
    },

    setAiModelSelection: (modelId: string) => {
      set({ aiModelSelection: modelId || 'auto' });
    },

    markAiModelExhausted: (modelId: string) => {
      const clean = modelId.trim();
      if (!clean) return;
      const prev = get().exhaustedAiModels;
      if (!prev.includes(clean)) {
        set({ exhaustedAiModels: [...prev, clean] });
      }
    },

    resetExhaustedAiModels: () => {
      set({ exhaustedAiModels: [] });
    },

    refreshDayData: async (date?: string) => {
      const targetDate = date ?? get().selectedDate;
      const [foodLogs, workoutLogs, waterTotalMl, checkInStats] = await Promise.all([
        getFoodLogsByDate(targetDate),
        getWorkoutLogsByDate(targetDate),
        getWaterTotalByDate(targetDate),
        getCheckInStats(),
      ]);
      set({ foodLogs, workoutLogs, waterTotalMl, checkInStats });
    },

    logFoodItem: async ({
      food,
      mealType,
      quantity = 1,
      unitMode = 'serving',
      customNutrition,
      customNameSuffix,
    }) => {
      const state = get();
      const targetDate = state.selectedDate;
      const targetMeal = mealType ?? state.selectedMealType;
      const lang = state.profile?.language ?? 'zh-HK';
      const finalNutrition = customNutrition ?? scaleNutrition(food, quantity, unitMode);
      const baseName = getLocalizedFoodName(food, lang);
      const snapshotName = customNameSuffix ? `${baseName}（${customNameSuffix}）` : baseName;

      await addFoodLog({
        log_date: targetDate,
        meal_type: targetMeal,
        food_id: food.id,
        food_name_snapshot: snapshotName,
        brand_snapshot: food.brand_or_chain,
        quantity,
        unit_mode: unitMode,
        serving_label: food.serving_label,
        serving_grams: food.serving_grams,
        ...finalNutrition,
      });

      await get().refreshDayData(targetDate);
    },

    removeFoodLog: async (id: string) => {
      await deleteFoodLog(id);
      await get().refreshDayData();
    },

    editFoodLogQuantity: async (id: string, newQuantity: number) => {
      await updateFoodLogQuantity(id, newQuantity);
      await get().refreshDayData();
    },

    editFoodLogDetails: async (id, patch) => {
      await updateFoodLogDetails(id, patch);
      await get().refreshDayData();
    },

    moveFoodLogMeal: async (id: string, mealType: MealType) => {
      await updateFoodLogMealType(id, mealType);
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

    syncWatchWorkout: async (options) => {
      const silent = options?.silent ?? false;
      const res = await syncHealthConnectToday({ silent });

      if (!res.supported) {
        return {
          ok: false,
          status: 'unsupported',
          stepsToday: 0,
          caloriesBurned: 0,
          message: res.message,
        };
      }

      const nowIso = new Date().toISOString();
      const today = formatDateISO();

      if (res.stepsToday === 0 && res.activeCaloriesKcal === 0) {
        const updatedProfile = await updateUserProfile(
          {
            health_auto_sync_enabled: 1,
            health_last_sync_at: nowIso,
          },
          { skipCloudSync: true }
        );
        set({ profile: updatedProfile });
        return {
          ok: true,
          status: 'no_data',
          stepsToday: 0,
          caloriesBurned: 0,
          message: res.message,
        };
      }

      const upsert = await upsertHealthConnectWorkoutLog({
        logDate: today,
        stepsToday: res.stepsToday,
        caloriesBurned: res.activeCaloriesKcal,
      });

      const updatedProfile = await updateUserProfile(
        {
          health_auto_sync_enabled: 1,
          health_last_sync_at: nowIso,
        },
        { skipCloudSync: upsert.status === 'unchanged' }
      );
      set({ profile: updatedProfile });

      if (get().selectedDate === today) {
        await get().refreshDayData(today);
      }

      return {
        ok: true,
        status: upsert.status,
        stepsToday: upsert.stepsToday,
        caloriesBurned: upsert.caloriesBurned,
        prevSteps: upsert.prevSteps,
        prevCalories: upsert.prevCalories,
        message: res.message,
      };
    },

    removeWorkoutLog: async (id: string) => {
      await deleteWorkoutLog(id);
      await get().refreshDayData();
    },

    logWeight: async (
      weightKg: number,
      bodyFatPct?: number | null,
      note?: string | null,
      logDate?: string
    ) => {
      const targetDate = logDate ?? formatDateISO();
      await upsertWeightLog({
        log_date: targetDate,
        weight_kg: weightKg,
        body_fat_pct: bodyFatPct,
        note,
      });
      const [profile, weightLogs] = await Promise.all([getUserProfile(), getWeightLogs(365)]);
      set({ profile, weightLogs });
    },

    removeWeightLog: async (id: string) => {
      await deleteWeightLog(id);
      const [profile, weightLogs] = await Promise.all([getUserProfile(), getWeightLogs(365)]);
      set({ profile, weightLogs });
    },

    addWater: async (deltaMl: number) => {
      const targetDate = get().selectedDate;
      const updatedTotal = await addWaterLog(targetDate, deltaMl);
      set({ waterTotalMl: updatedTotal });
    },

    copyYesterdayMeal: async (mealType: MealType) => {
      const targetDate = get().selectedDate;
      const yesterday = shiftDateISO(targetDate, -1);
      const copiedCount = await copyMealLogsFromDate(yesterday, targetDate, mealType);
      if (copiedCount > 0) {
        await get().refreshDayData(targetDate);
      }
      return copiedCount;
    },

    saveMealAsPreset: async (mealType: MealType, presetName: string) => {
      const mealLogs = get().foodLogs.filter((item) => item.meal_type === mealType);
      if (mealLogs.length === 0) return false;

      const items = mealLogs.map((log) => ({
        food_id: log.food_id,
        food_name_snapshot: log.food_name_snapshot,
        brand_snapshot: log.brand_snapshot,
        quantity: log.quantity,
        unit_mode: log.unit_mode,
        serving_label: log.serving_label,
        serving_grams: log.serving_grams,
        calories: log.calories,
        protein: log.protein,
        carbs: log.carbs,
        fat: log.fat,
        fiber: log.fiber,
        sodium: log.sodium,
        sugar: log.sugar,
      }));

      await createMealPreset(presetName, items);
      const mealPresets = await getMealPresets();
      set({ mealPresets });
      return true;
    },

    applyMealPreset: async (presetId: string, mealType?: MealType) => {
      const state = get();
      const targetMeal = mealType ?? state.selectedMealType;
      const count = await applyMealPresetToDate(presetId, state.selectedDate, targetMeal);
      if (count > 0) {
        const mealPresets = await getMealPresets();
        set({ mealPresets });
        await get().refreshDayData(state.selectedDate);
      }
      return count;
    },

    removeMealPreset: async (presetId: string) => {
      await deleteMealPreset(presetId);
      const mealPresets = await getMealPresets();
      set({ mealPresets });
    },

    patchProfile: async (patch, options) => {
      let updated = await updateUserProfile(patch, options);

      if (patch.current_weight_kg !== undefined || patch.body_fat_pct !== undefined) {
        const weightToSync = patch.current_weight_kg ?? updated.current_weight_kg;
        const bfForLog =
          patch.body_fat_pct === null
            ? null
            : isValidBodyFatPct(patch.body_fat_pct)
            ? patch.body_fat_pct
            : undefined;

        await upsertWeightLog(
          {
            log_date: formatDateISO(),
            weight_kg: weightToSync,
            ...(bfForLog !== undefined ? { body_fat_pct: bfForLog } : {}),
          },
          options
        );

        updated = await getUserProfile();
        const weightLogs = await getWeightLogs(365);
        set({ profile: updated, weightLogs });
        return;
      }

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
  };
});
