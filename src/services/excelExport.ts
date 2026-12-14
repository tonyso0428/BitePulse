import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as XLSX from 'xlsx';
import {
  ExcelImportInput,
  ExcelImportSummary,
  getExportDataset,
  importExcelRecords,
} from '@/src/db/database';
import {
  ParsedTableFoodItem,
  parseNutritionTableRows,
  parseNutritionTableText,
} from '@/src/domain/nutritionTableParser';
import { MealType, UnitMode, WorkoutMode } from '@/src/types/models';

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

function normalizeExcelDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  // Excel 數字日期序號（如 46361）
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25000 && raw < 80000) {
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  const str = String(raw).trim();
  const match = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (match) {
    const y = match[1];
    const m = match[2].padStart(2, '0');
    const d = match[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

function parseMealType(raw: unknown): MealType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('早') || s === 'breakfast') return 'breakfast';
  if (s.includes('午') || s === 'lunch') return 'lunch';
  if (s.includes('晚') || s === 'dinner') return 'dinner';
  return 'snack';
}

function pickCell(row: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
      return row[k];
    }
  }
  return undefined;
}

function toNum(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function findSheet(workbook: XLSX.WorkBook, candidateNames: string[]): XLSX.WorkSheet | null {
  for (const name of candidateNames) {
    if (workbook.Sheets[name]) return workbook.Sheets[name];
  }
  return null;
}

/**
 * 選擇同格式的 BitePulse Excel (.xlsx) 檔案並自動匯入飲食、運動、體重與可選飲水記錄
 * 支援繁體 / 簡體欄位名稱，並自動跳過已存在的重複條目
 */
export async function pickAndImportExcelRecords(): Promise<{
  canceled: boolean;
  fileName?: string;
  summary?: ExcelImportSummary;
}> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      '*/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return { canceled: true };
  }

  const asset = picked.assets[0];
  let workbook: XLSX.WorkBook;
  try {
    // 優先使用 React Native 原生 fetch 讀取 content:// 與 cache file:// URI，繞過 FileSystem 路徑權限限制
    const res = await fetch(asset.uri);
    const arrayBuffer = await res.arrayBuffer();
    workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
  } catch {
    // 兜底：嘗試使用 base64 讀取
    const legacyFs = await import('expo-file-system/legacy');
    const b64 = await legacyFs.readAsStringAsync(asset.uri, { encoding: 'base64' });
    workbook = XLSX.read(b64, { type: 'base64' });
  }

  const input: ExcelImportInput = {
    foodLogs: [],
    workoutLogs: [],
    weightLogs: [],
    waterDays: [],
  };

  // 1. 解析「飲食明細」工作表（核心）
  const foodSheet = findSheet(workbook, ['飲食明細', '饮食明细', 'Food Logs', 'food_logs']);
  if (foodSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(foodSheet);
    for (const row of rows) {
      const logDate = normalizeExcelDate(pickCell(row, ['日期', 'date', 'log_date']));
      const foodName = String(
        pickCell(row, ['食物名稱', '食物名称', '食物', 'name', 'food_name']) ?? ''
      ).trim();
      if (!logDate || !foodName) continue;

      const unitRaw = String(pickCell(row, ['單位', '单位', 'unit']) ?? '1 份').trim();
      const isGrams = unitRaw.toLowerCase() === 'g' || unitRaw === '克';
      const unitMode: UnitMode = isGrams ? 'grams' : 'serving';
      const qty = Math.max(0.1, toNum(pickCell(row, ['份量', '數量', '数量', 'quantity']), 1));
      const brandRaw = pickCell(row, ['品牌餐廳', '品牌餐厅', '餐廳', '品牌', 'brand']);

      input.foodLogs.push({
        log_date: logDate,
        meal_type: parseMealType(pickCell(row, ['餐次', 'meal', 'meal_type'])),
        food_id: null,
        food_name_snapshot: foodName,
        brand_snapshot: brandRaw ? String(brandRaw).trim() : null,
        quantity: qty,
        unit_mode: unitMode,
        serving_label: isGrams ? '100g' : unitRaw || '1 份',
        serving_grams: 100,
        calories: Math.round(toNum(pickCell(row, ['熱量 (kcal)', '热量 (kcal)', '熱量', '卡路里', 'calories']), 0)),
        protein: Math.round(toNum(pickCell(row, ['蛋白質 (g)', '蛋白质 (g)', '蛋白質', 'protein']), 0) * 10) / 10,
        carbs: Math.round(toNum(pickCell(row, ['碳水化合物 (g)', '碳水 (g)', '碳水', 'carbs']), 0) * 10) / 10,
        fat: Math.round(toNum(pickCell(row, ['脂肪 (g)', '脂肪', 'fat']), 0) * 10) / 10,
        fiber: Math.round(toNum(pickCell(row, ['膳食纖維 (g)', '膳食纤维 (g)', '纖維', 'fiber']), 0) * 10) / 10,
        sodium: Math.round(toNum(pickCell(row, ['鈉 (mg)', '钠 (mg)', '鈉', 'sodium']), 0)),
        sugar: Math.round(toNum(pickCell(row, ['糖 (g)', '糖', 'sugar']), 0) * 10) / 10,
      });
    }
  }

  // 2. 解析「運動明細」工作表（核心）
  const workoutSheet = findSheet(workbook, ['運動明細', '运动明细', 'Workout Logs', 'workout_logs']);
  if (workoutSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workoutSheet);
    for (const row of rows) {
      const logDate = normalizeExcelDate(pickCell(row, ['日期', 'date', 'log_date']));
      const name = String(
        pickCell(row, ['運動名稱', '运动名称', '運動', 'name']) ?? ''
      ).trim();
      const caloriesBurned = Math.round(
        toNum(pickCell(row, ['消耗熱量 (kcal)', '消耗热量 (kcal)', '消耗', 'calories']), 0)
      );
      if (!logDate || !name || caloriesBurned <= 0) continue;

      const durationRaw = pickCell(row, ['時長 (分鐘)', '时长 (分钟)', '時長', 'duration']);
      const durationMin = durationRaw !== undefined ? Math.round(toNum(durationRaw, 0)) || null : null;
      const modeRaw = String(pickCell(row, ['記錄方式', '记录方式', 'mode']) ?? '');
      const mode: WorkoutMode =
        modeRaw.includes('MET') || modeRaw.includes('時長') || modeRaw.includes('时长') || durationMin
          ? 'duration'
          : 'direct_calories';

      input.workoutLogs.push({
        log_date: logDate,
        name,
        mode,
        duration_min: durationMin,
        calories_burned: caloriesBurned,
        source: 'manual',
      });
    }
  }

  // 3. 解析「體重記錄」工作表（可選）
  const weightSheet = findSheet(workbook, ['體重記錄', '体重记录', 'Weight Logs', 'weight_logs']);
  if (weightSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(weightSheet);
    for (const row of rows) {
      const logDate = normalizeExcelDate(pickCell(row, ['日期', 'date', 'log_date']));
      const weightKg = toNum(pickCell(row, ['體重 (kg)', '体重 (kg)', '體重', 'weight']), 0);
      if (!logDate || weightKg < 20 || weightKg > 300) continue;

      const bfRaw = pickCell(row, ['體脂率 (%)', '体脂率 (%)', '體脂率', 'body_fat']);
      const bfVal = bfRaw !== undefined ? toNum(bfRaw, 0) : 0;
      const noteRaw = pickCell(row, ['備註', '备注', 'note']);

      input.weightLogs.push({
        log_date: logDate,
        weight_kg: Math.round(weightKg * 10) / 10,
        body_fat_pct: bfVal > 0 && bfVal < 70 ? Math.round(bfVal * 10) / 10 : null,
        note: noteRaw ? String(noteRaw).trim() : null,
      });
    }
  }

  // 4. 解析「每日彙總」中的飲水數據（可選，沒有完全不影響）
  const summarySheet = findSheet(workbook, ['每日彙總', '每日汇总', 'Daily Summary']);
  if (summarySheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(summarySheet);
    for (const row of rows) {
      const logDate = normalizeExcelDate(pickCell(row, ['日期', 'date']));
      const waterMl = Math.round(toNum(pickCell(row, ['飲水 (ml)', '饮水 (ml)', '飲水']), 0));
      if (logDate && waterMl > 0) {
        input.waterDays.push({ log_date: logDate, amount_ml: waterMl });
      }
    }
  }

  const totalParsed =
    input.foodLogs.length +
    input.workoutLogs.length +
    input.weightLogs.length +
    input.waterDays.length;

  if (totalParsed === 0) {
    throw new Error(
      '在選取的 Excel 檔案中找不到可匯入的「飲食明細」或「運動明細」資料。請確認工作表名稱與欄位格式與 BitePulse 匯出檔一致。'
    );
  }

  const summary = await importExcelRecords(input);
  return {
    canceled: false,
    fileName: asset.name,
    summary,
  };
}

