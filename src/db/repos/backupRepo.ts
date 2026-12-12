import type { FoodItem, FoodLog, MealPreset, UserProfile, WaterLog, WeightLog, WorkoutLog } from '../../types/models.ts';
import { deduplicateWeightLogsByDate, isValidBodyFatPct } from '../../domain/bodyMetrics.ts';
import { type DbMutationOptions, emitDbMutation, getDatabase, rebuildFoodsFts } from '../client.ts';
import { syncProfileFromWeightLogs } from './weightRepo.ts';

export interface BackupPayload {
  schema_version: number;
  exported_at: string;
  user_profile: UserProfile | null;
  foods: FoodItem[];
  food_logs: FoodLog[];
  workout_logs: WorkoutLog[];
  weight_logs: WeightLog[];
  water_logs?: WaterLog[];
  meal_presets?: MealPreset[];
}

export async function exportAllDataAsJson(): Promise<string> {
  const db = await getDatabase();
  const [profile, foods, foodLogs, workoutLogs, weightLogs, waterLogs, mealPresets] =
    await Promise.all([
      db.getFirstAsync<UserProfile>('SELECT * FROM user_profile WHERE id = 1'),
      db.getAllAsync<FoodItem>(
        "SELECT * FROM foods WHERE source IN ('custom', 'ai_estimate', 'ocr', 'open_food_facts') OR is_pinned = 1"
      ),
      db.getAllAsync<FoodLog>('SELECT * FROM food_logs ORDER BY log_date ASC'),
      db.getAllAsync<WorkoutLog>('SELECT * FROM workout_logs ORDER BY log_date ASC'),
      db.getAllAsync<WeightLog>('SELECT * FROM weight_logs ORDER BY log_date ASC'),
      db.getAllAsync<WaterLog>('SELECT * FROM water_logs ORDER BY log_date ASC'),
      db.getAllAsync<MealPreset>('SELECT * FROM meal_presets ORDER BY use_count DESC'),
    ]);

  const payload: BackupPayload = {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    user_profile: profile
      ? { ...profile, gemini_api_key: null, ai_api_key: null, cloud_auth_token: null }
      : null,
    foods,
    food_logs: foodLogs,
    workout_logs: workoutLogs,
    weight_logs: weightLogs,
    water_logs: waterLogs,
    meal_presets: mealPresets,
  };

  return JSON.stringify(payload, null, 2);
}

