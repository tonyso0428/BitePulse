import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '@/src/i18n';
import { useAppStore } from '@/src/stores/useAppStore';
import { useTheme } from '@/src/theme/useTheme';

export default function RootLayout() {
  const isReady = useAppStore((s) => s.isReady);
  const profile = useAppStore((s) => s.profile);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    bootstrap().catch((err) => {
      console.error('Failed to bootstrap BitePulse:', err);
    });
  }, [bootstrap]);

  // 首次安裝的新用戶自動進入 3 步新手引導
  useEffect(() => {
    if (!isReady || !profile) return;
    const inOnboarding = segments[0] === 'onboarding';
    if (profile.has_onboarded === 0 && !inOnboarding) {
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
