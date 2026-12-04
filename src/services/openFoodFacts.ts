import { FoodSource } from '@/src/types/models';

export interface ParsedBarcodeFood {
  name_tc: string;
  name_sc: string;
  name_en: string;
  brand_or_chain: string | null;
  category: string;
  barcode: string;
  serving_label: string;
  serving_grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number; // mg
  sugar: number;
  source: FoodSource;
}

interface OffProductResponse {
  status: number;
  product?: {
    product_name?: string;
    product_name_zh?: string;
    product_name_en?: string;
    brands?: string;
    serving_size?: string;
    serving_quantity?: number | string;
    nutriments?: Record<string, number | string | undefined>;
  };
}

function toNum(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * 从 Open Food Facts v2 API 查询商品条码并解析「每份 (Serving)」的完整 4+3 营养数据
 * - 优先使用商品标注的 serving_quantity，未标注时优雅回退为 100g
 * - 自动将 sodium (g) 或 salt (g) 统一换算为 mg
 */
export async function fetchOpenFoodFactsByBarcode(
  barcode: string
): Promise<ParsedBarcodeFood | null> {
  const cleanCode = barcode.trim();
  if (!cleanCode) return null;

  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
    cleanCode
  )}.json?fields=product_name,product_name_zh,product_name_en,brands,serving_size,serving_quantity,nutriments`;

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'BitePulse/0.1.0 (https://github.com/tonyso0428/BitePulse)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as OffProductResponse;
  if (data.status !== 1 || !data.product) {
    return null;
  }

  const p = data.product;
  const n = p.nutriments ?? {};

  const displayName =
    p.product_name_zh?.trim() ||
    p.product_name?.trim() ||
    p.product_name_en?.trim() ||
    `Barcode ${cleanCode}`;

  const enName = p.product_name_en?.trim() || p.product_name?.trim() || displayName;
  const brand = p.brands?.split(',')[0]?.trim() || null;

  const rawServingGrams = toNum(p.serving_quantity);
  const servingGrams = rawServingGrams > 0 ? Math.round(rawServingGrams) : 100;
  const servingLabel = p.serving_size?.trim()
    ? `1 份 (${p.serving_size.trim()})`
    : rawServingGrams > 0
    ? `1 份 (${servingGrams}g)`
    : '100g';

  const ratio = servingGrams / 100;

  // 每 100g 基础值
  const kcal100 =
    toNum(n['energy-kcal_100g']) || Math.round(toNum(n['energy-kj_100g']) / 4.184);
  const protein100 = toNum(n['proteins_100g']);
  const carbs100 = toNum(n['carbohydrates_100g']);
  const fat100 = toNum(n['fat_100g']);
  const fiber100 = toNum(n['fiber_100g']);
  const sugar100 = toNum(n['sugars_100g']);

  // 钠（mg）：OFF 的 sodium_100g 单位是 g，salt_100g 单位也是 g（1g 盐 ≈ 400mg 钠）
  const sodiumG100 = toNum(n['sodium_100g']);
  const saltG100 = toNum(n['salt_100g']);
  const sodiumMg100 =
    sodiumG100 > 0 ? sodiumG100 * 1000 : saltG100 > 0 ? saltG100 * 400 : 0;

  // 优先读取 *_serving，缺失则按每份克数换算
  const calories =
    toNum(n['energy-kcal_serving']) > 0
      ? Math.round(toNum(n['energy-kcal_serving']))
      : Math.round(kcal100 * ratio);
  const protein =
    toNum(n['proteins_serving']) > 0
      ? round1(toNum(n['proteins_serving']))
      : round1(protein100 * ratio);
  const carbs =
    toNum(n['carbohydrates_serving']) > 0
      ? round1(toNum(n['carbohydrates_serving']))
      : round1(carbs100 * ratio);
  const fat =
    toNum(n['fat_serving']) > 0
      ? round1(toNum(n['fat_serving']))
      : round1(fat100 * ratio);
  const fiber =
    toNum(n['fiber_serving']) > 0
      ? round1(toNum(n['fiber_serving']))
      : round1(fiber100 * ratio);
  const sugar =
    toNum(n['sugars_serving']) > 0
      ? round1(toNum(n['sugars_serving']))
      : round1(sugar100 * ratio);

  const sodiumServingG = toNum(n['sodium_serving']);
  const saltServingG = toNum(n['salt_serving']);
  const sodium =
    sodiumServingG > 0
      ? Math.round(sodiumServingG * 1000)
      : saltServingG > 0
      ? Math.round(saltServingG * 400)
      : Math.round(sodiumMg100 * ratio);

  return {
    name_tc: displayName,
    name_sc: displayName,
    name_en: enName,
    brand_or_chain: brand,
    category: '條碼食品',
    barcode: cleanCode,
    serving_label: servingLabel,
    serving_grams: servingGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    sodium,
    sugar,
    source: 'open_food_facts',
  };
}
