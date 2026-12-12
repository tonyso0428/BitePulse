import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { RemainingCalorieModal } from '@/src/components/RemainingCalorieModal';
import { FoodLogDetailModal } from '@/src/components/today/FoodLogDetailModal';
import { HeroNutritionCard } from '@/src/components/today/HeroNutritionCard';
import { QuickFoodEntryModal } from '@/src/components/today/QuickFoodEntryModal';
import { WeekStrip } from '@/src/components/WeekStrip';
import { getCheckedInDatesInRange } from '@/src/db/database';
import { isValidBodyFatPct } from '@/src/domain/bodyMetrics';
import { calculateDailyTargets, sumNutrition } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodLog, MealType } from '@/src/types/models';
import { formatDateISO, isTodayISO, shiftDateISO } from '@/src/utils/date';
import { hapticLight, hapticMedium, hapticSelection, hapticSuccess } from '@/src/utils/haptics';

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

const MEAL_ICONS: Record<MealType, keyof typeof Ionicons.glyphMap> = {
  breakfast: 'sunny-outline',
  lunch: 'restaurant-outline',
  dinner: 'moon-outline',
  snack: 'cafe-outline',
};

function DragHandle({
  entry,
  color,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  entry: FoodLog;
  color: string;
  onDragStart: (entry: FoodLog, pageY: number) => void;
  onDragMove: (pageY: number) => void;
  onDragEnd: (entry: FoodLog, pageY: number) => void;
}) {
  const callbacksRef = useRef({ entry, onDragStart, onDragMove, onDragEnd });
  callbacksRef.current = { entry, onDragStart, onDragMove, onDragEnd };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        callbacksRef.current.onDragStart(callbacksRef.current.entry, e.nativeEvent.pageY);
      },
      onPanResponderMove: (e) => {
        callbacksRef.current.onDragMove(e.nativeEvent.pageY);
      },
      onPanResponderRelease: (e) => {
        callbacksRef.current.onDragEnd(callbacksRef.current.entry, e.nativeEvent.pageY);
      },
      onPanResponderTerminate: (e) => {
        callbacksRef.current.onDragEnd(callbacksRef.current.entry, e.nativeEvent.pageY);
      },
    })
  ).current;

  return (
    <View
      {...panResponder.panHandlers}
      style={{ paddingRight: 8, paddingVertical: 8, justifyContent: 'center' }}
    >
      <Ionicons name="reorder-two-outline" size={19} color={color} />
    </View>
  );
}

