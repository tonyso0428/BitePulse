const SAFE_SQL_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export const USER_PROFILE_MUTABLE_COLUMNS = [
  'nickname',
  'height_cm',
  'birth_year',
  'sex',
  'current_weight_kg',
  'target_weight_kg',
  'body_fat_pct',
  'activity_level',
  'goal_type',
  'workout_calorie_ratio',
  'daily_water_goal_ml',
  'language',
  'theme_mode',
  'gemini_api_key',
  'ai_provider',
  'ai_api_key',
  'ai_base_url',
  'ai_model',
  'has_onboarded',
  'cloud_sync_url',
  'cloud_username',
  'cloud_auth_token',
  'cloud_last_sync_at',
  'health_auto_sync_enabled',
  'health_last_sync_at',
  'dietary_exclusions',
] as const;

export interface BuildPartialUpdateSqlParams {
  table: string;
  idColumn: string;
  idValue: string | number;
  patch: Record<string, unknown>;
  allowedColumns: readonly string[];
  updatedAtIso?: string;
}

export interface PartialUpdateSqlResult {
  sql: string;
  values: (string | number | null)[];
}

function assertSafeIdentifier(identifier: string, label: string): void {
  if (!SAFE_SQL_IDENTIFIER.test(identifier)) {
    throw new Error(`Unsafe SQL ${label}: ${identifier}`);
  }
}

function toSqlValue(column: string, raw: unknown): string | number | null {
  if (raw === null) return null;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      throw new Error(`Non-finite numeric value for column "${column}"`);
    }
    return raw;
  }
  if (typeof raw === 'string') return raw;
  throw new Error(`Unsupported SQL parameter type "${typeof raw}" for column "${column}"`);
}

/**
 * 构建带列白名单校验的动态部分 UPDATE 语句：
 * - `undefined` 字段完全不进入 SET 子句（杜绝未传字段把已有值覆盖为 NULL）
 * - `null` 字段显式写入 `col = ?` 并绑定 `null`（支持用户主动清空可选字段如体脂率）
 * - 非白名单字段与非法标识符一律拦截剔除
 */
export function buildPartialUpdateSql(
  params: BuildPartialUpdateSqlParams
): PartialUpdateSqlResult | null {
  const { table, idColumn, idValue, patch, allowedColumns, updatedAtIso } = params;
  assertSafeIdentifier(table, 'table');
  assertSafeIdentifier(idColumn, 'idColumn');

  const allowedSet = new Set(allowedColumns);
  const setClauses: string[] = [];
  const values: (string | number | null)[] = [];

  for (const [key, rawVal] of Object.entries(patch)) {
    if (rawVal === undefined) continue;
    if (!allowedSet.has(key)) continue;
    assertSafeIdentifier(key, 'column');

    setClauses.push(`${key} = ?`);
    values.push(toSqlValue(key, rawVal));
  }

  if (setClauses.length === 0) {
    return null;
  }

  if (updatedAtIso !== undefined && !Object.prototype.hasOwnProperty.call(patch, 'updated_at')) {
    setClauses.push('updated_at = ?');
    values.push(updatedAtIso);
  }

  values.push(toSqlValue(idColumn, idValue));

  return {
    sql: `UPDATE ${table} SET ${setClauses.join(', ')} WHERE ${idColumn} = ?`,
    values,
  };
}
