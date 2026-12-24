import { DateRangeStats } from '@/src/db/database';
import {
  AITaskType,
  buildModelWaterfall,
  classifyDashScopeError,
  getModelCapability,
  parseDashScopeSseText,
  SimpleChatMessage,
  trimChatHistory,
} from '@/src/domain/aiModelCatalog';
import {
  ParsedTableFoodItem,
  parseAiTableJsonText,
} from '@/src/domain/nutritionTableParser';
import {
  AIFoodEstimateResult,
  analyzeMealPhoto as geminiAnalyzeMealPhoto,
  chatWithNutritionCoach as geminiChatWithNutritionCoach,
  estimateRestaurantDish as geminiEstimateRestaurantDish,
  extractNutritionTableFromImage as geminiExtractNutritionTableFromImage,
  generatePeriodCoaching as geminiGeneratePeriodCoaching,
  ocrNutritionLabel as geminiOcrNutritionLabel,
  refineFoodEstimate as geminiRefineFoodEstimate,
  TABLE_SCREENSHOT_EXTRACTION_PROMPT,
} from '@/src/services/gemini';
import { calculatePeriodEnergyBalance, WeightTrendPoint } from '@/src/services/tdee';
import { AIProvider, AppLanguage, DailyNutritionTarget, UserProfile } from '@/src/types/models';

export type { AIFoodEstimateResult };

export type AIScanDepth = 'fast' | 'balanced' | 'deep';

export interface AIScanDepthConfig {
  id: AIScanDepth;
  label: string;
  shortLabel: string;
  enableThinking: boolean;
  thinkingBudget?: number;
  imageDetail: 'low' | 'auto' | 'high';
  hint: string;
}

export const AI_SCAN_DEPTH_PRESETS: Record<AIScanDepth, AIScanDepthConfig> = {
  fast: {
    id: 'fast',
    label: '⚡ 極速省流',
    shortLabel: '極速省流',
    enableThinking: false,
    imageDetail: 'low',
    hint: '關閉深度思考 · 精簡提示詞 · 最省 Token（適合蘋果、雞蛋、單一食物）',
  },
  balanced: {
    id: 'balanced',
    label: '⚖️ 標準均衡',
    shortLabel: '標準均衡',
    enableThinking: false,
    imageDetail: 'auto',
    hint: '關閉深度思考 · 標準香港飲食提示詞（適合一般單碟飯麵／快餐）',
  },
  deep: {
    id: 'deep',
    label: '🧠 深度推理',
    shortLabel: '深度推理',
    enableThinking: true,
    thinkingBudget: 1024,
    imageDetail: 'high',
    hint: '開啟深度思考 · 逐項食材與隱形油醬拆解（適合複雜拼盤／茶餐廳多菜）',
  },
};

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

const COMPACT_JSON_SPEC =
  '只輸出純JSON物件（無Markdown），含欄位: name_tc, name_sc, name_en, brand_or_chain, serving_label, serving_grams, calories, protein, carbs, fat, fiber, sodium, sugar, confidence_note, ocr_basis_is_100g(布林)。';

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
  "confidence_note": "簡短說明估算假設（如醬汁、用油或份量）",
  "ocr_basis_is_100g": false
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
    ocr_basis_is_100g:
      typeof parsed.ocr_basis_is_100g === 'boolean' ? parsed.ocr_basis_is_100g : undefined,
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

function isDashScopeWaterfallProvider(provider: AIProvider): boolean {
  return (
    provider === 'qwen_intl' ||
    provider === 'qwen_hk' ||
    provider === 'qwen_cn' ||
    provider === 'invite_proxy'
  );
}

export interface AIWaterfallOptions {
  modelSelection?: string;
  exhaustedModels?: readonly string[];
  onModelExhausted?: (modelId: string) => void;
}

interface OpenAICallOutcome {
  text: string;
  usedModel: string;
  fallbackFrom?: string;
}

