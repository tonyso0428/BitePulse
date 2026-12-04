import Constants from 'expo-constants';
import { Platform } from 'react-native';

export interface HealthSyncResult {
  supported: boolean;
  stepsToday: number;
  activeCaloriesKcal: number;
  message: string;
}

/**
 * Android Health Connect 真機適配層（對接小米運動健康 Mi Fitness / 紅米手錶 / 三星 / Google Fit）
 * - 獨立 Android APK 直接調用 react-native-health-connect v5 讀取今日步數與活動消耗
 * - Expo Go 預覽環境安全降級提示
 */
export async function syncHealthConnectToday(): Promise<HealthSyncResult> {
  if (Platform.OS !== 'android') {
    return {
      supported: false,
      stepsToday: 0,
      activeCaloriesKcal: 0,
      message: 'Android Health Connect 僅適用於 Android 裝置。',
    };
  }

  const isExpoGo = Constants.appOwnership === 'expo';
  if (isExpoGo) {
    return {
      supported: false,
      stepsToday: 0,
      activeCaloriesKcal: 0,
      message:
        '目前運行於 Expo Go 預覽環境，請安裝 BitePulse 獨立 Android APK 後即可直接透過 Health Connect 同步小米 / 紅米手錶步數與活動消耗。',
    };
  }

  try {
    const hc = await import('react-native-health-connect');
    const status = await hc.getSdkStatus();

    if (status !== hc.SdkAvailabilityStatus.SDK_AVAILABLE) {
      return {
        supported: false,
        stepsToday: 0,
        activeCaloriesKcal: 0,
        message:
          '手機尚未啟用或安裝 Google Health Connect。請在系統設定或 Play 商店開啟「健康連線 (Health Connect)」，並在小米運動健康 App 內開啟「同步至 Health Connect」。',
      };
    }

    const ok = await hc.initialize();
    if (!ok) {
      return {
        supported: false,
        stepsToday: 0,
        activeCaloriesKcal: 0,
        message: 'Health Connect 初始化失敗，請確認已授予「健康連線」存取權限。',
      };
    }

    await hc.requestPermission([
      { accessType: 'read', recordType: 'Steps' },
      { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
    ]);

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const timeRangeFilter = {
      operator: 'between' as const,
      startTime: startOfDay.toISOString(),
      endTime: now.toISOString(),
    };

    const [stepsRes, calRes] = await Promise.all([
      hc.readRecords('Steps', { timeRangeFilter }).catch(() => ({ records: [] })),
      hc.readRecords('ActiveCaloriesBurned', { timeRangeFilter }).catch(() => ({ records: [] })),
    ]);

    const stepsToday = stepsRes.records.reduce(
      (sum, rec) => sum + (typeof rec.count === 'number' ? rec.count : 0),
      0
    );

    const rawActiveKcal = calRes.records.reduce((sum, rec) => {
      const val = rec.energy?.inKilocalories ?? 0;
      return sum + (Number.isFinite(val) ? val : 0);
    }, 0);

    // 若手錶只同步了步數未同步活動卡路里，按每步約 0.04 kcal 估算參考值
    const activeCaloriesKcal =
      rawActiveKcal > 0
        ? Math.round(rawActiveKcal)
        : stepsToday > 0
        ? Math.round(stepsToday * 0.04)
        : 0;

    if (stepsToday === 0 && activeCaloriesKcal === 0) {
      return {
        supported: true,
        stepsToday: 0,
        activeCaloriesKcal: 0,
        message:
          '已成功連線 Health Connect，但今日尚無步數或消耗數據。請先打開小米運動健康 / 手錶 App 同步一次數據後再重試。',
      };
    }

    return {
      supported: true,
      stepsToday: Math.round(stepsToday),
      activeCaloriesKcal,
      message: `已從 Health Connect 讀取今日數據：步數 ${Math.round(stepsToday).toLocaleString()} 步 · 活動消耗約 ${activeCaloriesKcal} kcal`,
    };
  } catch (err) {
    return {
      supported: false,
      stepsToday: 0,
      activeCaloriesKcal: 0,
      message: `讀取 Health Connect 失敗：${
        err instanceof Error ? err.message : '請確認已授權步數與卡路里讀取權限。'
      }`,
    };
  }
}

export async function openHealthConnectAppSettings(): Promise<void> {
  if (Platform.OS !== 'android' || Constants.appOwnership === 'expo') return;
  try {
    const hc = await import('react-native-health-connect');
    hc.openHealthConnectSettings();
  } catch {
    // 靜默忽略
  }
}
