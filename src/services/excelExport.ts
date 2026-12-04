import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as XLSX from 'xlsx';
import { getExportDataset } from '@/src/db/database';
import { MealType } from '@/src/types/models';

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐 / 飲品',
};

export interface ExcelExportOptions {
  startDate?: string;
  endDate?: string;
  label: string;
}

/**
 * 导出标准多工作表 Excel (.xlsx) 文件并调起系统分享/保存面板
 * 包含 4 张中文工作表：每日彙總、飲食明細、運動明細、體重記錄
 */
export async function exportRecordsToExcel(options: ExcelExportOptions): Promise<{
  fileName: string;
  totalRows: number;
}> {
  const dataset = await getExportDataset(options.startDate, options.endDate);

  // 1. 构建「每日彙總」Sheet
  const dateSet = new Set<string>();
  dataset.foodLogs.forEach((f) => dateSet.add(f.log_date));
  dataset.workoutLogs.forEach((w) => dateSet.add(w.log_date));
  dataset.weightLogs.forEach((wt) => dateSet.add(wt.log_date));
  dataset.waterLogs.forEach((wl) => dateSet.add(wl.log_date));

  const sortedDates = Array.from(dateSet).sort();
  const dailySummaryRows = sortedDates.map((date) => {
    const dayFoods = dataset.foodLogs.filter((f) => f.log_date === date);
    const dayWorkouts = dataset.workoutLogs.filter((w) => w.log_date === date);
    const dayWeights = dataset.weightLogs.filter((wt) => wt.log_date === date);
    const dayWater = dataset.waterLogs
      .filter((wl) => wl.log_date === date)
      .reduce((sum, item) => sum + item.amount_ml, 0);

    const round1 = (n: number) => Math.round(n * 10) / 10;

    return {
      日期: date,
      '攝取熱量 (kcal)': Math.round(dayFoods.reduce((s, f) => s + f.calories, 0)),
      '蛋白質 (g)': round1(dayFoods.reduce((s, f) => s + f.protein, 0)),
      '碳水化合物 (g)': round1(dayFoods.reduce((s, f) => s + f.carbs, 0)),
      '脂肪 (g)': round1(dayFoods.reduce((s, f) => s + f.fat, 0)),
      '膳食纖維 (g)': round1(dayFoods.reduce((s, f) => s + f.fiber, 0)),
      '鈉 (mg)': Math.round(dayFoods.reduce((s, f) => s + f.sodium, 0)),
      '糖 (g)': round1(dayFoods.reduce((s, f) => s + f.sugar, 0)),
      '運動消耗 (kcal)': Math.round(dayWorkouts.reduce((s, w) => s + w.calories_burned, 0)),
      '飲水 (ml)': Math.max(0, Math.round(dayWater)),
      '體重 (kg)': dayWeights.length > 0 ? dayWeights[dayWeights.length - 1].weight_kg : '',
    };
  });

  // 2. 构建「飲食明細」Sheet
  const foodRows = dataset.foodLogs.map((f) => ({
    日期: f.log_date,
    餐次: MEAL_LABELS[f.meal_type] ?? f.meal_type,
    食物名稱: f.food_name_snapshot,
    品牌餐廳: f.brand_snapshot ?? '',
    份量: f.quantity,
    單位: f.unit_mode === 'serving' ? f.serving_label : 'g',
    '熱量 (kcal)': Math.round(f.calories),
    '蛋白質 (g)': f.protein,
    '碳水 (g)': f.carbs,
    '脂肪 (g)': f.fat,
    '膳食纖維 (g)': f.fiber,
    '鈉 (mg)': Math.round(f.sodium),
    '糖 (g)': f.sugar,
  }));

  // 3. 构建「運動明細」Sheet
  const workoutRows = dataset.workoutLogs.map((w) => ({
    日期: w.log_date,
    運動名稱: w.name,
    記錄方式: w.mode === 'duration' ? '時長 MET 估算' : '直接填卡路里',
    '時長 (分鐘)': w.duration_min ?? '',
    '消耗熱量 (kcal)': Math.round(w.calories_burned),
  }));

  // 4. 构建「體重記錄」Sheet
  const weightRows = dataset.weightLogs.map((wt) => ({
    日期: wt.log_date,
    '體重 (kg)': wt.weight_kg,
    '體脂率 (%)': wt.body_fat_pct ?? '',
    備註: wt.note ?? '',
  }));

  const workbook = XLSX.utils.book_new();
  const appendSheet = (name: string, rows: Record<string, unknown>[], emptyFallback: Record<string, string>) => {
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [emptyFallback]);
    XLSX.utils.book_append_sheet(workbook, ws, name);
  };

  appendSheet('每日彙總', dailySummaryRows, { 提示: '此區間暫無紀錄' });
  appendSheet('飲食明細', foodRows, { 提示: '此區間暫無飲食紀錄' });
  appendSheet('運動明細', workoutRows, { 提示: '此區間暫無運動紀錄' });
  appendSheet('體重記錄', weightRows, { 提示: '此區間暫無體重紀錄' });

  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const bytes = new Uint8Array(buffer);

  const safeTag = options.label.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `BitePulse_${safeTag}.xlsx`;
  const file = new File(Paths.cache, fileName);
  file.write(bytes);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dialogTitle: `匯出 ${fileName}`,
      UTI: 'org.openxmlformats.spreadsheetml.sheet',
    });
  }

  return {
    fileName,
    totalRows: foodRows.length + workoutRows.length + weightRows.length,
  };
}
