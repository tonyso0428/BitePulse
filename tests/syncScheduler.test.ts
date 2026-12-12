import test from 'node:test';
import assert from 'node:assert/strict';

import { createAutoSyncScheduler } from '../src/domain/syncScheduler.ts';

test('createAutoSyncScheduler reads latest profile lazily when timer fires and aborts if logged out', async () => {
  let latestProfile: { cloud_sync_url: string | null; cloud_auth_token: string | null } | null = {
    cloud_sync_url: 'https://worker.example.dev',
    cloud_auth_token: null,
  };
  const pushedCalls: Array<{ url: string; token: string }> = [];
  const syncedTimestamps: string[] = [];

  const scheduler = createAutoSyncScheduler({
    delayMs: 25,
    getProfile: () => latestProfile,
    pushFn: async (url, token) => {
      pushedCalls.push({ url, token });
      return { updatedAt: '2026-12-12T13:45:00.000Z' };
    },
    onSynced: (ts) => syncedTimestamps.push(ts),
  });

  // 1. Even if scheduled 2ms before store commits token, lazy read picks up committed token when timer fires
  scheduler.schedule();
  latestProfile = {
    cloud_sync_url: 'https://worker.example.dev',
    cloud_auth_token: 'tok_live_123',
  };
  await new Promise((r) => setTimeout(r, 45));

  assert.equal(pushedCalls.length, 1);
  assert.deepEqual(pushedCalls[0], {
    url: 'https://worker.example.dev',
    token: 'tok_live_123',
  });
  assert.deepEqual(syncedTimestamps, ['2026-12-12T13:45:00.000Z']);

  // 2. If scheduled right before logout, cancel() + lazy token check guarantee zero post-logout push
  scheduler.schedule();
  latestProfile = {
    cloud_sync_url: 'https://worker.example.dev',
    cloud_auth_token: null,
  };
  scheduler.cancel();
  await new Promise((r) => setTimeout(r, 45));

  assert.equal(pushedCalls.length, 1);
});
