export type AITaskType = 'vision' | 'ocr' | 'text';
export type AIModelTier = 'S' | 'A' | 'B';

export interface AIModelCapability {
  id: string;
  label: string;
  tier: AIModelTier;
  supportsVision: boolean;
  supportsThinking: boolean;
  isOcrSpecialist?: boolean;
  shortHint: string;
}

export interface SimpleChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * 阿里雲百煉（Model Studio）免費額度模型實力階梯（由最強旗艦到極速保底）
 * - 自動瀑布流會嚴格區分「視覺多模態」與「純文字」模型，避免把圖片傳給純文字模型導致 400 報錯
 * - `supportsThinking: true` 的模型開啟深度思考時會強制走 SSE 流式呼叫（滿足百煉官方規範）
 */
export const DASHSCOPE_MODEL_CATALOG: readonly AIModelCapability[] = [
  {
    id: 'qwen4-max',
    label: 'Qwen4-Max',
    tier: 'S',
    supportsVision: true,
    supportsThinking: true,
    shortHint: '最強旗艦 2.4T · 原生圖文＋深度思考',
  },
  {
    id: 'qwen3.8-max',
    label: 'Qwen3.8-Max',
    tier: 'S',
    supportsVision: true,
    supportsThinking: true,
    shortHint: '旗艦多模態 2.4T · 精準拆解複雜餐點',
  },
  {
    id: 'qwen3.8-2.4t-a95b',
    label: 'Qwen3.8-2.4T',
    tier: 'S',
    supportsVision: true,
    supportsThinking: true,
    shortHint: '2.4T 獨立快照 · 額外 1M 旗艦額度',
  },
  {
    id: 'kimi-k3.1-pro',
    label: 'Kimi-K3.1-Pro',
    tier: 'S',
    supportsVision: true,
    supportsThinking: false,
    shortHint: 'Moonshot 多模態旗艦 · 語感自然',
  },
  {
    id: 'glm-5.4',
    label: 'GLM-5.4',
    tier: 'S',
    supportsVision: true,
    supportsThinking: true,
    shortHint: '智譜新一代多模態旗艦',
  },
  {
    id: 'deepseek-v4-pro-0813',
    label: 'DeepSeek-V4-Pro',
    tier: 'A',
    supportsVision: false,
    supportsThinking: false,
    shortHint: '純文字推理王（聊天／微調／文字估菜）',
  },
  {
    id: 'qwen3.7-plus',
    label: 'Qwen3.7-Plus',
    tier: 'A',
    supportsVision: true,
    supportsThinking: true,
    shortHint: '均衡主力多模態 · 穩快兼顧',
  },
  {
    id: 'qwen3-vl-plus',
    label: 'Qwen3-VL-Plus',
    tier: 'A',
    supportsVision: true,
    supportsThinking: true,
    shortHint: '視覺理解主力後備',
  },
  {
    id: 'qwen-vl-ocr',
    label: 'Qwen-VL-OCR',
    tier: 'A',
    supportsVision: true,
    supportsThinking: false,
    isOcrSpecialist: true,
    shortHint: '營養標籤 & 表格截圖文字專精',
  },
  {
    id: 'glm-5.3',
    label: 'GLM-5.3',
    tier: 'A',
    supportsVision: false,
    supportsThinking: true,
    shortHint: '純文字推理後備',
  },
  {
    id: 'qwen4-35b-a3b',
    label: 'Qwen4-35B',
    tier: 'B',
    supportsVision: true,
    supportsThinking: true,
    shortHint: 'Qwen4 輕量 MoE · 高速圖文',
  },
  {
    id: 'qwen3.8-27b',
    label: 'Qwen3.8-27B',
    tier: 'B',
    supportsVision: true,
    supportsThinking: true,
    shortHint: '27B 稠密多模態後備',
  },
  {
    id: 'deepseek-v4.1-flash-1214',
    label: 'DeepSeek-V4.1-1214',
    tier: 'B',
    supportsVision: true,
    supportsThinking: false,
    shortHint: '高速多模態（額度較晚到期）',
  },
  {
    id: 'deepseek-v4.1-flash',
    label: 'DeepSeek-V4.1-Flash',
    tier: 'B',
    supportsVision: true,
    supportsThinking: false,
    shortHint: '高速多模態後備',
  },
  {
    id: 'qwen3.8-flash',
    label: 'Qwen3.8-Flash',
    tier: 'B',
    supportsVision: true,
    supportsThinking: true,
    shortHint: '極速圖文保底',
  },
];

const MODEL_MAP = new Map<string, AIModelCapability>(
  DASHSCOPE_MODEL_CATALOG.map((m) => [m.id, m])
);

export function getModelCapability(modelId: string): AIModelCapability | undefined {
  return MODEL_MAP.get(modelId.trim());
}

export function getSelectableModelsForTask(taskType: AITaskType): AIModelCapability[] {
  if (taskType === 'vision') {
    return DASHSCOPE_MODEL_CATALOG.filter((m) => m.supportsVision && !m.isOcrSpecialist);
  }
  if (taskType === 'ocr') {
    const ocrFirst = DASHSCOPE_MODEL_CATALOG.filter((m) => m.isOcrSpecialist);
    const visionRest = DASHSCOPE_MODEL_CATALOG.filter(
      (m) => m.supportsVision && !m.isOcrSpecialist
    );
    return [visionRest[0], ...ocrFirst, ...visionRest.slice(1)].filter(Boolean);
  }
  // text tasks: all non-OCR-specialist models
  return DASHSCOPE_MODEL_CATALOG.filter((m) => !m.isOcrSpecialist);
}

