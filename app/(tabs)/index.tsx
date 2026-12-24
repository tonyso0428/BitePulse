import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { RemainingCalorieModal } from '@/src/components/RemainingCalorieModal';
import {
  AiPhotoLaunchMode,
  AiPhotoSourceModal,
} from '@/src/components/today/AiPhotoSourceModal';
import { FoodLogDetailModal } from '@/src/components/today/FoodLogDetailModal';
import { HeroNutritionCard } from '@/src/components/today/HeroNutritionCard';
import {
  FloatingMealDragCard,
  type MealDragPreviewState,
  MealTimelineSection,
} from '@/src/components/today/MealTimelineSection';
import { QuickFoodEntryModal } from '@/src/components/today/QuickFoodEntryModal';
import { TodayBentoRow } from '@/src/components/today/TodayBentoRow';
import { WeekStrip } from '@/src/components/WeekStrip';
import { getCheckedInDatesInRange } from '@/src/db/database';
import { isValidBodyFatPct } from '@/src/domain/bodyMetrics';
import { calculateDailyTargets, sumNutrition } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodLog } from '@/src/types/models';
import { formatDateISO, isTodayISO, shiftDateISO } from '@/src/utils/date';
import { hapticLight, hapticMedium, hapticSelection } from '@/src/utils/haptics';