/**
 * 零 AI / 零 Token 匯入外部 AI 導出的營養表格檔（支援 .xlsx / .xls / .csv / .tsv / .md）
 */
export async function pickAndParseFoodTableExcel(): Promise<{
  canceled: boolean;
  fileName?: string;
  items: ParsedTableFoodItem[];
}> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'text/comma-separated-values',
      'text/tab-separated-values',
      'text/plain',
      '*/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return { canceled: true, items: [] };
  }

  const asset = picked.assets[0];
  const fallbackName = asset.name
    ? asset.name.replace(/\.(xlsx|xls|csv|tsv|txt|md)$/i, '').trim() || undefined
    : undefined;

  if (/\.(csv|tsv|txt|md)$/i.test(asset.name ?? '')) {
    try {
      let rawText = '';
      try {
        const res = await fetch(asset.uri);
        rawText = await res.text();
      } catch {
        const legacyFs = await import('expo-file-system/legacy');
        rawText = await legacyFs.readAsStringAsync(asset.uri);
      }
      const cleanText = rawText.replace(/^\uFEFF/, '');
      const textItems = parseNutritionTableText(cleanText, { fallbackName });
      if (textItems.length > 0) {
        return { canceled: false, fileName: asset.name, items: textItems };
      }
    } catch {
      // 若純文字解析失敗則繼續走 XLSX 讀取兜底
    }
  }

  let workbook: XLSX.WorkBook;
  try {
    const res = await fetch(asset.uri);
    const arrayBuffer = await res.arrayBuffer();
    workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
  } catch {
    const legacyFs = await import('expo-file-system/legacy');
    const b64 = await legacyFs.readAsStringAsync(asset.uri, { encoding: 'base64' });
    workbook = XLSX.read(b64, { type: 'base64' });
  }

  const allItems: ParsedTableFoodItem[] = [];
  const batchStamp = Date.now();
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    const sheetFallback =
      workbook.SheetNames.length > 1 && !/^sheet\d*$/i.test(sheetName.trim())
        ? sheetName.trim()
        : fallbackName;
    const parsed = parseNutritionTableRows(matrix, { fallbackName: sheetFallback });
    for (const item of parsed) {
      allItems.push({
        ...item,
        id: `tbl-${batchStamp}-${allItems.length}`,
      });
    }
  }

  return {
    canceled: false,
    fileName: asset.name,
    items: allItems,
  };
}
