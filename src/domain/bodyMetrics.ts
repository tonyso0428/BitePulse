import type { UserProfile, WeightLog } from '../types/models.ts';

export const MIN_VALID_BODY_FAT_PCT = 4;
export const MAX_VALID_BODY_FAT_PCT = 60;

export type ReconcileBodyMetricsMode =
  | 'upsert_log'
  | 'delete_log'
  | 'excel_import'
  | 'json_restore';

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
 * 單一真相對帳：按明確操作意圖（upsert_log / delete_log / excel_import / json_restore）同步 current_weight_kg 與 body_fat_pct
 * - 日常記體重未填體脂（explicitBodyFatPct === undefined）：嚴格保留現有 profile.body_fat_pct（無論是 18.5% 還是用戶主動清空的 null）
 * - 用戶在最新日期主動清空體脂（explicitBodyFatPct === null）：明確寫入 null，且後續日常記體重絕不從舊歷史反向復活
 * - 補記過去日期體重（editedLogDate < newestLog.log_date）：絕不覆蓋最新體重與體脂率
 * - 刪除體重或匯入無體脂欄位的 Excel：絕不回溯幾個月前的舊體脂覆蓋較新的 profile.body_fat_pct
 */
export function reconcileProfileBodyMetrics(params: {
  currentProfile: Pick<UserProfile, 'current_weight_kg' | 'body_fat_pct'>;
  weightLogs: WeightLog[];
  explicitBodyFatPct?: number | null;
  editedLogDate?: string;
  mode?: ReconcileBodyMetricsMode;
}): { current_weight_kg: number; body_fat_pct: number | null } {
  const { currentProfile, weightLogs, explicitBodyFatPct, editedLogDate } = params;
  const resolvedMode: ReconcileBodyMetricsMode =
    params.mode ?? (editedLogDate !== undefined ? 'upsert_log' : 'delete_log');

  const currentValidBf = isValidBodyFatPct(currentProfile.body_fat_pct)
    ? Math.round(currentProfile.body_fat_pct * 10) / 10
    : null;

  const dedupAsc = deduplicateWeightLogsByDate(weightLogs);

  if (dedupAsc.length === 0) {
    return {
      current_weight_kg: currentProfile.current_weight_kg,
      body_fat_pct:
        explicitBodyFatPct !== undefined
          ? isValidBodyFatPct(explicitBodyFatPct)
            ? Math.round(explicitBodyFatPct * 10) / 10
            : null
          : currentValidBf,
    };
  }

  const newestLog = dedupAsc[dedupAsc.length - 1];
  const nextWeight = Math.round(newestLog.weight_kg * 10) / 10;

  if (resolvedMode === 'upsert_log') {
    const isEditingLatestDate = !editedLogDate || editedLogDate >= newestLog.log_date;
    if (isEditingLatestDate && explicitBodyFatPct !== undefined) {
      return {
        current_weight_kg: nextWeight,
        body_fat_pct: isValidBodyFatPct(explicitBodyFatPct)
          ? Math.round(explicitBodyFatPct * 10) / 10
          : null,
      };
    }
    return {
      current_weight_kg: nextWeight,
      body_fat_pct: currentValidBf,
    };
  }

  if (resolvedMode === 'delete_log') {
    return {
      current_weight_kg: nextWeight,
      body_fat_pct: currentValidBf,
    };
  }

  if (resolvedMode === 'excel_import') {
    return {
      current_weight_kg: nextWeight,
      body_fat_pct: isValidBodyFatPct(newestLog.body_fat_pct)
        ? Math.round(newestLog.body_fat_pct * 10) / 10
        : currentValidBf,
    };
  }

  // json_restore
  if (explicitBodyFatPct !== undefined) {
    return {
      current_weight_kg: nextWeight,
      body_fat_pct: isValidBodyFatPct(explicitBodyFatPct)
        ? Math.round(explicitBodyFatPct * 10) / 10
        : null,
    };
  }

  return {
    current_weight_kg: nextWeight,
    body_fat_pct: isValidBodyFatPct(newestLog.body_fat_pct)
      ? Math.round(newestLog.body_fat_pct * 10) / 10
      : currentValidBf,
  };
}
