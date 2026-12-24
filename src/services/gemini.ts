import { GoogleGenAI } from '@google/genai';
import { DateRangeStats } from '@/src/db/database';
import { SimpleChatMessage, trimChatHistory } from '@/src/domain/aiModelCatalog';
import {
  ParsedTableFoodItem,
  parseAiTableJsonText,
} from '@/src/domain/nutritionTableParser';
import { calculatePeriodEnergyBalance, WeightTrendPoint } from '@/src/services/tdee';
import { AppLanguage, DailyNutritionTarget, UserProfile } from '@/src/types/models';

const GEMINI_MODEL = 'gemini-4-hydrogen';

export interface AIFoodEstimateResult {
  name_tc: string;
  name_sc: string;
  name_en: string;
  brand_or_chain: string | null;
  serving_label: string;
  serving_grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
  confidence_note: string;
  ocr_basis_is_100g?: boolean;
  used_model?: string;
  fallback_from?: string;
}

const FOOD_NUTRITION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    name_tc: { type: 'string', description: 'Traditional Chinese (Hong Kong) food name' },
    name_sc: { type: 'string', description: 'Simplified Chinese food name' },
    name_en: { type: 'string', description: 'English food name' },
    brand_or_chain: {
      type: 'string',
      description: 'Brand or restaurant chain name if identifiable, otherwise empty string',
    },
    serving_label: { type: 'string', description: 'Serving label such as 1 碟 / 1 碗 / 1 包 / 1 支' },
    serving_grams: { type: 'number', description: 'Estimated weight or volume of 1 serving in grams' },
    calories: { type: 'number', description: 'Calories per serving in kcal' },
    protein: { type: 'number', description: 'Protein per serving in grams' },
    carbs: { type: 'number', description: 'Carbohydrates per serving in grams' },
    fat: { type: 'number', description: 'Fat per serving in grams' },
    fiber: { type: 'number', description: 'Dietary fiber per serving in grams' },
    sodium: { type: 'number', description: 'Sodium per serving in milligrams (mg)' },
    sugar: { type: 'number', description: 'Total sugar per serving in grams' },
    confidence_note: {
      type: 'string',
      description: 'Brief note on estimation assumptions (e.g. sauce/oil/portion) in Traditional Chinese',
    },
    ocr_basis_is_100g: {
      type: 'boolean',
      description: 'For nutrition label OCR: true if only per-100g/100ml was found and no net weight or serving size was visible',
    },
  },
  required: [
    'name_tc',
    'name_sc',
    'name_en',
    'serving_label',
    'serving_grams',
    'calories',
    'protein',
    'carbs',
    'fat',
    'fiber',
    'sodium',
    'sugar',
    'confidence_note',
  ],
};

function createClient(apiKey: string): GoogleGenAI {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('請先在「設定」頁面填入你的 Google Gemini API Key。');
  }
  return new GoogleGenAI({ apiKey: trimmed });
}

function parseFoodResult(rawText: string | null | undefined): AIFoodEstimateResult {
  if (!rawText) {
    throw new Error('AI 未返回有效內容，請重試。');
  }
  const cleanJson = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleanJson) as Record<string, unknown>;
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
    ocr_basis_is_100g:
      typeof parsed.ocr_basis_is_100g === 'boolean' ? parsed.ocr_basis_is_100g : undefined,
  };
}

const GEMINI_CONSERVATIVE_RULE = [
  '【減脂保守／悲觀偏高估算原則（約 85 分位，寧高勿低）】：',
  '- 當份量、烹調用油或醬汁存在合理區間時（例如 600–750 kcal），切勿取樂觀下限或中位數，請取區間偏高約第 80–85 百分位數值（例如約 725–735 kcal）。',
  '- 充分計入港式／中式外食的隱形用油、濃汁、肥肉／雞皮與偏大飯麵份量；熱量、脂肪、碳水、鈉與糖採保守偏高估算，蛋白質保持客觀寫實、不虛高。',
  '- 保持 Atwater 能量合理性（protein×4 + carbs×4 + fat×9 ≈ calories），並在 confidence_note 簡短標註「已按保守偏高估算（約 85 分位）」。',
].join('\n');

/**
 * 1. 拍照识别餐食（强制结构化返回完整 4+3 共 7 项营养）
 */
