import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { GoalType, UserProfile, WorkoutCalorieRatio } from '@/src/types/models';

const GOALS: GoalType[] = ['cut', 'recomp', 'maintain', 'bulk'];
const RATIO_PRESETS: WorkoutCalorieRatio[] = [0, 0.5, 0.7, 0.8, 1];
const WATER_PRESETS = [1500, 2000, 2500, 3000];

interface GoalsSectionProps {
  profile: UserProfile;
  patchProfile: (patch: Partial<Omit<UserProfile, 'id' | 'updated_at'>>) => Promise<void>;
  onNotice: (msg: string) => void;
}

export function GoalsSection({ profile, patchProfile, onNotice }: GoalsSectionProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [customRatioStr, setCustomRatioStr] = useState(
    String(Math.round(profile.workout_calorie_ratio * 100))
  );
  const [waterGoalStr, setWaterGoalStr] = useState(String(profile.daily_water_goal_ml || 2000));

  useEffect(() => {
    setCustomRatioStr(String(Math.round(profile.workout_calorie_ratio * 100)));
    setWaterGoalStr(String(profile.daily_water_goal_ml || 2000));
  }, [profile.workout_calorie_ratio, profile.daily_water_goal_ml]);

  return (
    <Card style={styles.card}>
      <Text style={styles.fieldLabel}>{t('settings.goalType')}</Text>
      <View style={styles.chipRow}>
        {GOALS.map((goal) => {
          const active = profile.goal_type === goal;
          return (
            <Pressable
              key={goal}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                patchProfile({ goal_type: goal });
                onNotice('✓ 已切換目標類型');
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {t(`settings.goals.${goal}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.divider} />

      <Text style={styles.fieldLabel}>
        {t('settings.workoutRatio')}（推薦 80%，抵銷手錶約 20% 誤差）
      </Text>
      <View style={styles.chipRow}>
        {RATIO_PRESETS.map((ratio) => {
          const active =
            Math.round(profile.workout_calorie_ratio * 100) === Math.round(ratio * 100);
          return (
            <Pressable
              key={ratio}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                setCustomRatioStr(String(Math.round(ratio * 100)));
                patchProfile({ workout_calorie_ratio: ratio });
                onNotice(`✓ 運動折算比例已設為 ${Math.round(ratio * 100)}%`);
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {Math.round(ratio * 100)}%
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.inlineRow}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          value={customRatioStr}
          onChangeText={setCustomRatioStr}
          keyboardType="number-pad"
          placeholder="自訂 0–100"
          placeholderTextColor={colors.textMuted}
        />
        <Pressable
          style={styles.secondaryBtn}
          onPress={() => {
            const pct = Math.max(0, Math.min(100, Math.round(Number(customRatioStr) || 0)));
            setCustomRatioStr(String(pct));
            patchProfile({ workout_calorie_ratio: pct / 100 });
            onNotice(`✓ 運動折算比例已設為 ${pct}%`);
          }}
        >
          <Text style={styles.secondaryBtnText}>套用 %</Text>
        </Pressable>
      </View>

      <View style={styles.divider} />

      <Text style={styles.fieldLabel}>每日飲水目標 (ml)</Text>
      <View style={styles.chipRow}>
        {WATER_PRESETS.map((ml) => {
          const active = profile.daily_water_goal_ml === ml;
          return (
            <Pressable
              key={ml}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                setWaterGoalStr(String(ml));
                patchProfile({ daily_water_goal_ml: ml });
                onNotice(`✓ 每日飲水目標已設為 ${ml} ml`);
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{ml} ml</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.inlineRow}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          value={waterGoalStr}
          onChangeText={setWaterGoalStr}
          keyboardType="number-pad"
          placeholder="例如 2200"
          placeholderTextColor={colors.textMuted}
        />
        <Pressable
          style={styles.secondaryBtn}
          onPress={() => {
            const ml = Math.max(500, Math.min(6000, Math.round(Number(waterGoalStr) || 2000)));
            setWaterGoalStr(String(ml));
            patchProfile({ daily_water_goal_ml: ml });
            onNotice(`✓ 每日飲水目標已設為 ${ml} ml`);
          }}
        >
          <Text style={styles.secondaryBtnText}>套用 ml</Text>
        </Pressable>
      </View>
    </Card>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { marginBottom: Spacing.lg },
    fieldLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: Spacing.sm,
      marginBottom: 6,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    chipActive: { backgroundColor: colors.primary },
    chipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    chipTextActive: { color: colors.textInverse },
    inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
    input: {
      height: 42,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 10,
      fontSize: 14,
      color: colors.textPrimary,
    },
    secondaryBtn: {
      height: 42,
      paddingHorizontal: 14,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
    divider: { height: 1, backgroundColor: colors.borderSubtle, marginVertical: Spacing.md },
  });
