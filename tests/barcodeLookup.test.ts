import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fetchOpenFoodFactsLookup,
  hasAnyNutritionValues,
  isMainlandChinaBarcode,
} from '../src/services/openFoodFacts.ts';

test('isMainlandChinaBarcode identifies GS1 China 690-699 EAN-13 barcodes', () => {
  assert.equal(isMainlandChinaBarcode('6921168593910'), true);
  assert.equal(isMainlandChinaBarcode('6901285991219'), true);
  assert.equal(isMainlandChinaBarcode('4890008100309'), false); // Hong Kong
  assert.equal(isMainlandChinaBarcode('4901777300569'), false); // Japan
  assert.equal(isMainlandChinaBarcode('6921168'), false); // Not 13 digits
});

test('hasAnyNutritionValues keeps zero-calorie drinks as complete while flagging empty or whitespace-only OFF stubs as partial', () => {
  assert.equal(
    hasAnyNutritionValues({
      product_name: '東方樹葉茉莉花茶 500ml',
      nutriments: { 'energy-kcal_100g': 0, proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 0 },
    }),
    true
  );

  assert.equal(
    hasAnyNutritionValues({
      product_name: '三隻松鼠每日堅果',
      nutriments: { 'energy-kcal_100g': '   ' },
    }),
    false
  );

  assert.equal(hasAnyNutritionValues({ product_name: '山姆牛肉捲' }), false);
});

test('fetchOpenFoodFactsLookup returns complete, partial_no_nutrition, and not_found cleanly', async () => {
  const originalFetch = globalThis.fetch;
  try {
    // 1. Complete 0-kcal drink
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          status: 1,
          product: {
            product_name_zh: '東方樹葉烏龍茶',
            brands: '農夫山泉',
            serving_size: '500ml',
            serving_quantity: 500,
            nutriments: { 'energy-kcal_100g': 0, proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 0 },
          },
        }),
        { status: 200 }
      )) as typeof fetch;
    const r1 = await fetchOpenFoodFactsLookup('6921168593910');
    assert.equal(r1.status, 'complete');
    if (r1.status === 'complete') {
      assert.equal(r1.food.name_tc, '東方樹葉烏龍茶');
      assert.equal(r1.food.calories, 0);
    }

    // 2. Partial product name without nutriments
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          status: 1,
          product: {
            product_name_zh: '元氣森林白桃氣泡水',
            brands: '元氣森林',
            serving_size: '480ml',
            nutriments: {},
          },
        }),
        { status: 200 }
      )) as typeof fetch;
    const r2 = await fetchOpenFoodFactsLookup('6970492170016');
    assert.equal(r2.status, 'partial_no_nutrition');
    if (r2.status === 'partial_no_nutrition') {
      assert.equal(r2.productName, '元氣森林白桃氣泡水');
    }

    // 3. Not found
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status: 0 }), { status: 200 })) as typeof fetch;
    const r3 = await fetchOpenFoodFactsLookup('6900000000000');
    assert.equal(r3.status, 'not_found');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
