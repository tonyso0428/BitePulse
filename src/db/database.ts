import * as SQLite from 'expo-sqlite';
import { HK_SEED_FOODS } from '@/src/db/seed-hk-foods';
import { buildFoodSearchKey, matchesSearchQuery } from '@/src/services/search';
import {
  FoodItem,
  FoodLog,
  MealPreset,
  MealPresetItem,
  MealType,
  UnitMode,
  UserProfile,
  WaterLog,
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
      gemini_api_key TEXT,
      ai_provider TEXT NOT NULL DEFAULT 'qwen_intl',
      ai_api_key TEXT,
      ai_base_url TEXT,
      ai_model TEXT,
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

    CREATE TABLE IF NOT EXISTS water_logs (
      id TEXT PRIMARY KEY,
      log_date TEXT NOT NULL,
      amount_ml INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_water_logs_date ON water_logs(log_date);

    CREATE TABLE IF NOT EXISTS meal_presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      items_json TEXT NOT NULL,
      total_calories REAL NOT NULL DEFAULT 0,
      use_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  const now = new Date().toISOString();

  // 平滑迁移：为已存在的旧表补充 theme_mode 与 gemini_api_key 列
  const profileCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(user_profile)');
  if (!profileCols.some((c) => c.name === 'theme_mode')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN theme_mode TEXT NOT NULL DEFAULT 'system'`
    );
  }
  if (!profileCols.some((c) => c.name === 'gemini_api_key')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN gemini_api_key TEXT`);
  }
  if (!profileCols.some((c) => c.name === 'ai_provider')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN ai_provider TEXT NOT NULL DEFAULT 'qwen_intl'`
    );
  }
  if (!profileCols.some((c) => c.name === 'ai_api_key')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN ai_api_key TEXT`);
  }
  if (!profileCols.some((c) => c.name === 'ai_base_url')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN ai_base_url TEXT`);
  }
  if (!profileCols.some((c) => c.name === 'ai_model')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN ai_model TEXT`);
  }

  // 将旧默认模型 qwen-vl-max 平滑升级为 qwen3.8-flash
  await db.runAsync(
    `UPDATE user_profile SET ai_model = 'qwen3.8-flash' WHERE id = 1 AND ai_model = 'qwen-vl-max'`
  );

  // 初始化默认个人档案（若不存在）
  await db.runAsync(
    `INSERT OR IGNORE INTO user_profile (
      id, height_cm, birth_year, sex, current_weight_kg, target_weight_kg,
      body_fat_pct, activity_level, goal_type, workout_calorie_ratio,
      daily_water_goal_ml, language, theme_mode, gemini_api_key,
      ai_provider, ai_api_key, ai_base_url, ai_model, updated_at
    ) VALUES (1, 172, 1995, 'male', 72, 66, NULL, 'light', 'cut', 0.5, 2000, 'zh-HK', 'system', NULL, 'qwen_intl', NULL, NULL, 'qwen3.8-flash', ?)`,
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
      daily_water_goal_ml = ?, language = ?, theme_mode = ?, gemini_api_key = ?,
      ai_provider = ?, ai_api_key = ?, ai_base_url = ?, ai_model = ?, updated_at = ?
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
      merged.gemini_api_key ?? null,
      merged.ai_provider ?? 'qwen_intl',
      merged.ai_api_key ?? null,
      merged.ai_base_url ?? null,
      merged.ai_model ?? null,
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

export async function findFoodByBarcode(barcode: string): Promise<FoodItem | null> {
  const db = await getDatabase();
  const clean = barcode.trim();
  if (!clean) return null;
  const row = await db.getFirstAsync<FoodItem>(
    'SELECT * FROM foods WHERE barcode = ? LIMIT 1',
    [clean]
  );
  return row ?? null;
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

// === JSON 备份与恢复 ===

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
      db.getAllAsync<FoodItem>("SELECT * FROM foods WHERE source != 'seed_hk'"),
      db.getAllAsync<FoodLog>('SELECT * FROM food_logs ORDER BY log_date ASC'),
      db.getAllAsync<WorkoutLog>('SELECT * FROM workout_logs ORDER BY log_date ASC'),
      db.getAllAsync<WeightLog>('SELECT * FROM weight_logs ORDER BY log_date ASC'),
      db.getAllAsync<WaterLog>('SELECT * FROM water_logs ORDER BY log_date ASC'),
      db.getAllAsync<MealPreset>('SELECT * FROM meal_presets ORDER BY use_count DESC'),
    ]);

  const payload: BackupPayload = {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    // 导出备份时脱敏，不把 API Key 写入明文备份
    user_profile: profile
      ? { ...profile, gemini_api_key: null, ai_api_key: null }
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

export async function importAllDataFromJson(jsonText: string): Promise<{
  foods: number;
  foodLogs: number;
  workoutLogs: number;
  weightLogs: number;
}> {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (!parsed || typeof parsed !== 'object' || parsed.schema_version !== 1) {
    throw new Error('無效的 BitePulse 備份檔案格式');
  }

  const db = await getDatabase();

  await db.withTransactionAsync(async () => {
    if (parsed.user_profile) {
      const p = parsed.user_profile;
      await db.runAsync(
        `UPDATE user_profile SET
          height_cm = ?, birth_year = ?, sex = ?,
          current_weight_kg = ?, target_weight_kg = ?, body_fat_pct = ?,
          activity_level = ?, goal_type = ?, workout_calorie_ratio = ?,
          daily_water_goal_ml = ?, language = ?, theme_mode = ?, updated_at = ?
        WHERE id = 1`,
        [
          p.height_cm,
          p.birth_year,
          p.sex,
          p.current_weight_kg,
          p.target_weight_kg,
          p.body_fat_pct ?? null,
          p.activity_level,
          p.goal_type,
          p.workout_calorie_ratio,
          p.daily_water_goal_ml ?? 2000,
          p.language ?? 'zh-HK',
          p.theme_mode ?? 'system',
          new Date().toISOString(),
        ]
      );
    }

    for (const f of parsed.foods ?? []) {
      await db.runAsync(
        `INSERT OR REPLACE INTO foods (
          id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
          custom_group, barcode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar,
          is_pinned, is_one_off, use_count, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          f.id,
          f.name_tc,
          f.name_sc,
          f.name_en,
          f.search_key,
          f.brand_or_chain,
          f.category,
          f.custom_group,
          f.barcode,
          f.serving_label,
          f.serving_grams,
          f.calories,
          f.protein,
          f.carbs,
          f.fat,
          f.fiber,
          f.sodium,
          f.sugar,
          f.is_pinned,
          f.is_one_off,
          f.use_count,
          f.source,
          f.created_at,
          f.updated_at,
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
          fl.id,
          fl.log_date,
          fl.meal_type,
          fl.food_id,
          fl.food_name_snapshot,
          fl.brand_snapshot,
          fl.quantity,
          fl.unit_mode,
          fl.serving_label,
          fl.serving_grams,
          fl.calories,
          fl.protein,
          fl.carbs,
          fl.fat,
          fl.fiber,
          fl.sodium,
          fl.sugar,
          fl.created_at,
        ]
      );
    }

    for (const wl of parsed.workout_logs ?? []) {
      await db.runAsync(
        `INSERT OR REPLACE INTO workout_logs (
          id, log_date, name, mode, duration_min, calories_burned, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          wl.id,
          wl.log_date,
          wl.name,
          wl.mode,
          wl.duration_min,
          wl.calories_burned,
          wl.source,
          wl.created_at,
        ]
      );
    }

    for (const wt of parsed.weight_logs ?? []) {
      await db.runAsync(
        `INSERT OR REPLACE INTO weight_logs (
          id, log_date, weight_kg, body_fat_pct, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [wt.id, wt.log_date, wt.weight_kg, wt.body_fat_pct ?? null, wt.note ?? null, wt.created_at]
      );
    }

    for (const w of parsed.water_logs ?? []) {
      await db.runAsync(
        `INSERT OR REPLACE INTO water_logs (id, log_date, amount_ml, created_at)
         VALUES (?, ?, ?, ?)`,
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
  });

  return {
    foods: parsed.foods?.length ?? 0,
    foodLogs: parsed.food_logs?.length ?? 0,
    workoutLogs: parsed.workout_logs?.length ?? 0,
    weightLogs: parsed.weight_logs?.length ?? 0,
  };
}

// === 自定义日期区间统计 ===

export interface DailyAggregate {
  log_date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
}

export interface DateRangeStats {
  startDate: string;
  endDate: string;
  loggedDays: number;
  avgCalories: number;
  avgProtein: number;
  avgCarbs: number;
  avgFat: number;
  avgFiber: number;
  avgSodium: number;
  avgSugar: number;
  highSodiumDays: number;
  highSugarDays: number;
  totalWorkoutCalories: number;
  workoutDays: number;
  dailyBreakdown: DailyAggregate[];
}

export async function getDateRangeStats(
  startDate: string,
  endDate: string
): Promise<DateRangeStats> {
  const db = await getDatabase();

  const dailyRows = await db.getAllAsync<DailyAggregate>(
    `SELECT
      log_date,
      ROUND(SUM(calories), 0) AS calories,
      ROUND(SUM(protein), 1) AS protein,
      ROUND(SUM(carbs), 1) AS carbs,
      ROUND(SUM(fat), 1) AS fat,
      ROUND(SUM(fiber), 1) AS fiber,
      ROUND(SUM(sodium), 0) AS sodium,
      ROUND(SUM(sugar), 1) AS sugar
    FROM food_logs
    WHERE log_date >= ? AND log_date <= ?
    GROUP BY log_date
    ORDER BY log_date ASC`,
    [startDate, endDate]
  );

  const workoutSummary = await db.getFirstAsync<{
    total_kcal: number | null;
    workout_days: number;
  }>(
    `SELECT
      SUM(calories_burned) AS total_kcal,
      COUNT(DISTINCT log_date) AS workout_days
    FROM workout_logs
    WHERE log_date >= ? AND log_date <= ?`,
    [startDate, endDate]
  );

  const count = dailyRows.length;
  const avg = (getter: (r: DailyAggregate) => number, decimals = 1) => {
    if (count === 0) return 0;
    const sum = dailyRows.reduce((acc, r) => acc + getter(r), 0);
    const factor = Math.pow(10, decimals);
    return Math.round((sum / count) * factor) / factor;
  };

  return {
    startDate,
    endDate,
    loggedDays: count,
    avgCalories: avg((r) => r.calories, 0),
    avgProtein: avg((r) => r.protein, 1),
    avgCarbs: avg((r) => r.carbs, 1),
    avgFat: avg((r) => r.fat, 1),
    avgFiber: avg((r) => r.fiber, 1),
    avgSodium: avg((r) => r.sodium, 0),
    avgSugar: avg((r) => r.sugar, 1),
    highSodiumDays: dailyRows.filter((r) => r.sodium > 2000).length,
    highSugarDays: dailyRows.filter((r) => r.sugar > 50).length,
    totalWorkoutCalories: Math.round(workoutSummary?.total_kcal ?? 0),
    workoutDays: workoutSummary?.workout_days ?? 0,
    dailyBreakdown: dailyRows,
  };
}

// === Phase 3: 饮水打卡、组合餐模板与一键复制昨日餐次 ===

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
          id,
          targetDate,
          mealType,
          item.food_id,
          item.food_name_snapshot,
          item.brand_snapshot,
          item.quantity,
          item.unit_mode,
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
        ]
      );
    }
  });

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
          id,
          targetDate,
          mealType,
          item.food_id,
          item.food_name_snapshot,
          item.brand_snapshot,
          item.quantity,
          item.unit_mode,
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
        ]
      );
    }
    await db.runAsync('UPDATE meal_presets SET use_count = use_count + 1 WHERE id = ?', [
      presetId,
    ]);
  });

  return items.length;
}

export async function deleteMealPreset(presetId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM meal_presets WHERE id = ?', [presetId]);
}