async function callOpenAICompatible(params: {
  config: ResolvedAIConfig;
  taskType: AITaskType;
  prompt?: string;
  messages?: Array<{ role: 'system' | 'user' | 'assistant'; content: unknown }>;
  imageBase64?: string;
  imageMime?: string;
  expectJson?: boolean;
  scanDepth?: AIScanDepth;
  imageDetailOverride?: 'low' | 'auto' | 'high';
  maxTokens?: number;
  modelSelection?: string;
  exhaustedModels?: readonly string[];
  onModelExhausted?: (modelId: string) => void;
}): Promise<OpenAICallOutcome> {
  const {
    config,
    taskType,
    prompt = '',
    imageBase64,
    imageMime = 'image/jpeg',
    scanDepth = 'balanced',
  } = params;
  if (!config.apiKey) {
    throw new Error('請先在「設定」頁面填入你的 AI API Key。');
  }

  const depthCfg = AI_SCAN_DEPTH_PRESETS[scanDepth] ?? AI_SCAN_DEPTH_PRESETS.balanced;
  const imageDetail = params.imageDetailOverride ?? depthCfg.imageDetail;
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const useWaterfall = isDashScopeWaterfallProvider(config.provider);

  const candidateModels = useWaterfall
    ? buildModelWaterfall({
        taskType,
        preferredModel: params.modelSelection ?? 'auto',
        exhaustedModels: params.exhaustedModels,
        fallbackModel: config.model,
      })
    : [config.model];

  const baseMessages =
    params.messages ??
    [
      {
        role: 'user' as const,
        content: imageBase64
          ? [
              {
                type: 'image_url',
                image_url: {
                  url: `data:${imageMime};base64,${imageBase64}`,
                  detail: imageDetail,
                },
              },
              {
                type: 'text',
                text: prompt,
              },
            ]
          : prompt,
      },
    ];

  let lastErrorMsg = 'AI 未返回有效內容，請重試。';
  let firstFailedModel: string | undefined;

  for (let i = 0; i < candidateModels.length; i++) {
    const modelId = candidateModels[i];
    const cap = getModelCapability(modelId);
    const modelSupportsThinking = useWaterfall && Boolean(cap?.supportsThinking);
    const shouldThink = modelSupportsThinking && depthCfg.enableThinking;

    const requestBody: Record<string, unknown> = {
      model: modelId,
      temperature: 0.2,
      messages: baseMessages,
    };

    if (params.maxTokens && params.maxTokens > 0) {
      requestBody.max_tokens = params.maxTokens;
    }

    if (modelSupportsThinking) {
      requestBody.enable_thinking = shouldThink;
      if (shouldThink) {
        // 百煉官方規範：enable_thinking=true 必須走 stream=true，否則報 400
        requestBody.stream = true;
        if (depthCfg.thinkingBudget) {
          requestBody.thinking_budget = depthCfg.thinkingBudget;
        }
      }
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 45000) : null;
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(requestBody),
        signal: controller?.signal,
      });
    } catch (fetchErr) {
      if (timeoutId) clearTimeout(timeoutId);
      const errDetail = fetchErr instanceof Error ? fetchErr.message : '網絡逾時';
      lastErrorMsg = `${modelId} 連線失敗：${errDetail}`;
      if (useWaterfall && i < candidateModels.length - 1) {
        if (!firstFailedModel) firstFailedModel = modelId;
        continue;
      }
      throw new Error(`AI 請求失敗：${errDetail}`);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    if (!response.ok) {
      let errCode = '';
      let errMessage = `HTTP ${response.status}`;
      try {
        const errData = (await response.json()) as OpenAIChatResponse;
        errCode = errData.error?.code ?? '';
        errMessage = errData.error?.message || errMessage;
      } catch {
        // 非 JSON 錯誤內文則保留 HTTP 狀態碼
      }
      lastErrorMsg = `${modelId} 請求失敗：${errMessage}`;

      const classified = classifyDashScopeError(response.status, errCode, errMessage);
      if (classified.markExhausted) {
        params.onModelExhausted?.(modelId);
      }
      if (useWaterfall && classified.shouldFallback && i < candidateModels.length - 1) {
        if (!firstFailedModel) firstFailedModel = modelId;
        continue;
      }
      throw new Error(`AI 請求失敗：${errMessage}`);
    }

    const extractFromJsonPayload = (payload: OpenAIChatResponse): string => {
      const rawContent = payload.choices?.[0]?.message?.content;
      if (typeof rawContent === 'string') return rawContent.trim();
      if (Array.isArray(rawContent)) {
        return rawContent.map((part) => part.text ?? '').join('\n').trim();
      }
      return '';
    };

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (requestBody.stream === true || contentType.includes('text/event-stream')) {
      const sseText = await response.text();
      let parsedText = parseDashScopeSseText(sseText).trim();
      // 若中轉代理忽略 stream=true 而回傳標準 JSON 物件，自動降級解析 JSON
      if (!parsedText && sseText.trimStart().startsWith('{')) {
        try {
          parsedText = extractFromJsonPayload(JSON.parse(sseText) as OpenAIChatResponse);
        } catch {
          // 交由下方空回應降級處理
        }
      }
      if (parsedText) {
        return {
          text: parsedText,
          usedModel: modelId,
          fallbackFrom: firstFailedModel,
        };
      }
      lastErrorMsg = `${modelId} 流式回應為空`;
      if (useWaterfall && i < candidateModels.length - 1) {
        if (!firstFailedModel) firstFailedModel = modelId;
        continue;
      }
      throw new Error('AI 未返回有效內容，請重試。');
    }

    try {
      const data = (await response.json()) as OpenAIChatResponse;
      const extracted = extractFromJsonPayload(data);
      if (extracted) {
        return { text: extracted, usedModel: modelId, fallbackFrom: firstFailedModel };
      }
    } catch {
      lastErrorMsg = `${modelId} 回應格式異常`;
    }

    if (useWaterfall && i < candidateModels.length - 1) {
      if (!firstFailedModel) firstFailedModel = modelId;
      continue;
    }
  }

  throw new Error(lastErrorMsg);
}

