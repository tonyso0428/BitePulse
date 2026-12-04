import Constants from 'expo-constants';
import { Platform } from 'react-native';

export interface HealthSyncResult {
  supported: boolean;
  stepsToday: number;
  activeCaloriesKcal: number;
  message: string;
}

/**
 * Android Health Connect 适配层（对接小米运动健康 Mi Fitness / 红米手表）
 * - Expo Go 沙盒不包含 Health Connect 原生 AAR，检测后给出清晰升级 Development Build 指引
 * - 打包为 Expo Development Build 并接入 react-native-health-connect 后，可在此直接读取 Steps 与 ActiveCaloriesBurned
 */
export async function syncHealthConnectToday(): Promise<HealthSyncResult> {
  if (Platform.OS !== 'android') {
    return {
      supported: false,
      stepsToday: 0,
      activeCaloriesKcal: 0,
      message: 'Android Health Connect 僅適用於 Android 裝置（iOS 將對應預留 HealthKit）。',
    };
  }

  const isExpoGo = Constants.appOwnership === 'expo';
  if (isExpoGo) {
    return {
      supported: false,
      stepsToday: 0,
      activeCaloriesKcal: 0,
      message:
        '目前運行於 Expo Go 預覽環境，Android Health Connect 需要原生權限宣告。請於後續使用 EAS Development Build 打包獨立 APK 後即可自動同步小米運動健康 / 紅米手錶步數與消耗；現階段可直接在下方輸入手錶顯示的卡路里。',
    };
  }

  return {
    supported: false,
    stepsToday: 0,
    activeCaloriesKcal: 0,
    message: '尚未連結 Health Connect 原生模組，請先確認已在小米運動健康中開啟「連接 Health Connect」。',
  };
}