export async function analyzeMealPhoto(params: {
  apiKey: string;
  base64: string;
  mimeType?: string;
  userHint?: string;
}): Promise<AIFoodEstimateResult> {
  const client = createClient(params.apiKey);
  const prompt = [
    '你是一位熟悉香港茶餐廳、連鎖快餐、便利店與亞洲飲食的專業營養師。',
    '請識別這張餐點照片中的食物與份量，並估算整份餐點的完整「4+3」營養數據（熱量 kcal、蛋白質 g、碳水 g、脂肪 g、膳食纖維 g、鈉 mg、糖 g）。',
    GEMINI_CONSERVATIVE_RULE,
    params.userHint?.trim() ? `用戶補充說明：${params.userHint.trim()}` : '',
    '只返回符合 Schema 的純 JSON。',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: [
      {
        type: 'user_input',
        content: [
          { type: 'text', text: prompt },
          {
            type: 'image',
            data: params.base64,
            mime_type: (params.mimeType || 'image/jpeg') as 'image/jpeg',
          },
        ],
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: FOOD_NUTRITION_JSON_SCHEMA,
    },
  });

  return parseFoodResult(interaction.output_text);
}

/**
 * 2. 营养成分表拍照 OCR（适用于日本/香港进口食品扫不到条码时直接拍背面标签建档）
 */
export async function ocrNutritionLabel(params: {
  apiKey: string;
  base64: string;
  mimeType?: string;
  productHint?: string;
}): Promise<AIFoodEstimateResult> {
  const client = createClient(params.apiKey);
  const prompt = [
    '你是一位精準的食品包裝營養成分表 OCR 解析助手（熟悉香港、日本、台灣與歐美營養標籤）。',
    '請仔細讀取圖片中的營養成分表（Nutrition Facts / 栄養成分表示），同時務必掃描包裝上任何位置印有的「淨重 / Net Weight / 內容量 / 容量 (g/ml)」或「每份食用份量 (Serving Size)」。',
    '換算優先順序：',
    '1. 若用戶補充資訊中已指定實際克數／容量（例如 68g / 500ml），請一律按該克數由每 100g/ml 精準換算 7 項數據，並設 serving_grams 為該數字、ocr_basis_is_100g = false。',
    '2. 否則，若包裝上能讀到淨重或每份重量（例如 65g、330ml），即使營養表只印「每 100g / 100ml」，亦請自動乘以（實際克數 ÷ 100）輸出整份／整包 7 項營養，設 serving_grams 為偵測到的數字、ocr_basis_is_100g = false，並在 confidence_note 註明「已自動識別淨重 Xg 並換算」。',
    '3. 若圖片中完全找不到淨重或每份重量、僅有每 100g/100ml 數據，才以 serving_grams = 100、serving_label = "100g"（液體用 "100ml"）、ocr_basis_is_100g = true 輸出，並在 confidence_note 註明「未掃到包裝淨重，暫按每 100g/ml 輸出」。',
    '- 若日本標籤標示「食塩相当量 (g)」，請按 1g 食鹽 = 393mg 鈉精準換算為 sodium (mg)。',
    '- 若熱量單位為 kJ（千焦），請除以 4.184 換算為 kcal。',
    params.productHint?.trim() ? `用戶補充資訊：${params.productHint.trim()}` : '',
    '只返回符合 Schema 的純 JSON。',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: [
      {
        type: 'user_input',
        content: [
          { type: 'text', text: prompt },
          {
            type: 'image',
            data: params.base64,
            mime_type: (params.mimeType || 'image/jpeg') as 'image/jpeg',
          },
        ],
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: FOOD_NUTRITION_JSON_SCHEMA,
    },
  });

  return parseFoodResult(interaction.output_text);
}

/**
 * 3. 餐厅新品 / 外食文字 AI 估算（如「麥當勞新品脆辣雞腿飽」「大快活阿活咖喱牛腩飯走汁」）
 */
export async function estimateRestaurantDish(params: {
  apiKey: string;
  dishQuery: string;
}): Promise<AIFoodEstimateResult> {
  const client = createClient(params.apiKey);
  const prompt = [
    '你是一位熟悉香港本地連鎖餐廳（麥當勞 HK、大快活、大家樂、美心MX、譚仔三哥、譚仔、薩莉亞 HK、吉野家 HK、7-Eleven、OK便利店、茶餐廳）的專業營養師。',
    `請根據以下用戶輸入的菜品名稱，估算一份標準份量的完整「4+3」7 項營養數據：`,
    `菜品：${params.dishQuery.trim()}`,
    GEMINI_CONSERVATIVE_RULE,
    '若用戶有備註「走汁 / 少飯 / 走甜 / 走皮 / 不飲湯」等調整，請在保守基準上按實際減少量相應下調數值。',
    '只返回符合 Schema 的純 JSON。',
  ].join('\n');

  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: FOOD_NUTRITION_JSON_SCHEMA,
    },
  });

  return parseFoodResult(interaction.output_text);
}

