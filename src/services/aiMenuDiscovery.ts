import { DataPackFoodInput, getFoodNamesByBrand } from '@/src/db/database';
import { resolveAIConfig } from '@/src/services/ai';
import { normalizeSearchKey } from '@/src/services/search';
import { ConfidenceTier, UserProfile } from '@/src/types/models';

export interface DiscoveredMenuItem extends DataPackFoodInput {
  isDuplicate: boolean;
}

export const DISCOVERY_HK_CHAINS = [
  '麥當勞 HK',
  'KFC HK',
  '大家樂',
  '大快活',
  '美心MX',
  '譚仔三哥',
  '譚仔雲南米線',
  '壽司郎 HK',
  '元氣壽司',
  '吉野家 HK',
  'Subway HK',
  'Mos Burger HK',
  'Pizza Hut HK',
  'Starbucks HK',
  '霸王茶姬',
  '喜茶',
  '7-Eleven',
  'OK便利店',
];

const AI_SOP_RULES = `
你是 BitePulse 香港營養資料研究員，必須嚴格遵守《AI 香港連鎖新品發掘與營養推敲 SOP》：
1. 【近 60 天真新品鐵律】：請務必透過即時聯網搜尋，只找出該品牌近 2 個月內在香港真實推出或正熱賣的「期間限定 / IP聯乘 / 季節新品 / 新系列單品」，嚴禁回傳經典常駐老菜單！
2. 【嚴格避開已有清單】：下方會提供本機資料庫已收錄的該品牌菜名，凡是完全相同、僅繁簡差異或只是該單品加配飲品的套餐，一律跳過不要輸出。
3. 【分級營養推敲法】：
   - Tier 1（麥當勞/Subway/Starbucks/便利店）：優先引用香港官網營養表，若為走醬/雙層/加醬變體則用「官方基準 ± 增量配料」精準加減（標 L1 或 L2）。
   - Tier 2（KFC/大家樂/大快活/美心/譚仔/壽司郎/吉野家）：先對照香港營養師專欄卡路里，再依烹調方式（油炸/焗烤/清湯/濃汁焗飯）反推 7 項營養（標 L2）。
   - Tier 3（剛上市數日新品）：用「基底碳水 + 主蛋白 + 芝士配料 + 醬汁糖漿」四層食材拆解相加（標 L3）。
   - 【無官方數據時採減脂保守偏高原則】：對於 Tier 2 / Tier 3 推算菜品，若熱量存在合理區間（如 600–750 kcal），請取偏高約 85 分位數值（如 ~730 kcal），充分計入烹調油與醬汁，切勿樂觀低估；蛋白質維持客觀寫實。
4. 【Atwater 能量守恆強制自檢】：必須滿足 |protein*4 + carbs*4 + fat*9 - calories| <= 15%，且 sugar <= carbs、fiber <= carbs。
5. 【輸出格式】：只輸出純 JSON 陣列（3–8 款最具代表性的單品），不要任何 Markdown 代碼塊或解說文字。每筆欄位：
   name_tc, name_sc, name_en, category, serving_label, serving_grams, calories, protein, carbs, fat, fiber, sodium, sugar, confidence_tier ("L1"|"L2"|"L3"), source_ref ("YYYY-MM 活動名 (來源)")
`.trim();

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || Math.random().toString(36).slice(2, 8);
}

function normName(s: string): string {
  return normalizeSearchKey(s).replace(/[\s()（）【】[\]·\-_/.,，。!！?？]/g, '');
}

function extractJsonArray(rawText: string): Array<Record<string, unknown>> {
  let clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = clean.indexOf('[');
  const end = clean.lastIndexOf(']');
  if (start !== -1 && end > start) {
    clean = clean.slice(start, end + 1);
  }
  const parsed = JSON.parse(clean);
  if (!Array.isArray(parsed)) {
    throw new Error('AI 未返回有效的新品清單格式，請重試。');
  }
  return parsed as Array<Record<string, unknown>>;
}

/**
 * 透過已設定的 AI 引擎（阿里雲百煉 / 親友中轉自動開啟 enable_search: true 聯網搜尋）
 * 針對指定香港連鎖餐廳發掘近 2 個月真實新品，並與本機 SQLite 做四重去重與 Atwater 校驗
 */
