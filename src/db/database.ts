import * as SQLite from 'expo-sqlite';
import { HK_SEED_FOODS } from '@/src/db/seed-hk-foods';
import { buildFoodSearchKey, matchesSearchQuery } from '@/src/services/search';
import {
  FoodItem,
  FoodLog,
  MealType,
  UnitMode,
  UserProfile,
  WeightLog,
  WorkoutLog,
} from '@/src/types/models';

const DB_NAME = 'bitepulse.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (!initPromise) {
    initPromise = initializeDatabase();
  }
  return initPromise;
}

async function initializeDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS user_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      height_cm REAL NOT NULL DEFAULT 172,
      birth_year INTEGER NOT NULL DEFAULT 1995,
      sex TEXT NOT NULL DEFAULT 'male',
      current_weight_kg REAL NOT NULL DEFAULT 72,
      target_weight_kg REAL NOT NULL DEFAULT 66,
      body_fat_pct REAL,
      activity_level TEXT NOT NULL DEFAULT 'light',
      goal_type TEXT NOT NULL DEFAULT 'cut',
      workout_calorie_ratio REAL NOT NULL DEFAULT 0.5,
      daily_water_goal_ml INTEGER NOT NULL DEFAULT 2000,
      language TEXT NOT NULL DEFAULT 'zh-HK',
      theme_mode TEXT NOT NULL DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS foods (
      id TEXT PRIMARY KEY,
      name_tc TEXT NOT NULL,
      name_sc TEXT NOT NULL,
      name_en TEXT NOT NULL,
      search_key TEXT NOT NULL,
      brand_or_chain TEXT,
      category TEXT NOT NULL DEFAULT '其他',
      custom_group TEXT,
      barcode TEXT,
      serving_label TEXT NOT NULL DEFAULT '1 份',
      serving_grams REAL NOT NULL DEFAULT 100,
      calories REAL NOT NULL DEFAULT 0,
      protein REAL NOT NULL DEFAULT 0,
      carbs REAL NOT NULL DEFAULT 0,
      fat REAL NOT NULL DEFAULT 0,
      fiber REAL NOT NULL DEFAULT 0,
      sodium REAL NOT NULL DEFAULT 0,
      sugar REAL NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_one_off INTEGER NOT NULL DEFAULT 0,
      use_count INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'custom',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_foods_search_key ON foods(search_key);
    CREATE INDEX IF NOT EXISTS idx_foods_barcode ON foods(barcode);
    CREATE INDEX IF NOT EXISTS idx_foods_brand ON foods(brand_or_chain);

    CREATE TABLE IF NOT EXISTS food_logs (
      id TEXT PRIMARY KEY,
      log_date TEXT NOT NULL,
      meal_type TEXT NOT NULL,
      food_id TEXT,
      food_name_snapshot TEXT NOT NULL,
      brand_snapshot TEXT,
      quantity REAL NOT NULL,
      unit_mode TEXT NOT NULL,
      serving_label TEXT NOT NULL,
      serving_grams REAL NOT NULL,
      calories REAL NOT NULL,
      protein REAL NOT NULL,
      carbs REAL NOT NULL,
      fat REAL NOT NULL,
      fiber REAL NOT NULL,
      sodium REAL NOT NULL,
      sugar REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_food_logs_date ON food_logs(log_date);

    CREATE TABLE IF NOT EXISTS workout_logs (
      id TEXT PRIMARY KEY,
      log_date TEXT NOT NULL,
      name TEXT NOT NULL,
      mode TEXT NOT NULL,
      duration_min INTEGER,
      calories_burned REAL NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_workout_logs_date ON workout_logs(log_date);

    CREATE TABLE IF NOT EXISTS weight_logs (
      id TEXT PRIMARY KEY,
      log_date TEXT NOT NULL,
      weight_kg REAL NOT NULL,
      body_fat_pct REAL,
      note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_weight_logs_date ON weight_logs(log_date);
  `);

  const now = new Date().toISOString();

  // 平滑迁移：为已存在的旧表补充 theme_mode 列
  const profileCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(user_profile)');
  if (!profileCols.some((c) => c.name === 'theme_mode')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN theme_mode TEXT NOT NULL DEFAULT 'system'`
    );
  }

  // 初始化默认个人档案（若不存在）
  await db.runAsync(
    `INSERT OR IGNORE INTO user_profile (
      id, height_cm, birth_year, sex, current_weight_kg, target_weight_kg,
      body_fat_pct, activity_level, goal_type, workout_calorie_ratio,
      daily_water_goal_ml, language, theme_mode, updated_at
    ) VALUES (1, 172, 1995, 'male', 72, 66, NULL, 'light', 'cut', 0.5, 2000, 'zh-HK', 'system', ?)`,
    [now]
  );

  // 写入香港本地化预置食物库（幂等）
  await seedHKFoodsIfNeeded(db, now);

  dbInstance = db;
  return db;
}

async function seedHKFoodsIfNeeded(db: SQLite.SQLiteDatabase, now: string): Promise<void> {
  const existing = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM foods WHERE source = 'seed_hk'`
  );
  if ((existing?.count ?? 0) >= HK_SEED_FOODS.length) {
    return;
  }

  await db.withTransactionAsync(async () => {
    for (const item of HK_SEED_FOODS) {
      const searchKey = buildFoodSearchKey([
        item.name_tc,
        item.name_sc,
        item.name_en,
        item.brand_or_chain,
        item.category,
      ]);

      await db.runAsync(
        `INSERT OR IGNORE INTO foods (
          id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
          custom_group, barcode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar,
          is_pinned, is_one_off, use_count, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'seed_hk', ?, ?)`,
        [
          item.id,
          item.name_tc,
          item.name_sc,
          item.name_en,
          searchKey,
          item.brand_or_chain,
          item.category,
          item.serving_label,
          item.serving_grams,
          item.calories,
          item.protein,
          item.carbs,
          item.fat,
          item.fiber,
          item.sodium,
          item.sugar,
          now,
          now,
        ]
      );
    }
  });
}

// === User Profile Repository ===

export async function getUserProfile(): Promise<UserProfile> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<UserProfile>('SELECT * FROM user_profile WHERE id = 1');
  if (!row) {
    throw new Error('Default user_profile row not found');
  }
  return row;
}

export async function updateUserProfile(
  patch: Partial<Omit<UserProfile, 'id' | 'updated_at'>>
): Promise<UserProfile> {
  const db = await getDatabase();
  const current = await getUserProfile();
  const merged: UserProfile = {
    ...current,
    ...patch,
    updated_at: new Date().toISOString(),
  };

  await db.runAsync(
    `UPDATE user_profile SET
      height_cm = ?, birth_year = ?, sex = ?,
      current_weight_kg = ?, target_weight_kg = ?, body_fat_pct = ?,
      activity_level = ?, goal_type = ?, workout_calorie_ratio = ?,
      daily_water_goal_ml = ?, language = ?, theme_mode = ?, updated_at = ?
    WHERE id = 1`,
    [
      merged.height_cm,
      merged.birth_year,
      merged.sex,
      merged.current_weight_kg,
      merged.target_weight_kg,
      merged.body_fat_pct,
      merged.activity_level,
      merged.goal_type,
      merged.workout_calorie_ratio,
      merged.daily_water_goal_ml,
      merged.language,
      merged.theme_mode ?? 'system',
      merged.updated_at,
    ]
  );

  return merged;
}

// === Foods Repository ===

export async function searchFoods(options: {
  query?: string;
  brand?: string | null;
  includeOneOff?: boolean;
}): Promise<FoodItem[]> {
  const db = await getDatabase();
  const { query = '', brand = null, includeOneOff = false } = options;

  let sql = 'SELECT * FROM foods WHERE 1=1';
  const params: (string | number)[] = [];

  if (!includeOneOff) {
    sql += ' AND is_one_off = 0';
  }
  if (brand) {
    sql += ' AND brand_or_chain = ?';
    params.push(brand);
  }

  sql += ' ORDER BY is_pinned DESC, use_count DESC, updated_at DESC';

  const rows = await db.getAllAsync<FoodItem>(sql, params);
  if (!query.trim()) {
    return rows;
  }

  return rows.filter((item) => matchesSearchQuery(item.search_key, query));
}

export async function getDistinctBrands(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ brand_or_chain: string }>(
    `SELECT DISTINCT brand_or_chain FROM foods WHERE brand_or_chain IS NOT NULL AND brand_or_chain != '' ORDER BY brand_or_chain ASC`
  );
  return rows.map((r) => r.brand_or_chain);
}

export async function toggleFoodPinned(foodId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE foods SET is_pinned = CASE WHEN is_pinned = 1 THEN 0 ELSE 1 END, updated_at = ? WHERE id = ?`,
    [new Date().toISOString(), foodId]
  );
}