/**
 * 4. AI 周期复盘与个性化减脂/增肌建议（温和、无羞耻感、数据驱动）
 */
export async function generatePeriodCoaching(params: {
  apiKey: string;
  profile: UserProfile;
  targets: DailyNutritionTarget;
  rangeStats: DateRangeStats;
  weightTrend: WeightTrendPoint[];
  language: AppLanguage;
}): Promise<string> {
  const client = createClient(params.apiKey);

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

  const energy = calculatePeriodEnergyBalance({
    dailyBreakdown: params.rangeStats.dailyBreakdown,
    startDate: params.rangeStats.startDate,
    endDate: params.rangeStats.endDate,
    baseTargetCalories: params.targets.base_calories,
    baseTdeeCalories: params.targets.tdee,
    workoutCalorieRatio: params.profile.workout_calorie_ratio,
  });

  const prompt = [
    '你是 BitePulse 的個人健康與減脂營養教練。風格要求：專業、溫和、絕不製造焦慮（No-Shame），給出具體可執行的香港日常飲食調整建議。注意：評估熱量是否超標時，必須以「含運動配額的動態日均目標」為準，切勿忽略運動消耗而誤判用戶超標。',
    langInstruction,
    '',
    '【用戶檔案與目標】',
    `- 目標類型：${params.profile.goal_type}（目前 ${params.profile.current_weight_kg} kg → 目標 ${params.profile.target_weight_kg} kg）`,
    `- 基礎 TDEE：${params.targets.tdee} kcal，基礎熱量目標：${params.targets.base_calories} kcal，含運動動態日均目標：${energy.avgDynamicTargetCalories} kcal`,
    `- 每日營養目標：蛋白質 ${params.targets.protein}g / 碳水 ${params.targets.carbs}g / 脂肪 ${params.targets.fat}g / 膳食纖維 ${params.targets.fiber}g / 鈉上限 ${params.targets.sodium}mg / 糖上限 ${params.targets.sugar}g`,
    '',
    `【統計區間：${params.rangeStats.startDate} 至 ${params.rangeStats.endDate}】`,
    `- 有效記錄天數：${params.rangeStats.loggedDays} 天（動態熱量達標 ${energy.onTargetDays}/${energy.loggedDays} 天）`,
    `- 日均攝取：${params.rangeStats.avgCalories} kcal vs 日均總消耗（含運動）：${energy.avgDailyBurnCalories} kcal`,
    `- 日均熱量缺口：${energy.avgDailyDeficitCalories} kcal，區間累計總缺口：${energy.totalDeficitCalories} kcal（約折合 ${energy.estimatedFatDeltaKg} kg 脂肪）`,
    `- 宏量均值：蛋白質 ${params.rangeStats.avgProtein}g、碳水 ${params.rangeStats.avgCarbs}g、脂肪 ${params.rangeStats.avgFat}g`,
    `- 關鍵健康指標均值：膳食纖維 ${params.rangeStats.avgFiber}g、鈉 ${params.rangeStats.avgSodium}mg、糖 ${params.rangeStats.avgSugar}g`,
    `- 高鈉預警天數（>2000mg）：${params.rangeStats.highSodiumDays} 天；高糖天數（>50g）：${params.rangeStats.highSugarDays} 天`,
    `- 運動記錄：${params.rangeStats.workoutDays} 天，累計消耗 ${params.rangeStats.totalWorkoutCalories} kcal`,
    `- 近期體重 7 日均線變化：${weightDelta} kg`,
    '',
    '請用簡潔分點輸出（總字數 250–380 字）：',
    '1. 本期做得最好的亮點（正向肯定）',
    '2. 最需要留意的 1–2 個關鍵瓶頸（例如蛋白質不足、高鈉水腫、纖維偏低或熱量缺口過大）',
    '3. 接下來 7 天的 3 條具體落地行動建議（結合香港外食/便利店場景更佳）',
  ].join('\n');

  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: prompt,
  });

  return interaction.output_text?.trim() || '暫時未能生成建議，請稍後重試。';
}

const FOOD_TABLE_ARRAY_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      brand: { type: 'string' },
      serving_label: { type: 'string' },
      serving_grams: { type: 'number' },
      calories: { type: 'number' },
      protein: { type: 'number' },
      carbs: { type: 'number' },
      fat: { type: 'number' },
      fiber: { type: 'number' },
      sodium: { type: 'number' },
      sugar: { type: 'number' },
    },
    required: ['name', 'calories', 'protein', 'carbs', 'fat'],
  },
};

