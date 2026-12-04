import React, { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  const addWater = useAppStore((s) => s.addWater);
  const copyYesterdayMeal = useAppStore((s) => s.copyYesterdayMeal);
  const saveMealAsPreset = useAppStore((s) => s.saveMealAsPreset);
  const removeFoodLog = useAppStore((s) => s.removeFoodLog);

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
        {/* 顶部日期切换栏 */}
        <View style={styles.headerRow}>
          <Text style={styles.pageTitle}>{t('appName')}</Text>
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
