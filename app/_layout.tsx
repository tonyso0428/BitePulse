import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '@/src/i18n';
import { checkAppUpdate, openAppUpdateDownload } from '@/src/services/appUpdater';
import { HEALTH_AUTO_SYNC_INTERVAL_MS } from '@/src/services/healthConnect';
import { useAppStore } from '@/src/stores/useAppStore';
import { useTheme } from '@/src/theme/useTheme';
import { formatDateISO } from '@/src/utils/date';

export default function RootLayout() {
  const isReady = useAppStore((s) => s.isReady);
  const profile = useAppStore((s) => s.profile);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const checkedUpdateRef = useRef(false);
  const autoSyncWatchBusyRef = useRef(false);
  const lastCalendarDayRef = useRef(formatDateISO());

  useEffect(() => {
    bootstrap().catch((err) => {
      console.error('Failed to bootstrap BitePulse:', err);
    });
  }, [bootstrap]);

  // 啟動後靜默檢查 GitHub Releases 是否有新版 APK（每次開啟只檢查一次）
  useEffect(() => {
    if (!isReady || checkedUpdateRef.current) return;
    checkedUpdateRef.current = true;
    checkAppUpdate()
      .then((info) => {
        if (!info.hasUpdate) return;
        Alert.alert(
          `BitePulse 有新版本 v${info.latestVersion}`,
          `${info.releaseNotes ? `${info.releaseNotes}\n\n` : ''}目前版本：v${info.currentVersion}，點擊即可直接下載最新 APK 覆蓋更新（資料完整保留）。`,
          [
            { text: '稍後提醒', style: 'cancel' },
            {
              text: '立即下載更新',
              onPress: () => openAppUpdateDownload(info.downloadUrl),
            },
          ]
        );
      })
      .catch(() => {
        // 離線或超時靜默忽略，不干擾正常使用
      });
  }, [isReady]);

  // 若已連接過 Health Connect，啟動／切回前景／持續運行時每 3 小時自動靜默同步手錶步數並覆蓋更新
  useEffect(() => {
    if (!isReady) return;

    const maybeAutoSyncWatch = () => {
      if (autoSyncWatchBusyRef.current) return;
      const { profile: currentProfile, syncWatchWorkout } = useAppStore.getState();
      if (!currentProfile || currentProfile.health_auto_sync_enabled !== 1) return;

      const lastMs = currentProfile.health_last_sync_at
        ? Date.parse(currentProfile.health_last_sync_at)
        : 0;
      if (Number.isFinite(lastMs) && Date.now() - lastMs < HEALTH_AUTO_SYNC_INTERVAL_MS) {
        return;
      }

      autoSyncWatchBusyRef.current = true;
      syncWatchWorkout({ silent: true })
        .catch(() => {
          // 靜默自動同步失敗不干擾用戶
        })
        .finally(() => {
          autoSyncWatchBusyRef.current = false;
        });
    };

    const initTimer = setTimeout(maybeAutoSyncWatch, 2000);
    const interval = setInterval(maybeAutoSyncWatch, HEALTH_AUTO_SYNC_INTERVAL_MS);
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const todayIso = formatDateISO();
        const prevDay = lastCalendarDayRef.current;
        if (todayIso !== prevDay) {
          lastCalendarDayRef.current = todayIso;
          const { selectedDate, setSelectedDate } = useAppStore.getState();
          if (selectedDate === prevDay) {
            setSelectedDate(todayIso).catch(() => {
              // 跨午夜自動翻頁失敗時靜默忽略
            });
          }
        }
        maybeAutoSyncWatch();
      }
    });

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      sub.remove();
    };
  }, [isReady]);

  // 首次安裝的新用戶自動進入 3 步新手引導（允許跳轉雲端登入還原頁）
  useEffect(() => {
    if (!isReady || !profile) return;
    const allowedBeforeOnboard =
      segments[0] === 'onboarding' || segments[0] === 'profile-setting';
    if (profile.has_onboarded === 0 && !allowedBeforeOnboard) {
      router.replace('/onboarding');
    }
  }, [isReady, profile, segments, router]);

  if (!isReady) {
    return (
      <SafeAreaProvider>
        <View style={[styles.loading, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
            animation: 'slide_from_right',
            animationDuration: 220,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
          <Stack.Screen
            name="scanner"
            options={{
              presentation: 'fullScreenModal',
              animation: 'slide_from_bottom',
            }}
          />
          <Stack.Screen name="food-editor" />
          <Stack.Screen name="food-detail" />
          <Stack.Screen name="ai-assistant" />
          <Stack.Screen name="profile-setting" />
        </Stack>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