export async function saveCustomFood(
  input: Omit<FoodItem, 'id' | 'search_key' | 'use_count' | 'created_at' | 'updated_at'> & {
    id?: string;
  }
): Promise<FoodItem> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  const id = input.id ?? `food-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const searchKey = buildFoodSearchKey([
    input.name_tc,
    input.name_sc,
    input.name_en,
    input.brand_or_chain,
    input.category,
    input.custom_group,
  ]);

  await db.runAsync(
    `INSERT OR REPLACE INTO foods (
      id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
      custom_group, barcode, serving_label, serving_grams,
      calories, protein, carbs, fat, fiber, sodium, sugar,
      is_pinned, is_one_off, use_count, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [
      id,
      input.name_tc,
      input.name_sc,
      input.name_en,
      searchKey,
      input.brand_or_chain,
      input.category,
      input.custom_group,
      input.barcode,
      input.serving_label,
      input.serving_grams,
      input.calories,
      input.protein,
      input.carbs,
      input.fat,
      input.fiber,
      input.sodium,
      input.sugar,
      input.is_pinned,
      input.is_one_off,
      input.source,
      now,
      now,
    ]
  );

  const saved = await db.getFirstAsync<FoodItem>('SELECT * FROM foods WHERE id = ?', [id]);
  if (!saved) throw new Error('Failed to save food');
  return saved;
}

