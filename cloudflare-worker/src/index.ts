/**
 * BitePulse 整合式免費 Cloudflare Worker：
 * 1. 雲端帳號與資料同步（Cloudflare D1）：註冊/登入 + PBKDF2 加鹽雜湊 + 自動備份/換機還原
 * 2. 親友免費 AI 中轉代理：百煉 API Key 存在 Worker Secret + 邀請碼每日限額
 */

interface KVLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface Env {
  DASHSCOPE_API_KEY?: string;
  INVITE_CODES?: string; // 例如：INVITE2026,VIP88,FRIEND66
  SYNC_REGISTER_CODE?: string; // 選填：設定後僅持註冊碼者可註冊新 D1 雲端同步帳號
  UPSTREAM_BASE_URL?: string;
  DEFAULT_MODEL?: string;
  DAILY_LIMIT?: string;
  QUOTA_KV?: KVLike;
  SYNC_DB?: D1DatabaseLike;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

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
  const hk = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return hk.toISOString().slice(0, 10);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function randomHex(byteLen = 24): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

async function hashPassword(password: string, existingSaltHex?: string): Promise<string> {
  const saltBytes = existingSaltHex ? fromHex(existingSaltHex) : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = existingSaltHex || toHex(saltBytes);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${saltHex}$${toHex(new Uint8Array(derived))}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2_sha256') return false;
  const computed = await hashPassword(password, parts[1]);
  if (computed.length !== storedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i += 1) {
    diff |= computed.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}

function normalizeUsername(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

function validateCredentials(username: string, password: string): string | null {
  if (!/^[a-z0-9_.@-]{3,40}$/.test(username)) {
    return '帳號需為 3–40 位英文字母、數字或 _ . @ - 符號';
  }
  if (password.length < 6 || password.length > 100) {
    return '密碼長度需為 6–100 位字元';
  }
  return null;
}

async function createSession(db: D1DatabaseLike, userId: string): Promise<string> {
  const token = `bp_${randomHex(32)}`;
  const now = new Date();
  const expires = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000); // 90 天有效
  await db
    .prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(token, userId, now.toISOString(), expires.toISOString())
    .run();
  return token;
}

async function authenticateSyncUser(
  request: Request,
  db: D1DatabaseLike
): Promise<{ userId: string; username: string; token: string } | null> {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;

  const row = await db
    .prepare(
      `SELECT s.user_id, s.expires_at, u.username
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .bind(token)
    .first<{ user_id: string; expires_at: string; username: string }>();

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return null;
  }

  return { userId: row.user_id, username: row.username, token };
}

async function handleSyncRoutes(request: Request, env: Env, pathname: string): Promise<Response> {
  if (!env.SYNC_DB) {
    return jsonResponse(
      { error: { message: '伺服器尚未綁定 Cloudflare D1 資料庫 (SYNC_DB)' } },
      503
    );
  }

  const db = env.SYNC_DB;

  // 1. 註冊新帳號
  if (request.method === 'POST' && pathname === '/sync/register') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (env.SYNC_REGISTER_CODE && env.SYNC_REGISTER_CODE.trim()) {
      const providedCode = String(body.registerCode || '').trim();
      if (providedCode !== env.SYNC_REGISTER_CODE.trim()) {
        return jsonResponse(
          { error: { message: '此私人雲端伺服器已開啟註冊保護，請提供有效註冊碼。' } },
          403
        );
      }
    }
    const username = normalizeUsername(body.username);
    const password = String(body.password || '');
    const errMsg = validateCredentials(username, password);
    if (errMsg) return jsonResponse({ error: { message: errMsg } }, 400);

    const existing = await db
      .prepare('SELECT id FROM users WHERE username = ?')
      .bind(username)
      .first<{ id: string }>();
    if (existing) {
      return jsonResponse({ error: { message: '此帳號已被註冊，請直接登入或換一個帳號。' } }, 409);
    }

    const userId = `u_${randomHex(12)}`;
    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();

    await db
      .prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)')
      .bind(userId, username, passwordHash, now)
      .run();

    const token = await createSession(db, userId);
    return jsonResponse({ ok: true, token, username, lastSyncAt: null, recordCount: 0 });
  }

  // 2. 帳號密碼登入
  if (request.method === 'POST' && pathname === '/sync/login') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const username = normalizeUsername(body.username);
    const password = String(body.password || '');

    const user = await db
      .prepare('SELECT id, username, password_hash FROM users WHERE username = ?')
      .bind(username)
      .first<{ id: string; username: string; password_hash: string }>();

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return jsonResponse({ error: { message: '帳號或密碼錯誤，請檢查後重試。' } }, 401);
    }

    const token = await createSession(db, user.id);
    const snap = await db
      .prepare('SELECT updated_at, record_count FROM user_snapshots WHERE user_id = ?')
      .bind(user.id)
      .first<{ updated_at: string; record_count: number }>();

    return jsonResponse({
      ok: true,
      token,
      username: user.username,
      lastSyncAt: snap?.updated_at ?? null,
      recordCount: snap?.record_count ?? 0,
    });
  }

  // 以下端點需要已登入 Session Token
  const session = await authenticateSyncUser(request, db);
  if (!session) {
    return jsonResponse({ error: { message: '雲端登入已過期或未登入，請重新登入。' } }, 401);
  }

  // 3. 登出
  if (request.method === 'POST' && pathname === '/sync/logout') {
    await db.prepare('DELETE FROM sessions WHERE token = ?').bind(session.token).run();
    return jsonResponse({ ok: true });
  }

  // 4. 查詢同步狀態
  if (request.method === 'GET' && pathname === '/sync/status') {
    const snap = await db
      .prepare('SELECT updated_at, record_count, device_label FROM user_snapshots WHERE user_id = ?')
      .bind(session.userId)
      .first<{ updated_at: string; record_count: number; device_label: string | null }>();
    return jsonResponse({
      ok: true,
      username: session.username,
      lastSyncAt: snap?.updated_at ?? null,
      recordCount: snap?.record_count ?? 0,
      deviceLabel: snap?.device_label ?? null,
    });
  }

  // 5. 上傳本機完整快照至雲端 D1
  if (request.method === 'POST' && pathname === '/sync/push') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const snapshotJson = typeof body.snapshotJson === 'string' ? body.snapshotJson : '';
    if (!snapshotJson || snapshotJson.length < 20) {
      return jsonResponse({ error: { message: '無效的備份資料內容' } }, 400);
    }
    if (snapshotJson.length > 8_000_000) {
      return jsonResponse({ error: { message: '備份檔案超過 8MB 單次上限' } }, 413);
    }

    const recordCount = Math.max(0, Math.round(Number(body.recordCount) || 0));
    const deviceLabel = typeof body.deviceLabel === 'string' ? body.deviceLabel.slice(0, 60) : null;
    const now = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO user_snapshots (user_id, snapshot_json, record_count, device_label, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           snapshot_json = excluded.snapshot_json,
           record_count = excluded.record_count,
           device_label = excluded.device_label,
           updated_at = excluded.updated_at`
      )
      .bind(session.userId, snapshotJson, recordCount, deviceLabel, now)
      .run();

    return jsonResponse({ ok: true, updatedAt: now, recordCount });
  }

  // 6. 從雲端拉取快照還原到新手機 / 新版本
  if (request.method === 'GET' && pathname === '/sync/pull') {
    const snap = await db
      .prepare('SELECT snapshot_json, updated_at, record_count FROM user_snapshots WHERE user_id = ?')
      .bind(session.userId)
      .first<{ snapshot_json: string; updated_at: string; record_count: number }>();

    if (!snap) {
      return jsonResponse({ ok: true, hasSnapshot: false, snapshotJson: null, updatedAt: null, recordCount: 0 });
    }

    return jsonResponse({
      ok: true,
      hasSnapshot: true,
      snapshotJson: snap.snapshot_json,
      updatedAt: snap.updated_at,
      recordCount: snap.record_count,
    });
  }

  return jsonResponse({ error: { message: '不支援的同步端點' } }, 404);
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
    await env.QUOTA_KV.put(key, String(next), { expirationTtl: 172800 });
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

    // 健康檢查
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse({
        ok: true,
        service: 'bitepulse-cloud-worker',
        cloud_sync_enabled: Boolean(env.SYNC_DB),
        ai_proxy_enabled: Boolean(env.DASHSCOPE_API_KEY),
        daily_limit: Number(env.DAILY_LIMIT || 15),
        kv_enabled: Boolean(env.QUOTA_KV),
      });
    }

    // 雲端帳號與資料同步路由
    if (url.pathname.startsWith('/sync/')) {
      return handleSyncRoutes(request, env, url.pathname);
    }

    // OpenAI 相容 AI 視覺中轉路由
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
