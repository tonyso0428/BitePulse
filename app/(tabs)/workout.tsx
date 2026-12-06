import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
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
import {
  estimateWorkoutCalories,
  WORKOUT_CATEGORY_LABELS,
  WORKOUT_PRESETS,
  WorkoutCategory,
  WorkoutPreset,
} from '@/src/db/workouts';
import { openHealthConnectAppSettings } from '@/src/services/healthConnect';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { WorkoutMode } from '@/src/types/models';
import { hapticSelection, hapticSuccess } from '@/src/utils/haptics';

const CATEGORY_ORDER: WorkoutCategory[] = ['cardio', 'strength', 'sports'];

export default function WorkoutScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const workoutLogs = useAppStore((s) => s.workoutLogs);
  const logWorkout = useAppStore((s) => s.logWorkout);
  const syncWatchWorkout = useAppStore((s) => s.syncWatchWorkout);
  const removeWorkoutLog = useAppStore((s) => s.removeWorkoutLog);

  const weightKg = profile?.current_weight_kg ?? 70;
  const popularWorkouts = useMemo(() => WORKOUT_PRESETS.filter((w) => w.popular), []);

  const [mode, setMode] = useState<WorkoutMode>('duration');
  const [selectedPreset, setSelectedPreset] = useState<WorkoutPreset>(popularWorkouts[0]);
  const [durationMin, setDurationMin] = useState(30);
  const [customName, setCustomName] = useState('');
  const [caloriesStr, setCaloriesStr] = useState('');
  const [showAllModal, setShowAllModal] = useState(false);

  const totalBurned = useMemo(
    () => workoutLogs.reduce((sum, item) => sum + item.calories_burned, 0),
    [workoutLogs]
  );

  const estimatedKcal = useMemo(
    () => estimateWorkoutCalories(selectedPreset.met, weightKg, durationMin),
    [selectedPreset.met, weightKg, durationMin]
  );

  const handleStepMinutes = (delta: number) => {
    setDurationMin((prev) => Math.max(5, Math.min(300, prev + delta)));
  };

  const handleSyncHealthConnect = async () => {
    const res = await syncWatchWorkout({ silent: false });
    if (res.status === 'unsupported') {
      Alert.alert('Health Connect 同步說明', res.message, [
        { text: '知道了', style: 'cancel' },
        { text: '開啟健康連線設定', onPress: () => openHealthConnectAppSettings() },
      ]);
      return;
    }
    if (res.status === 'no_data') {
      Alert.alert('Health Connect', res.message);
      return;
    }
    if (res.status === 'unchanged') {
      hapticSelection();
      Alert.alert(
        '今日步數已記錄',
        `今日手錶數據（${res.stepsToday.toLocaleString()} 步 · ${res.caloriesBurned} kcal）已經記錄，步數暫無新變化，無需重複記錄。\n\n系統亦會每 3 小時自動靜默同步。`
      );
      return;
    }
    hapticSuccess();
    if (res.status === 'updated') {
      const prevStepStr =
        res.prevSteps != null ? `${res.prevSteps.toLocaleString()} 步 → ` : '';
      Alert.alert(
        '已覆蓋更新今日手錶數據',
        `偵測到最新步數，已取代上次記錄：\n${prevStepStr}${res.stepsToday.toLocaleString()} 步（${res.prevCalories ?? 0} → ${res.caloriesBurned} kcal）\n\n已自動開啟每 3 小時同步。`
      );
      return;
    }
    Alert.alert(
      '手錶同步完成',
      `已記錄今日手錶消耗：${res.stepsToday.toLocaleString()} 步 · ${res.caloriesBurned} kcal！\n\n之後再次點擊若步數增加會直接覆蓋舊記錄，並會每 3 小時自動同步。`
    );
  };

  const handleSubmit = async () => {
    if (mode === 'direct_calories') {
      const kcal = Number(caloriesStr);
      if (!Number.isFinite(kcal) || kcal <= 0) return;
      await logWorkout({
        name: customName.trim() || '手錶 / 自訂運動',
        mode: 'direct_calories',
        durationMin: null,
        caloriesBurned: kcal,
      });
      hapticSuccess();
      setCaloriesStr('');
      setCustomName('');
    } else {
      await logWorkout({
        name: `${selectedPreset.emoji} ${selectedPreset.name_tc}`,
        mode: 'duration',
        durationMin,
        caloriesBurned: estimatedKcal,
      });
      hapticSuccess();
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>{t('workout.title')}</Text>

        {/* 今日运动总消耗 + 同步手表 */}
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

        {/* 双模式录入卡片 */}
        <Card style={styles.formCard}>
          <View style={styles.segmentRow}>
            <Pressable
              style={[styles.segmentBtn, mode === 'duration' && styles.segmentBtnActive]}
              onPress={() => setMode('duration')}
            >
              <Text style={[styles.segmentText, mode === 'duration' && styles.segmentTextActive]}>
                熱門運動（MET 估算）
              </Text>
            </Pressable>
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
          </View>

          {mode === 'duration' ? (
            <>
              {/* 8 格热门运动快捷网格 */}
              <View style={styles.gridRow}>
                {popularWorkouts.map((item) => {
                  const active = selectedPreset.id === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      style={[styles.sportTile, active && styles.sportTileActive]}
                      onPress={() => setSelectedPreset(item)}
                    >
                      <Text style={styles.sportEmoji}>{item.emoji}</Text>
                      <Text
                        style={[styles.sportName, active && styles.sportNameActive]}
                        numberOfLines={1}
                      >
                        {item.name_tc}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  style={styles.sportTileMore}
                  onPress={() => setShowAllModal(true)}
                >
                  <Ionicons name="add" size={22} color={colors.primaryDark} />
                  <Text style={styles.sportMoreText}>更多運動</Text>
                </Pressable>
              </View>

              {/* 已选非热门运动提示 */}
              {!selectedPreset.popular && (
                <View style={styles.selectedCustomBanner}>
                  <Text style={styles.selectedCustomText}>
                    已選：{selectedPreset.emoji} {selectedPreset.name_tc}（MET {selectedPreset.met}）
                  </Text>
                </View>
              )}

              {/* 时长调节器 */}
              <Text style={styles.sectionSubLabel}>時間（分鐘）</Text>
              <View style={styles.stepperBox}>
                <Pressable style={styles.stepBtn} onPress={() => handleStepMinutes(-5)}>
                  <Ionicons name="remove" size={22} color={colors.textPrimary} />
                </Pressable>
                <View style={styles.stepCenter}>
                  <Text style={styles.stepValue}>{durationMin}</Text>
                  <Text style={styles.stepUnit}>分鐘</Text>
                </View>
                <Pressable style={styles.stepBtn} onPress={() => handleStepMinutes(5)}>
                  <Ionicons name="add" size={22} color={colors.textPrimary} />
                </Pressable>
              </View>

              {/* 時長快選膠囊 */}
              <View style={styles.durationPresetRow}>
                {[15, 30, 45, 60].map((mins) => {
                  const active = durationMin === mins;
                  return (
                    <Pressable
                      key={mins}
                      style={[
                        styles.durationPresetPill,
                        active && styles.durationPresetPillActive,
                      ]}
                      onPress={() => {
                        hapticSelection();
                        setDurationMin(mins);
                      }}
                    >
                      <Text
                        style={[
                          styles.durationPresetText,
                          active && styles.durationPresetTextActive,
                        ]}
                      >
                        {mins} 分鐘
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* 透明 MET 估算大卡 */}
              <View style={styles.estimateBox}>
                <View>
                  <Text style={styles.estimateLabel}>估計消耗</Text>
                  <Text style={styles.estimateValue}>{estimatedKcal} kcal</Text>
                </View>
                <Text style={styles.formulaNote}>
                  MET {selectedPreset.met.toFixed(1)} × {weightKg}kg ×{' '}
                  {(durationMin / 60).toFixed(2)}hr
                </Text>
              </View>
            </>
          ) : (
            <>
              <TextInput
                style={styles.input}
                placeholder={t('workout.namePlaceholder')}
                placeholderTextColor={colors.textMuted}
                value={customName}
                onChangeText={setCustomName}
              />
              <TextInput
                style={styles.input}
                placeholder={t('workout.caloriesPlaceholder')}
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={caloriesStr}
                onChangeText={setCaloriesStr}
              />
            </>
          )}

          <Pressable style={styles.submitBtn} onPress={handleSubmit}>
            <Text style={styles.submitBtnText}>{t('workout.addRecord')}</Text>
          </Pressable>
        </Card>

        {/* 当日运动列表 */}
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
                      ? `${item.duration_min} 分鐘`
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

      {/* 所有运动分类选择弹窗 */}
      <Modal
        visible={showAllModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAllModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>所有運動（共 {WORKOUT_PRESETS.length} 項）</Text>
              <Pressable onPress={() => setShowAllModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {CATEGORY_ORDER.map((cat) => {
                const list = WORKOUT_PRESETS.filter((w) => w.category === cat);
                return (
                  <View key={cat} style={{ marginBottom: 14 }}>
                    <Text style={styles.modalCatTitle}>{WORKOUT_CATEGORY_LABELS[cat]}</Text>
                    <View style={styles.modalListBox}>
                      {list.map((w, idx) => (
                        <Pressable
                          key={w.id}
                          style={[
                            styles.modalRow,
                            idx < list.length - 1 && {
                              borderBottomWidth: 1,
                              borderBottomColor: colors.borderSubtle,
                            },
                          ]}
                          onPress={() => {
                            setSelectedPreset(w);
                            setShowAllModal(false);
                          }}
                        >
                          <View style={styles.modalRowLeft}>
                            <Text style={styles.modalEmoji}>{w.emoji}</Text>
                            <Text style={styles.modalRowName}>{w.name_tc}</Text>
                          </View>
                          <View style={styles.modalRowRight}>
                            <Text style={styles.modalMet}>MET {w.met.toFixed(1)}</Text>
                            <Ionicons
                              name="chevron-forward"
                              size={16}
                              color={colors.textMuted}
                            />
                          </View>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    segmentTextActive: {
      color: colors.textPrimary,
      fontWeight: '700',
    },
    gridRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: Spacing.md,
    },
    sportTile: {
      width: '23%',
      paddingVertical: 12,
      paddingHorizontal: 4,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      gap: 4,
    },
    sportTileActive: {
      backgroundColor: colors.primary,
    },
    sportTileMore: {
      width: '23%',
      paddingVertical: 12,
      paddingHorizontal: 4,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    sportEmoji: {
      fontSize: 22,
    },
    sportName: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    sportNameActive: {
      color: colors.textInverse,
    },
    sportMoreText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    selectedCustomBanner: {
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      paddingVertical: 8,
      marginBottom: Spacing.md,
    },
    selectedCustomText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    sectionSubLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 8,
    },
    stepperBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.lg,
      paddingHorizontal: 16,
      paddingVertical: 10,
      marginBottom: Spacing.md,
    },
    stepBtn: {
      width: 42,
      height: 42,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepCenter: {
      alignItems: 'center',
    },
    stepValue: {
      fontSize: 26,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    stepUnit: {
      fontSize: 11,
      color: colors.textSecondary,
    },
    estimateBox: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      backgroundColor: colors.accentLight,
      borderRadius: Radius.md,
      padding: 14,
      marginBottom: Spacing.md,
    },
    estimateLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    estimateValue: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.accent,
      marginTop: 2,
    },
    formulaNote: {
      fontSize: 11,
      color: colors.textMuted,
      fontWeight: '600',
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
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.62)',
      justifyContent: 'center',
      padding: Spacing.lg,
    },
    modalCard: {
      maxHeight: '80%',
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      padding: Spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.md,
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    modalCatTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMuted,
      marginBottom: 6,
    },
    modalListBox: {
      backgroundColor: colors.background,
      borderRadius: Radius.md,
      overflow: 'hidden',
    },
    modalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    modalRowLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    modalEmoji: {
      fontSize: 20,
    },
    modalRowName: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    modalRowRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    modalMet: {
      fontSize: 12,
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    durationPresetRow: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: 12,
    },
    durationPresetPill: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    durationPresetPillActive: {
      backgroundColor: colors.primaryLight,
    },
    durationPresetText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    durationPresetTextActive: {
      color: colors.primaryDark,
    },
  });
