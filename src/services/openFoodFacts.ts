import { KJ_TO_KCAL_DIVISOR, round1, SALT_GRAM_TO_SODIUM_MG } from '../domain/nutrition.ts';
import type { FoodSource } from '../types/models.ts';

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

export interface OffProductPayload {
  product_name?: string;
  product_name_zh?: string;
  product_name_zh_hans?: string;
  product_name_zh_hant?: string;
  product_name_en?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
}

export type BarcodeLookupOutcome =
  | { status: 'complete'; food: ParsedBarcodeFood }
  | {
      status: 'partial_no_nutrition';
      barcode: string;
      productName: string;
      brand: string | null;
      servingSize: string | null;
    }
  | { status: 'not_found'; barcode: string };

const NUTRITION_PRESENCE_KEYS = [
  'energy-kcal_100g',
  'energy-kj_100g',
  'energy-kcal_serving',
  'energy-kj_serving',
  'proteins_100g',
  'carbohydrates_100g',
  'fat_100g',
  'proteins_serving',
  'carbohydrates_serving',
  'fat_serving',
] as const;

/**
 * 判斷是否為中國內地商品條碼（GS1 China EAN-13：690–699 開頭，共 13 位數字）
 */
export function isMainlandChinaBarcode(barcode: string): boolean {
  return /^69\d{11}$/.test(barcode.trim());
}

/**
 * 檢查 Open Food Facts 返回的商品是否包含有效營養數據（明確 0 值如無糖茶亦算有效，全空則屬缺營養）
 */
export function hasAnyNutritionValues(p: OffProductPayload): boolean {
  const n = p.nutriments;
  if (!n || typeof n !== 'object') return false;
  return NUTRITION_PRESENCE_KEYS.some((key) => hasNumericField(n, key));
}

interface OffProductResponse {
  status: number;
  product?: OffProductPayload;
}

function toNum(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function hasNumericField(
  nutriments: Record<string, number | string | undefined>,
  key: string
): boolean {
  const raw = nutriments[key];
  if (raw === undefined || raw === null || raw === '') return false;
  if (typeof raw === 'string' && raw.trim() === '') return false;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0;
}

export function parseOffProductToFood(
  cleanCode: string,
  p: OffProductPayload
): ParsedBarcodeFood {
  const n = p.nutriments ?? {};

  const displayName =
    p.product_name_zh_hant?.trim() ||
    p.product_name_zh?.trim() ||
    p.product_name_zh_hans?.trim() ||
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

  // 每 100g 基礎值
  const kcal100 = hasNumericField(n, 'energy-kcal_100g')
    ? toNum(n['energy-kcal_100g'])
    : Math.round(toNum(n['energy-kj_100g']) / KJ_TO_KCAL_DIVISOR);
  const protein100 = toNum(n['proteins_100g']);
  const carbs100 = toNum(n['carbohydrates_100g']);
  const fat100 = toNum(n['fat_100g']);
  const fiber100 = toNum(n['fiber_100g']);
  const sugar100 = toNum(n['sugars_100g']);

  // 鈉（mg）：1g 食鹽 = 393.4mg 鈉（與全站 OCR / SOP 標準統一）
  const sodiumMg100 = hasNumericField(n, 'sodium_100g')
    ? toNum(n['sodium_100g']) * 1000
    : hasNumericField(n, 'salt_100g')
    ? toNum(n['salt_100g']) * SALT_GRAM_TO_SODIUM_MG
    : 0;

  // 優先讀取明確存在的 *_serving（保留無糖零卡飲品的明確 0 值！），缺失才按每份克數換算
  const calories = hasNumericField(n, 'energy-kcal_serving')
    ? Math.round(toNum(n['energy-kcal_serving']))
    : hasNumericField(n, 'energy-kj_serving')
    ? Math.round(toNum(n['energy-kj_serving']) / KJ_TO_KCAL_DIVISOR)
    : Math.round(kcal100 * ratio);
  const protein = hasNumericField(n, 'proteins_serving')
    ? round1(toNum(n['proteins_serving']))
    : round1(protein100 * ratio);
  const carbs = hasNumericField(n, 'carbohydrates_serving')
    ? round1(toNum(n['carbohydrates_serving']))
    : round1(carbs100 * ratio);
  const fat = hasNumericField(n, 'fat_serving')
    ? round1(toNum(n['fat_serving']))
    : round1(fat100 * ratio);
  const fiber = hasNumericField(n, 'fiber_serving')
    ? round1(toNum(n['fiber_serving']))
    : round1(fiber100 * ratio);
  const sugar = hasNumericField(n, 'sugars_serving')
    ? round1(toNum(n['sugars_serving']))
    : round1(sugar100 * ratio);

  const sodium = hasNumericField(n, 'sodium_serving')
    ? Math.round(toNum(n['sodium_serving']) * 1000)
    : hasNumericField(n, 'salt_serving')
    ? Math.round(toNum(n['salt_serving']) * SALT_GRAM_TO_SODIUM_MG)
    : Math.round(sodiumMg100 * ratio);

  return {
    name_tc: displayName,
    name_sc: displayName,
    name_en: enName,
    brand_or_chain: brand,
    category: '條碼商品',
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

export async function fetchOpenFoodFactsLookup(
  barcode: string
): Promise<BarcodeLookupOutcome> {
  const cleanCode = barcode.trim();
  if (!cleanCode) return { status: 'not_found', barcode: '' };

  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
    cleanCode
  )}.json?fields=product_name,product_name_zh,product_name_zh_hans,product_name_zh_hant,product_name_en,brands,serving_size,serving_quantity,nutriments`;

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'BitePulse/0.5.1 (https://github.com/tonyso0428/BitePulse)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    return { status: 'not_found', barcode: cleanCode };
  }

  const data = (await response.json()) as OffProductResponse;
  if (data.status !== 1 || !data.product) {
    return { status: 'not_found', barcode: cleanCode };
  }

  if (hasAnyNutritionValues(data.product)) {
    return { status: 'complete', food: parseOffProductToFood(cleanCode, data.product) };
  }

  const name =
    data.product.product_name_zh_hant?.trim() ||
    data.product.product_name_zh?.trim() ||
    data.product.product_name_zh_hans?.trim() ||
    data.product.product_name?.trim() ||
    data.product.product_name_en?.trim() ||
    '';

  if (name) {
    return {
      status: 'partial_no_nutrition',
      barcode: cleanCode,
      productName: name,
      brand: data.product.brands?.split(',')[0]?.trim() || null,
      servingSize: data.product.serving_size?.trim() || null,
    };
  }

  return { status: 'not_found', barcode: cleanCode };
}

export async function fetchOpenFoodFactsByBarcode(
  barcode: string
): Promise<ParsedBarcodeFood | null> {
  const outcome = await fetchOpenFoodFactsLookup(barcode);
  return outcome.status === 'complete' ? outcome.food : null;
}