export default function TodayScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const selectedDate = useAppStore((s) => s.selectedDate);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const setSelectedMealType = useAppStore((s) => s.setSelectedMealType);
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
  const [showRecommendModal, setShowRecommendModal] = useState(false);
  const [editingLog, setEditingLog] = useState<FoodLog | null>(null);

  const [draggingLog, setDraggingLog] = useState<FoodLog | null>(null);
  const [dragY, setDragY] = useState(0);
  const [hoverMeal, setHoverMeal] = useState<MealType | null>(null);
  const mealCardRefs = useRef<Partial<Record<MealType, React.ComponentRef<typeof View> | null>>>({});
  const mealBoundsRef = useRef<Partial<Record<MealType, { top: number; bottom: number }>>>({});
  const hoverMealRef = useRef<MealType | null>(null);
  const [collapsedMeals, setCollapsedMeals] = useState<Record<MealType, boolean>>({
    breakfast: false,
    lunch: false,
    dinner: false,
    snack: false,
  });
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
  const waterRatio = Math.min(1, waterTotalMl / waterGoal);
  // getWeightLogs 按 log_date DESC 返回，第 0 筆才是最新體重
  const latestWeight =
    weightLogs.length > 0 ? weightLogs[0].weight_kg : profile.current_weight_kg;
  const activeBodyFat = isValidBodyFatPct(profile.body_fat_pct) ? profile.body_fat_pct : null;

  const handleWaterDelta = async (delta: number) => {
    const nextTotal = Math.max(0, waterTotalMl + delta);
    if (delta > 0 && waterTotalMl < waterGoal && nextTotal >= waterGoal) {
      hapticSuccess();
    } else {
      hapticLight();
    }
    await addWater(delta);
  };

  const resolveMealAtPageY = (pageY: number): MealType | null => {
    for (const meal of MEAL_ORDER) {
      const box = mealBoundsRef.current[meal];
      if (box && pageY >= box.top - 12 && pageY <= box.bottom + 12) {
        return meal;
      }
    }
    return null;
  };

  const handleDragStart = (entry: FoodLog, pageY: number) => {
    hapticMedium();
    mealBoundsRef.current = {};
    for (const meal of MEAL_ORDER) {
      const node = mealCardRefs.current[meal];
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((_x, y, _w, h) => {
          if (h > 0) {
            mealBoundsRef.current[meal] = { top: y, bottom: y + h };
          }
        });
      }
    }
    hoverMealRef.current = entry.meal_type;
    setDraggingLog(entry);
    setDragY(pageY);
    setHoverMeal(entry.meal_type);
  };

  const handleDragMove = (pageY: number) => {
    setDragY(pageY);
    const hit = resolveMealAtPageY(pageY);
    if (hit && hit !== hoverMealRef.current) {
      hoverMealRef.current = hit;
      setHoverMeal(hit);
      hapticSelection();
    } else if (!hit && hoverMealRef.current !== null) {
      hoverMealRef.current = null;
      setHoverMeal(null);
    }
  };

  const handleDragEnd = async (entry: FoodLog, pageY: number) => {
    const targetMeal = resolveMealAtPageY(pageY) ?? hoverMealRef.current;
    setDraggingLog(null);
    setHoverMeal(null);
    hoverMealRef.current = null;

    if (targetMeal && targetMeal !== entry.meal_type) {
      await moveFoodLogMeal(entry.id, targetMeal);
      hapticSuccess();
    }
  };

  const handleCopyYesterday = async (meal: MealType) => {
    hapticLight();
    const copied = await copyYesterdayMeal(meal);
    if (copied === 0) {
      Alert.alert('暫無可複製記錄', `昨天${t(`meals.${meal}`)}沒有飲食記錄。`);
    } else {
      hapticSuccess();
    }
  };

  const handleSavePreset = async (meal: MealType) => {
    hapticLight();
    const presetName = `${t(`meals.${meal}`)}套餐 (${selectedDate.slice(5)})`;
    const ok = await saveMealAsPreset(meal, presetName);
    if (ok) {
      hapticSuccess();
      Alert.alert('已存為組合餐模板', `「${presetName}」已加入食物庫頂部，下次可一鍵整套記錄！`);
    }
  };

  const toggleMealCollapsed = (meal: MealType) => {
    hapticSelection();
    setCollapsedMeals((prev) => ({ ...prev, [meal]: !prev[meal] }));
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEnabled={draggingLog === null}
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

        <HeroNutritionCard
          consumed={consumed}
          targets={targets}
          workoutBurned={workoutBurned}
        />

        <View style={styles.threeActionRow}>
          <Pressable
            style={({ pressed }) => [styles.actionBtnPrimary, pressed && styles.btnPressed]}
            onPress={() => {
              hapticMedium();
              router.push({
                pathname: '/ai-assistant',
                params: { mode: 'photo', autoCamera: '1' },
              });
            }}
          >
            <View style={styles.actionIconCirclePrimary}>
              <Ionicons name="camera" size={22} color={colors.primaryDark} />
            </View>
            <Text style={styles.actionPrimaryTitle}>拍照識餐</Text>
            <Text style={styles.actionPrimarySub}>AI 秒算營養</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.actionBtnSecondary, pressed && styles.btnPressed]}
            onPress={() => {
              hapticLight();
              setShowQuickFoodModal(true);
            }}
          >
            <View style={styles.actionIconCircleSecondary}>
              <Ionicons name="restaurant" size={20} color={colors.primary} />
            </View>
            <Text style={styles.actionSecondaryTitle}>記錄飲食</Text>
            <Text style={styles.actionSecondarySub}>搜尋・條碼・收藏</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.actionBtnWorkout, pressed && styles.btnPressed]}
            onPress={() => {
              hapticLight();
              router.push('/(tabs)/workout');
            }}
          >
            <View style={styles.actionIconCircleWorkout}>
              <Ionicons name="flame" size={20} color={colors.accent} />
            </View>
            <Text style={styles.actionWorkoutTitle}>記錄運動</Text>
            <Text style={styles.actionWorkoutSub}>MET 熱量回饋</Text>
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

        <View style={styles.bentoPairRow}>
          <Card style={styles.bentoHalfCard} padded={false}>
            <View style={styles.bentoHalfInner}>
              <View style={styles.bentoCardHeader}>
                <View style={styles.bentoTitleWrap}>
                  <Ionicons name="water" size={15} color={colors.water} />
                  <Text style={styles.bentoCardTitle}>今日飲水</Text>
                </View>
                <Text style={[styles.bentoPercent, { color: colors.water }]}>
                  {Math.round(waterRatio * 100)}%
                </Text>
              </View>
              <Text style={styles.bentoBigNumber}>
                {waterTotalMl}
                <Text style={styles.bentoBigUnit}> / {waterGoal} ml</Text>
              </Text>
              <View style={styles.waterTrack}>
                <View
                  style={[styles.waterFill, { width: `${Math.round(waterRatio * 100)}%` }]}
                />
              </View>
              <View style={styles.waterMiniRow}>
                <Pressable style={styles.waterMiniGhost} onPress={() => handleWaterDelta(-250)}>
                  <Text style={styles.waterMiniGhostText}>-250</Text>
                </Pressable>
                <Pressable style={styles.waterMiniPrimary} onPress={() => handleWaterDelta(250)}>
                  <Text style={styles.waterMiniPrimaryText}>+250</Text>
                </Pressable>
                <Pressable style={styles.waterMiniPrimary} onPress={() => handleWaterDelta(500)}>
                  <Text style={styles.waterMiniPrimaryText}>+500</Text>
                </Pressable>
              </View>
            </View>
          </Card>

          <Pressable
            style={({ pressed }) => [styles.bentoHalfPressable, pressed && styles.btnPressed]}
            onPress={() => {
              hapticLight();
              router.push('/(tabs)/stats');
            }}
          >
            <Card style={styles.bentoHalfCardFull} padded={false}>
              <View style={styles.bentoHalfInner}>
                <View style={styles.bentoCardHeader}>
                  <View style={styles.bentoTitleWrap}>
                    <Ionicons name="pulse" size={15} color={colors.primary} />
                    <Text style={styles.bentoCardTitle}>動態代謝</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                </View>
                <Text style={styles.bentoBigNumber}>
                  {targets.tdee}
                  <Text style={styles.bentoBigUnit}> kcal</Text>
                </Text>
                <View style={styles.metaSubRow}>
                  <View style={styles.metaPill}>
                    <Text style={styles.metaPillText}>BMR {targets.bmr}</Text>
                  </View>
                  <View style={styles.metaPill}>
                    <Text style={styles.metaPillText}>{latestWeight.toFixed(1)} kg</Text>
                  </View>
                  {activeBodyFat !== null && (
                    <View style={styles.metaPillActive}>
                      <Text style={styles.metaPillActiveText}>體脂 {activeBodyFat}%</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.bentoHintText}>
                  {activeBodyFat !== null
                    ? '✨ Katch-McArdle 瘦體重公式生效中'
                    : '查看 7 日體重均線與趨勢'}
                </Text>
              </View>
            </Card>
          </Pressable>
        </View>

        <View style={styles.sectionHeadingRow}>
          <Text style={styles.sectionHeading}>{t('today.mealsTitle')}</Text>
          <Text style={styles.sectionHeadingSub}>
            {foodLogs.length} 筆記錄 · 按住 ≡ 可拖動換餐
          </Text>
        </View>

        {MEAL_ORDER.map((meal) => {
          const mealLogs = foodLogs.filter((item) => item.meal_type === meal);
          const mealCalories = mealLogs.reduce((sum, item) => sum + item.calories, 0);
          const isCollapsed = collapsedMeals[meal];
          const isDropTarget =
            draggingLog !== null && hoverMeal === meal && draggingLog.meal_type !== meal;

          return (
            <View
              key={meal}
              ref={(node) => {
                mealCardRefs.current[meal] = node;
              }}
              collapsable={false}
            >
              <Card style={[styles.mealCard, isDropTarget && styles.mealCardDropTarget]}>
                <View style={styles.mealHeader}>
                  <Pressable
                    style={styles.mealHeaderLeft}
                    onPress={() => toggleMealCollapsed(meal)}
                  >
                    <View style={styles.mealIconWrap}>
                      <Ionicons name={MEAL_ICONS[meal]} size={16} color={colors.primary} />
                    </View>
                    <View>
                      <View style={styles.mealTitleLine}>
                        <Text style={styles.mealTitle}>{t(`meals.${meal}`)}</Text>
                        {isDropTarget ? (
                          <View style={styles.dropTargetPill}>
                            <Text style={styles.dropTargetPillText}>放開移至此餐</Text>
                          </View>
                        ) : (
                          <Ionicons
                            name={isCollapsed ? 'chevron-forward' : 'chevron-down'}
                            size={14}
                            color={colors.textMuted}
                          />
                        )}
                      </View>
                      <Text style={styles.mealCalories}>
                        {Math.round(mealCalories)} kcal · {mealLogs.length} 項
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.mealActionRow}>
                    {!isCollapsed && (
                      <Pressable
                        style={styles.mealSecondaryBtn}
                        onPress={() => handleCopyYesterday(meal)}
                      >
                        <Text style={styles.mealSecondaryBtnText}>複製昨日</Text>
                      </Pressable>
                    )}
                    {!isCollapsed && mealLogs.length > 0 && (
                      <Pressable
                        style={styles.mealSecondaryBtn}
                        onPress={() => handleSavePreset(meal)}
                      >
                        <Text style={styles.mealSecondaryBtnText}>存套餐</Text>
                      </Pressable>
                    )}
                    <Pressable
                      style={styles.addMealBtn}
                      onPress={() => {
                        hapticLight();
                        setSelectedMealType(meal);
                        router.push('/(tabs)/food');
                      }}
                    >
                      <Ionicons name="add" size={16} color={colors.primaryDark} />
                    </Pressable>
                  </View>
                </View>

                {!isCollapsed && (
                  <>
                    {mealLogs.length === 0 ? (
                      <Text style={styles.emptyMealText}>{t('today.emptyMeal')}</Text>
                    ) : (
                      mealLogs.map((entry) => {
                        const isBeingDragged = draggingLog?.id === entry.id;
                        return (
                          <View
                            key={entry.id}
                            style={[styles.logItemRow, isBeingDragged && { opacity: 0.35 }]}
                          >
                            <DragHandle
                              entry={entry}
                              color={colors.textMuted}
                              onDragStart={handleDragStart}
                              onDragMove={handleDragMove}
                              onDragEnd={handleDragEnd}
                            />
                            <Pressable
                              style={styles.logItemInfo}
                              onPress={() => {
                                hapticLight();
                                setEditingLog(entry);
                              }}
                            >
                              <Text style={styles.logItemName}>{entry.food_name_snapshot}</Text>
                              <Text style={styles.logItemMeta}>
                                {entry.brand_snapshot ? `${entry.brand_snapshot} · ` : ''}
                                {entry.quantity}{' '}
                                {entry.unit_mode === 'serving' ? entry.serving_label : 'g'} · 鈉{' '}
                                {Math.round(entry.sodium)}mg
                              </Text>
                            </Pressable>
                            <View style={styles.logItemRight}>
                              <Text style={styles.logItemKcal}>
                                {Math.round(entry.calories)} kcal
                              </Text>
                              <Pressable
                                onPress={() => {
                                  hapticMedium();
                                  removeFoodLog(entry.id);
                                }}
                                hitSlop={8}
                              >
                                <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                              </Pressable>
                            </View>
                          </View>
                        );
                      })
                    )}
                  </>
                )}
              </Card>
            </View>
          );
        })}
      </ScrollView>

      {draggingLog && (
        <View
          pointerEvents="none"
          style={[styles.floatingDragCard, { top: Math.max(48, dragY - 34) }]}
        >
          <Ionicons name="reorder-two-outline" size={18} color={colors.primaryDark} />
          <Text style={styles.floatingDragName} numberOfLines={1}>
            {draggingLog.food_name_snapshot}
          </Text>
          <View style={styles.floatingDragBadge}>
            <Text style={styles.floatingDragBadgeText}>
              {hoverMeal && hoverMeal !== draggingLog.meal_type
                ? `→ ${t(`meals.${hoverMeal}`)}`
                : `${Math.round(draggingLog.calories)} kcal`}
            </Text>
          </View>
        </View>
      )}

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
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    content: {
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.sm,
      paddingBottom: 36,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
    },
    brandLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    brandDot: {
      width: 10,
      height: 10,
      borderRadius: Radius.full,
      backgroundColor: colors.primary,
    },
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
    threeActionRow: { flexDirection: 'row', gap: 10, marginBottom: Spacing.md },
    btnPressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
    actionBtnPrimary: {
      flex: 1,
      backgroundColor: colors.primary,
      borderRadius: Radius.xl,
      paddingVertical: 14,
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    actionIconCirclePrimary: {
      width: 38,
      height: 38,
      borderRadius: Radius.full,
      backgroundColor: 'rgba(255,255,255,0.88)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 2,
    },
    actionPrimaryTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textInverse,
      includeFontPadding: false,
    },
    actionPrimarySub: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textInverse,
      opacity: 0.85,
      includeFontPadding: false,
    },
    actionBtnSecondary: {
      flex: 1,
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      paddingVertical: 14,
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    actionIconCircleSecondary: {
      width: 38,
      height: 38,
      borderRadius: Radius.full,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 2,
    },
    actionSecondaryTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textPrimary,
      includeFontPadding: false,
    },
    actionSecondarySub: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    actionBtnWorkout: {
      flex: 1,
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      paddingVertical: 14,
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    actionIconCircleWorkout: {
      width: 38,
      height: 38,
      borderRadius: Radius.full,
      backgroundColor: colors.accentLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 2,
    },
    actionWorkoutTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textPrimary,
      includeFontPadding: false,
    },
    actionWorkoutSub: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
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
    recommendSub: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: 1,
    },
    bentoPairRow: { flexDirection: 'row', gap: 10, marginBottom: Spacing.lg },
    bentoHalfCard: { flex: 1 },
    bentoHalfPressable: { flex: 1 },
    bentoHalfCardFull: { flex: 1 },
    bentoHalfInner: { padding: 13, flex: 1, justifyContent: 'space-between' },
    bentoCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    bentoTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    bentoCardTitle: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
    bentoPercent: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
    bentoBigNumber: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      marginBottom: 8,
    },
    bentoBigUnit: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
    waterTrack: {
      height: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
      marginBottom: 10,
    },
    waterFill: { height: '100%', borderRadius: Radius.full, backgroundColor: colors.water },
    waterMiniRow: { flexDirection: 'row', gap: 5 },
    waterMiniGhost: {
      flex: 1,
      paddingVertical: 6,
      borderRadius: Radius.sm,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    waterMiniGhostText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    waterMiniPrimary: {
      flex: 1,
      paddingVertical: 6,
      borderRadius: Radius.sm,
      backgroundColor: colors.waterBg,
      alignItems: 'center',
    },
    waterMiniPrimaryText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.water,
      fontVariant: ['tabular-nums'],
    },
    metaSubRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
    metaPill: {
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: Radius.sm,
    },
    metaPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    metaPillActive: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: Radius.sm,
    },
    metaPillActiveText: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.primaryDark,
      fontVariant: ['tabular-nums'],
    },
    bentoHintText: { fontSize: 11, color: colors.primary, fontWeight: '600' },
    sectionHeadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
    },
    sectionHeading: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
    sectionHeadingSub: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
    mealCard: { marginBottom: Spacing.md },
    mealCardDropTarget: {
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    mealHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    mealHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
    mealIconWrap: {
      width: 34,
      height: 34,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    mealTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    mealTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
    dropTargetPill: {
      backgroundColor: colors.primary,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: Radius.full,
    },
    dropTargetPillText: { fontSize: 10, fontWeight: '800', color: colors.textInverse },
    mealCalories: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 1,
      fontVariant: ['tabular-nums'],
    },
    mealActionRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    mealSecondaryBtn: {
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: Radius.full,
    },
    mealSecondaryBtnText: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
    addMealBtn: {
      width: 30,
      height: 30,
      borderRadius: Radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primaryLight,
    },
    emptyMealText: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: Spacing.sm,
      paddingTop: Spacing.sm,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
    },
    logItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 10,
      marginTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
    },
    logItemInfo: { flex: 1, paddingRight: 8 },
    logItemName: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
    logItemMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    logItemRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    logItemKcal: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    floatingDragCard: {
      position: 'absolute',
      left: 20,
      right: 20,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surface,
      borderRadius: Radius.lg,
      borderWidth: 1.5,
      borderColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 12,
      elevation: 10,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
    },
    floatingDragName: {
      flex: 1,
      fontSize: 14,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    floatingDragBadge: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    floatingDragBadgeText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.primaryDark,
    },
  });
