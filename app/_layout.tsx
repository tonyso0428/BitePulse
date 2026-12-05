import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '@/src/i18n';
import { checkAppUpdate, openAppUpdateDownload } from '@/src/services/appUpdater';
import { useAppStore } from '@/src/stores/useAppStore';
import { useTheme } from '@/src/theme/useTheme';

export default function RootLayout() {
  const isReady = useAppStore((s) => s.isReady);
  const profile = useAppStore((s) => s.profile);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const checkedUpdateRef = useRef(false);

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
