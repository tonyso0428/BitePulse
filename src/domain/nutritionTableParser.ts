import { KJ_TO_KCAL_DIVISOR, SALT_GRAM_TO_SODIUM_MG } from './nutrition.ts';

export interface ParsedTableFoodItem {
  id: string;
  name: string;
  brand: string | null;
  serving_label: string;
  serving_grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
}

type FieldRole =
  | 'name'
  | 'brand'
  | 'serving'
  | 'calories'
  | 'protein'
  | 'carbs'
  | 'fat'
  | 'fiber'
  | 'sodium'
  | 'salt'
  | 'sugar';

const NUTRIENT_ROLES: ReadonlySet<FieldRole> = new Set([
  'calories',
  'protein',
  'carbs',
  'fat',
  'fiber',
  'sodium',
  'salt',
  'sugar',
]);

function cleanText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*\*+\s*|\s*\*+\s*$/g, '')
    .trim();
}

export function isSummaryRowName(rawName: string): boolean {
  const s = cleanText(rawName);
  if (!s) return false;
  return /^(?:(總計|总计|合計|合计|小計|小计|總熱量|总热量|總共|总共|整餐合計|整餐總計)(?:\s*[/／(（·\-].*)?|(?:total|subtotal|grand\s*total|sum)(?:\b.*)?)$/i.test(
    s
  );
}

function classifyField(rawLabel: string): FieldRole | null {
  const s = cleanText(rawLabel);
  if (!s) return null;

  if (/(膳食纖維|膳食纤维|纖維|纤维|dietary\s*fib(?:er|re)|fib(?:er|re))/i.test(s)) {
    return 'fiber';
  }
  if (/(糖分|糖份|總糖|总糖|添加糖|sugars?|^糖(?:\s*[(（/／].*)?$)/i.test(s)) {
    return 'sugar';
  }
  if (/(蛋白質|蛋白质|蛋白|protein|\bprot\b)/i.test(s)) {
    return 'protein';
  }
  if (/(碳水化合物|碳水|醣類|醣类|carbohydrates?|carbs?)/i.test(s)) {
    return 'carbs';
  }
  if (/(總脂肪|总脂肪|飽和脂肪除外|^脂肪|脂肪\s*[(（]|脂質|脂质|total\s*fat|\bfats?\b|\blipid\b)/i.test(s)) {
    return 'fat';
  }
  if (/(食鹽|食塩|鹽分|盐分|\bsalt\b)/i.test(s)) {
    return 'salt';
  }
  if (/(鈉含量|钠含量|sodium|\bna\b|^鈉|^钠)/i.test(s)) {
    return 'sodium';
  }
  if (/(熱量|热量|卡路里|大卡|千卡|能量|calories|energy|\bkcal\b|\bcal\b|\bkj\b)/i.test(s)) {
    return 'calories';
  }
  if (/(份量|分量|重量|淨重|净重|克數|克数|容量|規格|规格|serving|weight|portion|grams)/i.test(s)) {
    return 'serving';
  }
  if (/(品牌|餐廳|餐厅|連鎖|店家|brand|restaurant|chain)/i.test(s)) {
    return 'brand';
  }
  if (
    /(食物名稱|食物名称|菜品|菜名|品項|品项|餐品|產品|食品|食物|品名|food\s*name|item\s*name|dish|product|^name$|^food$|^item$)/i.test(
      s
    )
  ) {
    return 'name';
  }
  return null;
}

function extractBaseNumber(
  raw: unknown,
  rangeBias = 0.5
): { value: number | null; text: string } {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { value: Math.max(0, raw), text: String(raw) };
  }
  const text = cleanText(raw).replace(/,/g, '');
  if (!text) return { value: null, text: '' };

  const rangeMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:[-~～–—]|至|to)\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (Number.isFinite(low) && Number.isFinite(high) && high >= low) {
      return { value: low + (high - low) * rangeBias, text };
    }
  }

  const singleMatch = text.match(/(?:<\s*|≤\s*|約\s*|~\s*)?(\d+(?:\.\d+)?)/);
  if (singleMatch) {
    const v = Number(singleMatch[1]);
    if (Number.isFinite(v) && v >= 0) {
      return { value: v, text };
    }
  }
  return { value: null, text };
}

