import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CalorieRing } from '@/src/components/CalorieRing';
import { Card } from '@/src/components/Card';
import { NutritionBar } from '@/src/components/NutritionBar';
import { calculateDailyTargets, sumNutrition } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { MealType } from '@/src/types/models';
import { isTodayISO } from '@/src/utils/date';

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export default function TodayScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const selectedDate = useAppStore((s) => s.selectedDate);
  const shiftSelectedDate = useAppStore((s) => s.shiftSelectedDate);
  const setSelectedMealType = useAppStore((s) => s.setSelectedMealType);
  const profile = useAppStore((s) => s.profile);
  const foodLogs = useAppStore((s) => s.foodLogs);
  const workoutLogs = useAppStore((s) => s.workoutLogs);
  const waterTotalMl = useAppStore((s) => s.waterTotalMl);
  const checkInStats = useAppStore((s) => s.checkInStats);
  const addWater = useAppStore((s) => s.addWater);
  const copyYesterdayMeal = useAppStore((s) => s.copyYesterdayMeal);
  const saveMealAsPreset = useAppStore((s) => s.saveMealAsPreset);
  const removeFoodLog = useAppStore((s) => s.removeFoodLog);

  const [showQuickFoodModal, setShowQuickFoodModal] = useState(false);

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

  const isHighSodium = consumed.sodium > targets.sodium;
  const waterGoal = profile.daily_water_goal_ml || 2000;
  const waterRatio = Math.min(1, waterTotalMl / waterGoal);

  const handleCopyYesterday = async (meal: MealType) => {
    const copied = await copyYesterdayMeal(meal);
    if (copied === 0) {
      Alert.alert('暫無可複製記錄', `昨天${t(`meals.${meal}`)}沒有飲食記錄。`);
    }
  };

  const handleSavePreset = async (meal: MealType) => {
    const presetName = `${t(`meals.${meal}`)}套餐 (${selectedDate.slice(5)})`;
    const ok = await saveMealAsPreset(meal, presetName);
    if (ok) {
      Alert.alert('已存為組合餐模板', `「${presetName}」已加入食物庫頂部，下次可一鍵整套記錄！`);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* 顶部日期切换栏 + 打卡火焰徽章 */}
        <View style={styles.headerRow}>
          <View style={styles.brandLeft}>
            <Text style={styles.pageTitle}>{t('appName')}</Text>
            <View style={styles.streakPill}>
              <Ionicons name="flame" size={13} color={colors.accent} />
              <Text style={styles.streakPillText}>{checkInStats.currentStreak}</Text>
            </View>
          </View>
          <View style={styles.dateSwitcher}>
            <Pressable style={styles.dateBtn} onPress={() => shiftSelectedDate(-1)} hitSlop={8}>
              <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
            </Pressable>
            <Text style={styles.dateText}>
              {isTodayISO(selectedDate)
                ? `${t('today.todayLabel')} · ${selectedDate.slice(5)}`
                : selectedDate}
            </Text>
            <Pressable style={styles.dateBtn} onPress={() => shiftSelectedDate(1)} hitSlop={8}>
              <Ionicons name="chevron-forward" size={18} color={colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* 热量核心卡片 */}
        <Card style={styles.sectionCard}>
          <View style={styles.heroRow}>
            <CalorieRing
              consumed={consumed.calories}
              target={targets.calories}
              remainingLabel={t('today.remaining')}
              exceededLabel={t('today.exceeded')}
            />
            <View style={styles.heroStats}>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>{t('today.target')}</Text>
                <Text style={styles.statValue}>{targets.calories} kcal</Text>
              </View>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>{t('today.intake')}</Text>
                <Text style={[styles.statValue, { color: colors.primaryDark }]}>
                  {consumed.calories} kcal
                </Text>
              </View>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>{t('today.burned')}</Text>
                <Text style={[styles.statValue, { color: colors.accent }]}>
                  {Math.round(workoutBurned)} kcal
                </Text>
              </View>
              {targets.workout_bonus_calories > 0 && (
                <Text style={styles.bonusNote}>
                  +{targets.workout_bonus_calories} kcal ({t('today.workoutBonus')})
                </Text>
              )}
            </View>
          </View>
        </Card>

        {/* 4+3 完整营养看板 */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.cardTitle}>{t('today.nutritionTitle')}</Text>
            {isHighSodium && (
              <View style={styles.warningPill}>
                <Text style={styles.warningPillText}>{t('today.sodiumWarning')}</Text>
              </View>
            )}
          </View>

          <Text style={styles.groupSubtitle}>{t('today.macros')}</Text>
          <NutritionBar
            label={t('today.protein')}
            current={consumed.protein}
            target={targets.protein}
            unit="g"
            color={colors.protein}
          />
          <NutritionBar
            label={t('today.carbs')}
            current={consumed.carbs}
            target={targets.carbs}
            unit="g"
            color={colors.carbs}
          />
          <NutritionBar
            label={t('today.fat')}
            current={consumed.fat}
            target={targets.fat}
            unit="g"
            color={colors.fat}
          />

          <View style={styles.divider} />
          <Text style={styles.groupSubtitle}>{t('today.healthLimits')}</Text>
          <NutritionBar
            label={t('today.fiber')}
            current={consumed.fiber}
            target={targets.fiber}
            unit="g"
            color={colors.fiber}
          />
          <NutritionBar
            label={t('today.sodium')}
            current={consumed.sodium}
            target={targets.sodium}
            unit="mg"
            color={colors.sodium}
            isUpperLimit
          />
          <NutritionBar
            label={t('today.sugar')}
            current={consumed.sugar}
            target={targets.sugar}
            unit="g"
            color={colors.sugar}
            isUpperLimit
          />
        </Card>

        {/* 快速录入双按钮：記錄飲食 + 記錄運動 */}
        <View style={styles.quickActionRow}>
          <Pressable
            style={styles.quickFoodBtn}
            onPress={() => setShowQuickFoodModal(true)}
          >
            <Ionicons name="camera-outline" size={19} color={colors.textInverse} />
            <Text style={styles.quickFoodBtnText}>記錄飲食</Text>
          </Pressable>
          <Pressable
            style={styles.quickWorkoutBtn}
            onPress={() => router.push('/(tabs)/workout')}
          >
            <Ionicons name="flame-outline" size={19} color={colors.accent} />
            <Text style={styles.quickWorkoutBtnText}>記錄運動</Text>
          </Pressable>
        </View>

        {/* 今日饮水打卡卡片 */}
        <Card style={styles.sectionCard}>
          <View style={styles.waterHeader}>
            <View style={styles.waterTitleRow}>
              <Ionicons name="water" size={18} color={colors.protein} />
              <Text style={styles.cardTitle}>今日飲水打卡</Text>
            </View>
            <Text style={styles.waterValue}>
              {waterTotalMl} / {waterGoal} ml
            </Text>
          </View>
          <View style={styles.waterTrack}>
            <View
              style={[
                styles.waterFill,
                { width: `${Math.round(waterRatio * 100)}%` },
              ]}
            />
          </View>
          <View style={styles.waterBtnRow}>
            <Pressable style={styles.waterGhostBtn} onPress={() => addWater(-250)}>
              <Text style={styles.waterGhostText}>-250ml</Text>
            </Pressable>
            <Pressable style={styles.waterBtn} onPress={() => addWater(250)}>
              <Text style={styles.waterBtnText}>+250ml</Text>
            </Pressable>
            <Pressable style={styles.waterBtn} onPress={() => addWater(500)}>
              <Text style={styles.waterBtnText}>+500ml</Text>
            </Pressable>
          </View>
        </Card>

        {/* 今日餐次列表 */}
        <Text style={styles.sectionHeading}>{t('today.mealsTitle')}</Text>
        {MEAL_ORDER.map((meal) => {
          const mealLogs = foodLogs.filter((item) => item.meal_type === meal);
          const mealCalories = mealLogs.reduce((sum, item) => sum + item.calories, 0);

          return (
            <Card key={meal} style={styles.mealCard}>
              <View style={styles.mealHeader}>
                <View>
                  <Text style={styles.mealTitle}>{t(`meals.${meal}`)}</Text>
                  <Text style={styles.mealCalories}>{Math.round(mealCalories)} kcal</Text>
                </View>
                <View style={styles.mealActionRow}>
                  <Pressable
                    style={styles.mealSecondaryBtn}
                    onPress={() => handleCopyYesterday(meal)}
                  >
                    <Text style={styles.mealSecondaryBtnText}>複製昨日</Text>
                  </Pressable>
                  {mealLogs.length > 0 && (
                    <Pressable
                      style={styles.mealSecondaryBtn}
                      onPress={() => handleSavePreset(meal)}
                    >
                      <Text style={styles.mealSecondaryBtnText}>存為套餐</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={styles.addMealBtn}
                    onPress={() => {
                      setSelectedMealType(meal);
                      router.push('/(tabs)/food');
                    }}
                  >
                    <Ionicons name="add" size={16} color={colors.primaryDark} />
                    <Text style={styles.addMealBtnText}>{t('today.addFood')}</Text>
                  </Pressable>
                </View>
              </View>

              {mealLogs.length === 0 ? (
                <Text style={styles.emptyMealText}>{t('today.emptyMeal')}</Text>
              ) : (
                mealLogs.map((entry) => (
                  <View key={entry.id} style={styles.logItemRow}>
                    <View style={styles.logItemInfo}>
                      <Text style={styles.logItemName}>{entry.food_name_snapshot}</Text>
                      <Text style={styles.logItemMeta}>
                        {entry.brand_snapshot ? `${entry.brand_snapshot} · ` : ''}
                        {entry.quantity} {entry.unit_mode === 'serving' ? entry.serving_label : 'g'} · 鈉 {Math.round(entry.sodium)}mg
                      </Text>
                    </View>
                    <View style={styles.logItemRight}>
                      <Text style={styles.logItemKcal}>{Math.round(entry.calories)} kcal</Text>
                      <Pressable onPress={() => removeFoodLog(entry.id)} hitSlop={8}>
                        <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                      </Pressable>
                    </View>
                  </View>
                ))
              )}
            </Card>
          );
        })}
      </ScrollView>

      {/* 快速录入饮食入口面板 */}
      <Modal
        visible={showQuickFoodModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowQuickFoodModal(false)}
      >
        <Pressable
          style={styles.quickModalBackdrop}
          onPress={() => setShowQuickFoodModal(false)}
        >
          <Pressable style={styles.quickModalCard} onPress={() => {}}>
            <View style={styles.quickModalHeader}>
              <Text style={styles.quickModalTitle}>快速記錄飲食</Text>
              <Pressable onPress={() => setShowQuickFoodModal(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <View style={styles.quickGrid}>
              <Pressable
                style={styles.quickTile}
                onPress={() => {
                  setShowQuickFoodModal(false);
                  router.push({ pathname: '/(tabs)/food', params: { tab: 'all' } });
                }}
              >
                <Ionicons name="search-outline" size={26} color={colors.primary} />
                <Text style={styles.quickTileTitle}>搜尋食物庫</Text>
                <Text style={styles.quickTileSub}>6,400+ 秒搜</Text>
              </Pressable>

              <Pressable
                style={styles.quickTile}
                onPress={() => {
                  setShowQuickFoodModal(false);
                  router.push({
                    pathname: '/ai-assistant',
                    params: { mode: 'photo', autoCamera: '1' },
                  });
                }}
              >
                <Ionicons name="camera-outline" size={26} color={colors.accent} />
                <Text style={styles.quickTileTitle}>AI 拍照識餐</Text>
                <Text style={styles.quickTileSub}>自動算 7 項營養</Text>
              </Pressable>

              <Pressable
                style={styles.quickTile}
                onPress={() => {
                  setShowQuickFoodModal(false);
                  router.push('/scanner');
                }}
              >
                <Ionicons name="barcode-outline" size={26} color={colors.protein} />
                <Text style={styles.quickTileTitle}>條碼掃描</Text>
                <Text style={styles.quickTileSub}>按份 / 100g 切換</Text>
              </Pressable>

              <Pressable
                style={styles.quickTile}
                onPress={() => {
                  setShowQuickFoodModal(false);
                  router.push({ pathname: '/(tabs)/food', params: { tab: 'favorites' } });
                }}
              >
                <Ionicons name="star-outline" size={26} color={colors.carbs} />
                <Text style={styles.quickTileTitle}>我的收藏</Text>
                <Text style={styles.quickTileSub}>常吃清單秒記</Text>
              </Pressable>

              <Pressable
                style={[styles.quickTile, styles.quickTileWide]}
                onPress={() => {
                  setShowQuickFoodModal(false);
                  router.push({
                    pathname: '/ai-assistant',
                    params: { mode: 'ocr', autoCamera: '1' },
                  });
                }}
              >
                <Ionicons name="document-text-outline" size={22} color={colors.sodium} />
                <View>
                  <Text style={styles.quickTileTitle}>拍攝營養標籤 OCR 建檔</Text>
                  <Text style={styles.quickTileSub}>日本 / 進口商品拍背面直接入庫</Text>
                </View>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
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
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.lg,
    },
    pageTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      letterSpacing: -0.3,
    },
    brandLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.accentLight,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: Radius.full,
      borderWidth: 1,
      borderColor: colors.accentBorder,
    },
    streakPillText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.accent,
    },
    quickActionRow: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: Spacing.lg,
    },
    quickFoodBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 50,
      borderRadius: Radius.lg,
      backgroundColor: colors.primary,
    },
    quickFoodBtnText: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textInverse,
    },
    quickWorkoutBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 50,
      borderRadius: Radius.lg,
      backgroundColor: colors.accentLight,
      borderWidth: 1,
      borderColor: colors.accentBorder,
    },
    quickWorkoutBtnText: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.accent,
    },
    quickModalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.62)',
      justifyContent: 'center',
      padding: Spacing.lg,
    },
    quickModalCard: {
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      padding: Spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    quickModalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.md,
    },
    quickModalTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    quickGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    quickTile: {
      width: '48%',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.lg,
      paddingVertical: 18,
      paddingHorizontal: 12,
      alignItems: 'center',
      gap: 6,
    },
    quickTileWide: {
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'flex-start',
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 12,
    },
    quickTileTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    quickTileSub: {
      fontSize: 11,
      color: colors.textSecondary,
    },
    dateSwitcher: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: Radius.full,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    dateBtn: {
      paddingHorizontal: 4,
    },
    dateText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary,
      marginHorizontal: 6,
    },
    sectionCard: {
      marginBottom: Spacing.lg,
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.lg,
    },
    heroStats: {
      flex: 1,
      gap: 10,
    },
    statRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    statLabel: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    statValue: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    bonusNote: {
      fontSize: 11,
      color: colors.accent,
      textAlign: 'right',
      fontWeight: '600',
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.md,
      flexWrap: 'wrap',
      gap: 6,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    warningPill: {
      backgroundColor: colors.dangerBg,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    warningPillText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.danger,
    },
    groupSubtitle: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textMuted,
      marginBottom: Spacing.sm,
      textTransform: 'uppercase',
    },
    divider: {
      height: 1,
      backgroundColor: colors.borderSubtle,
      marginVertical: Spacing.md,
    },
    sectionHeading: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: Spacing.sm,
    },
    mealCard: {
      marginBottom: Spacing.md,
    },
    mealHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: Spacing.sm,
    },
    mealTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    mealCalories: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    mealActionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    mealSecondaryBtn: {
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: Radius.full,
    },
    mealSecondaryBtnText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    waterHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    waterTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    waterValue: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.protein,
    },
    waterTrack: {
      height: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
      marginBottom: 12,
    },
    waterFill: {
      height: '100%',
      borderRadius: Radius.full,
      backgroundColor: colors.protein,
    },
    waterBtnRow: {
      flexDirection: 'row',
      gap: 8,
    },
    waterGhostBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    waterGhostText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    waterBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.md,
      backgroundColor: colors.proteinBg,
      alignItems: 'center',
    },
    waterBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.protein,
    },
    addMealBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: Radius.full,
      gap: 3,
    },
    addMealBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    emptyMealText: {
      fontSize: 13,
      color: colors.textMuted,
      paddingVertical: 4,
    },
    logItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
    },
    logItemInfo: {
      flex: 1,
      paddingRight: 8,
    },
    logItemName: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    logItemMeta: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    logItemRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    logItemKcal: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
    },
  });
