import * as SQLite from 'expo-sqlite';
import { HK_SEED_FOODS } from './seed-hk-foods.ts';
import { buildFoodSearchKey } from '../services/search.ts';
import { runMigrations } from './migrations.ts';

const DB_NAME = 'bitepulse.db';

export type DbMutationScope =
  | 'profile'
  | 'foods'
  | 'food_logs'
  | 'workout_logs'
  | 'weight_logs'
  | 'water_logs'
  | 'meal_presets'
  | 'bulk_restore';

export interface DbMutationOptions {
  skipCloudSync?: boolean;
}

export interface DbMutationEvent {
  scope: DbMutationScope;
  skipCloudSync?: boolean;
}

type DbMutationListener = (event: DbMutationEvent) => void;

const mutationListeners = new Set<DbMutationListener>();

export function onDbMutation(listener: DbMutationListener): () => void {
  mutationListeners.add(listener);
  return () => {
    mutationListeners.delete(listener);
  };
}

export function emitDbMutation(scope: DbMutationScope, options?: DbMutationOptions): void {
  const event: DbMutationEvent = {
    scope,
    skipCloudSync: options?.skipCloudSync,
  };
  for (const listener of mutationListeners) {
    try {
      listener(event);
    } catch {
      // Never allow listener errors to abort persistence mutations
    }
  }
}

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let ftsAvailable = false;

export function isFtsAvailable(): boolean {
  return ftsAvailable;
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (!initPromise) {
    initPromise = initializeDatabase().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function initializeDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await runMigrations(db);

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

  const now = new Date().toISOString();
  await seedHKFoodsIfNeeded(db, now);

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

export async function rebuildFoodsFts(db: SQLite.SQLiteDatabase): Promise<void> {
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

export async function upsertFoodFts(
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

export async function deleteFoodFts(
  db: SQLite.SQLiteDatabase,
  foodId: string
): Promise<void> {
  if (!ftsAvailable) return;
  await db.runAsync('DELETE FROM foods_fts WHERE food_id = ?', [foodId]);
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