function parseCaloriesVal(raw: unknown, headerHint = ''): number {
  const { value, text } = extractBaseNumber(raw, 0.85);
  if (value === null) return 0;
  const combined = `${text} ${headerHint}`;
  const isKj = /\bkj\b|千焦/i.test(combined) && !/kcal|大卡|千卡|卡路里/i.test(text);
  return Math.round(isKj ? value / KJ_TO_KCAL_DIVISOR : value);
}

function parseMacroVal(raw: unknown): number {
  const { value } = extractBaseNumber(raw, 0.5);
  if (value === null) return 0;
  return Math.round(value * 10) / 10;
}

function parseSodiumVal(raw: unknown, isSaltField: boolean, headerHint = ''): number {
  const { value, text } = extractBaseNumber(raw, 0.5);
  if (value === null) return 0;

  if (isSaltField) {
    const isMg = /mg|毫克/i.test(text) || (/mg|毫克/i.test(headerHint) && !/\bg\b|克/i.test(text));
    const saltGrams = isMg ? value / 1000 : value;
    return Math.round(saltGrams * SALT_GRAM_TO_SODIUM_MG);
  }

  const cellHasGrams = /\d+(?:\.\d+)?\s*(?:g|克)(?![a-zA-Z])/i.test(text) && !/mg|毫克/i.test(text);
  const headerHasGrams =
    /[(（]\s*(?:g|克)\s*[)）]/i.test(headerHint) && !/mg|毫克/i.test(headerHint);
  if (cellHasGrams || (headerHasGrams && value < 30)) {
    return Math.round(value * 1000);
  }
  return Math.round(value);
}

function parseServingCell(raw: unknown): { label: string; grams: number } {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const g = Math.round(raw);
    return { label: `${g}g`, grams: g };
  }
  const text = cleanText(raw);
  if (!text) return { label: '1 份', grams: 100 };

  const gramMatch = text.match(/(\d+(?:\.\d+)?)\s*(ml|毫升|g|克)\b/i);
  if (gramMatch) {
    const g = Math.max(1, Math.round(Number(gramMatch[1])));
    const isMl = /ml|毫升/i.test(gramMatch[2]);
    return {
      label: text.length <= 16 ? text : `${g}${isMl ? 'ml' : 'g'}`,
      grams: g,
    };
  }

  const bareNum = Number(text);
  if (Number.isFinite(bareNum) && bareNum > 0) {
    const g = Math.max(1, Math.round(bareNum));
    return { label: `${g}g`, grams: g };
  }

  return { label: text.slice(0, 20), grams: 100 };
}

function isMarkdownDividerRow(cells: unknown[]): boolean {
  const nonEmpty = cells.map(cleanText).filter(Boolean);
  if (nonEmpty.length === 0) return false;
  return nonEmpty.every((c) => /^:?-{2,}:?$/.test(c));
}

function makeId(index: number): string {
  return `tbl-${Date.now()}-${index}`;
}

function deduplicateSummaryItems(
  entries: Array<{ item: ParsedTableFoodItem; isSummary: boolean }>,
  fallbackName?: string
): ParsedTableFoodItem[] {
  const regular = entries.filter((e) => !e.isSummary).map((e) => e.item);
  if (regular.length > 0) return regular;
  const summaries = entries.filter((e) => e.isSummary).map((e) => e.item);
  if (summaries.length > 0) {
    return [
      {
        ...summaries[0],
        name: fallbackName?.trim() || '匯入餐點',
      },
    ];
  }
  return [];
}

