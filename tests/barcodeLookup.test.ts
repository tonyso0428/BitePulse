import assert from 'node:assert/strict';
import test from 'node:test';
import {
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

test('hasAnyNutritionValues keeps zero-calorie drinks as complete while flagging empty OFF stubs as partial', () => {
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
      nutriments: {},
    }),
    false
  );

  assert.equal(hasAnyNutritionValues({ product_name: '山姆牛肉捲' }), false);
});
