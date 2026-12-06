import { DateRangeStats } from '@/src/db/database';
import {
  AIFoodEstimateResult,
  analyzeMealPhoto as geminiAnalyzeMealPhoto,
  estimateRestaurantDish as geminiEstimateRestaurantDish,
  generatePeriodCoaching as geminiGeneratePeriodCoaching,
  ocrNutritionLabel as geminiOcrNutritionLabel,
} from '@/src/services/gemini';
import { WeightTrendPoint } from '@/src/services/tdee';
import { AIProvider, AppLanguage, DailyNutritionTarget, UserProfile } from '@/src/types/models';

export type { AIFoodEstimateResult };

export interface ResolvedAIConfig {
  provider: AIProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export const AI_PROVIDER_PRESETS: Record<
  AIProvider,
  { label: string; baseUrl: string; defaultModel: string; hint: string }
> = {
  invite_proxy: {
    label: '親友邀請碼（免配 Key）',
    baseUrl: '',
    defaultModel: 'qwen3.8-flash',
    hint: '透過 Cloudflare Worker 中轉代理，貼上朋友給你的邀請字串即可免註冊使用（每日限額）',
  },
  qwen_intl: {
    label: '阿里雲百煉（國際站）',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-flash',
    hint: '新加坡地域（ap-southeast-1），推薦模型 qwen3.8-flash',
  },
  qwen_hk: {
    label: '阿里雲百煉（香港地域）',
    baseUrl: 'https://cn-hongkong.dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-flash',
    hint: '中國香港地域（cn-hongkong），推薦模型 qwen3.8-flash',
  },
  qwen_cn: {
    label: '阿里雲百煉（中國內地）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-flash',
    hint: '中國站北京地域（cn-beijing），推薦模型 qwen3.8-flash',
  },
  custom_openai: {
    label: '自訂 OpenAI 相容',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'qwen/qwen3.8-flash',
    hint: '支援任意 OpenAI Chat Completions 相容視覺介面',
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: '',
    defaultModel: 'gemini-4-hydrogen',
    hint: '需處於 Google AI Studio 官方支援地區',
  },
};

export function resolveAIConfig(profile: UserProfile | null): ResolvedAIConfig {
  const provider: AIProvider = profile?.ai_provider ?? 'qwen_intl';
  const preset = AI_PROVIDER_PRESETS[provider] ?? AI_PROVIDER_PRESETS.qwen_intl;
  const apiKey =
    (profile?.ai_api_key?.trim() || (provider === 'gemini' ? profile?.gemini_api_key?.trim() : '')) ??
    '';
  const rawBaseUrl =
    provider === 'gemini'
      ? ''
      : profile?.ai_base_url?.trim() || preset.baseUrl;
  const baseUrl =
    provider === 'invite_proxy' && rawBaseUrl && !/\/v1\/?$/i.test(rawBaseUrl)
      ? `${rawBaseUrl.replace(/\/+$/, '')}/v1`
      : rawBaseUrl;
  const model = profile?.ai_model?.trim() || preset.defaultModel;

  return { provider, apiKey, baseUrl, model };
}

export function hasConfiguredAIKey(profile: UserProfile | null): boolean {
  const cfg = resolveAIConfig(profile);
  if (cfg.provider === 'invite_proxy') {
    return cfg.apiKey.length > 0 && cfg.baseUrl.length > 0;
  }
  return cfg.apiKey.length > 0;
}

const JSON_FORMAT_SPEC = `
請嚴格只返回一個合法的 JSON 物件，不要任何 Markdown 代碼塊或額外文字，欄位如下：
{
  "name_tc": "繁體中文菜名（香港用語）",
  "name_sc": "简体中文菜名",
  "name_en": "English food name",
  "brand_or_chain": "品牌或連鎖餐廳名（若無則為空字串）",
  "serving_label": "每份單位（如 1 碟 / 1 碗 / 1 包 / 1 支）",
  "serving_grams": 350,
  "calories": 580,
  "protein": 28,
  "carbs": 72,
  "fat": 18,
  "fiber": 4.2,
  "sodium": 1250,
  "sugar": 6.5,
  "confidence_note": "簡短說明估算假設（如醬汁、用油或份量）"
}`.trim();

function extractJsonObject(rawText: string): AIFoodEstimateResult {
  let clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    clean = clean.slice(firstBrace, lastBrace + 1);
  }

