import * as SQLite from 'expo-sqlite';
import { HK_SEED_FOODS } from '@/src/db/seed-hk-foods';
import {
  CheckInStats,
  ConfidenceTier,
  FoodItem,
  FoodLog,
  FoodSource,
  FoodTabFilter,
  MealPreset,
  MealPresetItem,
  MealType,
  UnitMode,
  UserProfile,
  WaterLog,
  WeightLog,
  WorkoutLog,
} from '@/src/types/models';
import { formatDateISO, shiftDateISO } from '@/src/utils/date';
import { buildFoodSearchKey, matchesSearchQuery, normalizeSearchKey } from '@/src/services/search';

const DB_NAME = 'bitepulse.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let ftsAvailable = false;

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
  if (!profileCols.some((c) => c.name === 'nickname')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN nickname TEXT NOT NULL DEFAULT 'BitePulse 用戶'`
    );
  }
  if (!profileCols.some((c) => c.name === 'has_onboarded')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN has_onboarded INTEGER NOT NULL DEFAULT 0`
    );
    await db.runAsync(
      `UPDATE user_profile SET has_onboarded = 1 WHERE id = 1 AND EXISTS (SELECT 1 FROM food_logs LIMIT 1)`
    );
  }
  if (!profileCols.some((c) => c.name === 'cloud_sync_url')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN cloud_sync_url TEXT`);
  }
  if (!profileCols.some((c) => c.name === 'cloud_username')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN cloud_username TEXT`);
  }
  if (!profileCols.some((c) => c.name === 'cloud_auth_token')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN cloud_auth_token TEXT`);
  }
  if (!profileCols.some((c) => c.name === 'cloud_last_sync_at')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN cloud_last_sync_at TEXT`);
  }
  if (!profileCols.some((c) => c.name === 'health_auto_sync_enabled')) {
    await db.execAsync(
      `ALTER TABLE user_profile ADD COLUMN health_auto_sync_enabled INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!profileCols.some((c) => c.name === 'health_last_sync_at')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN health_last_sync_at TEXT`);
  }
  if (!profileCols.some((c) => c.name === 'dietary_exclusions')) {
    await db.execAsync(`ALTER TABLE user_profile ADD COLUMN dietary_exclusions TEXT`);
  }

  // 将旧默认模型 qwen-vl-max 平滑升级为 qwen3.8-flash
  await db.runAsync(
    `UPDATE user_profile SET ai_model = 'qwen3.8-flash' WHERE id = 1 AND ai_model = 'qwen-vl-max'`
  );

  // 初始化默认个人档案（若不存在）
  await db.runAsync(
    `INSERT OR IGNORE INTO user_profile (
      id, nickname, height_cm, birth_year, sex, current_weight_kg, target_weight_kg,
      body_fat_pct, activity_level, goal_type, workout_calorie_ratio,
      daily_water_goal_ml, language, theme_mode, gemini_api_key,
      ai_provider, ai_api_key, ai_base_url, ai_model, updated_at
    ) VALUES (1, 'BitePulse 用戶', 172, 1995, 'male', 72, 66, NULL, 'light', 'cut', 0.8, 2000, 'zh-HK', 'system', NULL, 'qwen_intl', NULL, NULL, 'qwen3.8-flash', ?)`,
    [now]
  );

  // 平滑迁移：为旧版 foods 表补充 confidence_tier 与 source_ref 列
  const foodCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(foods)');
  if (!foodCols.some((c) => c.name === 'confidence_tier')) {
    await db.execAsync(
      `ALTER TABLE foods ADD COLUMN confidence_tier TEXT NOT NULL DEFAULT 'L3'`
    );
  }
  if (!foodCols.some((c) => c.name === 'source_ref')) {
    await db.execAsync(`ALTER TABLE foods ADD COLUMN source_ref TEXT`);
  }

  // 初始化 SQLite FTS5 全文检索虚拟表（优雅降级，确保万级数据毫秒检索）
  try {
    await db.execAsync(`
      CREATE VIRTUAL TABLE IF NOT EXISTS foods_fts USING fts5(
        food_id UNINDEXED,
        search_key,
        name_tc,
        name_sc,
        name_en,
        brand_or_chain,
        tokenize='unicode61'
      );
    `);
    ftsAvailable = true;
  } catch {
    ftsAvailable = false;
  }

  // 写入香港本地化预置食物库（幂等）
  await seedHKFoodsIfNeeded(db, now);

  // 确保 FTS5 索引与主表同步
  if (ftsAvailable) {
    const ftsCount = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM foods_fts'
    );
    const mainCount = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM foods'
    );
    if ((ftsCount?.count ?? 0) !== (mainCount?.count ?? 0)) {
      await rebuildFoodsFts(db);
    }
  }

  dbInstance = db;
  return db;
}