export function parseNutritionTableRows(
  rows: unknown[][],
  options?: { fallbackName?: string }
): ParsedTableFoodItem[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  // 1. Scan first 15 rows for a Horizontal Header Row (>= 2 distinct nutrient columns)
  let headerRowIdx = -1;
  let colMap = new Map<number, { role: FieldRole; headerText: string }>();

  const scanLimit = Math.min(15, rows.length);
  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || isMarkdownDividerRow(row)) continue;

    const candidateMap = new Map<number, { role: FieldRole; headerText: string }>();
    const seenNutrients = new Set<FieldRole>();

    row.forEach((cell, cIdx) => {
      const text = cleanText(cell);
      const role = classifyField(text);
      if (role) {
        candidateMap.set(cIdx, { role, headerText: text });
        if (NUTRIENT_ROLES.has(role)) seenNutrients.add(role);
      }
    });

    if (seenNutrients.size >= 2) {
      headerRowIdx = r;
      colMap = candidateMap;
      break;
    }
  }

  if (headerRowIdx !== -1) {
    const hasExplicitNameCol = Array.from(colMap.values()).some((v) => v.role === 'name');
    if (!hasExplicitNameCol) {
      const headerRow = rows[headerRowIdx] || [];
      for (let c = 0; c < headerRow.length; c++) {
        if (!colMap.has(c)) {
          colMap.set(c, { role: 'name', headerText: cleanText(headerRow[c]) });
          break;
        }
      }
    }

    const parsedEntries: Array<{ item: ParsedTableFoodItem; isSummary: boolean }> = [];

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row) || isMarkdownDividerRow(row)) continue;
      if (row.every((c) => cleanText(c) === '')) continue;

      let rawName = '';
      let brand: string | null = null;
      let serving = { label: '1 份', grams: 100 };
      let calories = 0;
      let protein = 0;
      let carbs = 0;
      let fat = 0;
      let fiber = 0;
      let sodium = 0;
      let hasExplicitSodium = false;
      let saltSodium = 0;
      let sugar = 0;

      for (const [cIdx, meta] of colMap.entries()) {
        const cell = row[cIdx];
        if (cell === undefined || cell === null || cleanText(cell) === '') continue;

        switch (meta.role) {
          case 'name':
            if (!rawName) rawName = cleanText(cell);
            break;
          case 'brand':
            brand = cleanText(cell) || null;
            break;
          case 'serving':
            serving = parseServingCell(cell);
            break;
          case 'calories':
            calories = parseCaloriesVal(cell, meta.headerText);
            break;
          case 'protein':
            protein = parseMacroVal(cell);
            break;
          case 'carbs':
            carbs = parseMacroVal(cell);
            break;
          case 'fat':
            fat = parseMacroVal(cell);
            break;
          case 'fiber':
            fiber = parseMacroVal(cell);
            break;
          case 'sodium':
            sodium = parseSodiumVal(cell, false, meta.headerText);
            hasExplicitSodium = true;
            break;
          case 'salt':
            saltSodium = parseSodiumVal(cell, true, meta.headerText);
            break;
          case 'sugar':
            sugar = parseMacroVal(cell);
            break;
        }
      }

      if (!hasExplicitSodium && saltSodium > 0) {
        sodium = saltSodium;
      }

      // Skip repeated header lines
      if (rawName && classifyField(rawName) === 'name' && calories === 0 && protein === 0) {
        continue;
      }

      const hasNutrients = calories > 0 || protein > 0 || carbs > 0 || fat > 0;
      if (!rawName && !hasNutrients) continue;

      const isSummary = isSummaryRowName(rawName);
      const finalName = rawName || options?.fallbackName?.trim() || `食物 ${parsedEntries.length + 1}`;

      parsedEntries.push({
        isSummary,
        item: {
          id: makeId(parsedEntries.length),
          name: finalName,
          brand,
          serving_label: serving.label,
          serving_grams: serving.grams,
          calories,
          protein,
          carbs,
          fat,
          fiber,
          sodium,
          sugar,
        },
      });
    }

    return deduplicateSummaryItems(parsedEntries, options?.fallbackName);
  }

  // 2. Fallback: Vertical 2-column Key-Value Table (Single Food Nutrition Sheet)
  let vName = '';
  let vBrand: string | null = null;
  let vServing = { label: '1 份', grams: 100 };
  let vCalories = 0;
  let vProtein = 0;
  let vCarbs = 0;
  let vFat = 0;
  let vFiber = 0;
  let vSodium = 0;
  let vHasSodium = false;
  let vSaltSodium = 0;
  let vSugar = 0;
  let matchedNutrients = 0;

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 2 || isMarkdownDividerRow(row)) continue;
    const keyText = cleanText(row[0]);
    const valCell = row[1];
    const valText = cleanText(valCell);
    if (!keyText || !valText) continue;

    // Ignore generic 2-column header like ['營養項目', '每份數值']
    if (/^(營養項目|营养项目|營養素|营养素|項目|项目|nutrient|parameter)$/i.test(keyText)) {
      continue;
    }

    const role = classifyField(keyText);
    if (!role) continue;

    switch (role) {
      case 'name':
        if (!vName) vName = valText;
        break;
      case 'brand':
        vBrand = valText || null;
        break;
      case 'serving':
        vServing = parseServingCell(valCell);
        break;
      case 'calories':
        vCalories = parseCaloriesVal(valCell, keyText);
        matchedNutrients += 1;
        break;
      case 'protein':
        vProtein = parseMacroVal(valCell);
        matchedNutrients += 1;
        break;
      case 'carbs':
        vCarbs = parseMacroVal(valCell);
        matchedNutrients += 1;
        break;
      case 'fat':
        vFat = parseMacroVal(valCell);
        matchedNutrients += 1;
        break;
      case 'fiber':
        vFiber = parseMacroVal(valCell);
        matchedNutrients += 1;
        break;
      case 'sodium':
        vSodium = parseSodiumVal(valCell, false, keyText);
        vHasSodium = true;
        matchedNutrients += 1;
        break;
      case 'salt':
        vSaltSodium = parseSodiumVal(valCell, true, keyText);
        matchedNutrients += 1;
        break;
      case 'sugar':
        vSugar = parseMacroVal(valCell);
        matchedNutrients += 1;
        break;
    }
  }

  if (matchedNutrients === 0) return [];
  if (!vHasSodium && vSaltSodium > 0) vSodium = vSaltSodium;

  return [
    {
      id: makeId(0),
      name: vName || options?.fallbackName?.trim() || 'AI 表格食物',
      brand: vBrand,
      serving_label: vServing.label,
      serving_grams: vServing.grams,
      calories: vCalories,
      protein: vProtein,
      carbs: vCarbs,
      fat: vFat,
      fiber: vFiber,
      sodium: vSodium,
      sugar: vSugar,
    },
  ];
}

