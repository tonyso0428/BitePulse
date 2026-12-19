import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRangeDetailMetrics,
  formatRangeLabel,
} from '../src/domain/rangeStatsMetrics.ts';

test('formatRangeLabel formats preset and custom ranges cleanly', () => {
  assert.equal(formatRangeLabel('7d', 7), '近 7 天');
  assert.equal(formatRangeLabel('14d', 14), '近 14 天');
  assert.equal(formatRangeLabel('30d', 30), '近 30 天');
  assert.equal(formatRangeLabel('custom', 10), '所選區間（10 天）');
});

test('buildRangeDetailMetrics computes exact totals, averages, macro shares, and peak/lowest intake days', () => {
  const metrics = buildRangeDetailMetrics({
    dailyBreakdown: [
      {
        log_date: '2026-12-10',
        calories: 1600,
        protein: 130,
        carbs: 150,
        fat: 52,
        fiber: 22.5,
        sodium: 1800,
        sugar: 24,
        workout_calories: 300,
      },
      {
        log_date: '2026-12-11',
        calories: 2100,
        protein: 140,
        carbs: 220,
        fat: 70,
        fiber: 18.5,
        sodium: 2500,
        sugar: 42,
        workout_calories: 500,
      },
      {
        log_date: '2026-12-12',
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: 0,
        sodium: 0,
        sugar: 0,
        workout_calories: 200,
      },
    ],
    calendarDays: 3,
    loggedDays: 2,
    baseTdeeCalories: 2200,
    avgDynamicTargetCalories: 1950,
    workoutDays: 3,
    totalWorkoutCalories: 1000,
  });

  assert.equal(metrics.totalCalories, 3700);
  assert.equal(metrics.totalProtein, 270);
  assert.equal(metrics.totalCarbs, 370);
  assert.equal(metrics.totalFat, 122);
  assert.equal(metrics.totalFiber, 41);
  assert.equal(metrics.totalSodium, 4300);
  assert.equal(metrics.totalSugar, 66);
  assert.equal(metrics.totalBaseTdee, 4400); // 2200 * 2 logged days
  assert.equal(metrics.totalDynamicTarget, 3900); // 1950 * 2 logged days
  assert.equal(metrics.avgWorkoutAllDays, 333); // round(1000 / 3)
  assert.equal(metrics.avgWorkoutOnWorkoutDays, 333); // round(1000 / 3)

  assert.deepEqual(metrics.highestIntakeDay, { log_date: '2026-12-11', calories: 2100 });
  assert.deepEqual(metrics.lowestIntakeDay, { log_date: '2026-12-10', calories: 1600 });

  // Macro calorie shares sum to ~100%
  assert.equal(
    metrics.macroPct.protein + metrics.macroPct.carbs + metrics.macroPct.fat,
    100
  );
  assert.ok(metrics.macroPct.protein > 25 && metrics.macroPct.protein < 35);
});
