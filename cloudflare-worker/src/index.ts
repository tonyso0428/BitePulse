/**
 * BitePulse 親友免費 AI 中轉代理（Cloudflare Worker）
 *
 * 功能：
 * 1. 將阿里雲百煉 API Key 安全存放在 Worker Secret，不暴露於手機 App
 * 2. 透過逗號分隔的 INVITE_CODES 驗證親友邀請碼
 * 3. 每個邀請碼每日限額（預設 15 次/日，支援 KV 持久化或單節點計數兜底）
 * 4. 完全相容 OpenAI Chat Completions (/v1/chat/completions) 視覺識餐介面
 */

interface KVLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

interface Env {
  DASHSCOPE_API_KEY: string;
  INVITE_CODES: string; // 例如：INVITE2026,VIP88,FRIEND66
  UPSTREAM_BASE_URL?: string;
  DEFAULT_MODEL?: string;
  DAILY_LIMIT?: string;
  QUOTA_KV?: KVLike;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// 未綁定 KV 時的單實例記憶體兜底計數器
const memoryQuota = new Map<string, number>();

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function getTodayHK(): string {
  // 以香港時間 (UTC+8) 作為每日額度重置邊界
  const hk = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return hk.toISOString().slice(0, 10);
}

async function checkAndConsumeQuota(
  env: Env,
  code: string,
  limit: number
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const key = `quota:${code}:${getTodayHK()}`;
  let current = 0;

  if (env.QUOTA_KV) {
    const raw = await env.QUOTA_KV.get(key);
    current = raw ? parseInt(raw, 10) || 0 : 0;
  } else {
    current = memoryQuota.get(key) ?? 0;
  }

  if (current >= limit) {
    return { allowed: false, used: current, limit };
  }

  const next = current + 1;
  if (env.QUOTA_KV) {
    await env.QUOTA_KV.put(key, String(next), { expirationTtl: 172800 }); // 48 小時自動過期
  } else {
    memoryQuota.set(key, next);
  }
  return { allowed: true, used: next, limit };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // 健康檢查端點
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse({
        ok: true,
        service: 'bitepulse-ai-proxy',
        daily_limit: Number(env.DAILY_LIMIT || 15),
        kv_enabled: Boolean(env.QUOTA_KV),
      });
    }

    // 只允許 OpenAI 相容的 chat completions 請求
    const isChatPath =
      url.pathname === '/v1/chat/completions' || url.pathname === '/chat/completions';
    if (request.method !== 'POST' || !isChatPath) {
      return jsonResponse({ error: { message: '不支援的端點' } }, 404);
    }

    if (!env.DASHSCOPE_API_KEY) {
      return jsonResponse(
        { error: { message: '伺服器尚未設定 DASHSCOPE_API_KEY Secret' } },
        500
      );
    }

    // 1. 驗證邀請碼
    const authHeader = request.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim().toUpperCase();
    const allowedCodes = new Set(
      (env.INVITE_CODES || '')
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
    );

    if (!token || !allowedCodes.has(token)) {
      return jsonResponse(
        { error: { message: '邀請碼無效，請向管理員確認你的專屬邀請碼。' } },
        401
      );
    }

    // 2. 檢查並扣除今日額度
    const dailyLimit = Math.max(1, Number(env.DAILY_LIMIT || 15));
    const quota = await checkAndConsumeQuota(env, token, dailyLimit);
    if (!quota.allowed) {
      return jsonResponse(
        {
          error: {
            message: `今日免費 AI 次數已達上限（${quota.used}/${quota.limit} 次），明日 00:00 自動重置！`,
          },
        },
        429
      );
    }

    // 3. 轉發至上游模型服務（預設阿里雲百煉國際站）
    let bodyObj: Record<string, unknown>;
    try {
      bodyObj = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: { message: '無效的 JSON 請求內容' } }, 400);
    }

    if (!bodyObj.model) {
      bodyObj.model = env.DEFAULT_MODEL || 'qwen3.8-flash';
    }

    const upstreamBase = (
      env.UPSTREAM_BASE_URL || 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1'
    ).replace(/\/+$/, '');

    const upstreamRes = await fetch(`${upstreamBase}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.DASHSCOPE_API_KEY}`,
      },
      body: JSON.stringify(bodyObj),
    });

    const responseText = await upstreamRes.text();
    return new Response(responseText, {
      status: upstreamRes.status,
      headers: {
        'Content-Type': upstreamRes.headers.get('Content-Type') || 'application/json',
        'X-BitePulse-Quota-Used': String(quota.used),
        'X-BitePulse-Quota-Limit': String(quota.limit),
        ...CORS_HEADERS,
      },
    });
  },
};