export function parseNutritionTableText(
  rawText: string,
  options?: { fallbackName?: string }
): ParsedTableFoodItem[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  // 1. Markdown Pipe Table
  const pipeLines = lines.filter((l) => l.includes('|'));
  if (pipeLines.length >= 2) {
    const matrix = pipeLines.map((line) => {
      let trimmed = line;
      if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
      if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
      return trimmed.split('|').map((c) => c.trim());
    });
    const res = parseNutritionTableRows(matrix, options);
    if (res.length > 0) return res;
  }

  // 2. Tab-Separated (Excel / Sheets copy-paste)
  const tabLines = lines.filter((l) => l.includes('\t'));
  if (tabLines.length >= 2) {
    const matrix = tabLines.map((l) => l.split('\t').map((c) => c.trim()));
    const res = parseNutritionTableRows(matrix, options);
    if (res.length > 0) return res;
  }

  // 3. Comma-Separated or Key: Value vertical text
  const hasColonPairs = lines.filter((l) => /[:：]/.test(l)).length >= 2;
  if (hasColonPairs) {
    const kvMatrix = lines
      .map((l) => {
        const idx = l.search(/[:：]/);
        if (idx === -1) return null;
        return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()];
      })
      .filter((pair): pair is string[] => pair !== null);
    const res = parseNutritionTableRows(kvMatrix, options);
    if (res.length > 0) return res;
  }

  const csvMatrix = lines.map((l) => splitCsvLine(l));
  return parseNutritionTableRows(csvMatrix, options);
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function normalizeAiExtractedTableItems(
  rawItems: unknown[],
  options?: { fallbackName?: string }
): ParsedTableFoodItem[] {
  if (!Array.isArray(rawItems)) return [];

  const entries: Array<{ item: ParsedTableFoodItem; isSummary: boolean }> = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;

    const rawName = cleanText(obj.name ?? obj.name_tc ?? obj.food ?? obj.item ?? '');
    const brandRaw = cleanText(obj.brand ?? obj.brand_or_chain ?? '');
    const servingFromLabel = obj.serving_label ? parseServingCell(obj.serving_label) : null;
    const servingFromGrams =
      obj.serving_grams !== undefined && obj.serving_grams !== null
        ? parseServingCell(obj.serving_grams)
        : null;

    const servingGrams =
      servingFromGrams && servingFromGrams.grams !== 100
        ? servingFromGrams.grams
        : servingFromLabel
        ? servingFromLabel.grams
        : servingFromGrams?.grams ?? 100;
    const servingLabel =
      cleanText(obj.serving_label) ||
      (servingFromGrams ? servingFromGrams.label : '1 份');

    const calories = parseCaloriesVal(obj.calories ?? obj.kcal ?? obj.energy ?? 0);
    const protein = parseMacroVal(obj.protein ?? 0);
    const carbs = parseMacroVal(obj.carbs ?? obj.carbohydrates ?? 0);
    const fat = parseMacroVal(obj.fat ?? 0);
    const fiber = parseMacroVal(obj.fiber ?? obj.dietary_fiber ?? 0);
    const sodium =
      obj.sodium !== undefined && obj.sodium !== null && cleanText(obj.sodium) !== ''
        ? parseSodiumVal(obj.sodium, false)
        : obj.salt !== undefined && obj.salt !== null
        ? parseSodiumVal(obj.salt, true)
        : 0;
    const sugar = parseMacroVal(obj.sugar ?? obj.sugars ?? 0);

    if (!rawName && calories === 0 && protein === 0 && carbs === 0 && fat === 0) {
      continue;
    }

    entries.push({
      isSummary: isSummaryRowName(rawName),
      item: {
        id: makeId(entries.length),
        name: rawName || options?.fallbackName?.trim() || `食物 ${entries.length + 1}`,
        brand: brandRaw || null,
        serving_label: servingLabel,
        serving_grams: servingGrams,
        calories,
        protein,
        carbs,
        fat,
        fiber,
        sodium,
        sugar,
      },
    });
  }

  return deduplicateSummaryItems(entries, options?.fallbackName);
}

export function parseAiTableJsonText(
  rawText: string,
  options?: { fallbackName?: string }
): ParsedTableFoodItem[] {
  let clean = (rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!clean) return [];

  const fencedMatch = clean.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    clean = fencedMatch[1].trim();
  }

  const firstBracket = clean.indexOf('[');
  const lastBracket = clean.lastIndexOf(']');
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');

  let jsonSlice = clean;
  if (
    firstBracket !== -1 &&
    lastBracket > firstBracket &&
    (firstBrace === -1 || firstBracket < firstBrace)
  ) {
    jsonSlice = clean.slice(firstBracket, lastBracket + 1);
  } else if (firstBrace !== -1 && lastBrace > firstBrace) {
    jsonSlice = clean.slice(firstBrace, lastBrace + 1);
  }

  const parsed: unknown = JSON.parse(jsonSlice);
  if (Array.isArray(parsed)) {
    return normalizeAiExtractedTableItems(parsed, options);
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const candidateArray = obj.items ?? obj.foods ?? obj.rows ?? obj.data;
    if (Array.isArray(candidateArray)) {
      return normalizeAiExtractedTableItems(candidateArray, options);
    }
    return normalizeAiExtractedTableItems([obj], options);
  }
  return [];
}
