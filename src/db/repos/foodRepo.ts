import type { ConfidenceTier, FoodItem, FoodSource, FoodTabFilter } from '../../types/models.ts';
import { buildFoodSearchKey, matchesSearchQuery, normalizeSearchKey } from '../../services/search.ts';
import { deleteFoodFts, emitDbMutation, getDatabase, isFtsAvailable, rebuildFoodsFts, upsertFoodFts } from '../client.ts';

export { rebuildFoodsFts };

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
    if (filter === 'favorites') clause += ` AND ${p}is_pinned = 1`;
    else if (filter === 'custom') clause += ` AND ${p}source IN ('custom', 'ai_estimate', 'ocr')`;
    return clause;
  };

  if (filter === 'recent' && !trimmed) {
    return db.getAllAsync<FoodItem>(
      `SELECT f.* FROM foods f
       LEFT JOIN (
         SELECT food_id, MAX(created_at) AS last_logged_at
         FROM food_logs WHERE food_id IS NOT NULL GROUP BY food_id
       ) r ON f.id = r.food_id
       WHERE (r.last_logged_at IS NOT NULL OR f.source IN ('custom', 'ai_estimate', 'ocr'))
       ORDER BY COALESCE(r.last_logged_at, f.created_at) DESC LIMIT ?`,
      [limit]
    );
  }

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

  const normalizedTokens = trimmed
    .split(/\s+/)
    .map((tok) => normalizeSearchKey(tok))
    .filter(Boolean);

  if (isFtsAvailable() && normalizedTokens.length > 0) {
    try {
      const ftsQuery = normalizedTokens.map((t) => `${t.replace(/"/g, '')}*`).join(' AND ');
      let sql = `SELECT f.* FROM foods f INNER JOIN foods_fts fts ON f.id = fts.food_id WHERE foods_fts MATCH ?${buildFilterSql('f')}`;
      const params: (string | number)[] = [ftsQuery];
      if (brand && filter === 'all') {
        sql += ' AND f.brand_or_chain = ?';
        params.push(brand);
      }
      sql += ' ORDER BY f.is_pinned DESC, f.use_count DESC, f.updated_at DESC LIMIT ?';
      params.push(limit);
      const ftsRows = await db.getAllAsync<FoodItem>(sql, params);
      if (ftsRows.length > 0) return ftsRows;
    } catch {
      // Fallback to substring LIKE search on special FTS syntax characters
    }
  }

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
  const row = await db.getFirstAsync<FoodItem>('SELECT * FROM foods WHERE barcode = ? LIMIT 1', [clean]);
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
  await deleteFoodFts(db, foodId);
  emitDbMutation('foods');
}