// === Daily Logs Repositories ===

export async function getFoodLogsByDate(logDate: string): Promise<FoodLog[]> {
  const db = await getDatabase();
  return db.getAllAsync<FoodLog>(
    'SELECT * FROM food_logs WHERE log_date = ? ORDER BY created_at ASC',
    [logDate]
  );
}

export async function addFoodLog(input: {
  log_date: string;
  meal_type: MealType;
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
}): Promise<FoodLog> {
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
      id,
      input.log_date,
      input.meal_type,
      input.food_id,
      input.food_name_snapshot,
      input.brand_snapshot,
      input.quantity,
      input.unit_mode,
      input.serving_label,
      input.serving_grams,
      input.calories,
      input.protein,
      input.carbs,
      input.fat,
      input.fiber,
      input.sodium,
      input.sugar,
      now,
    ]
  );

  if (input.food_id) {
    await db.runAsync(
      'UPDATE foods SET use_count = use_count + 1, updated_at = ? WHERE id = ?',
      [now, input.food_id]
    );
  }

  return { id, ...input, created_at: now };
}

export async function deleteFoodLog(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM food_logs WHERE id = ?', [id]);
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
    [
      id,
      input.log_date,
      input.name,
      input.mode,
      input.duration_min,
      input.calories_burned,
      input.source,
      now,
    ]
  );

  return { id, ...input, created_at: now };
}

export async function deleteWorkoutLog(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM workout_logs WHERE id = ?', [id]);
}

export async function getWeightLogs(limit = 60): Promise<WeightLog[]> {
  const db = await getDatabase();
  return db.getAllAsync<WeightLog>(
    'SELECT * FROM weight_logs ORDER BY log_date DESC, created_at DESC LIMIT ?',
    [limit]
  );
}

export async function addWeightLog(input: {
  log_date: string;
  weight_kg: number;
  body_fat_pct?: number | null;
  note?: string | null;
}): Promise<WeightLog> {
  const db = await getDatabase();
  const id = `wt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO weight_logs (id, log_date, weight_kg, body_fat_pct, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, input.log_date, input.weight_kg, input.body_fat_pct ?? null, input.note ?? null, now]
  );

  // 同步更新 user_profile 中的最新体重，驱动动态 TDEE 重算
  await updateUserProfile({
    current_weight_kg: input.weight_kg,
    ...(input.body_fat_pct !== undefined ? { body_fat_pct: input.body_fat_pct } : {}),
  });

  return {
    id,
    log_date: input.log_date,
    weight_kg: input.weight_kg,
    body_fat_pct: input.body_fat_pct ?? null,
    note: input.note ?? null,
    created_at: now,
  };
}
