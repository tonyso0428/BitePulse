import type * as SQLite from 'expo-sqlite';
import type { UserProfile, WeightLog } from '../../types/models.ts';
import {
  type ReconcileBodyMetricsMode,
  isValidBodyFatPct,
  reconcileProfileBodyMetrics,
} from '../../domain/bodyMetrics.ts';
import {
  type DbMutationOptions,
  emitDbMutation,
  getDatabase,
} from '../client.ts';
import {
  USER_PROFILE_MUTABLE_COLUMNS,
  buildPartialUpdateSql,
} from '../sqlHelpers.ts';

export async function getWeightLogs(limit = 365): Promise<WeightLog[]> {
  const db = await getDatabase();
  return db.getAllAsync<WeightLog>(
    'SELECT * FROM weight_logs ORDER BY log_date DESC, created_at DESC LIMIT ?',
    [limit]
  );
}

export async function syncProfileFromWeightLogs(
  db: SQLite.SQLiteDatabase,
  params?: {
    explicitBodyFatPct?: number | null;
    editedLogDate?: string;
    mode?: ReconcileBodyMetricsMode;
  }
): Promise<void> {
  const [currentProfile, weightLogs] = await Promise.all([
    db.getFirstAsync<Pick<UserProfile, 'current_weight_kg' | 'body_fat_pct'>>(
      'SELECT current_weight_kg, body_fat_pct FROM user_profile WHERE id = 1'
    ),
    db.getAllAsync<WeightLog>(
      'SELECT * FROM weight_logs ORDER BY log_date DESC, created_at DESC LIMIT 400'
    ),
  ]);

  if (!currentProfile) return;

  const reconciled = reconcileProfileBodyMetrics({
    currentProfile,
    weightLogs,
    explicitBodyFatPct: params?.explicitBodyFatPct,
    editedLogDate: params?.editedLogDate,
    mode: params?.mode,
  });

  const built = buildPartialUpdateSql({
    table: 'user_profile',
    idColumn: 'id',
    idValue: 1,
    patch: {
      current_weight_kg: reconciled.current_weight_kg,
      body_fat_pct: reconciled.body_fat_pct,
    },
    allowedColumns: USER_PROFILE_MUTABLE_COLUMNS,
    updatedAtIso: new Date().toISOString(),
  });

  if (built) {
    await db.runAsync(built.sql, built.values);
  }
}

export async function upsertWeightLog(
  input: {
    log_date: string;
    weight_kg: number;
    body_fat_pct?: number | null;
    note?: string | null;
  },
  options?: DbMutationOptions
): Promise<WeightLog> {
  const db = await getDatabase();
  const id = `wt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const roundedWeight = Math.round(input.weight_kg * 100) / 100;

  const hasExplicitBf = input.body_fat_pct !== undefined;
  const normalizedBf =
    hasExplicitBf && isValidBodyFatPct(input.body_fat_pct)
      ? Math.round(input.body_fat_pct * 10) / 10
      : null;

  const hasExplicitNote = input.note !== undefined;
  const normalizedNote = hasExplicitNote ? input.note ?? null : null;

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO weight_logs (id, log_date, weight_kg, body_fat_pct, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(log_date) DO UPDATE SET
         weight_kg = excluded.weight_kg,
         body_fat_pct = CASE WHEN ? = 1 THEN excluded.body_fat_pct ELSE weight_logs.body_fat_pct END,
         note = CASE WHEN ? = 1 THEN excluded.note ELSE weight_logs.note END,
         created_at = excluded.created_at`,
      [
        id,
        input.log_date,
        roundedWeight,
        normalizedBf,
        normalizedNote,
        now,
        hasExplicitBf ? 1 : 0,
        hasExplicitNote ? 1 : 0,
      ]
    );

    await syncProfileFromWeightLogs(db, {
      explicitBodyFatPct: hasExplicitBf ? normalizedBf : undefined,
      editedLogDate: input.log_date,
      mode: 'upsert_log',
    });
  });

  const saved = await db.getFirstAsync<WeightLog>(
    'SELECT * FROM weight_logs WHERE log_date = ? LIMIT 1',
    [input.log_date]
  );

  emitDbMutation('weight_logs', options);

  return (
    saved ?? {
      id,
      log_date: input.log_date,
      weight_kg: roundedWeight,
      body_fat_pct: normalizedBf,
      note: normalizedNote,
      created_at: now,
    }
  );
}

export const addWeightLog = upsertWeightLog;

export async function deleteWeightLog(
  id: string,
  options?: DbMutationOptions
): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM weight_logs WHERE id = ?', [id]);
    await syncProfileFromWeightLogs(db, { mode: 'delete_log' });
  });
  emitDbMutation('weight_logs', options);
}