export async function toggleFoodPinned(foodId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE foods SET is_pinned = CASE WHEN is_pinned = 1 THEN 0 ELSE 1 END, updated_at = ? WHERE id = ?`,
    [new Date().toISOString(), foodId]
  );
  emitDbMutation('foods');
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
    input.confidence_tier ?? (input.source === 'open_food_facts' || input.source === 'ocr' ? 'L2' : 'L3');

  await db.runAsync(
    `INSERT INTO foods (
      id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
      custom_group, barcode, serving_label, serving_grams,
      calories, protein, carbs, fat, fiber, sodium, sugar,
      is_pinned, is_one_off, use_count, source, confidence_tier, source_ref, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name_tc = excluded.name_tc, name_sc = excluded.name_sc, name_en = excluded.name_en,
      search_key = excluded.search_key, brand_or_chain = excluded.brand_or_chain, category = excluded.category,
      custom_group = excluded.custom_group, barcode = excluded.barcode,
      serving_label = excluded.serving_label, serving_grams = excluded.serving_grams,
      calories = excluded.calories, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat,
      fiber = excluded.fiber, sodium = excluded.sodium, sugar = excluded.sugar,
      is_pinned = excluded.is_pinned, is_one_off = excluded.is_one_off,
      source = excluded.source, confidence_tier = excluded.confidence_tier,
      source_ref = excluded.source_ref, updated_at = excluded.updated_at`,
    [
      id, input.name_tc, input.name_sc, input.name_en, searchKey, input.brand_or_chain, input.category,
      input.custom_group, input.barcode, input.serving_label, input.serving_grams,
      input.calories, input.protein, input.carbs, input.fat, input.fiber, input.sodium, input.sugar,
      input.is_pinned, input.is_one_off, input.source, tier, input.source_ref ?? null, now, now,
    ]
  );

  await upsertFoodFts(db, {
    id, search_key: searchKey, name_tc: input.name_tc,
    name_sc: input.name_sc, name_en: input.name_en, brand_or_chain: input.brand_or_chain,
  });

  const saved = await db.getFirstAsync<FoodItem>('SELECT * FROM foods WHERE id = ?', [id]);
  if (!saved) throw new Error('Failed to save food');
  if (!saved.is_one_off) emitDbMutation('foods');
  return saved;
}

export async function getInstalledPackVersions(): Promise<Record<string, number>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ pack_id: string; version: number }>(
    'SELECT pack_id, version FROM db_pack_versions'
  );
  const map: Record<string, number> = {};
  for (const r of rows) map[r.pack_id] = r.version;
  return map;
}

export async function getTotalFoodCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM foods WHERE is_one_off = 0'
  );
  return row?.count ?? 0;
}

export async function getFoodNamesByBrand(
  brand: string
): Promise<Array<{ name_tc: string; name_sc: string; calories: number }>> {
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
        item.name_tc, item.name_sc, item.name_en, item.brand_or_chain ?? null, item.category,
      ]);
      const res = await db.runAsync(
        `INSERT OR IGNORE INTO foods (
          id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
          custom_group, barcode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar,
          is_pinned, is_one_off, use_count, source, confidence_tier, source_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'ai_estimate', ?, ?, ?, ?)`,
        [
          item.id, item.name_tc, item.name_sc, item.name_en, searchKey,
          item.brand_or_chain ?? null, item.category, item.serving_label, item.serving_grams,
          item.calories, item.protein, item.carbs, item.fat, item.fiber, item.sodium, item.sugar,
          item.confidence_tier ?? 'L3', item.source_ref ?? 'AI 聯網新品巡檢', now, now,
        ]
      );
      if (res.changes > 0) inserted += 1;
    }
  });

  if (inserted > 0) {
    await rebuildFoodsFts(db);
    emitDbMutation('foods');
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
        item.name_tc, item.name_sc, item.name_en, item.brand_or_chain ?? null, item.category,
      ]);
      await db.runAsync(
        `INSERT INTO foods (
          id, name_tc, name_sc, name_en, search_key, brand_or_chain, category,
          custom_group, barcode, serving_label, serving_grams,
          calories, protein, carbs, fat, fiber, sodium, sugar,
          is_pinned, is_one_off, use_count, source, confidence_tier, source_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name_tc = excluded.name_tc, name_sc = excluded.name_sc, name_en = excluded.name_en,
          search_key = excluded.search_key, brand_or_chain = excluded.brand_or_chain, category = excluded.category,
          barcode = COALESCE(excluded.barcode, foods.barcode),
          serving_label = excluded.serving_label, serving_grams = excluded.serving_grams,
          calories = excluded.calories, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat,
          fiber = excluded.fiber, sodium = excluded.sodium, sugar = excluded.sugar,
          source = excluded.source, confidence_tier = excluded.confidence_tier,
          source_ref = excluded.source_ref, updated_at = excluded.updated_at`,
        [
          item.id, item.name_tc, item.name_sc, item.name_en, searchKey,
          item.brand_or_chain ?? null, item.category, item.barcode ?? null,
          item.serving_label, item.serving_grams,
          item.calories, item.protein, item.carbs, item.fat, item.fiber, item.sodium, item.sugar,
          item.source ?? 'data_pack', item.confidence_tier ?? 'L2', item.source_ref ?? packId, now, now,
        ]
      );
    }

    await db.runAsync(
      `INSERT OR REPLACE INTO db_pack_versions (pack_id, version, item_count, updated_at) VALUES (?, ?, ?, ?)`,
      [packId, version, items.length, now]
    );
  });

  await rebuildFoodsFts(db);
  emitDbMutation('foods', { skipCloudSync: true });
  return items.length;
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
