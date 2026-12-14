import {
  classifyField,
  cleanBrand,
  cleanText,
  type FieldRole,
  isIndexHeader,
  isMarkdownDividerRow,
  isSummaryRowName,
  NUTRIENT_ROLES,
  parseCaloriesVal,
  parseMacroVal,
  parseServingCell,
  parseSodiumVal,
  splitCsvLine,
} from './nutritionTableCells.ts';

export { isSummaryRowName } from './nutritionTableCells.ts';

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

  // 1. Scan first 15 rows for the best Horizontal Header Row (>= 2 distinct nutrient columns)
  let headerRowIdx = -1;
  let bestScore = -1;
  let colMap = new Map<number, { role: FieldRole; headerText: string }>();

  const scanLimit = Math.min(15, rows.length);
  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || isMarkdownDividerRow(row)) continue;

    const candidateMap = new Map<number, { role: FieldRole; headerText: string }>();
    const seenRoles = new Set<FieldRole>();
    const seenNutrients = new Set<FieldRole>();

    row.forEach((cell, cIdx) => {
      const text = cleanText(cell);
      if (!text || /[:：]\s*\d/.test(text)) return;
      const role = classifyField(text);
      if (role && !seenRoles.has(role)) {
        seenRoles.add(role);
        candidateMap.set(cIdx, { role, headerText: text });
        if (NUTRIENT_ROLES.has(role)) seenNutrients.add(role);
      }
    });

    if (seenNutrients.size >= 2) {
      const score =
        seenNutrients.size * 10 +
        (seenRoles.has('name') ? 5 : 0) +
        (seenRoles.has('serving') ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        headerRowIdx = r;
        colMap = candidateMap;
      }
    }
  }

  if (headerRowIdx !== -1) {
    const hasExplicitNameCol = Array.from(colMap.values()).some((v) => v.role === 'name');
    if (!hasExplicitNameCol) {
      const headerRow = rows[headerRowIdx] || [];
      for (let c = 0; c < headerRow.length; c++) {
        if (!colMap.has(c) && !isIndexHeader(headerRow[c])) {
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
            brand = cleanBrand(cell);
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

      if (rawName && classifyField(rawName) === 'name' && calories === 0 && protein === 0) {
        continue;
      }

      const leadingSummaryCell = row
        .slice(0, 3)
        .map((cell, idx) => ({ text: cleanText(cell), role: colMap.get(idx)?.role }))
        .find((c) => (!c.role || !NUTRIENT_ROLES.has(c.role)) && isSummaryRowName(c.text));

      const isSummary = isSummaryRowName(rawName) || Boolean(leadingSummaryCell);
      const hasNutrients = calories > 0 || protein > 0 || carbs > 0 || fat > 0 || sodium > 0;
      if (!rawName && !isSummary && !hasNutrients) continue;

      const finalName =
        rawName ||
        (isSummary ? leadingSummaryCell?.text || '合計' : '') ||
        options?.fallbackName?.trim() ||
        `食物 ${parsedEntries.length + 1}`;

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
  const filledVerticalRoles = new Set<FieldRole>();
  let matchedNutrients = 0;

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 2 || isMarkdownDividerRow(row)) continue;
    const keyText = cleanText(row[0]);
    const valCell = row[1];
    const valText = cleanText(valCell);
    if (!keyText || !valText || /[:：]\s*\S/.test(keyText)) continue;

    if (/^(營養項目|营养项目|營養素|营养素|項目|项目|nutrient|parameter)$/i.test(keyText)) {
      continue;
    }

    const role = classifyField(keyText);
    if (!role || filledVerticalRoles.has(role)) continue;
    filledVerticalRoles.add(role);

    switch (role) {
      case 'name':
        vName = valText;
        break;
      case 'brand':
        vBrand = cleanBrand(valText);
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

  // 3. Comma-Separated Table (ignore intra-number thousands commas so Key: Value lists are not split)
  const commaLines = lines.filter((l) => l.replace(/\d,\d{3}(?!\d)/g, '').includes(','));
  if (commaLines.length >= 2) {
    const csvMatrix = lines.map((l) => splitCsvLine(l));
    const res = parseNutritionTableRows(csvMatrix, options);
    if (res.length > 0) return res;
  }

  // 4. Vertical Key: Value text (including Markdown bulleted lists)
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
    const brand = cleanBrand(obj.brand ?? obj.brand_or_chain ?? '');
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
      cleanText(obj.serving_label) || (servingFromGrams ? servingFromGrams.label : '1 份');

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
        brand,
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

  const candidates: string[] = [];
  const arrayObjMatch = clean.search(/\[\s*\{/);
  const lastBracket = clean.lastIndexOf(']');
  if (arrayObjMatch !== -1 && lastBracket > arrayObjMatch) {
    candidates.push(clean.slice(arrayObjMatch, lastBracket + 1));
  }
  const firstBracket = clean.indexOf('[');
  if (firstBracket !== -1 && lastBracket > firstBracket && firstBracket !== arrayObjMatch) {
    candidates.push(clean.slice(firstBracket, lastBracket + 1));
  }
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(clean.slice(firstBrace, lastBrace + 1));
  }

  for (const slice of candidates) {
    try {
      const parsed: unknown = JSON.parse(slice);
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
    } catch {
      // Try next JSON slice candidate
    }
  }

  return parseNutritionTableText(clean, options);
}