export async function importAllDataFromJson(
  jsonText: string,
  options?: DbMutationOptions
): Promise<{ foods: number; foodLogs: number; workoutLogs: number; weightLogs: number }> {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (!parsed || typeof parsed !== 'object' || (parsed.schema_version !== 1 && parsed.schema_version !== 2)) {
    throw new Error('無效的 BitePulse 備份檔案格式');
  }

  const db = await getDatabase();
  const dedupedWeights = deduplicateWeightLogsByDate(parsed.weight_logs ?? []);
  const hasProfileInBackup = Boolean(parsed.user_profile);
  const explicitProfileBf: number | null | undefined = hasProfileInBackup
    ? isValidBodyFatPct(parsed.user_profile?.body_fat_pct)
      ? Math.round(parsed.user_profile!.body_fat_pct * 10) / 10
      : null
    : undefined;

  await db.withTransactionAsync(async () => {
    if (parsed.user_profile) {
      const p = parsed.user_profile;
      const hasDietaryExclusions = p.dietary_exclusions !== undefined;
      await db.runAsync(
        `UPDATE user_profile SET
          nickname = ?, height_cm = ?, birth_year = ?, sex = ?,
          current_weight_kg = ?, target_weight_kg = ?,
          body_fat_pct = ?,
          activity_level = ?, goal_type = ?, workout_calorie_ratio = ?,
          daily_water_goal_ml = ?, language = ?, theme_mode = ?,
          dietary_exclusions = CASE WHEN ? = 1 THEN ? ELSE dietary_exclusions END,
          has_onboarded = 1, updated_at = ?
        WHERE id = 1`,
        [
          p.nickname || 'BitePulse 用戶', p.height_cm, p.birth_year, p.sex,
          p.current_weight_kg, p.target_weight_kg, explicitProfileBf ?? null,
          p.activity_level, p.goal_type, p.workout_calorie_ratio,
          p.daily_water_goal_ml ?? 2000, p.language ?? 'zh-HK', p.theme_mode ?? 'system',
          hasDietaryExclusions ? 1 : 0, p.dietary_exclusions ?? null, new Date().toISOString(),
        ]
      );
    }

    for (const f of parsed.foods ?? []) {
      await db.runAsync(
        `INSERT INTO foods (
          id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
          custom_group, barcode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar,
          is_pinned, is_one_off, use_count, source, confidence_tier, source_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name_tc = excluded.name_tc, name_sc = excluded.name_sc, name_en = excluded.name_en,
          search_key = excluded.search_key, brand_or_chain = excluded.brand_or_chain, category = excluded.category,
          custom_group = excluded.custom_group, barcode = excluded.barcode,
          serving_label = excluded.serving_label, serving_grams = excluded.serving_grams,
          calories = excluded.calories, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat,
          fiber = excluded.fiber, sodium = excluded.sodium, sugar = excluded.sugar,
          is_pinned = excluded.is_pinned, is_one_off = excluded.is_one_off,
          use_count = MAX(foods.use_count, excluded.use_count),
          source = excluded.source, confidence_tier = excluded.confidence_tier,
          source_ref = excluded.source_ref, updated_at = excluded.updated_at`,
        [
          f.id, f.name_tc, f.name_sc, f.name_en, f.search_key, f.brand_or_chain, f.category,
          f.custom_group, f.barcode, f.serving_label, f.serving_grams,
          f.calories, f.protein, f.carbs, f.fat, f.fiber, f.sodium, f.sugar,
          f.is_pinned, f.is_one_off, f.use_count ?? 0, f.source,
          f.confidence_tier ?? 'L3', f.source_ref ?? null, f.created_at, f.updated_at,
        ]
      );
    }

    for (const fl of parsed.food_logs ?? []) {
      await db.runAsync(
        `INSERT OR REPLACE INTO food_logs (
          id, log_date, meal_type, food_id, food_name_snapshot, brand_snapshot,
          quantity, unit_mode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          fl.id, fl.log_date, fl.meal_type, fl.food_id, fl.food_name_snapshot, fl.brand_snapshot,
          fl.quantity, fl.unit_mode, fl.serving_label, fl.serving_grams,
          fl.calories, fl.protein, fl.carbs, fl.fat, fl.fiber, fl.sodium, fl.sugar, fl.created_at,
        ]
      );
    }

    for (const wl of parsed.workout_logs ?? []) {
      await db.runAsync(
        `INSERT OR REPLACE INTO workout_logs (
          id, log_date, name, mode, duration_min, calories_burned, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [wl.id, wl.log_date, wl.name, wl.mode, wl.duration_min, wl.calories_burned, wl.source, wl.created_at]
      );
    }

    for (const wt of dedupedWeights) {
      const validBf = isValidBodyFatPct(wt.body_fat_pct) ? wt.body_fat_pct : null;
      await db.runAsync(
        `INSERT INTO weight_logs (id, log_date, weight_kg, body_fat_pct, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(log_date) DO UPDATE SET
           weight_kg = excluded.weight_kg,
           body_fat_pct = COALESCE(excluded.body_fat_pct, weight_logs.body_fat_pct),
           note = COALESCE(excluded.note, weight_logs.note),
           created_at = excluded.created_at`,
        [wt.id, wt.log_date, wt.weight_kg, validBf, wt.note ?? null, wt.created_at]
      );
    }

    for (const w of parsed.water_logs ?? []) {
      await db.runAsync(
        `INSERT OR REPLACE INTO water_logs (id, log_date, amount_ml, created_at) VALUES (?, ?, ?, ?)`,
        [w.id, w.log_date, w.amount_ml, w.created_at]
      );
    }

    for (const mp of parsed.meal_presets ?? []) {
      await db.runAsync(
        `INSERT OR REPLACE INTO meal_presets (id, name, items_json, total_calories, use_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [mp.id, mp.name, mp.items_json, mp.total_calories, mp.use_count, mp.created_at]
      );
    }

    await syncProfileFromWeightLogs(db, {
      explicitBodyFatPct: explicitProfileBf,
      mode: 'json_restore',
    });
  });

  await rebuildFoodsFts(db);
  emitDbMutation('bulk_restore', options);

  return {
    foods: parsed.foods?.length ?? 0,
    foodLogs: parsed.food_logs?.length ?? 0,
    workoutLogs: parsed.workout_logs?.length ?? 0,
    weightLogs: dedupedWeights.length,
  };
}

export interface ExportDataset {
  foodLogs: FoodLog[];
  workoutLogs: WorkoutLog[];
  weightLogs: WeightLog[];
  waterLogs: WaterLog[];
}

export async function getExportDataset(startDate?: string, endDate?: string): Promise<ExportDataset> {
  const db = await getDatabase();
  if (startDate && endDate) {
    const [foodLogs, workoutLogs, weightLogs, waterLogs] = await Promise.all([
      db.getAllAsync<FoodLog>('SELECT * FROM food_logs WHERE log_date >= ? AND log_date <= ? ORDER BY log_date ASC, created_at ASC', [startDate, endDate]),
      db.getAllAsync<WorkoutLog>('SELECT * FROM workout_logs WHERE log_date >= ? AND log_date <= ? ORDER BY log_date ASC, created_at ASC', [startDate, endDate]),
      db.getAllAsync<WeightLog>('SELECT * FROM weight_logs WHERE log_date >= ? AND log_date <= ? ORDER BY log_date ASC', [startDate, endDate]),
      db.getAllAsync<WaterLog>('SELECT * FROM water_logs WHERE log_date >= ? AND log_date <= ? ORDER BY log_date ASC', [startDate, endDate]),
    ]);
    return { foodLogs, workoutLogs, weightLogs, waterLogs };
  }

  const [foodLogs, workoutLogs, weightLogs, waterLogs] = await Promise.all([
    db.getAllAsync<FoodLog>('SELECT * FROM food_logs ORDER BY log_date ASC, created_at ASC'),
    db.getAllAsync<WorkoutLog>('SELECT * FROM workout_logs ORDER BY log_date ASC, created_at ASC'),
    db.getAllAsync<WeightLog>('SELECT * FROM weight_logs ORDER BY log_date ASC'),
    db.getAllAsync<WaterLog>('SELECT * FROM water_logs ORDER BY log_date ASC'),
  ]);
  return { foodLogs, workoutLogs, weightLogs, waterLogs };
}

export interface ExcelImportInput {
  foodLogs: Array<Omit<FoodLog, 'id' | 'created_at'>>;
  workoutLogs: Array<Omit<WorkoutLog, 'id' | 'created_at'>>;
  weightLogs: Array<Omit<WeightLog, 'id' | 'created_at'>>;
  waterDays: Array<{ log_date: string; amount_ml: number }>;
}

export interface ExcelImportSummary {
  importedFoods: number;
  importedWorkouts: number;
  importedWeights: number;
  importedWaterDays: number;
  skippedDuplicates: number;
}

export async function importExcelRecords(input: ExcelImportInput): Promise<ExcelImportSummary> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  let importedFoods = 0;
  let importedWorkouts = 0;
  let importedWeights = 0;
  let importedWaterDays = 0;
  let skippedDuplicates = 0;

  await db.withTransactionAsync(async () => {
    for (const item of input.foodLogs) {
      const dup = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM food_logs
         WHERE log_date = ? AND meal_type = ? AND food_name_snapshot = ? AND ABS(calories - ?) < 1
         LIMIT 1`,
        [item.log_date, item.meal_type, item.food_name_snapshot, item.calories]
      );
      if (dup) {
        skippedDuplicates += 1;
        continue;
      }

      const id = `flog-xls-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await db.runAsync(
        `INSERT INTO food_logs (
          id, log_date, meal_type, food_id, food_name_snapshot, brand_snapshot,
          quantity, unit_mode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, item.log_date, item.meal_type, item.food_id, item.food_name_snapshot, item.brand_snapshot,
          item.quantity, item.unit_mode, item.serving_label, item.serving_grams,
          item.calories, item.protein, item.carbs, item.fat, item.fiber, item.sodium, item.sugar, now,
        ]
      );
      importedFoods += 1;
    }

    for (const w of input.workoutLogs) {
      const dup = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM workout_logs
         WHERE log_date = ? AND name = ? AND ABS(calories_burned - ?) < 1
         LIMIT 1`,
        [w.log_date, w.name, w.calories_burned]
      );
      if (dup) {
        skippedDuplicates += 1;
        continue;
      }

      const id = `wlog-xls-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await db.runAsync(
        `INSERT INTO workout_logs (
          id, log_date, name, mode, duration_min, calories_burned, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, w.log_date, w.name, w.mode, w.duration_min, w.calories_burned, w.source, now]
      );
      importedWorkouts += 1;
    }

    for (const wt of input.weightLogs) {
      const validBf = isValidBodyFatPct(wt.body_fat_pct) ? wt.body_fat_pct : null;
      const existing = await db.getFirstAsync<{ id: string; weight_kg: number; body_fat_pct: number | null }>(
        `SELECT id, weight_kg, body_fat_pct FROM weight_logs WHERE log_date = ? LIMIT 1`,
        [wt.log_date]
      );
      if (
        existing &&
        Math.abs(existing.weight_kg - wt.weight_kg) < 0.05 &&
        (validBf === null || existing.body_fat_pct === validBf)
      ) {
        skippedDuplicates += 1;
        continue;
      }

      const id = `wt-xls-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await db.runAsync(
        `INSERT INTO weight_logs (id, log_date, weight_kg, body_fat_pct, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(log_date) DO UPDATE SET
           weight_kg = excluded.weight_kg,
           body_fat_pct = COALESCE(excluded.body_fat_pct, weight_logs.body_fat_pct),
           note = COALESCE(excluded.note, weight_logs.note),
           created_at = excluded.created_at`,
        [id, wt.log_date, wt.weight_kg, validBf, wt.note ?? null, now]
      );
      importedWeights += 1;
    }

    for (const wd of input.waterDays) {
      if (!Number.isFinite(wd.amount_ml) || wd.amount_ml <= 0) continue;
      const existing = await db.getFirstAsync<{ total: number | null }>(
        'SELECT SUM(amount_ml) as total FROM water_logs WHERE log_date = ?',
        [wd.log_date]
      );
      if ((existing?.total ?? 0) > 0) continue;

      const id = `water-xls-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await db.runAsync(
        'INSERT INTO water_logs (id, log_date, amount_ml, created_at) VALUES (?, ?, ?, ?)',
        [id, wd.log_date, Math.round(wd.amount_ml), now]
      );
      importedWaterDays += 1;
    }

    if (importedWeights > 0) {
      await syncProfileFromWeightLogs(db, { mode: 'excel_import' });
    }
  });

  if (importedFoods + importedWorkouts + importedWeights + importedWaterDays > 0) {
    emitDbMutation('bulk_restore');
  }
  return { importedFoods, importedWorkouts, importedWeights, importedWaterDays, skippedDuplicates };
}
