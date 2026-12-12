import type * as SQLite from 'expo-sqlite';
import type { WeightLog } from '../types/models.ts';
import { deduplicateWeightLogsByDate, isValidBodyFatPct } from '../domain/bodyMetrics.ts';

export const LATEST_SCHEMA_VERSION = 2;

export async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS user_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      nickname TEXT NOT NULL DEFAULT 'BitePulse 用戶',
      height_cm REAL NOT NULL DEFAULT 172,
      birth_year INTEGER NOT NULL DEFAULT 1995,
      sex TEXT NOT NULL DEFAULT 'male',
      current_weight_kg REAL NOT NULL DEFAULT 72,
      target_weight_kg REAL NOT NULL DEFAULT 66,
      body_fat_pct REAL,
      activity_level TEXT NOT NULL DEFAULT 'light',
      goal_type TEXT NOT NULL DEFAULT 'cut',
      workout_calorie_ratio REAL NOT NULL DEFAULT 0.8,
      daily_water_goal_ml INTEGER NOT NULL DEFAULT 2000,
      language TEXT NOT NULL DEFAULT 'zh-HK',
      theme_mode TEXT NOT NULL DEFAULT 'system',
      gemini_api_key TEXT,
      ai_provider TEXT NOT NULL DEFAULT 'qwen_intl',
      ai_api_key TEXT,
      ai_base_url TEXT,
      ai_model TEXT,
      has_onboarded INTEGER NOT NULL DEFAULT 0,
      cloud_sync_url TEXT,
      cloud_username TEXT,
      cloud_auth_token TEXT,
      cloud_last_sync_at TEXT,
      health_auto_sync_enabled INTEGER NOT NULL DEFAULT 0,
      health_last_sync_at TEXT,
      dietary_exclusions TEXT,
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
      confidence_tier TEXT NOT NULL DEFAULT 'L3',
      source_ref TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS db_pack_versions (
      pack_id TEXT PRIMARY KEY,
      version INTEGER NOT NULL,
      item_count INTEGER NOT NULL DEFAULT 0,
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

  // v1 legacy column backfill for existing installs
  const profileCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(user_profile)');
  const hasProfileCol = (col: string) => profileCols.some((c) => c.name === col);

  if (!hasProfileCol('theme_mode')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN theme_mode TEXT NOT NULL DEFAULT 'system'`
    );
  }
  if (!hasProfileCol('gemini_api_key')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN gemini_api_key TEXT`);
  }
  if (!hasProfileCol('ai_provider')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN ai_provider TEXT NOT NULL DEFAULT 'qwen_intl'`
    );
  }
  if (!hasProfileCol('ai_api_key')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN ai_api_key TEXT`);
  }
  if (!hasProfileCol('ai_base_url')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN ai_base_url TEXT`);
  }
  if (!hasProfileCol('ai_model')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN ai_model TEXT`);
  }
  if (!hasProfileCol('nickname')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN nickname TEXT NOT NULL DEFAULT 'BitePulse 用戶'`
    );
  }
  if (!hasProfileCol('has_onboarded')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN has_onboarded INTEGER NOT NULL DEFAULT 0`
    );
    await db.runAsync(
      `UPDATE user_profile SET has_onboarded = 1 WHERE id = 1 AND EXISTS (SELECT 1 FROM food_logs LIMIT 1)`
    );
  }
  if (!hasProfileCol('cloud_sync_url')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN cloud_sync_url TEXT`);
  }
  if (!hasProfileCol('cloud_username')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN cloud_username TEXT`);
  }
  if (!hasProfileCol('cloud_auth_token')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN cloud_auth_token TEXT`);
  }
  if (!hasProfileCol('cloud_last_sync_at')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN cloud_last_sync_at TEXT`);
  }
  if (!hasProfileCol('health_auto_sync_enabled')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN health_auto_sync_enabled INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!hasProfileCol('health_last_sync_at')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN health_last_sync_at TEXT`);
  }
  if (!hasProfileCol('dietary_exclusions')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN dietary_exclusions TEXT`);
  }

  await db.runAsync(
    `UPDATE user_profile SET ai_model = 'qwen3.8-flash' WHERE id = 1 AND ai_model = 'qwen-vl-max'`
  );

  await db.runAsync(
    `INSERT OR IGNORE INTO user_profile (
      id, nickname, height_cm, birth_year, sex, current_weight_kg, target_weight_kg,
      body_fat_pct, activity_level, goal_type, workout_calorie_ratio,
      daily_water_goal_ml, language, theme_mode, gemini_api_key,
      ai_provider, ai_api_key, ai_base_url, ai_model, updated_at
    ) VALUES (1, 'BitePulse 用戶', 172, 1995, 'male', 72, 66, NULL, 'light', 'cut', 0.8, 2000, 'zh-HK', 'system', NULL, 'qwen_intl', NULL, NULL, 'qwen3.8-flash', ?)`,
    [now]
  );

  const foodCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(foods)');
  if (!foodCols.some((c) => c.name === 'confidence_tier')) {
    await db.execAsync(
      `ALTER TABLE foods ADD COLUMN confidence_tier TEXT NOT NULL DEFAULT 'L3'`
    );
  }
  if (!foodCols.some((c) => c.name === 'source_ref')) {
    await db.execAsync(`ALTER TABLE foods ADD COLUMN source_ref TEXT`);
  }

  // Versioned migration v2: deduplicate same-day weight_logs + add unique log_date index + composite foods index
  const verRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = verRow?.user_version ?? 0;

  if (currentVersion < 2) {
    const allWeightLogs = await db.getAllAsync<WeightLog>(
      'SELECT * FROM weight_logs ORDER BY log_date ASC, created_at ASC'
    );

    if (allWeightLogs.length > 0) {
      const deduped = deduplicateWeightLogsByDate(allWeightLogs);
      const keepIds = new Set(deduped.map((r) => r.id));

      await db.withTransactionAsync(async () => {
        for (const row of allWeightLogs) {
          if (!keepIds.has(row.id)) {
            await db.runAsync('DELETE FROM weight_logs WHERE id = ?', [row.id]);
          }
        }
        for (const winner of deduped) {
          await db.runAsync(
            'UPDATE weight_logs SET weight_kg = ?, body_fat_pct = ?, note = ? WHERE id = ?',
            [winner.weight_kg, winner.body_fat_pct ?? null, winner.note ?? null, winner.id]
          );
        }
      });

      // Recover lost body_fat_pct from historical weight_logs if user_profile.body_fat_pct was wiped to NULL
      const latestWithBf = [...deduped]
        .reverse()
        .find((item) => isValidBodyFatPct(item.body_fat_pct));
      if (latestWithBf && isValidBodyFatPct(latestWithBf.body_fat_pct)) {
        await db.runAsync(
          `UPDATE user_profile SET body_fat_pct = ? WHERE id = 1 AND body_fat_pct IS NULL`,
          [latestWithBf.body_fat_pct]
        );
      }
    }

    await db.execAsync(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_weight_logs_unique_date ON weight_logs(log_date);
      CREATE INDEX IF NOT EXISTS idx_foods_pinned_use ON foods(is_pinned DESC, use_count DESC);
      PRAGMA user_version = ${LATEST_SCHEMA_VERSION};
    `);
  } else {
    await db.execAsync(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_weight_logs_unique_date ON weight_logs(log_date);
      CREATE INDEX IF NOT EXISTS idx_foods_pinned_use ON foods(is_pinned DESC, use_count DESC);
    `);
  }
}
