import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AboutSection } from '@/src/components/settings/AboutSection';
import { AiEngineSection } from '@/src/components/settings/AiEngineSection';
import { BackupSection } from '@/src/components/settings/BackupSection';
import { BodyProfileSection } from '@/src/components/settings/BodyProfileSection';
import { CloudSyncSection } from '@/src/components/settings/CloudSyncSection';
import { GoalsSection } from '@/src/components/settings/GoalsSection';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';

type SettingSection = 'body' | 'goals' | 'ai' | 'cloud' | 'backup' | 'about';

const SECTION_TITLES: Record<SettingSection, string> = {
  body: '編輯身體資料',
  goals: '營養與運動目標',
  ai: 'AI 營養引擎設定',
  cloud: '雲端帳號與自動同步',
  backup: '本地資料備份與還原',
  about: '數據來源與版本資訊',
};

export default function ProfileSettingDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const section: SettingSection =
    params.section === 'goals' ||
    params.section === 'ai' ||
    params.section === 'cloud' ||
    params.section === 'backup' ||
    params.section === 'about'
      ? params.section
      : 'body';

  const profile = useAppStore((s) => s.profile);
  const patchProfile = useAppStore((s) => s.patchProfile);
  const bootstrap = useAppStore((s) => s.bootstrap);

  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashNotice = useCallback((msg: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStatusBanner(msg);
    timerRef.current = setTimeout(() => {
      setStatusBanner(null);
      timerRef.current = null;
    }, 2400);
  }, []);

  if (!profile) return null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.title}>{SECTION_TITLES[section]}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {statusBanner && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{statusBanner}</Text>
          </View>
        )}

        {section === 'body' && (
          <BodyProfileSection
            profile={profile}
            patchProfile={patchProfile}
            onNotice={flashNotice}
          />
        )}
        {section === 'goals' && (
          <GoalsSection profile={profile} patchProfile={patchProfile} onNotice={flashNotice} />
        )}
        {section === 'ai' && (
          <AiEngineSection profile={profile} patchProfile={patchProfile} onNotice={flashNotice} />
        )}
        {section === 'cloud' && (
          <CloudSyncSection
            profile={profile}
            patchProfile={patchProfile}
            bootstrap={bootstrap}
            onNotice={flashNotice}
          />
        )}
        {section === 'backup' && <BackupSection bootstrap={bootstrap} onNotice={flashNotice} />}
        {section === 'about' && <AboutSection />}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderSubtle,
    },
    title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
    content: { padding: Spacing.lg, paddingBottom: 40 },
    banner: {
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      padding: 12,
      marginBottom: Spacing.md,
    },
    bannerText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
  });