async function rebuildFoodsFts(db: SQLite.SQLiteDatabase): Promise<void> {
  if (!ftsAvailable) return;
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM foods_fts');
    await db.execAsync(`
      INSERT INTO foods_fts (food_id, search_key, name_tc, name_sc, name_en, brand_or_chain)
      SELECT id, search_key, name_tc, name_sc, name_en, COALESCE(brand_or_chain, '')
      FROM foods
    `);
  });
}

async function upsertFoodFts(
  db: SQLite.SQLiteDatabase,
  row: {
    id: string;
    search_key: string;
    name_tc: string;
    name_sc: string;
    name_en: string;
    brand_or_chain: string | null;
  }
): Promise<void> {
  if (!ftsAvailable) return;
  await db.runAsync('DELETE FROM foods_fts WHERE food_id = ?', [row.id]);
  await db.runAsync(
    `INSERT INTO foods_fts (food_id, search_key, name_tc, name_sc, name_en, brand_or_chain)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.search_key,
      row.name_tc,
      row.name_sc,
      row.name_en,
      row.brand_or_chain ?? '',
    ]
  );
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
          is_pinned, is_one_off, use_count, source, confidence_tier, source_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'seed_hk', ?, NULL, ?, ?)`,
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
          item.brand_or_chain === '麥當勞 HK' || item.brand_or_chain === 'Subway HK'
            ? 'L1'
            : item.brand_or_chain === '基礎食材'
            ? 'L2'
            : 'L3',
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
      nickname = ?, height_cm = ?, birth_year = ?, sex = ?,
      current_weight_kg = ?, target_weight_kg = ?, body_fat_pct = ?,
      activity_level = ?, goal_type = ?, workout_calorie_ratio = ?,
      daily_water_goal_ml = ?, language = ?, theme_mode = ?, gemini_api_key = ?,
      ai_provider = ?, ai_api_key = ?, ai_base_url = ?, ai_model = ?,
      has_onboarded = ?, cloud_sync_url = ?, cloud_username = ?,
      cloud_auth_token = ?, cloud_last_sync_at = ?,
      health_auto_sync_enabled = ?, health_last_sync_at = ?,
      dietary_exclusions = ?, updated_at = ?
    WHERE id = 1`,
    [
      merged.nickname || 'BitePulse 用戶',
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
      merged.has_onboarded ?? 1,
      merged.cloud_sync_url ?? null,
      merged.cloud_username ?? null,
      merged.cloud_auth_token ?? null,
      merged.cloud_last_sync_at ?? null,
      merged.health_auto_sync_enabled ?? 0,
      merged.health_last_sync_at ?? null,
      merged.dietary_exclusions ?? null,
      merged.updated_at,
    ]
  );

  return merged;
}

// === Foods Repository ===

export async function searchFoods(options: {
  query?: string;
  brand?: string | null;
  filter?: FoodTabFilter;
  includeOneOff?: boolean;
  limit?: number;
}): Promise<FoodItem[]> {
  const db = await getDatabase();
  const { query = '', brand = null, filter = 'all', includeOneOff = false, limit = 80 } = options;
  const trimmed = query.trim();

  const buildFilterSql = (alias = '') => {
    const p = alias ? `${alias}.` : '';
    let clause = '';
    if (!includeOneOff && filter !== 'recent') clause += ` AND ${p}is_one_off = 0`;
    if (filter === 'favorites') {
      clause += ` AND ${p}is_pinned = 1`;
    } else if (filter === 'custom') {
      clause += ` AND ${p}source IN ('custom', 'ai_estimate', 'ocr')`;
    }
    return clause;
  };

  // 「最近記錄」视图：优先按最近饮食日志使用时间 + 最新创建时间倒序
  if (filter === 'recent' && !trimmed) {
    const recentRows = await db.getAllAsync<FoodItem>(
      `SELECT f.* FROM foods f
       LEFT JOIN (
         SELECT food_id, MAX(created_at) AS last_logged_at
         FROM food_logs
         WHERE food_id IS NOT NULL
         GROUP BY food_id
       ) r ON f.id = r.food_id
       WHERE (r.last_logged_at IS NOT NULL OR f.source IN ('custom', 'ai_estimate', 'ocr'))
       ORDER BY COALESCE(r.last_logged_at, f.created_at) DESC
       LIMIT ?`,
      [limit]
    );
    return recentRows;
  }

  // 无关键词时直接走索引分页，毫秒响应
  if (!trimmed) {
    let sql = `SELECT * FROM foods WHERE 1=1${buildFilterSql()}`;
    const params: (string | number)[] = [];
    if (brand && filter === 'all') {
      sql += ' AND brand_or_chain = ?';
      params.push(brand);
    }
    sql +=
      filter === 'custom'
        ? ' ORDER BY created_at DESC LIMIT ?'
        : ' ORDER BY is_pinned DESC, use_count DESC, updated_at DESC LIMIT ?';
    params.push(limit);
    return db.getAllAsync<FoodItem>(sql, params);
  }

  // 有关键词时优先走 FTS5 倒排索引（支持前缀匹配），命中不足再补充 LIKE 兜底
  const normalizedTokens = trimmed
    .split(/\s+/)
    .map((tok) => normalizeSearchKey(tok))
    .filter(Boolean);

  if (ftsAvailable && normalizedTokens.length > 0) {
    try {
      const ftsQuery = normalizedTokens.map((t) => `${t.replace(/"/g, '')}*`).join(' AND ');
      let sql = `
        SELECT f.* FROM foods f
        INNER JOIN foods_fts fts ON f.id = fts.food_id
        WHERE foods_fts MATCH ?${buildFilterSql('f')}
      `;
      const params: (string | number)[] = [ftsQuery];
      if (brand && filter === 'all') {
        sql += ' AND f.brand_or_chain = ?';
        params.push(brand);
      }
      sql += ' ORDER BY f.is_pinned DESC, f.use_count DESC, f.updated_at DESC LIMIT ?';
      params.push(limit);

      const ftsRows = await db.getAllAsync<FoodItem>(sql, params);
      if (ftsRows.length > 0) {
        return ftsRows;
      }
    } catch {
      // FTS5 特殊字符查询异常时平滑降级到下方 LIKE 检索
    }
  }

  // 降级方案：基于 search_key 的子串匹配（支持中文任意位置模糊命中）
  const primaryToken = normalizedTokens[0] ?? '';
  let sql = `SELECT * FROM foods WHERE 1=1${buildFilterSql()}`;
  const params: (string | number)[] = [];
  if (brand && filter === 'all') {
    sql += ' AND brand_or_chain = ?';
    params.push(brand);
  }
  if (primaryToken) {
    sql += ' AND search_key LIKE ?';
    params.push(`%${primaryToken}%`);
  }
  sql += ' ORDER BY is_pinned DESC, use_count DESC, updated_at DESC LIMIT ?';
  params.push(limit * 2);

  const rows = await db.getAllAsync<FoodItem>(sql, params);
  return rows.filter((item) => matchesSearchQuery(item.search_key, trimmed)).slice(0, limit);
}

/**
 * 自动打卡统计：基于每日饮食记录自动计算连续打卡、最长连续、累计天数与记录次数
 */
export async function getCheckInStats(): Promise<CheckInStats> {
  const db = await getDatabase();
  const [dateRows, countRow] = await Promise.all([
    db.getAllAsync<{ log_date: string }>(
      'SELECT DISTINCT log_date FROM food_logs ORDER BY log_date ASC'
    ),
    db.getFirstAsync<{ total: number }>('SELECT COUNT(*) as total FROM food_logs'),
  ]);

  const dates = dateRows.map((r) => r.log_date);
  const totalDays = dates.length;
  const totalLogs = countRow?.total ?? 0;

  if (totalDays === 0) {
    return { currentStreak: 0, longestStreak: 0, totalDays: 0, totalLogs: 0 };
  }

  // 计算历史最长连续天数
  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < dates.length; i++) {
    if (shiftDateISO(dates[i - 1], 1) === dates[i]) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 1;
    }
  }

  // 计算当前连续打卡（若今天或昨天有记录，则往前连算）
  const dateSet = new Set(dates);
  const today = formatDateISO();
  const yesterday = shiftDateISO(today, -1);

  let currentStreak = 0;
  let cursor = dateSet.has(today) ? today : dateSet.has(yesterday) ? yesterday : null;
  while (cursor && dateSet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftDateISO(cursor, -1);
  }

  return {
    currentStreak,
    longestStreak,
    totalDays,
    totalLogs,
  };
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