export async function discoverLatestMenuWithAI(
  profile: UserProfile | null,
  brand: string
): Promise<DiscoveredMenuItem[]> {
  const cfg = resolveAIConfig(profile);
  if (!cfg.apiKey) {
    throw new Error('請先前往「個人 → AI 營養引擎設定」配置阿里雲百煉 API Key 或親友邀請碼。');
  }
  if (cfg.provider === 'gemini') {
    throw new Error('目前 AI 聯網新品搜尋優先支援阿里雲百煉（香港直連）與親友邀請碼模式，請切換至百煉引擎。');
  }

  const existingRows = await getFoodNamesByBrand(brand);
  const existingNormSet = new Set<string>();
  for (const row of existingRows) {
    if (row.name_tc) existingNormSet.add(normName(row.name_tc));
    if (row.name_sc) existingNormSet.add(normName(row.name_sc));
  }

  const existingSample = existingRows
    .slice(0, 80)
    .map((r) => r.name_tc)
    .join('、');

  const todayStr = new Date().toISOString().slice(0, 10);
  const userPrompt = [
    `今天日期：${todayStr}`,
    `目標香港連鎖餐廳：${brand}`,
    `請聯網搜尋「${brand}」在香港近 2 個月內最新推出的期間限定／聯乘／季節新品單品（3–8 款）。`,
    existingSample
      ? `本機資料庫已收錄以下菜名，請務必跳過重複項：${existingSample}`
      : '本機資料庫目前尚未收錄此品牌新品。',
    '嚴格按 SOP 輸出純 JSON 陣列。',
  ].join('\n');

  const endpoint = `${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const requestBody: Record<string, unknown> = {
    model: cfg.model,
    temperature: 0.2,
    messages: [
      { role: 'system', content: AI_SOP_RULES },
      { role: 'user', content: userPrompt },
    ],
  };

  // 阿里雲百煉 & 親友中轉原生支援聯網搜尋，避免模型靠舊訓練記憶瞎編
  if (cfg.provider.startsWith('qwen') || cfg.provider === 'invite_proxy') {
    requestBody.enable_search = true;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(requestBody),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`AI 聯網搜尋失敗 (HTTP ${res.status})：${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content?.trim();
  if (!rawContent) {
    throw new Error('AI 未返回內容，請稍後重試。');
  }

  const rawItems = extractJsonArray(rawContent);
  const monthTag = todayStr.slice(0, 7).replace('-', '');
  const seenInBatch = new Set<string>();
  const results: DiscoveredMenuItem[] = [];

  const num = (v: unknown, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : fallback;
  };

  for (const r of rawItems) {
    const nameTc = String(r.name_tc || r.name_sc || '').trim();
    if (!nameTc) continue;
    const nameSc = String(r.name_sc || nameTc).trim();
    const nameEn = String(r.name_en || nameTc).trim();

    const normTc = normName(nameTc);
    if (seenInBatch.has(normTc)) continue;
    seenInBatch.add(normTc);

    const protein = num(r.protein, 0);
    const carbs = num(r.carbs, 0);
    const fat = num(r.fat, 0);
    let calories = Math.round(num(r.calories, 0));

    // Atwater 能量守恆硬校驗：偏差超過 18% 自動依三大營養素重算防幻覺
    const atwaterKcal = Math.round(protein * 4 + carbs * 4 + fat * 9);
    if (atwaterKcal > 20 && (calories <= 0 || Math.abs(atwaterKcal - calories) / atwaterKcal > 0.18)) {
      calories = atwaterKcal;
    }

    const fiber = Math.min(carbs, num(r.fiber, 0));
    const sugar = Math.min(carbs, num(r.sugar, 0));
    const sodium = Math.min(4500, Math.round(num(r.sodium, 0)));

    // 檢查是否與本機 SQLite 已有條目重複（名稱歸一化或高度相似 + 熱量相近）
    const isDuplicate =
      existingNormSet.has(normTc) ||
      existingNormSet.has(normName(nameSc)) ||
      existingRows.some((ex) => {
        const exNorm = normName(ex.name_tc);
        const nameOverlap = exNorm.includes(normTc) || normTc.includes(exNorm);
        const kcalClose = Math.abs(ex.calories - calories) <= Math.max(25, calories * 0.08);
        return nameOverlap && kcalClose;
      });

    const tierRaw = String(r.confidence_tier || 'L3').toUpperCase();
    const confidenceTier: ConfidenceTier =
      tierRaw === 'L1' || tierRaw === 'L2' ? tierRaw : 'L3';

    results.push({
      id: `hk-ai-${slugify(brand)}-${slugify(nameEn)}-${monthTag}`,
      name_tc: nameTc,
      name_sc: nameSc,
      name_en: nameEn,
      brand_or_chain: brand,
      category: String(r.category || '期間限定新品'),
      serving_label: String(r.serving_label || '1 份'),
      serving_grams: Math.max(20, Math.round(num(r.serving_grams, 180))),
      calories,
      protein,
      carbs,
      fat,
      fiber,
      sodium,
      sugar,
      confidence_tier: confidenceTier,
      source_ref: String(r.source_ref || `${todayStr.slice(0, 7)} AI 聯網巡檢`),
      source: 'ai_estimate',
      isDuplicate,
    });
  }

  return results;
}
