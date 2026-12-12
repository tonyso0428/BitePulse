import type { UserProfile, WeightLog } from '../types/models.ts';

export const MIN_VALID_BODY_FAT_PCT = 4;
export const MAX_VALID_BODY_FAT_PCT = 60;

export function isValidBodyFatPct(pct: number | null | undefined): pct is number {
  return (
    typeof pct === 'number' &&
    Number.isFinite(pct) &&
    pct >= MIN_VALID_BODY_FAT_PCT &&
    pct <= MAX_VALID_BODY_FAT_PCT
  );
}

/**
 * 將體重記錄按 log_date 單日唯一化並升序排列：
 * - 同一天有多筆時，取 created_at 最新的一筆體重
 * - 若最新一筆未填體脂率（null），自動繼承同日較早記錄中有效的體脂率，絕不無故遺失
 */
export function deduplicateWeightLogsByDate(logs: WeightLog[]): WeightLog[] {
  const byDate = new Map<string, WeightLog>();

  for (const entry of logs) {
    const existing = byDate.get(entry.log_date);
    if (!existing) {
      byDate.set(entry.log_date, { ...entry });
      continue;
    }

    const isNewer = (entry.created_at || '') >= (existing.created_at || '');
    const primary = isNewer ? entry : existing;
    const secondary = isNewer ? existing : entry;

    const mergedBodyFat = isValidBodyFatPct(primary.body_fat_pct)
      ? primary.body_fat_pct
      : isValidBodyFatPct(secondary.body_fat_pct)
      ? secondary.body_fat_pct
      : null;

    byDate.set(entry.log_date, {
      ...primary,
      body_fat_pct: mergedBodyFat,
    });
  }

  return Array.from(byDate.values()).sort((a, b) => a.log_date.localeCompare(b.log_date));
}

/**
 * 單一真相對帳：根據最新體重日誌與本次操作語意，計算應同步回 user_profile 的 current_weight_kg 與 body_fat_pct
 * - 鐵律 1：日常記錄體重未填體脂率（explicitBodyFatPct 為 undefined 或 null）時，100% 保留現有 profile.body_fat_pct
 * - 鐵律 2：補記過去日期的體重（editedLogDate < 最新體重日期）時，絕不覆蓋最新 current_weight_kg 與最新體脂率
 */
export function reconcileProfileBodyMetrics(params: {
  currentProfile: Pick<UserProfile, 'current_weight_kg' | 'body_fat_pct'>;
  weightLogs: WeightLog[];
  explicitBodyFatPct?: number | null;
  editedLogDate?: string;
}): { current_weight_kg: number; body_fat_pct: number | null } {
  const { currentProfile, weightLogs, explicitBodyFatPct, editedLogDate } = params;
  const dedupAsc = deduplicateWeightLogsByDate(weightLogs);

  if (dedupAsc.length === 0) {
    return {
      current_weight_kg: currentProfile.current_weight_kg,
      body_fat_pct: isValidBodyFatPct(explicitBodyFatPct)
        ? Math.round(explicitBodyFatPct * 10) / 10
        : currentProfile.body_fat_pct,
    };
  }

  const newestLog = dedupAsc[dedupAsc.length - 1];
  const nextWeight = Math.round(newestLog.weight_kg * 10) / 10;

  const isEditingLatestDate = !editedLogDate || editedLogDate >= newestLog.log_date;

  // 若用戶在最新日期明確輸入了有效的新體脂率，採用新體脂率
  if (isEditingLatestDate && isValidBodyFatPct(explicitBodyFatPct)) {
    return {
      current_weight_kg: nextWeight,
      body_fat_pct: Math.round(explicitBodyFatPct * 10) / 10,
    };
  }

  // 若目前 profile 已有有效體脂率，且本次並未在最新日期提供新體脂率，嚴格保留現有體脂率！
  if (isValidBodyFatPct(currentProfile.body_fat_pct)) {
    // 但若最新一筆日誌本身帶有更新的體脂率（例如從 Excel / 雲端匯入），則採用最新日誌上的有效體脂率
    if (editedLogDate === undefined) {
      for (let i = dedupAsc.length - 1; i >= 0; i--) {
        const bf = dedupAsc[i].body_fat_pct;
        if (isValidBodyFatPct(bf)) {
          return {
            current_weight_kg: nextWeight,
            body_fat_pct: Math.round(bf * 10) / 10,
          };
        }
      }
    }
    return {
      current_weight_kg: nextWeight,
      body_fat_pct: currentProfile.body_fat_pct,
    };
  }

  // 若 profile 原本沒有體脂率，嘗試從歷史體重記錄中找最近一次非空有效體脂率補回
  for (let i = dedupAsc.length - 1; i >= 0; i--) {
    const bf = dedupAsc[i].body_fat_pct;
    if (isValidBodyFatPct(bf)) {
      return {
        current_weight_kg: nextWeight,
        body_fat_pct: Math.round(bf * 10) / 10,
      };
    }
  }

  return {
    current_weight_kg: nextWeight,
    body_fat_pct: null,
  };
}