const CONSERVATIVE_ESTIMATION_RULE = [
  '【減脂保守／悲觀偏高估算原則（約 85 分位，寧高勿低）】：',
  '- 減脂與體重管理最忌低估熱量。當份量、用油或醬汁存在合理區間時（例如 600–750 kcal），切勿取樂觀下限或中位數，請取區間偏高約第 80–85 百分位數值（例如約 725–735 kcal）。',
  '- 請充分計入港式茶餐廳／中式外食常見的隱形烹調油（拉油、炒油、芡汁）、濃醬、肥肉／雞皮與偏大飯麵份量；熱量、脂肪、碳水、鈉與糖採用保守偏高估算，蛋白質則保持客觀寫實、切勿虛高。',
  '- 保持 Atwater 能量合理性（protein×4 + carbs×4 + fat×9 ≈ calories），並在 confidence_note 簡短標註「已按保守偏高估算（約 85 分位）」。',
].join('\n');

const DEEP_BREAKDOWN_RULE = [
  '【深度多維拆解步驟（複雜餐點專用）】：',
  '1. 先逐一清點圖中所有可見組件（主食飯麵克數、肉類部位與是否帶皮／肥肉、配菜、蛋類、飲品與醬汁），分別估算重量與營養後加總。',
  '2. 特別核算港式／中式烹調隱形熱量：走油／拉油／煎炸吸油（+80~180 kcal）、濃芡汁／咖喱／豉油汁／沙律醬（+60~150 kcal 與高鈉）。',
  '3. 嚴格執行 Atwater 能量自檢：|protein×4 + carbs×4 + fat×9 - calories| <= 10%，且 sugar <= carbs、fiber <= carbs。',
  '4. 最後按【減脂保守偏高（約 85 分位）】原則定稿，並在 confidence_note 簡要列出主要拆解項與估算假設。',
].join('\n');