  const parsed = JSON.parse(clean) as Record<string, unknown>;
  const num = (v: unknown, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : fallback;
  };

  return {
    name_tc: String(parsed.name_tc || parsed.name_sc || 'AI 估算餐點'),
    name_sc: String(parsed.name_sc || parsed.name_tc || 'AI 估算餐点'),
    name_en: String(parsed.name_en || parsed.name_tc || 'AI Estimated Meal'),
    brand_or_chain: parsed.brand_or_chain ? String(parsed.brand_or_chain).trim() || null : null,
    serving_label: String(parsed.serving_label || '1 份'),
    serving_grams: Math.max(1, Math.round(num(parsed.serving_grams, 100))),
    calories: Math.round(num(parsed.calories, 0)),
    protein: num(parsed.protein, 0),
    carbs: num(parsed.carbs, 0),
    fat: num(parsed.fat, 0),
    fiber: num(parsed.fiber, 0),
    sodium: Math.round(num(parsed.sodium, 0)),
    sugar: num(parsed.sugar, 0),
    confidence_note: String(parsed.confidence_note || 'AI 估算結果，建議按實際份量微調'),
  };
}

interface OpenAIChatResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    message?: string;
    code?: string;
  };
}

async function callOpenAICompatible(params: {
  config: ResolvedAIConfig;
  prompt: string;
  imageBase64?: string;
  imageMime?: string;
  expectJson?: boolean;
}): Promise<string> {
  const { config, prompt, imageBase64, imageMime = 'image/jpeg' } = params;
  if (!config.apiKey) {
    throw new Error('請先在「設定」頁面填入你的 AI API Key。');
  }

  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const userContent = imageBase64
    ? [
        {
          type: 'image_url',
          image_url: {
            url: `data:${imageMime};base64,${imageBase64}`,
            detail: 'high',
          },
        },
        {
          type: 'text',
          text: prompt,
        },
      ]
    : prompt;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      messages: [
        {
          role: 'user',
          content: userContent,
        },
      ],
    }),
  });

  const data = (await response.json()) as OpenAIChatResponse;
  if (!response.ok) {
    const errDetail = data.error?.message || `HTTP ${response.status}`;
    throw new Error(`AI 請求失敗：${errDetail}`);
  }

  const rawContent = data.choices?.[0]?.message?.content;
  if (typeof rawContent === 'string') {
    return rawContent;
  }
  if (Array.isArray(rawContent)) {
    return rawContent.map((part) => part.text ?? '').join('\n');
  }

  throw new Error('AI 未返回有效內容，請重試。');
}

const CONSERVATIVE_ESTIMATION_RULE = [
  '【減脂保守／悲觀偏高估算原則（約 85 分位，寧高勿低）】：',
  '- 減脂與體重管理最忌低估熱量。當份量、用油或醬汁存在合理區間時（例如 600–750 kcal），切勿取樂觀下限或中位數，請取區間偏高約第 80–85 百分位數值（例如約 725–735 kcal）。',
  '- 請充分計入港式茶餐廳／中式外食常見的隱形烹調油（拉油、炒油、芡汁）、濃醬、肥肉／雞皮與偏大飯麵份量；熱量、脂肪、碳水、鈉與糖採用保守偏高估算，蛋白質則保持客觀寫實、切勿虛高。',
  '- 保持 Atwater 能量合理性（protein×4 + carbs×4 + fat×9 ≈ calories），並在 confidence_note 簡短標註「已按保守偏高估算（約 85 分位）」。',
].join('\n');

