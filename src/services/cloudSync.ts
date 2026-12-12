import { Platform } from 'react-native';
import {
  BackupPayload,
  exportAllDataAsJson,
  importAllDataFromJson,
  updateUserProfile,
} from '@/src/db/database';
import {
  createAutoSyncScheduler,
  type AutoSyncScheduler,
} from '@/src/domain/syncScheduler';
import { UserProfile } from '@/src/types/models';

export interface CloudAuthResult {
  token: string;
  username: string;
  lastSyncAt: string | null;
  recordCount: number;
}

export interface CloudPushResult {
  updatedAt: string;
  recordCount: number;
}

export interface CloudPullResult {
  hasSnapshot: boolean;
  updatedAt: string | null;
  recordCount: number;
  imported?: {
    foods: number;
    foodLogs: number;
    workoutLogs: number;
    weightLogs: number;
  };
}

export function normalizeCloudSyncUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

async function parseWorkerError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    if (data?.error?.message) return data.error.message;
  } catch {
    // fallback
  }
  return `雲端同步請求失敗 (HTTP ${res.status})`;
}

export async function registerCloudAccount(
  rawUrl: string,
  username: string,
  password: string
): Promise<CloudAuthResult> {
  const baseUrl = normalizeCloudSyncUrl(rawUrl);
  if (!baseUrl.startsWith('http')) {
    throw new Error('請輸入正確的 Cloudflare Worker 網址（以 https:// 開頭）');
  }
  const res = await fetch(`${baseUrl}/sync/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(await parseWorkerError(res));
  const data = (await res.json()) as CloudAuthResult;
  return data;
}

export async function loginCloudAccount(
  rawUrl: string,
  username: string,
  password: string
): Promise<CloudAuthResult> {
  const baseUrl = normalizeCloudSyncUrl(rawUrl);
  if (!baseUrl.startsWith('http')) {
    throw new Error('請輸入正確的 Cloudflare Worker 網址（以 https:// 開頭）');
  }
  const res = await fetch(`${baseUrl}/sync/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(await parseWorkerError(res));
  const data = (await res.json()) as CloudAuthResult;
  return data;
}

export async function logoutCloudAccount(rawUrl: string, token: string): Promise<void> {
  cancelAutoCloudSync();
  const baseUrl = normalizeCloudSyncUrl(rawUrl);
  if (!baseUrl || !token) return;
  try {
    await fetch(`${baseUrl}/sync/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // 離線登出仍清空本機狀態
  }
}

export async function pushCloudBackup(
  rawUrl: string,
  token: string
): Promise<CloudPushResult> {
  const baseUrl = normalizeCloudSyncUrl(rawUrl);
  const snapshotJson = await exportAllDataAsJson();
  const parsed = JSON.parse(snapshotJson) as BackupPayload;
  const recordCount =
    (parsed.food_logs?.length ?? 0) +
    (parsed.workout_logs?.length ?? 0) +
    (parsed.weight_logs?.length ?? 0) +
    (parsed.water_logs?.length ?? 0);

  const res = await fetch(`${baseUrl}/sync/push`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      snapshotJson,
      recordCount,
      deviceLabel: `BitePulse (${Platform.OS})`,
    }),
  });
  if (!res.ok) throw new Error(await parseWorkerError(res));
  const data = (await res.json()) as { updatedAt: string; recordCount: number };
  await updateUserProfile({ cloud_last_sync_at: data.updatedAt }, { skipCloudSync: true });
  return { updatedAt: data.updatedAt, recordCount: data.recordCount };
}

export async function pullCloudBackup(
  rawUrl: string,
  token: string
): Promise<CloudPullResult> {
  const baseUrl = normalizeCloudSyncUrl(rawUrl);
  const res = await fetch(`${baseUrl}/sync/pull`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseWorkerError(res));
  const data = (await res.json()) as {
    hasSnapshot: boolean;
    snapshotJson: string | null;
    updatedAt: string | null;
    recordCount: number;
  };

  if (!data.hasSnapshot || !data.snapshotJson) {
    return { hasSnapshot: false, updatedAt: null, recordCount: 0 };
  }

  const imported = await importAllDataFromJson(data.snapshotJson, { skipCloudSync: true });
  if (data.updatedAt) {
    await updateUserProfile({ cloud_last_sync_at: data.updatedAt }, { skipCloudSync: true });
  }
  return {
    hasSnapshot: true,
    updatedAt: data.updatedAt,
    recordCount: data.recordCount,
    imported,
  };
}

let latestProfileGetter: (() => UserProfile | null) | null = null;
let autoSyncScheduler: AutoSyncScheduler | null = null;

export function cancelAutoCloudSync(): void {
  autoSyncScheduler?.cancel();
}

/**
 * 防抖自動靜默同步：任何資料改動 4 秒後延遲讀取最新已提交的 Profile 並背景上傳至 Cloudflare D1
 */
export function scheduleAutoCloudSync(
  profileOrGetter: UserProfile | null | (() => UserProfile | null),
  onSynced?: (updatedAt: string) => void
): void {
  latestProfileGetter =
    typeof profileOrGetter === 'function' ? profileOrGetter : () => profileOrGetter;

  if (!autoSyncScheduler) {
    autoSyncScheduler = createAutoSyncScheduler({
      delayMs: 4000,
      getProfile: () => latestProfileGetter?.() ?? null,
      pushFn: (syncUrl, authToken) => pushCloudBackup(syncUrl, authToken),
    });
  }

  autoSyncScheduler.schedule(onSynced);
}
