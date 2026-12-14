import { KJ_TO_KCAL_DIVISOR, SALT_GRAM_TO_SODIUM_MG } from './nutrition.ts';

export type FieldRole =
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

export const NUTRIENT_ROLES: ReadonlySet<FieldRole> = new Set([
  'calories',
  'protein',
  'carbs',
  'fat',
  'fiber',
  'sodium',
  'salt',
  'sugar',
]);

export function cleanText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*\*+\s*|\s*\*+\s*$/g, '')
    .trim();
}

export function cleanBrand(raw: unknown): string | null {
  const s = cleanText(raw);
  if (!s || /^(?:null|none|nil|n\/a|na|-|—|無|无)$/i.test(s)) return null;
  return s;
}

function stripLabelDecorations(raw: unknown): string {
  return cleanText(raw)
    .replace(/^\s*(?:[-*•·▪▸>]+|\d+[.)、])\s*/, '')
    .replace(/[:：]+$/, '')
    .trim();
}

export function isIndexHeader(rawLabel: unknown): boolean {
  const s = stripLabelDecorations(rawLabel);
  return /^(?:#|no\.?|序號|序号|編號|编号|項次|项次|id)$/i.test(s);
}

export function isSummaryRowName(rawName: string): boolean {
  const s = stripLabelDecorations(rawName);
  if (!s) return false;
  if (/^total\s+(?:fat|carb|carbohydrates?|sugars?|protein|fib(?:er|re)|sodium)\b/i.test(s)) {
    return false;
  }
  return /^(?:(?:全餐|本餐|整餐|餐點|餐点|今日|營養|营养|全部)\s*)?(?:(總計|总计|合計|合计|小計|小计|總熱量|总热量|總共|总共)(?:\s*(?:[:：/／(（·\-]|\d|$).*)?|(?:total|subtotal|grand\s*total|sum)(?:\b|[:：]).*)$/i.test(
    s
  );
}

export function classifyField(rawLabel: string): FieldRole | null {
  const s = stripLabelDecorations(rawLabel);
  if (!s) return null;

  // Exclude %DV / %NRV / percentage reference columns
  if (/(%\s*(?:dv|nrv)|dnrv|營養素參考值|营养素参考值|每日參考值|每日百分比|佔比|占比)/i.test(s)) {
    return null;
  }
  // Exclude sub-fats & cholesterol so they never overwrite Total Fat
  if (
    /(飽和|饱和|反式|不飽和|不饱和|單元|多元|膽固醇|胆固醇|saturated|unsat|mono|poly|trans(?:\s|-)*fat|cholesterol)/i.test(
      s
    )
  ) {
    return null;
  }
  // Exclude added/free sugars so they never overwrite Total Sugars
  if (/(添加糖|游離糖|游离糖|added\s*sugars?|free\s*sugars?)/i.test(s)) {
    return null;
  }

  if (/(膳食纖維|膳食纤维|纖維|纤维|dietary\s*fib(?:er|re)|fib(?:er|re))/i.test(s)) {
    return 'fiber';
  }
  if (/(糖分|糖份|糖含量|總糖|总糖|sugars?|^糖(?:\s*(?:[(（/／]|g\b|克).*)?$)/i.test(s)) {
    return 'sugar';
  }
  if (/(蛋白質|蛋白质|蛋白|protein|\bprot\b)/i.test(s)) {
    return 'protein';
  }
  if (/(碳水化合物|碳水|醣類|醣类|carbohydrates?|carbs?)/i.test(s)) {
    return 'carbs';
  }
  if (/(總脂肪|总脂肪|脂肪含量|^脂肪|脂質|脂质|total\s*fat|\bfats?\b|\blipid\b)/i.test(s)) {
    return 'fat';
  }
  if (/(食鹽|食塩|鹽分|盐分|\bsalt\b)/i.test(s)) {
    return 'salt';
  }
  if (/(鈉含量|钠含量|sodium|\bna\b|^鈉|^钠)/i.test(s)) {
    return 'sodium';
  }
  if (
    /(熱量|热量|卡路里|大卡|千卡|能量|calories|energy|(?:^|[^a-zA-Z])(?:kcal|cal|kj)(?![a-zA-Z]))/i.test(
      s
    )
  ) {
    return 'calories';
  }
  if (
    /(份量|分量|重量|克重|淨重|净重|克數|克数|容量|規格|规格|serving|weight|portion|grams)/i.test(
      s
    )
  ) {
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

export function extractBaseNumber(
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

export function parseCaloriesVal(raw: unknown, headerHint = ''): number {
  const rawStr = cleanText(raw).replace(/,/g, '');
  const kjRe = /(?:^|[^a-zA-Z])kj(?![a-zA-Z])|千焦/i;
  if (kjRe.test(rawStr) && /kcal|千卡|大卡|卡路里/i.test(rawStr)) {
    const kcalSegment = rawStr.match(
      /(\d+(?:\.\d+)?(?:\s*(?:[-~～–—]|至|to)\s*\d+(?:\.\d+)?)?)\s*(?:kcal|千卡|大卡|卡路里)/i
    );
    if (kcalSegment?.[1]) {
      const { value } = extractBaseNumber(kcalSegment[1], 0.85);
      if (value !== null) return Math.round(value);
    }
  }

  const { value, text } = extractBaseNumber(raw, 0.85);
  if (value === null) return 0;
  const combined = `${text} ${headerHint}`;
  const isKj = kjRe.test(combined) && !/kcal|大卡|千卡|卡路里/i.test(text);
  return Math.round(isKj ? value / KJ_TO_KCAL_DIVISOR : value);
}

export function parseMacroVal(raw: unknown): number {
  const { value } = extractBaseNumber(raw, 0.5);
  if (value === null) return 0;
  return Math.round(value * 10) / 10;
}

export function parseSodiumVal(raw: unknown, isSaltField: boolean, headerHint = ''): number {
  const { value, text } = extractBaseNumber(raw, 0.5);
  if (value === null) return 0;

  const hasGramUnit = /(?:\d|\s)(?:g|克)(?![a-zA-Z])/i.test(text) && !/mg|毫克/i.test(text);
  const effectiveSalt = isSaltField || /(食鹽|食塩|鹽分|盐分|\bsalt\b)/i.test(text);

  if (effectiveSalt) {
    const isMg = /mg|毫克/i.test(text) || (!hasGramUnit && /mg|毫克/i.test(headerHint));
    const saltGrams = isMg ? value / 1000 : value;
    return Math.round(saltGrams * SALT_GRAM_TO_SODIUM_MG);
  }

  const headerHasGrams =
    /[(（]\s*(?:g|克)\s*[)）]/i.test(headerHint) && !/mg|毫克/i.test(headerHint);
  if (hasGramUnit || (headerHasGrams && value < 30)) {
    return Math.round(value * 1000);
  }
  return Math.round(value);
}

export function parseServingCell(raw: unknown): { label: string; grams: number } {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const g = Math.round(raw);
    return { label: `${g}g`, grams: g };
  }
  const text = cleanText(raw);
  if (!text) return { label: '1 份', grams: 100 };
  const numText = text.replace(/(\d),(\d{3})(?!\d)/g, '$1$2');

  const gramMatch = numText.match(/(\d+(?:\.\d+)?)\s*(ml|毫升|g|克)(?![a-zA-Z])/i);
  if (gramMatch) {
    const g = Math.max(1, Math.round(Number(gramMatch[1])));
    const isMl = /ml|毫升/i.test(gramMatch[2]);
    return {
      label: text.length <= 16 ? text : `${g}${isMl ? 'ml' : 'g'}`,
      grams: g,
    };
  }

  const bareNum = Number(numText);
  if (Number.isFinite(bareNum) && bareNum > 0) {
    const g = Math.max(1, Math.round(bareNum));
    return { label: `${g}g`, grams: g };
  }

  return { label: text.slice(0, 20), grams: 100 };
}

export function isMarkdownDividerRow(cells: unknown[]): boolean {
  const nonEmpty = cells.map(cleanText).filter(Boolean);
  if (nonEmpty.length === 0) return false;
  return nonEmpty.every((c) => /^:?-+:?$/.test(c));
}

export function splitCsvLine(line: string): string[] {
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
