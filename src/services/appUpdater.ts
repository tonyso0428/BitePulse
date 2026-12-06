import Constants from 'expo-constants';
import { Linking } from 'react-native';

const GITHUB_LATEST_RELEASE_API =
  'https://api.github.com/repos/tonyso0428/BitePulse/releases/latest';
const GITHUB_RELEASES_PAGE = 'https://github.com/tonyso0428/BitePulse/releases';

export interface AppUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes: string;
  downloadUrl: string;
  releaseUrl: string;
}

export function getCurrentAppVersion(): string {
  const configVer = Constants.expoConfig?.version?.trim() || '0.2.3';
  const isExpoGo =
    Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';
  const nativeVer = !isExpoGo ? Constants.nativeAppVersion?.trim() : undefined;

  if (nativeVer && /^\d+\.\d+/.test(nativeVer) && isNewerVersion(nativeVer, configVer)) {
    return nativeVer;
  }
  return configVer;
}

function parseSemver(ver: string): [number, number, number] {
  const clean = ver.replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function isNewerVersion(latest: string, current: string): boolean {
  const [la, lb, lc] = parseSemver(latest);
  const [ca, cb, cc] = parseSemver(current);
  if (la !== ca) return la > ca;
  if (lb !== cb) return lb > cb;
  return lc > cc;
}

/**
 * 檢查 GitHub Releases 是否有新版本 APK，讓用戶在 App 內直接一鍵下載更新
 */
export async function checkAppUpdate(): Promise<AppUpdateInfo> {
  const currentVersion = getCurrentAppVersion();

  const res = await fetch(GITHUB_LATEST_RELEASE_API, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'BitePulse-App',
    },
  });

  if (res.status === 404) {
    // 尚未建立任何 GitHub Release
    return {
      hasUpdate: false,
      currentVersion,
      latestVersion: currentVersion,
      releaseNotes: '',
      downloadUrl: GITHUB_RELEASES_PAGE,
      releaseUrl: GITHUB_RELEASES_PAGE,
    };
  }

  if (!res.ok) {
    throw new Error(`無法連接更新伺服器 (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    tag_name?: string;
    body?: string;
    html_url?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const latestVersion = (data.tag_name || currentVersion).replace(/^v/i, '');
  const apkAsset = (data.assets || []).find((a) =>
    (a.name || '').toLowerCase().endsWith('.apk')
  );
  const releaseUrl = data.html_url || GITHUB_RELEASES_PAGE;
  const downloadUrl = apkAsset?.browser_download_url || releaseUrl;

  return {
    hasUpdate: isNewerVersion(latestVersion, currentVersion),
    currentVersion,
    latestVersion,
    releaseNotes: (data.body || '').trim(),
    downloadUrl,
    releaseUrl,
  };
}

export async function openAppUpdateDownload(url: string): Promise<void> {
  await Linking.openURL(url);
}