/**
 * 依據任務模態（vision / ocr / text）、用戶偏好（'auto' 或指定模型）與本地已耗盡額度名單，
 * 建構由強到弱的降級瀑布流清單。
 */
export function buildModelWaterfall(params: {
  taskType: AITaskType;
  preferredModel?: string | null;
  exhaustedModels?: ReadonlySet<string> | readonly string[];
  fallbackModel?: string | null;
}): string[] {
  const { taskType, preferredModel = 'auto', fallbackModel } = params;
  const exhaustedSet =
    params.exhaustedModels instanceof Set
      ? params.exhaustedModels
      : new Set(params.exhaustedModels ?? []);

  const orderedBase = getSelectableModelsForTask(taskType).map((m) => m.id);
  const fullChain: string[] = [];

  const pushUnique = (id: string | null | undefined, isFallback = false) => {
    const clean = (id ?? '').trim();
    if (!clean || clean === 'auto') return;
    const cap = MODEL_MAP.get(clean);
    if (cap) {
      if ((taskType === 'vision' || taskType === 'ocr') && !cap.supportsVision) return;
      if (taskType !== 'ocr' && cap.isOcrSpecialist) return;
    } else if (isFallback && (taskType === 'vision' || taskType === 'ocr') && orderedBase.length > 0) {
      return;
    }
    if (!fullChain.includes(clean)) {
      fullChain.push(clean);
    }
  };

  if (preferredModel && preferredModel !== 'auto') {
    pushUnique(preferredModel);
  }
  for (const id of orderedBase) {
    pushUnique(id);
  }
  pushUnique(fallbackModel, true);

  const available = fullChain.filter((id) => !exhaustedSet.has(id));
  // 若全部都被標記耗盡，仍回傳完整清單作為最後嘗試，避免完全鎖死
  return available.length > 0 ? available : fullChain;
}

export interface DashScopeErrorClassification {
  shouldFallback: boolean;
  markExhausted: boolean;
}

/**
 * 區分「免費額度耗盡（永久跳過）」、「限流/暫時故障（順延不標記耗盡）」與「金鑰錯誤（直接報錯）」
 */
export function classifyDashScopeError(
  status: number,
  errorCode?: string | null,
  errorMessage?: string | null
): DashScopeErrorClassification {
  const code = (errorCode ?? '').toLowerCase();
  const msg = (errorMessage ?? '').toLowerCase();

  // API Key 無效直接報錯，不浪費時間遍歷 15 個模型
  if (
    status === 401 ||
    code.includes('invalidapikey') ||
    code.includes('authentication') ||
    msg.includes('incorrect api key') ||
    msg.includes('invalid api-key')
  ) {
    return { shouldFallback: false, markExhausted: false };
  }

  // 暫時限流（HTTP 429 / Throttling / RateLimit）：只順延下一個模型，絕不永久標記額度耗盡
  if (
    status === 429 ||
    code.includes('throttl') ||
    code.includes('ratelimit') ||
    msg.includes('rate limit')
  ) {
    return { shouldFallback: true, markExhausted: false };
  }

  // 百煉「用完即停」/ 免費額度耗盡 / 欠費（非 429 限流）
  if (
    code.includes('freetieronly') ||
    code.includes('allocationquota') ||
    code.includes('arrearage') ||
    code.includes('quotaexceeded') ||
    msg.includes('free tier') ||
    msg.includes('exhausted') ||
    msg.includes('insufficient_quota') ||
    msg.includes('quota')
  ) {
    return { shouldFallback: true, markExhausted: true };
  }

  // 模型不存在、無權限或服務端異常 -> 順延下一個模型
  if (
    status === 402 ||
    status === 403 ||
    status === 404 ||
    status >= 500 ||
    code.includes('modelnotfound') ||
    code.includes('accessdenied') ||
    msg.includes('does not exist') ||
    msg.includes('not support')
  ) {
    return { shouldFallback: true, markExhausted: false };
  }

  return { shouldFallback: false, markExhausted: false };
}

/**
 * 解析百煉 OpenAI 相容 SSE 流式輸出（`stream: true`），只拼接 `delta.content`，略過思考過程與 `[DONE]`
 */
export function parseDashScopeSseText(sseText: string): string {
  const lines = String(sseText || '').split(/\r?\n/);
  const chunks: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;

    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{
          delta?: {
            content?: string | Array<{ type?: string; text?: string }>;
          };
          message?: {
            content?: string | Array<{ type?: string; text?: string }>;
          };
        }>;
      };
      const deltaContent =
        parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content;
      if (typeof deltaContent === 'string') {
        chunks.push(deltaContent);
      } else if (Array.isArray(deltaContent)) {
        for (const part of deltaContent) {
          if (part?.text) chunks.push(part.text);
        }
      }
    } catch {
      // 略過非完整 JSON 行
    }
  }

  return chunks.join('');
}

/**
 * 滑動上下文視窗：最多保留最近 maxTurns 輪對話（= maxTurns * 2 條訊息），兼顧記憶與極省 Token
 */
export function trimChatHistory(
  history: readonly SimpleChatMessage[],
  maxTurns = 6
): SimpleChatMessage[] {
  const limit = Math.max(2, maxTurns * 2);
  if (history.length <= limit) return [...history];
  return history.slice(history.length - limit);
}
