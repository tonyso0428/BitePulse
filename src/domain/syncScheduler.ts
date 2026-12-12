export interface CloudSyncCredentialsSnapshot {
  cloud_sync_url: string | null;
  cloud_auth_token: string | null;
}

export interface AutoSyncScheduler {
  schedule: (onSyncedOverride?: (updatedAt: string) => void) => void;
  cancel: () => void;
}

/**
 * 純函數雲端防抖排程器：
 * - 在計時器到期觸發當下才透過 `getProfile()` 延遲讀取最新已提交的 Store 狀態（解決 DB emit 早於 Zustand set 的時序落差）
 * - 支援 `cancel()` 於登出時立即清除待執行排程，且到期時二次校驗 token 非空，杜絕登出後殘留推送
 */
export function createAutoSyncScheduler(params: {
  delayMs?: number;
  getProfile: () => CloudSyncCredentialsSnapshot | null;
  pushFn: (syncUrl: string, authToken: string) => Promise<{ updatedAt: string }>;
  onSynced?: (updatedAt: string) => void;
}): AutoSyncScheduler {
  const delayMs = params.delayMs ?? 4000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latestCallback: ((updatedAt: string) => void) | undefined = params.onSynced;

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const schedule = (onSyncedOverride?: (updatedAt: string) => void) => {
    if (onSyncedOverride) {
      latestCallback = onSyncedOverride;
    }
    cancel();
    timer = setTimeout(() => {
      timer = null;
      const current = params.getProfile();
      if (!current?.cloud_sync_url || !current?.cloud_auth_token) {
        return;
      }
      params
        .pushFn(current.cloud_sync_url, current.cloud_auth_token)
        .then((res) => {
          // 推送返回時再次確認尚未登出，避免覆寫已登出的狀態
          const afterPush = params.getProfile();
          if (afterPush?.cloud_auth_token) {
            latestCallback?.(res.updatedAt);
          }
        })
        .catch(() => {
          // 離線或網路波動時靜默保留於本機 SQLite
        });
    }, delayMs);
  };

  return { schedule, cancel };
}
