import type { UserProfile } from '../../types/models.ts';
import { isValidBodyFatPct } from '../../domain/bodyMetrics.ts';
import {
  type DbMutationOptions,
  emitDbMutation,
  getDatabase,
} from '../client.ts';
import {
  USER_PROFILE_MUTABLE_COLUMNS,
  buildPartialUpdateSql,
} from '../sqlHelpers.ts';

export async function getUserProfile(): Promise<UserProfile> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<UserProfile>('SELECT * FROM user_profile WHERE id = 1');
  if (!row) {
    throw new Error('Default user_profile row not found');
  }
  return row;
}

export async function updateUserProfile(
  patch: Partial<Omit<UserProfile, 'id' | 'updated_at'>>,
  options?: DbMutationOptions
): Promise<UserProfile> {
  const db = await getDatabase();
  const normalizedPatch: Record<string, unknown> = { ...patch };

  if (typeof normalizedPatch.nickname === 'string') {
    normalizedPatch.nickname = normalizedPatch.nickname.trim() || 'BitePulse 用戶';
  }

  if (normalizedPatch.body_fat_pct !== undefined && normalizedPatch.body_fat_pct !== null) {
    const rawBf = Number(normalizedPatch.body_fat_pct);
    normalizedPatch.body_fat_pct = isValidBodyFatPct(rawBf)
      ? Math.round(rawBf * 10) / 10
      : null;
  }

  const now = new Date().toISOString();
  const built = buildPartialUpdateSql({
    table: 'user_profile',
    idColumn: 'id',
    idValue: 1,
    patch: normalizedPatch,
    allowedColumns: USER_PROFILE_MUTABLE_COLUMNS,
    updatedAtIso: now,
  });

  if (!built) {
    return getUserProfile();
  }

  await db.runAsync(built.sql, built.values);
  const updated = await getUserProfile();
  emitDbMutation('profile', options);
  return updated;
}
