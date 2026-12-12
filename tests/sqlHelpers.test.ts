import test from 'node:test';
import assert from 'node:assert/strict';

import {
  USER_PROFILE_MUTABLE_COLUMNS,
  buildPartialUpdateSql,
} from '../src/db/sqlHelpers.ts';

test('buildPartialUpdateSql omits undefined fields completely so body_fat_pct is never clobbered', () => {
  const result = buildPartialUpdateSql({
    table: 'user_profile',
    idColumn: 'id',
    idValue: 1,
    patch: {
      current_weight_kg: 71.5,
      body_fat_pct: undefined,
    },
    allowedColumns: USER_PROFILE_MUTABLE_COLUMNS,
    updatedAtIso: '2026-12-12T12:00:00.000Z',
  });

  assert.ok(result);
  assert.equal(
    result.sql,
    'UPDATE user_profile SET current_weight_kg = ?, updated_at = ? WHERE id = ?'
  );
  assert.equal(result.sql.includes('body_fat_pct'), false);
  assert.deepEqual(result.values, [71.5, '2026-12-12T12:00:00.000Z', 1]);
});

test('buildPartialUpdateSql preserves explicit null values when clearing body_fat_pct intentionally', () => {
  const result = buildPartialUpdateSql({
    table: 'user_profile',
    idColumn: 'id',
    idValue: 1,
    patch: {
      body_fat_pct: null,
    },
    allowedColumns: USER_PROFILE_MUTABLE_COLUMNS,
    updatedAtIso: '2026-12-12T12:00:00.000Z',
  });

  assert.ok(result);
  assert.equal(
    result.sql,
    'UPDATE user_profile SET body_fat_pct = ?, updated_at = ? WHERE id = ?'
  );
  assert.deepEqual(result.values, [null, '2026-12-12T12:00:00.000Z', 1]);
});

test('buildPartialUpdateSql strips unknown or injected keys not in allowedColumns and converts booleans to 0/1', () => {
  const result = buildPartialUpdateSql({
    table: 'user_profile',
    idColumn: 'id',
    idValue: 1,
    patch: {
      id: 999,
      '1=1; DROP TABLE user_profile; --': 'evil',
      has_onboarded: true,
      health_auto_sync_enabled: false,
    },
    allowedColumns: USER_PROFILE_MUTABLE_COLUMNS,
    updatedAtIso: '2026-12-12T12:00:00.000Z',
  });

  assert.ok(result);
  assert.equal(
    result.sql,
    'UPDATE user_profile SET has_onboarded = ?, health_auto_sync_enabled = ?, updated_at = ? WHERE id = ?'
  );
  assert.deepEqual(result.values, [1, 0, '2026-12-12T12:00:00.000Z', 1]);
});

test('buildPartialUpdateSql returns null when patch has no valid allowed mutable fields', () => {
  const result = buildPartialUpdateSql({
    table: 'user_profile',
    idColumn: 'id',
    idValue: 1,
    patch: {
      unknown_key: 123,
      body_fat_pct: undefined,
    },
    allowedColumns: USER_PROFILE_MUTABLE_COLUMNS,
    updatedAtIso: '2026-12-12T12:00:00.000Z',
  });

  assert.equal(result, null);
});
