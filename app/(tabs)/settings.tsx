import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { calculateDailyTargets } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { AppLanguage, GoalType, ThemeMode, WorkoutCalorieRatio } from '@/src/types/models';

const LANGUAGES: Array<{ code: AppLanguage; label: string }> = [
  { code: 'zh-HK', label: '繁體中文（香港）' },
  { code: 'zh-CN', label: '简体中文' },
  { code: 'en', label: 'English' },
];

const THEME_MODES: Array<{ code: ThemeMode; icon: 'phone-portrait-outline' | 'sunny-outline' | 'moon-outline' }> = [
  { code: 'system', icon: 'phone-portrait-outline' },
  { code: 'light', icon: 'sunny-outline' },
  { code: 'dark', icon: 'moon-outline' },
];

const GOALS: GoalType[] = ['cut', 'recomp', 'maintain', 'bulk'];
const RATIOS: WorkoutCalorieRatio[] = [0, 0.5, 1];

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { colors, themeMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const patchProfile = useAppStore((s) => s.patchProfile);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setThemeMode = useAppStore((s) => s.setThemeMode);

  const targets = useMemo(() => {
    if (!profile) return null;
    return calculateDailyTargets(profile, 0);
  }, [profile]);

  if (!profile || !targets) return null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>{t('settings.title')}</Text>

        {/* 外观主题（浅色 / 深色 / 跟随系统） */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('settings.themeSection')}</Text>
          <View style={styles.themeRow}>
            {THEME_MODES.map((item) => {
              const active = themeMode === item.code;
              return (
                <Pressable
                  key={item.code}
                  style={[styles.themeBtn, active && styles.themeBtnActive]}
                  onPress={() => setThemeMode(item.code)}
                >
                  <Ionicons
                    name={item.icon}
                    size={18}
                    color={active ? colors.primaryDark : colors.textSecondary}
                  />
                  <Text style={[styles.themeBtnText, active && styles.themeBtnTextActive]}>
                    {t(`settings.themes.${item.code}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* 动态 TDEE 公式概览 */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('settings.profileSection')}</Text>
          <View style={styles.formulaGrid}>
            <View style={styles.formulaBox}>
              <Text style={styles.formulaLabel}>{t('settings.bmrLabel')}</Text>
              <Text style={styles.formulaValue}>{targets.bmr} kcal</Text>
            </View>
            <View style={styles.formulaBox}>
              <Text style={styles.formulaLabel}>{t('settings.tdeeLabel')}</Text>
              <Text style={styles.formulaValue}>{targets.tdee} kcal</Text>
            </View>
          </View>

          <Text style={styles.fieldLabel}>{t('settings.goalType')}</Text>
          <View style={styles.chipRow}>
            {GOALS.map((goal) => {
              const active = profile.goal_type === goal;
              return (
                <Pressable
                  key={goal}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => patchProfile({ goal_type: goal })}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {t(`settings.goals.${goal}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>{t('settings.workoutRatio')}</Text>
          <View style={styles.chipRow}>
            {RATIOS.map((ratio) => {
              const active = profile.workout_calorie_ratio === ratio;
              return (
                <Pressable
                  key={ratio}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => patchProfile({ workout_calorie_ratio: ratio })}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {Math.round(ratio * 100)}%
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* 三语切换 */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('settings.languageSection')}</Text>
          <View style={styles.langList}>
            {LANGUAGES.map((item) => {
              const active = profile.language === item.code;
              return (
                <Pressable
                  key={item.code}
                  style={[styles.langRow, active && styles.langRowActive]}
                  onPress={() => setLanguage(item.code)}
                >
                  <Text style={[styles.langLabel, active && styles.langLabelActive]}>
                    {item.label}
                  </Text>
                  {active && <Text style={styles.activeDot}>✓</Text>}
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Text style={styles.hintText}>{t('settings.backupHint')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: Spacing.lg,
      paddingBottom: 32,
    },
    pageTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: Spacing.lg,
    },
    sectionCard: {
      marginBottom: Spacing.lg,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: Spacing.md,
    },
    themeRow: {
      flexDirection: 'row',
      gap: 8,
    },
    themeBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    themeBtnActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    themeBtnText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    themeBtnTextActive: {
      color: colors.primaryDark,
    },
    formulaGrid: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: Spacing.md,
    },
    formulaBox: {
      flex: 1,
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      padding: 12,
    },
    formulaLabel: {
      fontSize: 12,
      color: colors.primaryDark,
      fontWeight: '600',
    },
    formulaValue: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 4,
    },
    fieldLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: Spacing.sm,
      marginBottom: Spacing.sm,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    chipActive: {
      backgroundColor: colors.primary,
    },
    chipText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    chipTextActive: {
      color: colors.textInverse,
    },
    langList: {
      gap: 8,
    },
    langRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: Radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    langRowActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    langLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    langLabelActive: {
      color: colors.primaryDark,
    },
    activeDot: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.primaryDark,
    },
    hintText: {
      fontSize: 12,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 18,
      paddingHorizontal: 12,
    },
  });