export async function analyzeMealPhotoUnified(params: {
  profile: UserProfile | null;
  base64: string;
  mimeType?: string;
  userHint?: string;
}): Promise<AIFoodEstimateResult> {
  const config = resolveAIConfig(params.profile);
  if (config.provider === 'gemini') {
    return geminiAnalyzeMealPhoto({
      apiKey: config.apiKey,
      base64: params.base64,
      mimeType: params.mimeType,
      userHint: params.userHint,
    });
  }

  const prompt = [
    '你是一位熟悉香港茶餐廳、連鎖快餐、便利店與亞洲飲食的專業營養師。',
    '請識別這張餐點照片中的食物與份量，並估算整份餐點的完整「4+3」營養數據（熱量 kcal、蛋白質 g、碳水 g、脂肪 g、膳食纖維 g、鈉 mg、糖 g）。',
    CONSERVATIVE_ESTIMATION_RULE,
    params.userHint?.trim() ? `用戶補充說明：${params.userHint.trim()}` : '',
    JSON_FORMAT_SPEC,
  ]
    .filter(Boolean)
    .join('\n');

  const raw = await callOpenAICompatible({
    config,
    prompt,
    imageBase64: params.base64,
    imageMime: params.mimeType,
    expectJson: true,
  });
  return extractJsonObject(raw);
}

export async function ocrNutritionLabelUnified(params: {
  profile: UserProfile | null;
  base64: string;
  mimeType?: string;
  productHint?: string;
}): Promise<AIFoodEstimateResult> {
  const config = resolveAIConfig(params.profile);
  if (config.provider === 'gemini') {
    return geminiOcrNutritionLabel({
      apiKey: config.apiKey,
      base64: params.base64,
      mimeType: params.mimeType,
      productHint: params.productHint,
    });
  }

  const prompt = [
    '你是一位精準的食品包裝營養成分表 OCR 解析助手（熟悉香港、日本、台灣與歐美營養標籤）。',
    '請讀取圖片中的營養成分表（Nutrition Facts / 栄養成分表示），提取產品名稱、品牌、每份規格（serving_label 與 serving_grams）及「每份」的 7 項營養數據。',
    '- 若日本標籤標示「食塩相当量 (g)」，請按 1g 食鹽 = 393mg 鈉換算為 sodium (mg)。',
    '- 若熱量單位為 kJ，請除以 4.184 換算為 kcal。',
    '- 若標籤只列出每 100g 且無淨重，請設 serving_grams=100, serving_label="100g"。',
    params.productHint?.trim() ? `用戶補充資訊：${params.productHint.trim()}` : '',
    JSON_FORMAT_SPEC,
  ]
    .filter(Boolean)
    .join('\n');

  const raw = await callOpenAICompatible({
    config,
    prompt,
    imageBase64: params.base64,
    imageMime: params.mimeType,
    expectJson: true,
  });
  return extractJsonObject(raw);
}

export async function estimateRestaurantDishUnified(params: {
  profile: UserProfile | null;
  dishQuery: string;
}): Promise<AIFoodEstimateResult> {
  const config = resolveAIConfig(params.profile);
  if (config.provider === 'gemini') {
    return geminiEstimateRestaurantDish({
      apiKey: config.apiKey,
      dishQuery: params.dishQuery,
    });
  }

  const prompt = [
    '你是一位熟悉香港本地連鎖餐廳（麥當勞 HK、大快活、大家樂、美心MX、譚仔三哥、譚仔、薩莉亞 HK、吉野家 HK、7-Eleven、OK便利店、茶餐廳）的專業營養師。',
    `請根據以下菜品名稱，估算一份標準份量的完整「4+3」7 項營養數據：`,
    `菜品：${params.dishQuery.trim()}`,
    CONSERVATIVE_ESTIMATION_RULE,
    '若用戶明確備註「走汁 / 少飯 / 走甜 / 走皮 / 不飲湯」，請在保守基準上按實際減少的醬汁／飯量相應下調數值。',
    JSON_FORMAT_SPEC,
  ].join('\n');

  const raw = await callOpenAICompatible({
    config,
    prompt,
    expectJson: true,
  });
  return extractJsonObject(raw);
}