export default function TodayScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const selectedDate = useAppStore((s) => s.selectedDate);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const setSelectedMealType = useAppStore((s) => s.setSelectedMealType);
  const syncMealTypeToCurrentTime = useAppStore((s) => s.syncMealTypeToCurrentTime);
  const profile = useAppStore((s) => s.profile);
  const foodLogs = useAppStore((s) => s.foodLogs);
  const workoutLogs = useAppStore((s) => s.workoutLogs);
  const weightLogs = useAppStore((s) => s.weightLogs);
  const waterTotalMl = useAppStore((s) => s.waterTotalMl);
  const checkInStats = useAppStore((s) => s.checkInStats);
  const addWater = useAppStore((s) => s.addWater);
  const copyYesterdayMeal = useAppStore((s) => s.copyYesterdayMeal);
  const saveMealAsPreset = useAppStore((s) => s.saveMealAsPreset);
  const removeFoodLog = useAppStore((s) => s.removeFoodLog);
  const editFoodLogDetails = useAppStore((s) => s.editFoodLogDetails);
  const moveFoodLogMeal = useAppStore((s) => s.moveFoodLogMeal);

  const [showQuickFoodModal, setShowQuickFoodModal] = useState(false);
  const [aiPhotoModalMode, setAiPhotoModalMode] = useState<AiPhotoLaunchMode | null>(null);
  const [showRecommendModal, setShowRecommendModal] = useState(false);
  const [editingLog, setEditingLog] = useState<FoodLog | null>(null);
  const [dragPreview, setDragPreview] = useState<MealDragPreviewState | null>(null);
  const [checkedInDates, setCheckedInDates] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    const todayIso = formatDateISO();
    const start = shiftDateISO(todayIso, -60);
    getCheckedInDatesInRange(start, todayIso)
      .then((dates) => {
        if (active) setCheckedInDates(new Set(dates));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedDate, foodLogs.length]);

  const workoutBurned = useMemo(
    () => workoutLogs.reduce((sum, w) => sum + w.calories_burned, 0),
    [workoutLogs]
  );

  const targets = useMemo(() => {
    if (!profile) return null;
    return calculateDailyTargets(profile, workoutBurned);
  }, [profile, workoutBurned]);

  const consumed = useMemo(() => sumNutrition(foodLogs), [foodLogs]);

  if (!targets || !profile) return null;

  const waterGoal = profile.daily_water_goal_ml || 2000;
  // getWeightLogs 按 log_date DESC 返回，第 0 筆才是最新體重
  const latestWeight =
    weightLogs.length > 0 ? weightLogs[0].weight_kg : profile.current_weight_kg;
  const activeBodyFat = isValidBodyFatPct(profile.body_fat_pct) ? profile.body_fat_pct : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEnabled={dragPreview === null}
      >
        <View style={styles.headerRow}>
          <View style={styles.brandLeft}>
            <View style={styles.brandDot} />
            <Text style={styles.pageTitle}>{t('appName')}</Text>
            {!isTodayISO(selectedDate) && (
              <Pressable
                style={styles.backTodayPill}
                onPress={() => {
                  hapticSelection();
                  setSelectedDate(formatDateISO());
                }}
              >
                <Text style={styles.backTodayText}>回今天</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.headerRight}>
            <Pressable
              style={({ pressed }) => [styles.aiAssistantPill, pressed && styles.btnPressed]}
              onPress={() => {
                hapticLight();
                syncMealTypeToCurrentTime(true);
                router.push('/ai-assistant');
              }}
            >
              <Ionicons name="sparkles" size={14} color={colors.primaryDark} />
              <Text style={styles.aiAssistantPillText}>AI 營養助手</Text>
            </Pressable>
            <Pressable
              style={styles.streakPill}
              onPress={() => {
                hapticLight();
                router.push('/(tabs)/settings');
              }}
            >
              <Ionicons name="flame" size={14} color={colors.accent} />
              <Text style={styles.streakPillText}>{checkInStats.currentStreak} 天</Text>
            </Pressable>
          </View>
        </View>

        <WeekStrip
          selectedDate={selectedDate}
          checkedInDates={checkedInDates}
          onSelectDate={(iso) => setSelectedDate(iso)}
        />

        <HeroNutritionCard consumed={consumed} targets={targets} workoutBurned={workoutBurned} />

        <View style={styles.fourActionRow}>
          <Pressable
            style={({ pressed }) => [styles.actionBtnPrimary, pressed && styles.btnPressed]}
            onPress={() => {
              hapticMedium();
              syncMealTypeToCurrentTime(true);
              setAiPhotoModalMode('photo');
            }}
          >
            <View style={styles.actionIconCirclePrimary}>
              <Ionicons name="camera" size={19} color={colors.primaryDark} />
            </View>
            <Text style={styles.actionPrimaryTitle} numberOfLines={1}>拍照識餐</Text>
            <Text style={styles.actionPrimarySub} numberOfLines={1}>選圖・模型</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.actionBtnSecondary, pressed && styles.btnPressed]}
            onPress={() => {
              hapticLight();
              syncMealTypeToCurrentTime(true);
              router.push('/scanner');
            }}
          >
            <View style={[styles.actionIconCircleSecondary, { backgroundColor: colors.fatBg }]}>
              <Ionicons name="barcode-outline" size={19} color={colors.fat} />
            </View>
            <Text style={styles.actionSecondaryTitle} numberOfLines={1}>掃條碼</Text>
            <Text style={styles.actionSecondarySub} numberOfLines={1}>港日・69碼</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.actionBtnSecondary, pressed && styles.btnPressed]}
            onPress={() => {
              hapticLight();
              syncMealTypeToCurrentTime(true);
              setShowQuickFoodModal(true);
            }}
          >
            <View style={styles.actionIconCircleSecondary}>
              <Ionicons name="restaurant" size={19} color={colors.primary} />
            </View>
            <Text style={styles.actionSecondaryTitle} numberOfLines={1}>記錄飲食</Text>
            <Text style={styles.actionSecondarySub} numberOfLines={1}>搜尋・收藏</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.actionBtnWorkout, pressed && styles.btnPressed]}
            onPress={() => {
              hapticLight();
              router.push('/(tabs)/workout');
            }}
          >
            <View style={styles.actionIconCircleWorkout}>
              <Ionicons name="flame" size={19} color={colors.accent} />
            </View>
            <Text style={styles.actionWorkoutTitle} numberOfLines={1}>記錄運動</Text>
            <Text style={styles.actionWorkoutSub} numberOfLines={1}>MET 回饋</Text>
          </Pressable>
        </View>

        <Pressable
          style={({ pressed }) => [styles.recommendBanner, pressed && styles.btnPressed]}
          onPress={() => {
            hapticLight();
            setShowRecommendModal(true);
          }}
        >
          <View style={styles.recommendIconCircle}>
            <Ionicons name="sparkles" size={16} color={colors.primaryDark} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.recommendTitle}>剩餘熱量吃什麼？</Text>
            <Text style={styles.recommendSub} numberOfLines={1}>
              {targets.calories - consumed.calories >= 150
                ? `還剩 ${Math.round(targets.calories - consumed.calories)} kcal · 依忌口／過敏自動推薦高蛋白外食`
                : '點此查看低卡高蛋白輕食推薦（支援過敏原過濾）'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.primaryDark} />
        </Pressable>

        <TodayBentoRow
          waterTotalMl={waterTotalMl}
          waterGoal={waterGoal}
          targets={targets}
          latestWeight={latestWeight}
          activeBodyFat={activeBodyFat}
          onAddWater={addWater}
        />

        <MealTimelineSection
          selectedDate={selectedDate}
          foodLogs={foodLogs}
          onSelectMealForAdd={setSelectedMealType}
          onEditLog={setEditingLog}
          onRemoveLog={removeFoodLog}
          onMoveLogMeal={moveFoodLogMeal}
          onCopyYesterdayMeal={copyYesterdayMeal}
          onSaveMealPreset={saveMealAsPreset}
          onDragStateChange={setDragPreview}
        />
      </ScrollView>

      <FloatingMealDragCard preview={dragPreview} />

      <RemainingCalorieModal
        visible={showRecommendModal}
        remainingCalories={Math.max(0, targets.calories - consumed.calories)}
        remainingProtein={Math.max(0, targets.protein - consumed.protein)}
        onClose={() => setShowRecommendModal(false)}
      />

      <FoodLogDetailModal
        log={editingLog}
        onClose={() => setEditingLog(null)}
        onSaveDetails={editFoodLogDetails}
      />

      <QuickFoodEntryModal
        visible={showQuickFoodModal}
        onClose={() => setShowQuickFoodModal(false)}
        onRequestAiPhoto={(targetMode) => setAiPhotoModalMode(targetMode)}
      />

      <AiPhotoSourceModal
        visible={aiPhotoModalMode !== null}
        mode={aiPhotoModalMode ?? 'photo'}
        onClose={() => setAiPhotoModalMode(null)}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: 36 },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
    },
    brandLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    brandDot: { width: 10, height: 10, borderRadius: Radius.full, backgroundColor: colors.primary },
    pageTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: -0.4,
      includeFontPadding: false,
    },
    backTodayPill: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: Radius.full,
    },
    backTodayText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      includeFontPadding: false,
    },
    headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    aiAssistantPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: Radius.full,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    aiAssistantPillText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.primaryDark,
      includeFontPadding: false,
    },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.accentLight,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: Radius.full,
      borderWidth: 1,
      borderColor: colors.accentBorder,
    },
    streakPillText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.accent,
      fontVariant: ['tabular-nums'],
      includeFontPadding: false,
    },
    fourActionRow: { flexDirection: 'row', gap: 8, marginBottom: Spacing.md },
    btnPressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
    actionBtnPrimary: { flex: 1, backgroundColor: colors.primary, borderRadius: Radius.xl, paddingVertical: 13, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 4 },
    actionIconCirclePrimary: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: 'rgba(255,255,255,0.88)', alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
    actionPrimaryTitle: { fontSize: 12.5, fontWeight: '800', color: colors.textInverse, includeFontPadding: false },
    actionPrimarySub: { fontSize: 9.5, fontWeight: '600', color: colors.textInverse, opacity: 0.85, includeFontPadding: false },
    actionBtnSecondary: { flex: 1, backgroundColor: colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: colors.borderSubtle, paddingVertical: 13, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 4 },
    actionIconCircleSecondary: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
    actionSecondaryTitle: { fontSize: 12.5, fontWeight: '800', color: colors.textPrimary, includeFontPadding: false },
    actionSecondarySub: { fontSize: 9.5, fontWeight: '600', color: colors.textSecondary, includeFontPadding: false },
    actionBtnWorkout: { flex: 1, backgroundColor: colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: colors.borderSubtle, paddingVertical: 13, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 4 },
    actionIconCircleWorkout: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
    actionWorkoutTitle: { fontSize: 12.5, fontWeight: '800', color: colors.textPrimary, includeFontPadding: false },
    actionWorkoutSub: { fontSize: 9.5, fontWeight: '600', color: colors.textSecondary, includeFontPadding: false },
    recommendBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.lg,
      borderWidth: 1,
      borderColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 11,
      marginBottom: Spacing.md,
    },
    recommendIconCircle: {
      width: 32,
      height: 32,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    recommendTitle: { fontSize: 13, fontWeight: '800', color: colors.primaryDark },
    recommendSub: { fontSize: 11, fontWeight: '600', color: colors.textSecondary, marginTop: 1 },
  });