export async function getFoodById(foodId: string): Promise<FoodItem | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<FoodItem>('SELECT * FROM foods WHERE id = ?', [foodId]);
  return row ?? null;
}

export async function deleteFood(foodId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM foods WHERE id = ?', [foodId]);
  if (ftsAvailable) {
    await db.runAsync('DELETE FROM foods_fts WHERE food_id = ?', [foodId]);
  }
}

export async function toggleFoodPinned(foodId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE foods SET is_pinned = CASE WHEN is_pinned = 1 THEN 0 ELSE 1 END, updated_at = ? WHERE id = ?`,
    [new Date().toISOString(), foodId]
  );
}

export async function saveCustomFood(
  input: Omit<
    FoodItem,
    'id' | 'search_key' | 'use_count' | 'created_at' | 'updated_at' | 'confidence_tier' | 'source_ref'
  > & {
    id?: string;
    confidence_tier?: ConfidenceTier;
    source_ref?: string | null;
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
  const tier: ConfidenceTier =
    input.confidence_tier ??
    (input.source === 'open_food_facts' || input.source === 'ocr' ? 'L2' : 'L3');

  await db.runAsync(
    `INSERT OR REPLACE INTO foods (
      id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
      custom_group, barcode, serving_label, serving_grams,
      calories, protein, carbs, fat, fiber, sodium, sugar,
      is_pinned, is_one_off, use_count, source, confidence_tier, source_ref, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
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
      tier,
      input.source_ref ?? null,
      now,
      now,
    ]
  );

  await upsertFoodFts(db, {
    id,
    search_key: searchKey,
    name_tc: input.name_tc,
    name_sc: input.name_sc,
    name_en: input.name_en,
    brand_or_chain: input.brand_or_chain,
  });

  const saved = await db.getFirstAsync<FoodItem>('SELECT * FROM foods WHERE id = ?', [id]);
  if (!saved) throw new Error('Failed to save food');
  return saved;
}

