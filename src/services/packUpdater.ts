import {
  DataPackFoodInput,
  getInstalledPackVersions,
  getTotalFoodCount,
  importFoodPack,
} from '@/src/db/database';

const REMOTE_PACKS_BASE_URL =
  'https://raw.githubusercontent.com/tonyso0428/BitePulse/main/data/packs';

interface RemotePackEntry {
  id: string;
  name: string;
  version: number;
  file: string;
}

interface RemotePackManifest {
  schema_version: number;
  updated_at: string;
  packs: RemotePackEntry[];
}

export interface PackSyncSummary {
  updatedPacks: number;
  importedItems: number;
  totalFoodsInDb: number;
  message: string;
}

/**
 * 从 GitHub Raw 免费静态托管检查并增量热更新食物数据包（无需重新打包安装 APK）
 */
export async function syncRemoteFoodPacks(): Promise<PackSyncSummary> {
  const manifestRes = await fetch(`${REMOTE_PACKS_BASE_URL}/manifest.json?t=${Date.now()}`, {
    headers: { Accept: 'application/json' },
  });

  if (!manifestRes.ok) {
    throw new Error(`無法取得雲端食物庫清單 (HTTP ${manifestRes.status})`);
  }

  const manifest = (await manifestRes.json()) as RemotePackManifest;
  const installed = await getInstalledPackVersions();

  let updatedPacks = 0;
  let importedItems = 0;

  for (const pack of manifest.packs ?? []) {
    const localVer = installed[pack.id] ?? 0;
    if (pack.version <= localVer) {
      continue;
    }

    const packRes = await fetch(`${REMOTE_PACKS_BASE_URL}/${pack.file}?t=${Date.now()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!packRes.ok) {
      continue;
    }

    const items = (await packRes.json()) as DataPackFoodInput[];
    if (Array.isArray(items) && items.length > 0) {
      const count = await importFoodPack(pack.id, pack.version, items);
      updatedPacks += 1;
      importedItems += count;
    }
  }

  const totalFoodsInDb = await getTotalFoodCount();
  const message =
    updatedPacks > 0
      ? `已熱更新 ${updatedPacks} 個數據包（處理 ${importedItems} 項食物），目前本地食物庫共 ${totalFoodsInDb} 項！`
      : `本地食物庫已是最新版本（共 ${totalFoodsInDb} 項食物）。`;

  return {
    updatedPacks,
    importedItems,
    totalFoodsInDb,
    message,
  };
}
