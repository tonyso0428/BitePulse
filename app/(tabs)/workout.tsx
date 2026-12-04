import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { syncHealthConnectToday } from '@/src/services/healthConnect';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { WorkoutMode } from '@/src/types/models';

const PRESET_WORKOUTS = [
  { label: '快走 / 散步', kcalPerMin: 4.5 },
  { label: '慢跑', kcalPerMin: 9.0 },
  { label: '力量訓練', kcalPerMin: 6.0 },
  { label: '行山', kcalPerMin: 7.5 },
  { label: '游泳', kcalPerMin: 8.5 },
];

export default function WorkoutScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const workoutLogs = useAppStore((s) => s.workoutLogs);
  const logWorkout = useAppStore((s) => s.logWorkout);
  const removeWorkoutLog = useAppStore((s) => s.removeWorkoutLog);

  const [mode, setMode] = useState<WorkoutMode>('direct_calories');
  const [name, setName] = useState('');
  const [durationStr, setDurationStr] = useState('30');
  const [caloriesStr, setCaloriesStr] = useState('');
  const [kcalPerMin, setKcalPerMin] = useState(6.0);

  const totalBurned = useMemo(
    () => workoutLogs.reduce((sum, item) => sum + item.calories_burned, 0),
    [workoutLogs]
  );

  const handleSyncHealthConnect = async () => {
    const res = await syncHealthConnectToday();
    if (!res.supported) {
      Alert.alert('Health Connect 同步說明', res.message);
      return;
    }
    if (res.activeCaloriesKcal > 0) {
      await logWorkout({
        name: `Health Connect 同步 (${res.stepsToday} 步)`,
        mode: 'direct_calories',
        durationMin: null,
        caloriesBurned: res.activeCaloriesKcal,
      });
    }
  };

  const handleSubmit = async () => {
    const cleanName = name.trim() || '日常運動';
    if (mode === 'direct_calories') {
      const kcal = Number(caloriesStr);
      if (!Number.isFinite(kcal) || kcal <= 0) return;
      await logWorkout({
        name: cleanName,
        mode: 'direct_calories',
        durationMin: null,
        caloriesBurned: kcal,
      });
      setCaloriesStr('');
      setName('');
    } else {
      const mins = Number(durationStr);
      if (!Number.isFinite(mins) || mins <= 0) return;
      await logWorkout({
        name: cleanName,
        mode: 'duration',
        durationMin: Math.round(mins),
        caloriesBurned: Math.round(mins * kcalPerMin),
      });
      setName('');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>{t('workout.title')}</Text>

        <Card style={styles.summaryCard}>
          <View style={styles.summaryHeader}>
            <View>
              <Text style={styles.summaryLabel}>{t('workout.todayTotal')}</Text>
              <Text style={styles.summaryValue}>{Math.round(totalBurned)} kcal</Text>
            </View>
            <Pressable style={styles.syncBtn} onPress={handleSyncHealthConnect}>
              <Ionicons name="watch-outline" size={16} color={colors.accent} />
              <Text style={styles.syncBtnText}>同步手錶</Text>
            </Pressable>
          </View>
        </Card>

        <Card style={styles.formCard}>
          <View style={styles.segmentRow}>
            <Pressable
              style={[styles.segmentBtn, mode === 'direct_calories' && styles.segmentBtnActive]}
              onPress={() => setMode('direct_calories')}
            >
              <Text
                style={[
                  styles.segmentText,
                  mode === 'direct_calories' && styles.segmentTextActive,
                ]}
              >
                {t('workout.modeDirect')}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.segmentBtn, mode === 'duration' && styles.segmentBtnActive]}
              onPress={() => setMode('duration')}
            >
              <Text style={[styles.segmentText, mode === 'duration' && styles.segmentTextActive]}>
                {t('workout.modeDuration')}
              </Text>
            </Pressable>
          </View>

          {mode === 'duration' && (
            <View style={styles.presetRow}>
              {PRESET_WORKOUTS.map((preset) => (
                <Pressable
                  key={preset.label}
                  style={[styles.presetChip, name === preset.label && styles.presetChipActive]}
                  onPress={() => {
                    setName(preset.label);
                    setKcalPerMin(preset.kcalPerMin);
                  }}
                >
                  <Text
                    style={[styles.presetText, name === preset.label && styles.presetTextActive]}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <TextInput
            style={styles.input}
            placeholder={t('workout.namePlaceholder')}
            placeholderTextColor={colors.textMuted}
            value={name}
            onChangeText={setName}
          />

          {mode === 'direct_calories' ? (
            <TextInput
              style={styles.input}
              placeholder={t('workout.caloriesPlaceholder')}
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
              value={caloriesStr}
              onChangeText={setCaloriesStr}
            />
          ) : (
            <View style={styles.durationRow}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder={t('workout.durationPlaceholder')}
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={durationStr}
                onChangeText={setDurationStr}
              />
              <View style={styles.estimateBadge}>
                <Text style={styles.estimateText}>
                  ≈ {Math.round((Number(durationStr) || 0) * kcalPerMin)} kcal
                </Text>
              </View>
            </View>
          )}

          <Pressable style={styles.submitBtn} onPress={handleSubmit}>
            <Text style={styles.submitBtnText}>{t('workout.addRecord')}</Text>
          </Pressable>
        </Card>

        {workoutLogs.length === 0 ? (
          <Text style={styles.emptyText}>{t('workout.emptyList')}</Text>
        ) : (
          workoutLogs.map((item) => (
            <Card key={item.id} style={styles.logCard}>
              <View style={styles.logRow}>
                <View>
                  <Text style={styles.logName}>{item.name}</Text>
                  <Text style={styles.logMeta}>
                    {item.mode === 'duration' && item.duration_min
                      ? `${item.duration_min} min`
                      : t('workout.modeDirect')}
                  </Text>
                </View>
                <View style={styles.logRight}>
                  <Text style={styles.logKcal}>-{Math.round(item.calories_burned)} kcal</Text>
                  <Pressable onPress={() => removeWorkoutLog(item.id)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                  </Pressable>
                </View>
              </View>
            </Card>
          ))
        )}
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
    summaryCard: {
      marginBottom: Spacing.lg,
      backgroundColor: colors.accentLight,
      borderColor: colors.accentBorder,
    },
    summaryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    syncBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surface,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: Radius.full,
      borderWidth: 1,
      borderColor: colors.accentBorder,
    },
    syncBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.accent,
    },
    summaryLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    summaryValue: {
      fontSize: 28,
      fontWeight: '800',
      color: colors.accent,
      marginTop: 4,
    },
    formCard: {
      marginBottom: Spacing.lg,
    },
    segmentRow: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 4,
      marginBottom: Spacing.md,
    },
    segmentBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.sm,
      alignItems: 'center',
    },
    segmentBtnActive: {
      backgroundColor: colors.surface,
    },
    segmentText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    segmentTextActive: {
      color: colors.textPrimary,
    },
    presetRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: Spacing.md,
    },
    presetChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    presetChipActive: {
      backgroundColor: colors.primaryLight,
    },
    presetText: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '600',
    },
    presetTextActive: {
      color: colors.primaryDark,
    },
    input: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      height: 44,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: Spacing.md,
    },
    durationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: Spacing.md,
    },
    estimateBadge: {
      backgroundColor: colors.accentLight,
      paddingHorizontal: 12,
      height: 44,
      borderRadius: Radius.md,
      justifyContent: 'center',
    },
    estimateText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.accent,
    },
    submitBtn: {
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
    },
    submitBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textInverse,
    },
    emptyText: {
      textAlign: 'center',
      color: colors.textMuted,
      marginTop: 20,
      fontSize: 14,
    },
    logCard: {
      marginBottom: Spacing.sm,
    },
    logRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    logName: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    logMeta: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    logRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    logKcal: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.accent,
    },
  });