export interface DataPackFoodInput {
  id: string;
  name_tc: string;
  name_sc: string;
  name_en: string;
  brand_or_chain?: string | null;
  category: string;
  barcode?: string | null;
  serving_label: string;
  serving_grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
  confidence_tier?: ConfidenceTier;
  source_ref?: string | null;
  source?: FoodSource;
}

export async function getInstalledPackVersions(): Promise<Record<string, number>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ pack_id: string; version: number }>(
    'SELECT pack_id, version FROM db_pack_versions'
  );
  const map: Record<string, number> = {};
  for (const r of rows) {
    map[r.pack_id] = r.version;
  }
  return map;
}

export async function getTotalFoodCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM foods WHERE is_one_off = 0'
  );
  return row?.count ?? 0;
}

export async function getFoodNamesByBrand(brand: string): Promise<Array<{ name_tc: string; name_sc: string; calories: number }>> {
  const db = await getDatabase();
  return db.getAllAsync<{ name_tc: string; name_sc: string; calories: number }>(
    'SELECT name_tc, name_sc, calories FROM foods WHERE brand_or_chain = ? AND is_one_off = 0',
    [brand]
  );
}

export async function importDiscoveredMenuItems(items: DataPackFoodInput[]): Promise<number> {
  if (items.length === 0) return 0;
  const db = await getDatabase();
  const now = new Date().toISOString();
  let inserted = 0;

  await db.withTransactionAsync(async () => {
    for (const item of items) {
      const searchKey = buildFoodSearchKey([
        item.name_tc,
        item.name_sc,
        item.name_en,
        item.brand_or_chain ?? null,
        item.category,
      ]);

      const res = await db.runAsync(
        `INSERT OR IGNORE INTO foods (
          id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
          custom_group, barcode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar,
          is_pinned, is_one_off, use_count, source, confidence_tier, source_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'ai_estimate', ?, ?, ?, ?)`,
        [
          item.id,
          item.name_tc,
          item.name_sc,
          item.name_en,
          searchKey,
          item.brand_or_chain ?? null,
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
          item.confidence_tier ?? 'L3',
          item.source_ref ?? 'AI 聯網新品巡檢',
          now,
          now,
        ]
      );
      if (res.changes > 0) inserted += 1;
    }
  });

  if (inserted > 0) {
    await rebuildFoodsFts(db);
  }
  return inserted;
}

