import {
  DataPackFoodInput,
  getInstalledPackVersions,
  getTotalFoodCount,
  importFoodPack,
} from '@/src/db/database';

// 本地内置数据包回退（私有仓库或离线环境下直接从本地分包秒速同步，永不 404）
import localManifest from '@/data/packs/manifest.json';
import localMonthlyNew from '@/data/packs/pack_monthly_new.json';
import localProduce from '@/data/packs/pack_01_produce.json';
import localBasics from '@/data/packs/pack_02_basics.json';
import localChainsA from '@/data/packs/pack_03_hk_chains_a.json';
import localChainsB from '@/data/packs/pack_04_hk_chains_b.json';
import localChainsC from '@/data/packs/pack_05_hk_chains_c.json';
import localPackagedHkJp from '@/data/packs/pack_06_packaged_hk_jp.json';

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

const LOCAL_PACK_DATA: Record<string, DataPackFoodInput[]> = {
  'pack_monthly_new.json': localMonthlyNew as DataPackFoodInput[],
  'pack_01_produce.json': localProduce as DataPackFoodInput[],
  'pack_02_basics.json': localBasics as DataPackFoodInput[],
  'pack_03_hk_chains_a.json': localChainsA as DataPackFoodInput[],
  'pack_04_hk_chains_b.json': localChainsB as DataPackFoodInput[],
  'pack_05_hk_chains_c.json': localChainsC as DataPackFoodInput[],
  'pack_06_packaged_hk_jp.json': localPackagedHkJp as DataPackFoodInput[],
};

export interface PackSyncSummary {
  updatedPacks: number;
  importedItems: number;
  totalFoodsInDb: number;
  source: 'remote' | 'bundled';
  message: string;
}

/**
 * 同步食物数据包：
 * 1. 优先尝试从 GitHub Raw 远端拉取最新数据包（公开仓库/静态托管热更新）
 * 2. 若仓库为私有 (404) 或离线环境，自动无缝回退到 App 内置最新分包同步，确保永不失败
 */
export async function syncRemoteFoodPacks(): Promise<PackSyncSummary> {
  let manifest: RemotePackManifest | null = null;
  let source: 'remote' | 'bundled' = 'remote';

  try {
    const manifestRes = await fetch(`${REMOTE_PACKS_BASE_URL}/manifest.json?t=${Date.now()}`, {
      headers: { Accept: 'application/json' },
    });
    if (manifestRes.ok) {
      manifest = (await manifestRes.json()) as RemotePackManifest;
    }
  } catch {
    // 网络异常时静默走内置分包回退
  }

  if (!manifest) {
    manifest = localManifest as RemotePackManifest;
    source = 'bundled';
  }

  const installed = await getInstalledPackVersions();
  let updatedPacks = 0;
  let importedItems = 0;

  for (const pack of manifest.packs ?? []) {
    const localVer = installed[pack.id] ?? 0;
    if (pack.version <= localVer) {
      continue;
    }

    let items: DataPackFoodInput[] | null = null;

    if (source === 'remote') {
      try {
        const packRes = await fetch(`${REMOTE_PACKS_BASE_URL}/${pack.file}?t=${Date.now()}`, {
          headers: { Accept: 'application/json' },
        });
        if (packRes.ok) {
          items = (await packRes.json()) as DataPackFoodInput[];
        }
      } catch {
        // 单包远端失败回退本地
      }
    }

    if (!items && LOCAL_PACK_DATA[pack.file]) {
      items = LOCAL_PACK_DATA[pack.file];
    }

    if (Array.isArray(items) && items.length > 0) {
      const count = await importFoodPack(pack.id, pack.version, items);
      updatedPacks += 1;
      importedItems += count;
    }
  }

  const totalFoodsInDb = await getTotalFoodCount();
  const modeLabel = source === 'remote' ? '雲端熱更新' : '離線內置數據包同步';
  const message =
    updatedPacks > 0
      ? `已完成${modeLabel}（${updatedPacks} 個分包、處理 ${importedItems} 項），目前本地食物庫共 ${totalFoodsInDb} 項！`
      : `本地食物庫已是最新版本（共 ${totalFoodsInDb} 項食物）。`;

  return {
    updatedPacks,
    importedItems,
    totalFoodsInDb,
    source,
    message,
  };
}
