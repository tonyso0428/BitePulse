/**
 * BitePulse 月度香港连锁餐厅新品 AI 自动巡检与质检管线
 * 运行方式：
 *   DASHSCOPE_API_KEY=sk-... node scripts/auto-update-menu.mjs
 * 特点：
 *   - 零外部依赖（Node 20+ 原生 fetch）
 *   - 调用阿里云百炼通义千问（支持联网搜索 enable_search）
 *   - 内置能量守恒校验（4P + 4C + 9F ≈ kcal）与极值拦截，防止脏数据污染主库
 *   - 自动去重并递增 data/packs/manifest.json 版本号，供 App 端静默热更新
 */
import fs from 'node:fs';
import path from 'node:path';

const API_KEY = process.env.DASHSCOPE_API_KEY?.trim();
const BASE_URL = (
  process.env.DASHSCOPE_BASE_URL || 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1'
).replace(/\/+$/, '');
const MODEL = process.env.DASHSCOPE_MODEL || 'qwen3.8-flash';

const PACKS_DIR = path.resolve(process.cwd(), 'data', 'packs');
const MANIFEST_PATH = path.join(PACKS_DIR, 'manifest.json');
const MONTHLY_PACK_PATH = path.join(PACKS_DIR, 'pack_monthly_new.json');

const TARGET_BRANDS = [
  '麥當勞 HK',
  '大快活',
  '大家樂',
  '美心MX',
  '譚仔三哥',
  '壽司郎 HK',
  '7-Eleven HK',
];

function validateItem(item) {
  if (!item || typeof item !== 'object') return false;
  if (!item.name_tc || !item.brand_or_chain) return false;

  const cal = Number(item.calories);
  const p = Number(item.protein);
  const c = Number(item.carbs);
  const f = Number(item.fat);
  const fiber = Number(item.fiber ?? 0);
  const sodium = Number(item.sodium ?? 0);
  const sugar = Number(item.sugar ?? 0);
  const grams = Number(item.serving_grams ?? 0);

  if ([cal, p, c, f, fiber, sodium, sugar, grams].some((v) => !Number.isFinite(v) || v < 0)) {
    return false;
  }
  if (grams <= 0 || cal > 3000 || sodium > 8000 || sugar > c + 5) {
    return false;
  }

  // 能量守恒校验：4P + 4C + 9F 与标称热量误差不超过 25% 或 120 kcal
  const macroCalories = 4 * p + 4 * c + 9 * f;
  const diff = Math.abs(cal - macroCalories);
  const tolerance = Math.max(120, cal * 0.25);
  if (diff > tolerance) {
    return false;
  }

  return true;
}

function slugifyId(brand, nameEn, fallbackIdx) {
  const clean = `${brand}-${nameEn}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `hk-auto-${clean || `item-${Date.now()}-${fallbackIdx}`}`;
}

async function fetchMonthlyNewItems() {
  if (!API_KEY) {
    throw new Error('Missing DASHSCOPE_API_KEY environment variable.');
  }

  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const prompt = [
    `現在是 ${ym}。請搜尋並整理近期香港以下連鎖餐廳與便利店最新推出的限定新品或人氣新菜式：`,
    TARGET_BRANDS.join('、'),
    '',
    '請挑選 5 至 10 款真實存在的近期新品，估算每份的完整「4+3」七項營養數據（熱量 kcal、蛋白質 g、碳水 g、脂肪 g、膳食纖維 g、鈉 mg、糖 g），並嚴格滿足能量守恆（4*protein + 4*carbs + 9*fat ≈ calories）。',
    '只返回一個純 JSON 陣列（不要 Markdown 代碼塊），每個物件格式如下：',
    '[{"name_tc":"...","name_sc":"...","name_en":"...","brand_or_chain":"...","category":"...","serving_label":"1 份","serving_grams":250,"calories":480,"protein":24,"carbs":52,"fat":19,"fiber":3.0,"sodium":980,"sugar":6.0,"source_ref":"AI Monthly Menu Sync"}]',
  ].join('\n');

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      enable_search: true,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`DashScope API Error (${res.status}): ${JSON.stringify(data)}`);
  }

  const content = data?.choices?.[0]?.message?.content;
  const text = typeof content === 'string' ? content : '';
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start === -1 || end <= start) {
    throw new Error('Model response did not contain a valid JSON array.');
  }

  return JSON.parse(text.slice(start, end + 1));
}

async function main() {
  const existing = JSON.parse(fs.readFileSync(MONTHLY_PACK_PATH, 'utf8'));
  const existingNames = new Set(existing.map((i) => `${i.brand_or_chain}::${i.name_tc}`));

  const candidates = await fetchMonthlyNewItems();
  const accepted = [];

  candidates.forEach((raw, idx) => {
    if (!validateItem(raw)) {
      console.log(`[SKIP - failed validation] ${raw?.name_tc ?? 'unknown'}`);
      return;
    }
    const dedupKey = `${raw.brand_or_chain}::${raw.name_tc}`;
    if (existingNames.has(dedupKey)) {
      console.log(`[SKIP - duplicate] ${dedupKey}`);
      return;
    }

    existingNames.add(dedupKey);
    accepted.push({
      id: slugifyId(raw.brand_or_chain, raw.name_en || raw.name_tc, idx),
      name_tc: String(raw.name_tc).trim(),
      name_sc: String(raw.name_sc || raw.name_tc).trim(),
      name_en: String(raw.name_en || raw.name_tc).trim(),
      brand_or_chain: String(raw.brand_or_chain).trim(),
      category: String(raw.category || '期間限定新品').trim(),
      serving_label: String(raw.serving_label || '1 份').trim(),
      serving_grams: Math.round(Number(raw.serving_grams)),
      calories: Math.round(Number(raw.calories)),
      protein: Math.round(Number(raw.protein) * 10) / 10,
      carbs: Math.round(Number(raw.carbs) * 10) / 10,
      fat: Math.round(Number(raw.fat) * 10) / 10,
      fiber: Math.round(Number(raw.fiber ?? 0) * 10) / 10,
      sodium: Math.round(Number(raw.sodium ?? 0)),
      sugar: Math.round(Number(raw.sugar ?? 0) * 10) / 10,
      confidence_tier: 'L3',
      source_ref: String(raw.source_ref || 'AI Monthly Menu Sync'),
    });
  });

  if (accepted.length === 0) {
    console.log('No new valid items discovered this cycle.');
    return;
  }

  const merged = [...existing, ...accepted];
  fs.writeFileSync(MONTHLY_PACK_PATH, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  manifest.updated_at = new Date().toISOString();
  const targetPack = manifest.packs.find((p) => p.id === 'pack_monthly_new');
  if (targetPack) {
    targetPack.version += 1;
  }
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(`Added ${accepted.length} new items. Updated manifest version to ${targetPack?.version}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