export async function importFoodPack(
  packId: string,
  version: number,
  items: DataPackFoodInput[]
): Promise<number> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    for (const item of items) {
      const searchKey = buildFoodSearchKey([
        item.name_tc,
        item.name_sc,
        item.name_en,
        item.brand_or_chain ?? null,
        item.category,
      ]);

      await db.runAsync(
        `INSERT OR IGNORE INTO foods (
          id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
          custom_group, barcode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar,
          is_pinned, is_one_off, use_count, source, confidence_tier, source_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.name_tc,
          item.name_sc,
          item.name_en,
          searchKey,
          item.brand_or_chain ?? null,
          item.category,
          item.barcode ?? null,
          item.serving_label,
          item.serving_grams,
          item.calories,
          item.protein,
          item.carbs,
          item.fat,
          item.fiber,
          item.sodium,
          item.sugar,
          item.source ?? 'data_pack',
          item.confidence_tier ?? 'L2',
          item.source_ref ?? packId,
          now,
          now,
        ]
      );
    }

    await db.runAsync(
      `INSERT OR REPLACE INTO db_pack_versions (pack_id, version, item_count, updated_at)
       VALUES (?, ?, ?, ?)`,
      [packId, version, items.length, now]
    );
  });

  await rebuildFoodsFts(db);
  return items.length;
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

export async function updateFoodLogQuantity(
  id: string,
  newQuantity: number
): Promise<void> {
  if (!Number.isFinite(newQuantity) || newQuantity <= 0) return;
  const db = await getDatabase();
  const row = await db.getFirstAsync<FoodLog>('SELECT * FROM food_logs WHERE id = ?', [id]);
  if (!row || row.quantity <= 0) return;

  const factor = newQuantity / row.quantity;
  const round1 = (v: number) => Math.round(v * factor * 10) / 10;

  await db.runAsync(
    `UPDATE food_logs SET
      quantity = ?,
      calories = ?,
      protein = ?,
      carbs = ?,
      fat = ?,
      fiber = ?,
      sodium = ?,
      sugar = ?
    WHERE id = ?`,
    [
      Math.round(newQuantity * 100) / 100,
      Math.round(row.calories * factor),
      round1(row.protein),
      round1(row.carbs),
      round1(row.fat),
      round1(row.fiber),
      Math.round(row.sodium * factor),
      round1(row.sugar),
      id,
    ]
  );
}

export async function updateFoodLogMealType(id: string, mealType: MealType): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE food_logs SET meal_type = ? WHERE id = ?', [mealType, id]);
}

export async function updateFoodLogDetails(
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
): Promise<void> {
  const db = await getDatabase();
  const round1 = (v: number) => Math.max(0, Math.round(v * 10) / 10);
  await db.runAsync(
    `UPDATE food_logs
     SET quantity = ?, meal_type = ?,
         calories = ?, protein = ?, carbs = ?, fat = ?,
         fiber = ?, sodium = ?, sugar = ?
     WHERE id = ?`,
    [
      Math.max(0.01, Math.round(patch.quantity * 100) / 100),
      patch.meal_type,
      Math.max(0, Math.round(patch.calories)),
      round1(patch.protein),
      round1(patch.carbs),
      round1(patch.fat),
      round1(patch.fiber),
      Math.max(0, Math.round(patch.sodium)),
      round1(patch.sugar),
      id,
    ]
  );
}

export async function getRecommendationPoolFoods(maxCalories: number): Promise<FoodItem[]> {
  const db = await getDatabase();
  const cap = Math.max(150, Math.round(maxCalories));
  return db.getAllAsync<FoodItem>(
    `SELECT * FROM foods
     WHERE is_one_off = 0 AND calories >= 35 AND calories <= ?
     ORDER BY (protein * 100.0 / MAX(calories, 1)) DESC, is_pinned DESC, use_count DESC
     LIMIT 320`,
    [cap]
  );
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

/**
 * 手錶（Health Connect）防重複覆蓋寫入：
 * - 同一天只保留 1 筆手錶同步記錄
 * - 若步數與卡路里皆無變化，回傳 unchanged，絕不重複新增
 * - 若步數或卡路里有變化，直接覆蓋更新原本的當日手錶記錄（並清理舊版重複項）
 */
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
      return {
        status: 'unchanged',
        stepsToday: roundedSteps,
        caloriesBurned: roundedKcal,
        prevSteps,
        prevCalories,
      };
    }

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE workout_logs
         SET name = ?, mode = 'direct_calories', duration_min = NULL,
             calories_burned = ?, source = 'health_connect', created_at = ?
         WHERE id = ?`,
        [name, roundedKcal, now, primary.id]
      );
      for (let i = 1; i < existingRows.length; i++) {
        await db.runAsync('DELETE FROM workout_logs WHERE id = ?', [existingRows[i].id]);
      }
    });

    return {
      status: 'updated',
      stepsToday: roundedSteps,
      caloriesBurned: roundedKcal,
      prevSteps,
      prevCalories,
    };
  }

  const id = `wlog-hc-${input.logDate}-${Date.now()}`;
  await db.runAsync(
    `INSERT INTO workout_logs (
      id, log_date, name, mode, duration_min, calories_burned, source, created_at
    ) VALUES (?, ?, ?, 'direct_calories', NULL, ?, 'health_connect', ?)`,
    [id, input.logDate, name, roundedKcal, now]
  );

  return {
    status: 'inserted',
    stepsToday: roundedSteps,
    caloriesBurned: roundedKcal,
  };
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
      // 僅備份用戶自訂/OCR/AI 估算與已收藏項目，排除萬級內置分包，讓雲端同步輕量秒傳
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
    // 导出备份时脱敏，不把 API Key 與雲端 Session Token 写入明文备份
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
          nickname = ?, height_cm = ?, birth_year = ?, sex = ?,
          current_weight_kg = ?, target_weight_kg = ?, body_fat_pct = ?,
          activity_level = ?, goal_type = ?, workout_calorie_ratio = ?,
          daily_water_goal_ml = ?, language = ?, theme_mode = ?,
          has_onboarded = 1, updated_at = ?
        WHERE id = 1`,
        [
          p.nickname || 'BitePulse 用戶',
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

export interface ExportDataset {
  foodLogs: FoodLog[];
  workoutLogs: WorkoutLog[];
  weightLogs: WeightLog[];
  waterLogs: WaterLog[];
}

export async function getExportDataset(
  startDate?: string,
  endDate?: string
): Promise<ExportDataset> {
  const db = await getDatabase();
  const hasRange = Boolean(startDate && endDate);

  if (hasRange && startDate && endDate) {
    const [foodLogs, workoutLogs, weightLogs, waterLogs] = await Promise.all([
      db.getAllAsync<FoodLog>(
        'SELECT * FROM food_logs WHERE log_date >= ? AND log_date <= ? ORDER BY log_date ASC, created_at ASC',
        [startDate, endDate]
      ),
      db.getAllAsync<WorkoutLog>(
        'SELECT * FROM workout_logs WHERE log_date >= ? AND log_date <= ? ORDER BY log_date ASC, created_at ASC',
        [startDate, endDate]
      ),
      db.getAllAsync<WeightLog>(
        'SELECT * FROM weight_logs WHERE log_date >= ? AND log_date <= ? ORDER BY log_date ASC',
        [startDate, endDate]
      ),
      db.getAllAsync<WaterLog>(
        'SELECT * FROM water_logs WHERE log_date >= ? AND log_date <= ? ORDER BY log_date ASC',
        [startDate, endDate]
      ),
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

export async function getCheckedInDatesInRange(
  startDate: string,
  endDate: string
): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ log_date: string }>(
    'SELECT DISTINCT log_date FROM food_logs WHERE log_date >= ? AND log_date <= ?',
    [startDate, endDate]
  );
  return rows.map((r) => r.log_date);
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

export async function importExcelRecords(
  input: ExcelImportInput
): Promise<ExcelImportSummary> {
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
          id,
          item.log_date,
          item.meal_type,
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
        [
          id,
          w.log_date,
          w.name,
          w.mode,
          w.duration_min,
          w.calories_burned,
          w.source,
          now,
        ]
      );
      importedWorkouts += 1;
    }

    for (const wt of input.weightLogs) {
      const dup = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM weight_logs WHERE log_date = ? AND ABS(weight_kg - ?) < 0.05 LIMIT 1`,
        [wt.log_date, wt.weight_kg]
      );
      if (dup) {
        skippedDuplicates += 1;
        continue;
      }

      const id = `wt-xls-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await db.runAsync(
        `INSERT INTO weight_logs (id, log_date, weight_kg, body_fat_pct, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, wt.log_date, wt.weight_kg, wt.body_fat_pct, wt.note, now]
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
  });

  return {
    importedFoods,
    importedWorkouts,
    importedWeights,
    importedWaterDays,
    skippedDuplicates,
  };
}
