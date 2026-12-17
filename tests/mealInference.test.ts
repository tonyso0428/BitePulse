import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inferMealTypeByTime,
  isBeverageFood,
  resolveMealTypeForFood,
} from '../src/domain/mealInference.ts';

function dateAt(hour: number, minute = 0): Date {
  return new Date(2026, 11, 14, hour, minute, 0, 0);
}

test('inferMealTypeByTime maps all 5 local time windows accurately', () => {
  assert.equal(inferMealTypeByTime(dateAt(5, 0)), 'breakfast');
  assert.equal(inferMealTypeByTime(dateAt(10, 59)), 'breakfast');
  assert.equal(inferMealTypeByTime(dateAt(11, 0)), 'lunch');
  assert.equal(inferMealTypeByTime(dateAt(14, 59)), 'lunch');
  assert.equal(inferMealTypeByTime(dateAt(15, 0)), 'snack');
  assert.equal(inferMealTypeByTime(dateAt(16, 59)), 'snack');
  assert.equal(inferMealTypeByTime(dateAt(17, 0)), 'dinner');
  assert.equal(inferMealTypeByTime(dateAt(21, 59)), 'dinner');
  assert.equal(inferMealTypeByTime(dateAt(22, 0)), 'snack');
  assert.equal(inferMealTypeByTime(dateAt(0, 30)), 'snack');
  assert.equal(inferMealTypeByTime(dateAt(4, 59)), 'snack');
});

test('isBeverageFood detects HK/Asian/English beverages and excludes solid meals', () => {
  const beverages = [
    { name: '凍檸茶（少甜）', category: '茶餐廳飲品', servingLabel: '1 杯 (350ml)' },
    { name: '無糖烏龍茶', category: '便利店', servingLabel: '500ml' },
    { name: 'Iced Americano', category: 'Coffee', servingLabel: '1 cup' },
    { name: '維他無糖豆漿', category: '包裝食品', servingLabel: '1 盒 (250ml)' },
    { name: '零度可樂', category: null, servingLabel: '330ml' },
    { name: '北海道特濃牛奶', category: '乳製品', servingLabel: '200ml' },
    { name: '913 茶王（微糖）', category: '手搖飲品', servingLabel: '1 杯' },
  ];

  for (const b of beverages) {
    assert.equal(isBeverageFood(b), true, `Expected beverage: ${b.name}`);
  }

  const nonBeverages = [
    { name: '譚仔清湯米線', category: '米線', servingLabel: '1 碗 (550g)' },
    { name: '叉燒飯（少飯）', category: '燒味', servingLabel: '1 碟 (420g)' },
    { name: '鐵觀音芝士肉鬆雞蛋仔', category: '街頭小食', servingLabel: '1 底 (195g)' },
    { name: '沙田雞粥', category: '粥品', servingLabel: '1 碗 (450g)' },
    { name: '麥當勞巨無霸餐（配可樂）', category: '快餐套餐', servingLabel: '1 份' },
    { name: '日式豚骨拉麵', category: '拉麵', servingLabel: '1 碗' },
    { name: '牛奶方包吐司', category: '烘焙', servingLabel: '2 片' },
    { name: '抹茶芝士蛋糕', category: '甜品', servingLabel: '1 件' },
  ];

  for (const f of nonBeverages) {
    assert.equal(isBeverageFood(f), false, `Expected non-beverage: ${f.name}`);
  }
});

test('resolveMealTypeForFood routes beverages to snack and falls back to time or manual selection', () => {
  // Evening beverage auto-routes to snack
  assert.equal(
    resolveMealTypeForFood({
      food: { name: '凍檸茶', servingLabel: '350ml' },
      currentMeal: 'dinner',
      isManualMeal: false,
      now: dateAt(19, 30),
    }),
    'snack'
  );

  // Evening non-beverage auto-selects dinner when not manually overridden
  assert.equal(
    resolveMealTypeForFood({
      food: { name: '香煎雞扒飯', servingLabel: '1 碟' },
      currentMeal: 'lunch',
      isManualMeal: false,
      now: dateAt(19, 30),
    }),
    'dinner'
  );

  // Manual meal selection is preserved for non-beverages
  assert.equal(
    resolveMealTypeForFood({
      food: { name: '燕麥雞蛋三文治', servingLabel: '1 份' },
      currentMeal: 'breakfast',
      isManualMeal: true,
      now: dateAt(19, 30),
    }),
    'breakfast'
  );
});