export async function generatePeriodCoachingUnified(params: {
  profile: UserProfile;
  targets: DailyNutritionTarget;
  rangeStats: DateRangeStats;
  weightTrend: WeightTrendPoint[];
  language: AppLanguage;
}): Promise<string> {
  const config = resolveAIConfig(params.profile);
  if (config.provider === 'gemini') {
    return geminiGeneratePeriodCoaching({
      apiKey: config.apiKey,
      profile: params.profile,
      targets: params.targets,
      rangeStats: params.rangeStats,
      weightTrend: params.weightTrend,
      language: params.language,
    });
  }

  const langInstruction =
    params.language === 'zh-CN'
      ? '请使用简体中文回复。'
      : params.language === 'en'
      ? 'Please reply in clear, friendly English.'
      : '請使用自然親切的繁體中文（香港日常用語）回覆。';

  const recentWeights = params.weightTrend.slice(-14);
  const weightDelta =
    recentWeights.length >= 2
      ? (
          recentWeights[recentWeights.length - 1].moving_avg_7d -
          recentWeights[0].moving_avg_7d
        ).toFixed(2)
      : '暫無足夠數據';

  const prompt = [
    '你是 BitePulse 的個人健康與減脂營養教練。風格要求：專業、溫和、絕不製造焦慮（No-Shame），給出具體可執行的香港日常飲食調整建議。',
    langInstruction,
    '',
    '【用戶檔案與目標】',
    `- 目標類型：${params.profile.goal_type}（目前 ${params.profile.current_weight_kg} kg → 目標 ${params.profile.target_weight_kg} kg）`,
    `- 估算 TDEE：${params.targets.tdee} kcal，每日基準熱量目標：${params.targets.base_calories} kcal`,
    `- 每日目標：蛋白質 ${params.targets.protein}g / 碳水 ${params.targets.carbs}g / 脂肪 ${params.targets.fat}g / 纖維 ${params.targets.fiber}g / 鈉上限 ${params.targets.sodium}mg / 糖上限 ${params.targets.sugar}g`,
    '',
    `【統計區間：${params.rangeStats.startDate} 至 ${params.rangeStats.endDate}】`,
    `- 有效記錄天數：${params.rangeStats.loggedDays} 天`,
    `- 日均攝取：${params.rangeStats.avgCalories} kcal（蛋白質 ${params.rangeStats.avgProtein}g、碳水 ${params.rangeStats.avgCarbs}g、脂肪 ${params.rangeStats.avgFat}g）`,
    `- 關鍵指標均值：纖維 ${params.rangeStats.avgFiber}g、鈉 ${params.rangeStats.avgSodium}mg、糖 ${params.rangeStats.avgSugar}g`,
    `- 高鈉預警天數（>2000mg）：${params.rangeStats.highSodiumDays} 天；高糖天數（>50g）：${params.rangeStats.highSugarDays} 天`,
    `- 運動記錄：${params.rangeStats.workoutDays} 天，累計消耗 ${params.rangeStats.totalWorkoutCalories} kcal`,
    `- 近期體重 7 日均線變化：${weightDelta} kg`,
    '',
    '請用簡潔分點輸出（250–380 字）：',
    '1. 本期做得最好的亮點（正向肯定）',
    '2. 最需要留意的 1–2 個關鍵瓶頸',
    '3. 接下來 7 天的 3 條具體落地行動建議（結合香港外食/便利店場景更佳）',
  ].join('\n');

  const raw = await callOpenAICompatible({
    config,
    prompt,
  });
  return raw.trim();
}