export async function analyzeMealPhotoUnified(
  params: {
    profile: UserProfile | null;
    base64: string;
    mimeType?: string;
    userHint?: string;
    scanDepth?: AIScanDepth;
  } & AIWaterfallOptions
): Promise<AIFoodEstimateResult> {
  const config = resolveAIConfig(params.profile);
  const scanDepth: AIScanDepth = params.scanDepth ?? 'balanced';

  if (config.provider === 'gemini') {
    return geminiAnalyzeMealPhoto({
      apiKey: config.apiKey,
      base64: params.base64,
      mimeType: params.mimeType,
      userHint: params.userHint,
    });
  }

  let prompt: string;
  if (scanDepth === 'fast') {
    prompt = [
      '識別圖中食物並估算整份 7 項營養（kcal/蛋白/碳水/脂肪/纖維/鈉mg/糖）。若有估計區間取偏高約 85 分位（寧高勿低），蛋白寫實。',
      params.userHint?.trim() ? `備註：${params.userHint.trim()}` : '',
      COMPACT_JSON_SPEC,
    ]
      .filter(Boolean)
      .join('\n');
  } else if (scanDepth === 'deep') {
    prompt = [
      '你是一位專精香港茶餐廳、燒味、連鎖快餐與亞洲飲食的資深臨床營養師。',
      '請精細識別這張餐點照片中的所有食物與份量，並估算整份餐點的完整「4+3」營養數據（熱量 kcal、蛋白質 g、碳水 g、脂肪 g、膳食纖維 g、鈉 mg、糖 g）。',
      DEEP_BREAKDOWN_RULE,
      CONSERVATIVE_ESTIMATION_RULE,
      params.userHint?.trim() ? `用戶補充說明：${params.userHint.trim()}` : '',
      JSON_FORMAT_SPEC,
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    prompt = [
      '你是一位熟悉香港茶餐廳、連鎖快餐、便利店與亞洲飲食的專業營養師。',
      '請識別這張餐點照片中的食物與份量，並估算整份餐點的完整「4+3」營養數據（熱量 kcal、蛋白質 g、碳水 g、脂肪 g、膳食纖維 g、鈉 mg、糖 g）。',
      CONSERVATIVE_ESTIMATION_RULE,
      params.userHint?.trim() ? `用戶補充說明：${params.userHint.trim()}` : '',
      JSON_FORMAT_SPEC,
    ]
      .filter(Boolean)
      .join('\n');
  }

  const outcome = await callOpenAICompatible({
    config,
    taskType: 'vision',
    prompt,
    imageBase64: params.base64,
    imageMime: params.mimeType,
    expectJson: true,
    scanDepth,
    modelSelection: params.modelSelection,
    exhaustedModels: params.exhaustedModels,
    onModelExhausted: params.onModelExhausted,
  });
  return {
    ...extractJsonObject(outcome.text),
    used_model: outcome.usedModel,
    fallback_from: outcome.fallbackFrom,
  };
}

export async function ocrNutritionLabelUnified(
  params: {
    profile: UserProfile | null;
    base64: string;
    mimeType?: string;
    productHint?: string;
    scanDepth?: AIScanDepth;
  } & AIWaterfallOptions
): Promise<AIFoodEstimateResult> {
  const config = resolveAIConfig(params.profile);
  const scanDepth: AIScanDepth = params.scanDepth ?? 'balanced';

  if (config.provider === 'gemini') {
    return geminiOcrNutritionLabel({
      apiKey: config.apiKey,
      base64: params.base64,
      mimeType: params.mimeType,
      productHint: params.productHint,
    });
  }

  const prompt =
    scanDepth === 'fast'
      ? [
          '精準 OCR 讀取圖片營養標籤 7 項數據，並同時掃描包裝上的「淨重/Net Weight/每份克數(g/ml)」。若用戶指定克數或圖中有淨重，請由每100g自動換算成該克數並設 ocr_basis_is_100g=false；若完全掃不到淨重才按 100g/ml 輸出並設 ocr_basis_is_100g=true。（日本食塩相当量×393=鈉mg；kJ÷4.184=kcal）',
          params.productHint?.trim() ? `備註：${params.productHint.trim()}` : '',
          COMPACT_JSON_SPEC,
        ]
          .filter(Boolean)
          .join('\n')
      : [
          '你是一位精準的食品包裝營養成分表 OCR 解析助手（熟悉香港、日本、台灣與歐美營養標籤）。',
          '請讀取圖片中的營養成分表（Nutrition Facts / 栄養成分表示），並同時主動掃描包裝上印有的「淨重 / Net Weight / 內容量 / 容量 (g/ml)」或「每份食用份量 (Serving Size)」。',
          '換算優先順序：',
          '1. 若用戶補充資訊中已指定實際克數／容量（例如 68g / 500ml），請一律按該克數由每 100g/ml 精準換算 7 項數據，設 serving_grams 為該數值、ocr_basis_is_100g = false。',
          '2. 否則，若圖片中可讀到淨重或每份重量（如 65g、330ml），即使營養表是以「每 100g / 100ml」標示，請自動乘以（實際克數 ÷ 100）輸出該份量 7 項數據，設 serving_grams 為偵測數值、ocr_basis_is_100g = false，並在 confidence_note 註明「已自動識別淨重 Xg/ml 並換算」。',
          '3. 若圖片完全看不到淨重或每份重量、僅有每 100g/100ml，才設 serving_grams = 100、serving_label = "100g"（液體 "100ml"）、ocr_basis_is_100g = true，並在 confidence_note 註明「未掃到包裝淨重，暫按每 100g/ml 輸出」。',
          '- 若日本標籤標示「食塩相当量 (g)」，請按 1g 食鹽 = 393mg 鈉換算為 sodium (mg)。',
          '- 若熱量單位為 kJ，請除以 4.184 換算為 kcal。',
          params.productHint?.trim() ? `用戶補充資訊：${params.productHint.trim()}` : '',
          JSON_FORMAT_SPEC,
        ]
          .filter(Boolean)
          .join('\n');

  const outcome = await callOpenAICompatible({
    config,
    taskType: 'ocr',
    prompt,
    imageBase64: params.base64,
    imageMime: params.mimeType,
    expectJson: true,
    scanDepth,
    imageDetailOverride: 'high',
    modelSelection: params.modelSelection,
    exhaustedModels: params.exhaustedModels,
    onModelExhausted: params.onModelExhausted,
  });
  return {
    ...extractJsonObject(outcome.text),
    used_model: outcome.usedModel,
    fallback_from: outcome.fallbackFrom,
  };
}

export async function estimateRestaurantDishUnified(
  params: {
    profile: UserProfile | null;
    dishQuery: string;
    scanDepth?: AIScanDepth;
  } & AIWaterfallOptions
): Promise<AIFoodEstimateResult> {
  const config = resolveAIConfig(params.profile);
  const scanDepth: AIScanDepth = params.scanDepth ?? 'balanced';

  if (config.provider === 'gemini') {
    return geminiEstimateRestaurantDish({
      apiKey: config.apiKey,
      dishQuery: params.dishQuery,
    });
  }

  const prompt =
    scanDepth === 'fast'
      ? [
          `估算香港／中式菜品或包裝食品「${params.dishQuery.trim()}」標準一份 7 項營養（kcal/蛋白/碳水/脂肪/纖維/鈉mg/糖）。取區間偏高約 85 分位，蛋白寫實；若有走汁/少飯/走甜相應下調。`,
          COMPACT_JSON_SPEC,
        ].join('\n')
      : [
          '你是一位熟悉香港本地連鎖餐廳（麥當勞 HK、大快活、大家樂、美心MX、譚仔三哥、譚仔、薩莉亞 HK、吉野家 HK、7-Eleven、OK便利店、茶餐廳）以及內地常見飲品零食的專業營養師。',
          `請根據以下用戶輸入的菜品或商品名稱，估算一份標準份量的完整「4+3」7 項營養數據：`,
          `品項：${params.dishQuery.trim()}`,
          scanDepth === 'deep' ? DEEP_BREAKDOWN_RULE : '',
          CONSERVATIVE_ESTIMATION_RULE,
          '若用戶明確備註「走汁 / 少飯 / 走甜 / 走皮 / 不飲湯」，請在保守基準上按實際減少的醬汁／飯量相應下調數值。',
          JSON_FORMAT_SPEC,
        ]
          .filter(Boolean)
          .join('\n');

  const outcome = await callOpenAICompatible({
    config,
    taskType: 'text',
    prompt,
    expectJson: true,
    scanDepth,
    modelSelection: params.modelSelection,
    exhaustedModels: params.exhaustedModels,
    onModelExhausted: params.onModelExhausted,
  });
  return {
    ...extractJsonObject(outcome.text),
    used_model: outcome.usedModel,
    fallback_from: outcome.fallbackFrom,
  };
}

/**
 * 結果出來後的「幾句話叫 AI 微調重估」（純文字極速請求，不重傳圖片，極省 Token）
 */
export async function refineFoodEstimateUnified(
  params: {
    profile: UserProfile | null;
    previousResult: AIFoodEstimateResult;
    userAdjustment: string;
  } & AIWaterfallOptions
): Promise<AIFoodEstimateResult> {
  const config = resolveAIConfig(params.profile);
  if (config.provider === 'gemini') {
    return geminiRefineFoodEstimate({
      apiKey: config.apiKey,
      previousResult: params.previousResult,
      userAdjustment: params.userAdjustment,
    });
  }

  const prompt = [
    '你是熟悉香港飲食的專業營養師。用戶剛完成一次餐點估算，現在補充了實際進食調整，請根據原本的 JSON 與調整說明，重新計算精準的 4+3 營養數據：',
    `原本估算：${JSON.stringify({
      name_tc: params.previousResult.name_tc,
      name_sc: params.previousResult.name_sc,
      name_en: params.previousResult.name_en,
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
    '請按實際吃下的比例與食材扣減／增加對應的克數與 7 項營養（維持 Atwater 合理性與減脂保守估算），並在 confidence_note 簡短說明本次調整內容。',
    COMPACT_JSON_SPEC,
  ].join('\n');

  const outcome = await callOpenAICompatible({
    config,
    taskType: 'text',
    prompt,
    expectJson: true,
    scanDepth: 'fast',
    modelSelection: params.modelSelection,
    exhaustedModels: params.exhaustedModels,
    onModelExhausted: params.onModelExhausted,
  });

  return {
    ...extractJsonObject(outcome.text),
    used_model: outcome.usedModel,
    fallback_from: outcome.fallbackFrom,
  };
}

/**
 * 統計頁輕量 AI 隨身聊天：1–3 句簡短自然口吻 + 滑動上下文視窗（最近 6 輪）
 */
export async function chatWithNutritionCoachUnified(
  params: {
    profile: UserProfile | null;
    contextSummary: string;
    history: SimpleChatMessage[];
    userMessage: string;
  } & AIWaterfallOptions
): Promise<{ reply: string; usedModel: string; fallbackFrom?: string }> {
  const config = resolveAIConfig(params.profile);
  if (config.provider === 'gemini') {
    const reply = await geminiChatWithNutritionCoach({
      apiKey: config.apiKey,
      contextSummary: params.contextSummary,
      history: params.history,
      userMessage: params.userMessage,
      language: params.profile?.language,
    });
    return { reply, usedModel: config.model };
  }

  const langRule =
    params.profile?.language === 'zh-CN'
      ? '硬性规则：每次只用 1 到 3 句简短简体中文回答（最多 110 字），禁止使用多层标题或冗长清单，直接给实用答案。'
      : params.profile?.language === 'en'
      ? 'Rule: Reply in 1 to 3 short, friendly English sentences (under 65 words). No headers or bullet walls.'
      : '硬性規則：每次只用 1 到 3 句簡短繁體中文回答（最多 110 字），禁止使用多層標題或冗長清單，直接給實用答案。';

  const systemPrompt = [
    '你是 BitePulse 裡的隨身減脂與飲食小助手，語氣像懂營養的朋友一樣自然輕鬆，絕不說教或寫長篇大論。',
    langRule,
    `【用戶目前身體與飲食摘要】\n${params.contextSummary}`,
  ].join('\n');

  const recentHistory = trimChatHistory(params.history, 6);
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: unknown }> = [
    { role: 'system', content: systemPrompt },
    ...recentHistory.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: params.userMessage.trim() },
  ];

  const outcome = await callOpenAICompatible({
    config,
    taskType: 'text',
    messages,
    scanDepth: 'fast',
    maxTokens: 240,
    modelSelection: params.modelSelection,
    exhaustedModels: params.exhaustedModels,
    onModelExhausted: params.onModelExhausted,
  });

  return {
    reply: outcome.text.trim(),
    usedModel: outcome.usedModel,
    fallbackFrom: outcome.fallbackFrom,
  };
}

export async function generatePeriodCoachingUnified(
  params: {
    profile: UserProfile;
    targets: DailyNutritionTarget;
    rangeStats: DateRangeStats;
    weightTrend: WeightTrendPoint[];
    language: AppLanguage;
  } & AIWaterfallOptions
): Promise<string> {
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
    `- 每日目標：蛋白質 ${params.targets.protein}g / 碳水 ${params.targets.carbs}g / 脂肪 ${params.targets.fat}g / 纖維 ${params.targets.fiber}g / 鈉上限 ${params.targets.sodium}mg / 糖上限 ${params.targets.sugar}g`,
    '',
    `【統計區間：${params.rangeStats.startDate} 至 ${params.rangeStats.endDate}】`,
    `- 有效記錄天數：${params.rangeStats.loggedDays} 天（動態熱量達標 ${energy.onTargetDays}/${energy.loggedDays} 天）`,
    `- 日均攝取：${params.rangeStats.avgCalories} kcal vs 日均總消耗（含運動）：${energy.avgDailyBurnCalories} kcal`,
    `- 日均熱量缺口：${energy.avgDailyDeficitCalories} kcal，區間累計總缺口：${energy.totalDeficitCalories} kcal（約折合 ${energy.estimatedFatDeltaKg} kg 脂肪）`,
    `- 宏量均值：蛋白質 ${params.rangeStats.avgProtein}g、碳水 ${params.rangeStats.avgCarbs}g、脂肪 ${params.rangeStats.avgFat}g`,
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

  const outcome = await callOpenAICompatible({
    config,
    taskType: 'text',
    prompt,
    modelSelection: params.modelSelection,
    exhaustedModels: params.exhaustedModels,
    onModelExhausted: params.onModelExhausted,
  });
  return outcome.text.trim();
}

/**
 * 極低 Token 營養表格截圖提取：強制關閉深度思考（enable_thinking: false）+ 精簡純表格 JSON 提示詞
 */
export async function extractNutritionTableFromImageUnified(
  params: {
    profile: UserProfile | null;
    base64: string;
    mimeType?: string;
  } & AIWaterfallOptions
): Promise<ParsedTableFoodItem[]> {
  const config = resolveAIConfig(params.profile);
  if (config.provider === 'gemini') {
    return geminiExtractNutritionTableFromImage({
      apiKey: config.apiKey,
      base64: params.base64,
      mimeType: params.mimeType,
    });
  }

  const outcome = await callOpenAICompatible({
    config,
    taskType: 'ocr',
    prompt: TABLE_SCREENSHOT_EXTRACTION_PROMPT,
    imageBase64: params.base64,
    imageMime: params.mimeType,
    expectJson: true,
    scanDepth: 'fast',
    imageDetailOverride: 'auto',
    modelSelection: params.modelSelection,
    exhaustedModels: params.exhaustedModels,
    onModelExhausted: params.onModelExhausted,
  });

  return parseAiTableJsonText(outcome.text);
}
