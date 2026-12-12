import type { FoodLog, MealPreset, MealPresetItem, MealType, UnitMode, WorkoutLog } from '../../types/models.ts';
import { emitDbMutation, getDatabase } from '../client.ts';

export async function getFoodLogsByDate(logDate: string): Promise<FoodLog[]> {
  const db = await getDatabase();
  return db.getAllAsync<FoodLog>(
    'SELECT * FROM food_logs WHERE log_date = ? ORDER BY created_at ASC',
    [logDate]
  );
}

export async function addFoodLog(input: Omit<FoodLog, 'id' | 'created_at'>): Promise<FoodLog> {
  const db = await getDatabase();
  const id = `flog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO food_logs (
      id, log_date, meal_type, food_id, food_name_snapshot, brand_snapshot,
      quantity, unit_mode, serving_label, serving_grams,
      calories, protein, carbs, fat, fiber, sodium, sugar, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, input.log_date, input.meal_type, input.food_id,
      input.food_name_snapshot, input.brand_snapshot,
      input.quantity, input.unit_mode, input.serving_label, input.serving_grams,
      input.calories, input.protein, input.carbs, input.fat,
      input.fiber, input.sodium, input.sugar, now,
    ]
  );

  if (input.food_id) {
    await db.runAsync(
      'UPDATE foods SET use_count = use_count + 1, updated_at = ? WHERE id = ?',
      [now, input.food_id]
    );
  }

  emitDbMutation('food_logs');
  return { id, ...input, created_at: now };
}

export async function deleteFoodLog(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM food_logs WHERE id = ?', [id]);
  emitDbMutation('food_logs');
}

export async function updateFoodLogQuantity(id: string, newQuantity: number): Promise<void> {
  if (!Number.isFinite(newQuantity) || newQuantity <= 0) return;
  const db = await getDatabase();
  const row = await db.getFirstAsync<FoodLog>('SELECT * FROM food_logs WHERE id = ?', [id]);
  if (!row || row.quantity <= 0) return;

  const factor = newQuantity / row.quantity;
  const round1 = (v: number) => Math.round(v * factor * 10) / 10;

  await db.runAsync(
    `UPDATE food_logs SET quantity = ?, calories = ?, protein = ?, carbs = ?, fat = ?, fiber = ?, sodium = ?, sugar = ? WHERE id = ?`,
    [
      Math.round(newQuantity * 100) / 100, Math.round(row.calories * factor),
      round1(row.protein), round1(row.carbs), round1(row.fat),
      round1(row.fiber), Math.round(row.sodium * factor), round1(row.sugar), id,
    ]
  );
  emitDbMutation('food_logs');
}

export async function updateFoodLogMealType(id: string, mealType: MealType): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE food_logs SET meal_type = ? WHERE id = ?', [mealType, id]);
  emitDbMutation('food_logs');
}

export async function updateFoodLogDetails(
  id: string,
  patch: Pick<FoodLog, 'quantity' | 'meal_type' | 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sodium' | 'sugar'>
): Promise<void> {
  const db = await getDatabase();
  const round1 = (v: number) => Math.max(0, Math.round(v * 10) / 10);
  await db.runAsync(
    `UPDATE food_logs SET quantity = ?, meal_type = ?, calories = ?, protein = ?, carbs = ?, fat = ?, fiber = ?, sodium = ?, sugar = ? WHERE id = ?`,
    [
      Math.max(0.01, Math.round(patch.quantity * 100) / 100), patch.meal_type,
      Math.max(0, Math.round(patch.calories)), round1(patch.protein), round1(patch.carbs),
      round1(patch.fat), round1(patch.fiber), Math.max(0, Math.round(patch.sodium)), round1(patch.sugar), id,
    ]
  );
  emitDbMutation('food_logs');
}

export async function getWorkoutLogsByDate(logDate: string): Promise<WorkoutLog[]> {
  const db = await getDatabase();
  return db.getAllAsync<WorkoutLog>(
    'SELECT * FROM workout_logs WHERE log_date = ? ORDER BY created_at DESC',
    [logDate]
  );
}

export async function addWorkoutLog(
  input: Omit<WorkoutLog, 'id' | 'created_at'>
): Promise<WorkoutLog> {
  const db = await getDatabase();
  const id = `wlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO workout_logs (
      id, log_date, name, mode, duration_min, calories_burned, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.log_date, input.name, input.mode, input.duration_min, input.calories_burned, input.source, now]
  );

  emitDbMutation('workout_logs');
  return { id, ...input, created_at: now };
}

