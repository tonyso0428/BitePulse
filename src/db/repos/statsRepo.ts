import type { CheckInStats } from '../../types/models.ts';
import { formatDateISO, shiftDateISO } from '../../utils/date.ts';
import { getDatabase } from '../client.ts';

export interface DailyAggregate {
  log_date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
  workout_calories: number;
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

interface RawFoodDailyRow {
  log_date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
}

export async function getDateRangeStats(
  startDate: string,
  endDate: string
): Promise<DateRangeStats> {
  const db = await getDatabase();

  const [foodRows, workoutRows] = await Promise.all([
    db.getAllAsync<RawFoodDailyRow>(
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
    ),
    db.getAllAsync<{ log_date: string; workout_calories: number }>(
      `SELECT
        log_date,
        ROUND(SUM(calories_burned), 0) AS workout_calories
      FROM workout_logs
      WHERE log_date >= ? AND log_date <= ?
      GROUP BY log_date
      ORDER BY log_date ASC`,
      [startDate, endDate]
    ),
  ]);

  const workoutByDate = new Map<string, number>();
  let totalWorkoutCalories = 0;
  for (const w of workoutRows) {
    const kcal = Math.round(w.workout_calories ?? 0);
    workoutByDate.set(w.log_date, kcal);
    totalWorkoutCalories += kcal;
  }

  const foodByDate = new Map<string, RawFoodDailyRow>();
  for (const f of foodRows) {
    foodByDate.set(f.log_date, f);
  }

  const allDates = Array.from(new Set([...foodByDate.keys(), ...workoutByDate.keys()])).sort();
  const dailyBreakdown: DailyAggregate[] = allDates.map((date) => {
    const f = foodByDate.get(date);
    return {
      log_date: date,
      calories: f?.calories ?? 0,
      protein: f?.protein ?? 0,
      carbs: f?.carbs ?? 0,
      fat: f?.fat ?? 0,
      fiber: f?.fiber ?? 0,
      sodium: f?.sodium ?? 0,
      sugar: f?.sugar ?? 0,
      workout_calories: workoutByDate.get(date) ?? 0,
    };
  });

  const count = foodRows.length;
  const avg = (getter: (r: RawFoodDailyRow) => number, decimals = 1) => {
    if (count === 0) return 0;
    const sum = foodRows.reduce((acc, r) => acc + getter(r), 0);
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
    highSodiumDays: foodRows.filter((r) => r.sodium > 2000).length,
    highSugarDays: foodRows.filter((r) => r.sugar > 50).length,
    totalWorkoutCalories,
    workoutDays: workoutRows.length,
    dailyBreakdown,
  };
}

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

  const dateSet = new Set(dates);
  const today = formatDateISO();
  const yesterday = shiftDateISO(today, -1);

  let currentStreak = 0;
  let cursor: string | null = dateSet.has(today)
    ? today
    : dateSet.has(yesterday)
    ? yesterday
    : null;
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