export const TABLE_SCREENSHOT_EXTRACTION_PROMPT =
  '提取圖片中營養表格的每一列食物，只輸出純JSON陣列：[{"name":"","brand":"","serving_label":"1 份","serving_grams":100,"calories":0,"protein":0,"carbs":0,"fat":0,"fiber":0,"sodium":0,"sugar":0}]。保留圖中數字（食鹽g轉鈉mg，kJ轉kcal），若有單項與總計列則忽略總計列，勿輸出多餘文字。';

/**
 * 5. 極速表格截圖提取（僅做純表格提取，不作額外推理）
 */
export async function extractNutritionTableFromImage(params: {
  apiKey: string;
  base64: string;
  mimeType?: string;
}): Promise<ParsedTableFoodItem[]> {
  const client = createClient(params.apiKey);
  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: [
      {
        type: 'user_input',
        content: [
          { type: 'text', text: TABLE_SCREENSHOT_EXTRACTION_PROMPT },
          {
            type: 'image',
            data: params.base64,
            mime_type: (params.mimeType || 'image/jpeg') as 'image/jpeg',
          },
        ],
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: FOOD_TABLE_ARRAY_SCHEMA,
    },
  });

  return parseAiTableJsonText(interaction.output_text || '');
}

/**
 * 6. 基於上一版估算結果的輕量純文字微調（不重傳圖片，快速重算 7 項營養）
 */
export async function refineFoodEstimate(params: {
  apiKey: string;
  previousResult: AIFoodEstimateResult;
  userAdjustment: string;
}): Promise<AIFoodEstimateResult> {
  const client = createClient(params.apiKey);
  const prompt = [
    '你是熟悉香港飲食的專業營養師。請根據用戶的實際進食調整說明，修正以下原本的餐點營養估算 JSON。',
    `原本估算：${JSON.stringify({
      name_tc: params.previousResult.name_tc,
      brand_or_chain: params.previousResult.brand_or_chain,
      serving_label: params.previousResult.serving_label,
      serving_grams: params.previousResult.serving_grams,
      calories: params.previousResult.calories,
      protein: params.previousResult.protein,
      carbs: params.previousResult.carbs,
      fat: params.previousResult.fat,
      fiber: params.previousResult.fiber,
      sodium: params.previousResult.sodium,
      sugar: params.previousResult.sugar,
    })}`,
    `用戶調整說明：${params.userAdjustment.trim()}`,
    '請合理調整份量、熱量與各項營養（保持 Atwater 能量合理性，偏減脂保守估算），並在 confidence_note 簡短寫明已按用戶說明調整。只返回符合 Schema 的純 JSON。',
  ].join('\n');

  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: FOOD_NUTRITION_JSON_SCHEMA,
    },
  });

  return { ...parseFoodResult(interaction.output_text), used_model: GEMINI_MODEL };
}

/**
 * 7. 統計頁輕量 AI 隨身對話（簡短自然 1-3 句，低 Token 消耗）
 */
export async function chatWithNutritionCoach(params: {
  apiKey: string;
  contextSummary: string;
  history: SimpleChatMessage[];
  userMessage: string;
  language?: AppLanguage;
}): Promise<string> {
  const client = createClient(params.apiKey);
  const recent = trimChatHistory(params.history, 6)
    .map((m) => `${m.role === 'user' ? '用戶' : '教練'}：${m.content}`)
    .join('\n');

  const langHint =
    params.language === 'zh-CN'
      ? '请用亲切自然的日常聊天口吻（简体中文），每次只回答 1 到 3 句简短精准的话（不超过 110 字），绝不写长篇大论或条列清单。'
      : params.language === 'en'
      ? 'Reply in 1 to 3 short, friendly English sentences (under 65 words). No headers or bullet walls.'
      : '請用親切自然的日常聊天口吻（繁體中文），每次只回答 1 到 3 句簡短精準的話（不超過 110 字），絕不寫長篇大論或條列清單。';

  const prompt = [
    `你是 BitePulse 的隨身營養小助手。${langHint}`,
    `【用戶近期數據摘要】\n${params.contextSummary}`,
    recent ? `【近期對話】\n${recent}` : '',
    `用戶：${params.userMessage.trim()}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: prompt,
  });

  return interaction.output_text?.trim() || '暫時未能回覆，請再問一次。';
}