export async function deleteWorkoutLog(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM workout_logs WHERE id = ?', [id]);
  emitDbMutation('workout_logs');
}

export interface UpsertHealthWorkoutResult {
  status: 'inserted' | 'updated' | 'unchanged';
  stepsToday: number;
  caloriesBurned: number;
  prevSteps?: number;
  prevCalories?: number;
}

function parseStepsFromWorkoutName(name: string): number | undefined {
  const match = name.match(/\(([0-9,]+)\s*步\)/);
  if (!match) return undefined;
  const parsed = parseInt(match[1].replace(/,/g, ''), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function upsertHealthConnectWorkoutLog(input: {
  logDate: string;
  stepsToday: number;
  caloriesBurned: number;
}): Promise<UpsertHealthWorkoutResult> {
  const db = await getDatabase();
  const roundedSteps = Math.max(0, Math.round(input.stepsToday));
  const roundedKcal = Math.max(0, Math.round(input.caloriesBurned));
  const name = `⌚ Health Connect (${roundedSteps.toLocaleString()} 步)`;
  const now = new Date().toISOString();

  const existingRows = await db.getAllAsync<WorkoutLog>(
    `SELECT * FROM workout_logs
     WHERE log_date = ? AND (source = 'health_connect' OR name LIKE '⌚%')
     ORDER BY created_at DESC`,
    [input.logDate]
  );

  if (existingRows.length > 0) {
    const primary = existingRows[0];
    const prevSteps = parseStepsFromWorkoutName(primary.name);
    const prevCalories = Math.round(primary.calories_burned);
    const hasExtraDuplicates = existingRows.length > 1;

    if (!hasExtraDuplicates && prevSteps === roundedSteps && prevCalories === roundedKcal) {
      return { status: 'unchanged', stepsToday: roundedSteps, caloriesBurned: roundedKcal, prevSteps, prevCalories };
    }

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE workout_logs SET name = ?, mode = 'direct_calories', duration_min = NULL, calories_burned = ?, source = 'health_connect', created_at = ? WHERE id = ?`,
        [name, roundedKcal, now, primary.id]
      );
      for (let i = 1; i < existingRows.length; i++) {
        await db.runAsync('DELETE FROM workout_logs WHERE id = ?', [existingRows[i].id]);
      }
    });

    emitDbMutation('workout_logs');
    return { status: 'updated', stepsToday: roundedSteps, caloriesBurned: roundedKcal, prevSteps, prevCalories };
  }

  const id = `wlog-hc-${input.logDate}-${Date.now()}`;
  await db.runAsync(
    `INSERT INTO workout_logs (id, log_date, name, mode, duration_min, calories_burned, source, created_at) VALUES (?, ?, ?, 'direct_calories', NULL, ?, 'health_connect', ?)`,
    [id, input.logDate, name, roundedKcal, now]
  );

  emitDbMutation('workout_logs');
  return { status: 'inserted', stepsToday: roundedSteps, caloriesBurned: roundedKcal };
}

export async function getWaterTotalByDate(logDate: string): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number | null }>(
    'SELECT SUM(amount_ml) as total FROM water_logs WHERE log_date = ?',
    [logDate]
  );
  return Math.max(0, Math.round(row?.total ?? 0));
}

export async function addWaterLog(logDate: string, amountMl: number): Promise<number> {
  const db = await getDatabase();
  const current = await getWaterTotalByDate(logDate);
  const clampedDelta = current + amountMl < 0 ? -current : amountMl;
  if (clampedDelta === 0) return current;

  const id = `water-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await db.runAsync(
    'INSERT INTO water_logs (id, log_date, amount_ml, created_at) VALUES (?, ?, ?, ?)',
    [id, logDate, clampedDelta, new Date().toISOString()]
  );
  emitDbMutation('water_logs');
  return Math.max(0, current + clampedDelta);
}

export async function copyMealLogsFromDate(
  sourceDate: string,
  targetDate: string,
  mealType: MealType
): Promise<number> {
  const db = await getDatabase();
  const sourceLogs = await db.getAllAsync<FoodLog>(
    'SELECT * FROM food_logs WHERE log_date = ? AND meal_type = ? ORDER BY created_at ASC',
    [sourceDate, mealType]
  );
  if (sourceLogs.length === 0) return 0;

  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const item of sourceLogs) {
      const id = `flog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await db.runAsync(
        `INSERT INTO food_logs (
          id, log_date, meal_type, food_id, food_name_snapshot, brand_snapshot,
          quantity, unit_mode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, targetDate, mealType, item.food_id, item.food_name_snapshot, item.brand_snapshot,
          item.quantity, item.unit_mode, item.serving_label, item.serving_grams,
          item.calories, item.protein, item.carbs, item.fat, item.fiber, item.sodium, item.sugar, now,
        ]
      );
    }
  });

  emitDbMutation('food_logs');
  return sourceLogs.length;
}

export async function getMealPresets(): Promise<MealPreset[]> {
  const db = await getDatabase();
  return db.getAllAsync<MealPreset>(
    'SELECT * FROM meal_presets ORDER BY use_count DESC, created_at DESC'
  );
}

export async function createMealPreset(
  name: string,
  items: MealPresetItem[]
): Promise<MealPreset> {
  const db = await getDatabase();
  const id = `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const totalCalories = Math.round(items.reduce((sum, i) => sum + i.calories, 0));
  const itemsJson = JSON.stringify(items);

  await db.runAsync(
    `INSERT INTO meal_presets (id, name, items_json, total_calories, use_count, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`,
    [id, name.trim(), itemsJson, totalCalories, now]
  );

  emitDbMutation('meal_presets');
  return {
    id,
    name: name.trim(),
    items_json: itemsJson,
    total_calories: totalCalories,
    use_count: 0,
    created_at: now,
  };
}

export async function applyMealPresetToDate(
  presetId: string,
  targetDate: string,
  mealType: MealType
): Promise<number> {
  const db = await getDatabase();
  const preset = await db.getFirstAsync<MealPreset>(
    'SELECT * FROM meal_presets WHERE id = ?',
    [presetId]
  );
  if (!preset) return 0;

  const items = JSON.parse(preset.items_json) as MealPresetItem[];
  if (!Array.isArray(items) || items.length === 0) return 0;

  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const item of items) {
      const id = `flog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await db.runAsync(
        `INSERT INTO food_logs (
          id, log_date, meal_type, food_id, food_name_snapshot, brand_snapshot,
          quantity, unit_mode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, targetDate, mealType, item.food_id, item.food_name_snapshot, item.brand_snapshot,
          item.quantity, item.unit_mode, item.serving_label, item.serving_grams,
          item.calories, item.protein, item.carbs, item.fat, item.fiber, item.sodium, item.sugar, now,
        ]
      );
    }
    await db.runAsync('UPDATE meal_presets SET use_count = use_count + 1 WHERE id = ?', [
      presetId,
    ]);
  });

  emitDbMutation('food_logs');
  return items.length;
}

export async function deleteMealPreset(presetId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM meal_presets WHERE id = ?', [presetId]);
  emitDbMutation('meal_presets');
}
