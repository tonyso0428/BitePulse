import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  LayoutChangeEvent,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CalorieRing } from '@/src/components/CalorieRing';
import { Card } from '@/src/components/Card';
import { RemainingCalorieModal } from '@/src/components/RemainingCalorieModal';
import { WeekStrip } from '@/src/components/WeekStrip';
import { getCheckedInDatesInRange } from '@/src/db/database';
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
  const [editQtyStr, setEditQtyStr] = useState('1');
  const [editMealType, setEditMealType] = useState<MealType>('lunch');
  const [showNutritionEdit, setShowNutritionEdit] = useState(false);
  const [editNutrients, setEditNutrients] = useState({
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
    sodium: '',
    sugar: '',
  });

  // 跨餐次拖動移動狀態
  const [draggingLog, setDraggingLog] = useState<FoodLog | null>(null);
  const [dragY, setDragY] = useState(0);
  const [hoverMeal, setHoverMeal] = useState<MealType | null>(null);
  const mealCardRefs = useRef<Partial<Record<MealType, React.ComponentRef<typeof View> | null>>>({});
  const mealBoundsRef = useRef<Partial<Record<MealType, { top: number; bottom: number }>>>({});
  const hoverMealRef = useRef<MealType | null>(null);
  const [macroPage, setMacroPage] = useState<0 | 1>(0);
  const [macroPagerWidth, setMacroPagerWidth] = useState(0);
  const macroScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [collapsedMeals, setCollapsedMeals] = useState<Record<MealType, boolean>>({
    breakfast: false,
    lunch: false,
    dinner: false,
    snack: false,
  });
  const [checkedInDates, setCheckedInDates] = useState<Set<string>>(new Set());

  // 查詢近 60 天打卡日期，讓 8 週滑動日曆都精準顯示打卡綠點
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

  const isHighSodium = consumed.sodium > targets.sodium;
  const waterGoal = profile.daily_water_goal_ml || 2000;
  const waterRatio = Math.min(1, waterTotalMl / waterGoal);
  const latestWeight =
    weightLogs.length > 0 ? weightLogs[weightLogs.length - 1].weight_kg : profile.current_weight_kg;

  const openEditLogModal = (entry: FoodLog) => {
    hapticLight();
    setEditingLog(entry);
    setEditQtyStr(String(entry.quantity));
    setEditMealType(entry.meal_type);
    setShowNutritionEdit(false);
    setEditNutrients({
      calories: String(Math.round(entry.calories)),
      protein: String(entry.protein),
      carbs: String(entry.carbs),
      fat: String(entry.fat),
      fiber: String(entry.fiber),
      sodium: String(Math.round(entry.sodium)),
      sugar: String(entry.sugar),
    });
  };

  const syncNutrientsForQty = (entry: FoodLog, nextQty: number) => {
    const factor = nextQty / Math.max(0.01, entry.quantity);
    const r1 = (v: number) => String(Math.round(v * factor * 10) / 10);
    setEditNutrients({
      calories: String(Math.round(entry.calories * factor)),
      protein: r1(entry.protein),
      carbs: r1(entry.carbs),
      fat: r1(entry.fat),
      fiber: r1(entry.fiber),
      sodium: String(Math.round(entry.sodium * factor)),
      sugar: r1(entry.sugar),
    });
  };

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

  const goToMacroPage = (page: 0 | 1) => {
    hapticSelection();
    setMacroPage(page);
    if (macroPagerWidth > 0 && macroScrollRef.current) {
      macroScrollRef.current.scrollTo({ x: page * macroPagerWidth, animated: true });
    }
  };

  const handleMacroPagerLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== macroPagerWidth) {
      setMacroPagerWidth(w);
    }
  };

  const handleMacroMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (macroPagerWidth <= 0) return;
    const nextPage = Math.round(e.nativeEvent.contentOffset.x / macroPagerWidth) === 1 ? 1 : 0;
    if (nextPage !== macroPage) {
      hapticSelection();
      setMacroPage(nextPage);
    }
  };

  const primaryMacroItems = [
    {
      key: 'protein',
      label: t('today.protein'),
      current: consumed.protein,
      target: targets.protein,
      unit: 'g',
      color: colors.protein,
      isUpperLimit: false,
    },
    {
      key: 'carbs',
      label: t('today.carbs'),
      current: consumed.carbs,
      target: targets.carbs,
      unit: 'g',
      color: colors.carbs,
      isUpperLimit: false,
    },
    {
      key: 'fat',
      label: t('today.fat'),
      current: consumed.fat,
      target: targets.fat,
      unit: 'g',
      color: colors.fat,
      isUpperLimit: false,
    },
  ];

  const limitMacroItems = [
    {
      key: 'fiber',
      label: t('today.fiber'),
      current: consumed.fiber,
      target: targets.fiber,
      unit: 'g',
      color: colors.fiber,
      isUpperLimit: false,
    },
    {
      key: 'sodium',
      label: t('today.sodium'),
      current: consumed.sodium,
      target: targets.sodium,
      unit: 'mg',
      color: colors.sodium,
      isUpperLimit: true,
    },
    {
      key: 'sugar',
      label: t('today.sugar'),
      current: consumed.sugar,
      target: targets.sugar,
      unit: 'g',
      color: colors.sugar,
      isUpperLimit: true,
    },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEnabled={draggingLog === null}
      >
        {/* 頂部品牌列 + 回今天按鈕 + 連續打卡徽章 */}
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

        {/* 可左右滑動的 7 日微日曆打卡條 */}
        <WeekStrip
          selectedDate={selectedDate}
          checkedInDates={checkedInDates}
          onSelectDate={(iso) => setSelectedDate(iso)}
        />

        {/* Hero Bento 營養大卡：左環形熱量 + 右摘要 + 下方 4+3 翻頁三格 */}
        <Card style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <CalorieRing
              consumed={consumed.calories}
              target={targets.calories}
              remainingLabel={t('today.remaining')}
              exceededLabel={t('today.exceeded')}
              size={134}
              strokeWidth={11}
            />
            <View style={styles.heroStats}>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>{t('today.target')}</Text>
                <Text style={styles.statValue}>
                  {targets.calories} <Text style={styles.statUnit}>kcal</Text>
                </Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>{t('today.intake')}</Text>
                <Text style={[styles.statValue, { color: colors.primary }]}>
                  {consumed.calories} <Text style={styles.statUnit}>kcal</Text>
                </Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>{t('today.burned')}</Text>
                <Text style={[styles.statValue, { color: colors.accent }]}>
                  {Math.round(workoutBurned)} <Text style={styles.statUnit}>kcal</Text>
                </Text>
              </View>
              {targets.workout_bonus_calories > 0 && (
                <View style={styles.bonusBadge}>
                  <Ionicons name="flash" size={11} color={colors.accent} />
                  <Text style={styles.bonusBadgeText}>
                    運動回饋 +{targets.workout_bonus_calories} kcal
                  </Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.heroDivider} />

          {/* 4+3 營養素：可左右滑動切換 + 頂部狀態標籤 */}
          <View style={styles.macroHeaderRow}>
            <Text style={styles.macroSectionTitle}>
              {macroPage === 0 ? '三大營養素（左右滑動查看纖維・鈉・糖）' : '纖維・鈉・糖（右滑返回三大營養素）'}
            </Text>
            {isHighSodium && (
              <Pressable
                style={styles.sodiumAlertPill}
                onPress={() => goToMacroPage(1)}
              >
                <Ionicons name="alert-circle" size={12} color={colors.warning} />
                <Text style={styles.sodiumAlertText}>鈉偏高</Text>
              </Pressable>
            )}
          </View>

          <View onLayout={handleMacroPagerLayout}>
            {macroPagerWidth > 0 && (
              <ScrollView
                ref={macroScrollRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                onMomentumScrollEnd={handleMacroMomentumEnd}
              >
                {[primaryMacroItems, limitMacroItems].map((group, gIdx) => (
                  <View key={gIdx} style={[styles.macroGrid, { width: macroPagerWidth }]}>
                    {group.map((item) => {
                      const ratio = item.target > 0 ? Math.min(1, item.current / item.target) : 0;
                      const isOver = item.isUpperLimit && item.current > item.target;
                      const barColor = isOver ? colors.warning : item.color;
                      const displayCurrent =
                        item.unit === 'mg'
                          ? Math.round(item.current)
                          : Math.round(item.current * 10) / 10;

                      return (
                        <View key={item.key} style={styles.macroTile}>
                          <View style={styles.macroTileTop}>
                            <View style={[styles.macroDot, { backgroundColor: barColor }]} />
                            <Text style={styles.macroTileLabel} numberOfLines={1}>
                              {item.label}
                            </Text>
                          </View>
                          <Text style={styles.macroTileValue} numberOfLines={1}>
                            {displayCurrent}
                            <Text style={styles.macroTileTarget}>
                              /{Math.round(item.target)}
                              {item.unit}
                            </Text>
                          </Text>
                          <View style={styles.macroTrack}>
                            <View
                              style={[
                                styles.macroFill,
                                {
                                  width: `${Math.round(ratio * 100)}%`,
                                  backgroundColor: barColor,
                                },
                              ]}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </ScrollView>
            )}
          </View>

          {/* 滑動分頁小圓點 */}
          <View style={styles.pagerDotsRow}>
            <Pressable
              onPress={() => goToMacroPage(0)}
              hitSlop={8}
              style={[styles.pagerDot, macroPage === 0 && styles.pagerDotActive]}
            />
            <Pressable
              onPress={() => goToMacroPage(1)}
              hitSlop={8}
              style={[styles.pagerDot, macroPage === 1 && styles.pagerDotActive]}
            />
          </View>
        </Card>

        {/* 3 個更大的核心快捷按鈕（清爽翡翠綠 + 單手拇指熱區） */}
        <View style={styles.threeActionRow}>
          <Pressable
            style={({ pressed }) => [
              styles.actionBtnPrimary,
              pressed && styles.btnPressed,
            ]}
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
            style={({ pressed }) => [
              styles.actionBtnSecondary,
              pressed && styles.btnPressed,
            ]}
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
            style={({ pressed }) => [
              styles.actionBtnWorkout,
              pressed && styles.btnPressed,
            ]}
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

        {/* 「剩餘熱量吃什麼？」0 延遲智能推薦橫幅 */}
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

        {/* 並排微型 Bento 雙卡：飲水 + 動態代謝/體重 */}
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
                  style={[
                    styles.waterFill,
                    { width: `${Math.round(waterRatio * 100)}%` },
                  ]}
                />
              </View>
              <View style={styles.waterMiniRow}>
                <Pressable
                  style={styles.waterMiniGhost}
                  onPress={() => handleWaterDelta(-250)}
                >
                  <Text style={styles.waterMiniGhostText}>-250</Text>
                </Pressable>
                <Pressable
                  style={styles.waterMiniPrimary}
                  onPress={() => handleWaterDelta(250)}
                >
                  <Text style={styles.waterMiniPrimaryText}>+250</Text>
                </Pressable>
                <Pressable
                  style={styles.waterMiniPrimary}
                  onPress={() => handleWaterDelta(500)}
                >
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
                </View>
                <Text style={styles.bentoHintText}>查看 7 日體重均線與趨勢</Text>
              </View>
            </Card>
          </Pressable>
        </View>

        {/* 今日餐次時間軸（支援摺疊展開 + 拖動跨餐次移動） */}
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
              <Card
                style={[
                  styles.mealCard,
                  isDropTarget && styles.mealCardDropTarget,
                ]}
              >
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
                          style={[
                            styles.logItemRow,
                            isBeingDragged && { opacity: 0.35 },
                          ]}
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
                            onPress={() => openEditLogModal(entry)}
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

      {/* 拖動中的懸浮預覽卡片 */}
      {draggingLog && (
        <View
          pointerEvents="none"
          style={[
            styles.floatingDragCard,
            { top: Math.max(48, dragY - 34) },
          ]}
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

      {/* 「剩餘熱量吃什麼？」智能推薦彈窗 */}
      <RemainingCalorieModal
        visible={showRecommendModal}
        remainingCalories={Math.max(0, targets.calories - consumed.calories)}
        remainingProtein={Math.max(0, targets.protein - consumed.protein)}
        onClose={() => setShowRecommendModal(false)}
      />

      {/* 飲食記錄詳情與份量／營養微調彈窗 */}
      <Modal
        visible={editingLog !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingLog(null)}
      >
        <Pressable style={styles.quickModalBackdrop} onPress={() => setEditingLog(null)}>
          <Pressable style={styles.quickModalCard} onPress={() => {}}>
            {editingLog && (
              <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 560 }}>
                <View style={styles.quickModalHeader}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.quickModalTitle} numberOfLines={2}>
                      {editingLog.food_name_snapshot}
                    </Text>
                    <Text style={styles.editSubMeta}>
                      {editingLog.brand_snapshot ? `${editingLog.brand_snapshot} · ` : ''}
                      {editingLog.unit_mode === 'serving'
                        ? `${editingLog.serving_label} (${editingLog.serving_grams}g)`
                        : '按克數 (g)'}
                    </Text>
                  </View>
                  <Pressable onPress={() => setEditingLog(null)} hitSlop={8}>
                    <Ionicons name="close" size={20} color={colors.textSecondary} />
                  </Pressable>
                </View>

                {/* 完整 4+3 營養成分表（隨份量與編輯即時連動） */}
                <View style={styles.detailNutriCard}>
                  <View style={styles.detailKcalRow}>
                    <Text style={styles.detailKcalLabel}>總熱量</Text>
                    <Text style={styles.detailKcalVal}>
                      {Math.round(Number(editNutrients.calories) || 0)} kcal
                    </Text>
                  </View>
                  <View style={styles.detailMacroGrid}>
                    <View style={styles.detailMacroCell}>
                      <Text style={styles.detailMacroLabel}>蛋白質</Text>
                      <Text style={[styles.detailMacroVal, { color: colors.protein }]}>
                        {editNutrients.protein || '0'}g
                      </Text>
                    </View>
                    <View style={styles.detailMacroCell}>
                      <Text style={styles.detailMacroLabel}>碳水</Text>
                      <Text style={[styles.detailMacroVal, { color: colors.carbs }]}>
                        {editNutrients.carbs || '0'}g
                      </Text>
                    </View>
                    <View style={styles.detailMacroCell}>
                      <Text style={styles.detailMacroLabel}>脂肪</Text>
                      <Text style={[styles.detailMacroVal, { color: colors.fat }]}>
                        {editNutrients.fat || '0'}g
                      </Text>
                    </View>
                    <View style={styles.detailMacroCell}>
                      <Text style={styles.detailMacroLabel}>膳食纖維</Text>
                      <Text style={[styles.detailMacroVal, { color: colors.fiber }]}>
                        {editNutrients.fiber || '0'}g
                      </Text>
                    </View>
                    <View style={styles.detailMacroCell}>
                      <Text style={styles.detailMacroLabel}>鈉</Text>
                      <Text
                        style={[
                          styles.detailMacroVal,
                          (Number(editNutrients.sodium) || 0) >= 1200
                            ? { color: colors.danger }
                            : { color: colors.sodium },
                        ]}
                      >
                        {Math.round(Number(editNutrients.sodium) || 0)}mg
                      </Text>
                    </View>
                    <View style={styles.detailMacroCell}>
                      <Text style={styles.detailMacroLabel}>糖</Text>
                      <Text
                        style={[
                          styles.detailMacroVal,
                          (Number(editNutrients.sugar) || 0) >= 50
                            ? { color: colors.danger }
                            : { color: colors.sugar },
                        ]}
                      >
                        {editNutrients.sugar || '0'}g
                      </Text>
                    </View>
                  </View>
                </View>

                <Text style={styles.editMealLabel}>
                  份量（{editingLog.unit_mode === 'serving' ? editingLog.serving_label : '克 g'}）
                </Text>
                <View style={styles.editQtyRow}>
                  <Pressable
                    style={styles.editQtyStepBtn}
                    onPress={() => {
                      hapticSelection();
                      const step = editingLog.unit_mode === 'serving' ? 0.5 : 25;
                      const cur = Number(editQtyStr) || editingLog.quantity;
                      const next = Math.max(
                        editingLog.unit_mode === 'serving' ? 0.5 : 10,
                        Math.round((cur - step) * 10) / 10
                      );
                      setEditQtyStr(String(next));
                      syncNutrientsForQty(editingLog, next);
                    }}
                  >
                    <Ionicons name="remove" size={20} color={colors.textPrimary} />
                  </Pressable>
                  <TextInput
                    style={styles.editQtyInput}
                    keyboardType="decimal-pad"
                    value={editQtyStr}
                    onChangeText={(txt) => {
                      setEditQtyStr(txt);
                      const parsed = Number(txt);
                      if (Number.isFinite(parsed) && parsed > 0) {
                        syncNutrientsForQty(editingLog, parsed);
                      }
                    }}
                  />
                  <Pressable
                    style={styles.editQtyStepBtn}
                    onPress={() => {
                      hapticSelection();
                      const step = editingLog.unit_mode === 'serving' ? 0.5 : 25;
                      const cur = Number(editQtyStr) || editingLog.quantity;
                      const next = Math.round((cur + step) * 10) / 10;
                      setEditQtyStr(String(next));
                      syncNutrientsForQty(editingLog, next);
                    }}
                  >
                    <Ionicons name="add" size={20} color={colors.textPrimary} />
                  </Pressable>
                </View>

                <View style={styles.editQtyPresets}>
                  {(editingLog.unit_mode === 'serving'
                    ? [0.5, 1, 1.5, 2]
                    : [50, 100, 150, 200]
                  ).map((val) => (
                    <Pressable
                      key={val}
                      style={[
                        styles.editQtyPill,
                        Number(editQtyStr) === val && styles.editQtyPillActive,
                      ]}
                      onPress={() => {
                        hapticSelection();
                        setEditQtyStr(String(val));
                        syncNutrientsForQty(editingLog, val);
                      }}
                    >
                      <Text
                        style={[
                          styles.editQtyPillText,
                          Number(editQtyStr) === val && styles.editQtyPillTextActive,
                        ]}
                      >
                        {val}
                        {editingLog.unit_mode === 'serving' ? ' 份' : 'g'}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.editMealLabel}>所屬餐次（也可直接按住 ≡ 拖動換餐）</Text>
                <View style={styles.editQtyPresets}>
                  {MEAL_ORDER.map((m) => {
                    const active = editMealType === m;
                    return (
                      <Pressable
                        key={m}
                        style={[styles.editQtyPill, active && styles.editQtyPillActive]}
                        onPress={() => {
                          hapticSelection();
                          setEditMealType(m);
                        }}
                      >
                        <Text
                          style={[
                            styles.editQtyPillText,
                            active && styles.editQtyPillTextActive,
                          ]}
                        >
                          {t(`meals.${m}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* 可展開手動修正 7 項營養數值（修正誤填的糖／鈉等異常值） */}
                <Pressable
                  style={styles.nutriEditToggle}
                  onPress={() => {
                    hapticSelection();
                    setShowNutritionEdit((v) => !v);
                  }}
                >
                  <Ionicons name="create-outline" size={15} color={colors.primaryDark} />
                  <Text style={styles.nutriEditToggleText}>
                    {showNutritionEdit ? '收合營養數值編輯' : '手動修正 7 項營養數值（如修改鈉／糖）'}
                  </Text>
                  <Ionicons
                    name={showNutritionEdit ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color={colors.textMuted}
                  />
                </Pressable>

                {showNutritionEdit && (
                  <View style={styles.nutriEditGrid}>
                    {(
                      [
                        { key: 'calories', label: '熱量 (kcal)' },
                        { key: 'protein', label: '蛋白 (g)' },
                        { key: 'carbs', label: '碳水 (g)' },
                        { key: 'fat', label: '脂肪 (g)' },
                        { key: 'fiber', label: '纖維 (g)' },
                        { key: 'sodium', label: '鈉 (mg)' },
                        { key: 'sugar', label: '糖 (g)' },
                      ] as const
                    ).map((field) => (
                      <View key={field.key} style={styles.nutriEditCell}>
                        <Text style={styles.nutriEditLabel}>{field.label}</Text>
                        <TextInput
                          style={styles.nutriEditInput}
                          keyboardType="decimal-pad"
                          value={editNutrients[field.key]}
                          onChangeText={(val) =>
                            setEditNutrients((prev) => ({ ...prev, [field.key]: val }))
                          }
                        />
                      </View>
                    ))}
                  </View>
                )}

                <Pressable
                  style={styles.editQtySaveBtn}
                  onPress={async () => {
                    const num = Number(editQtyStr);
                    if (!Number.isFinite(num) || num <= 0) return;
                    await editFoodLogDetails(editingLog.id, {
                      quantity: num,
                      meal_type: editMealType,
                      calories: Number(editNutrients.calories) || 0,
                      protein: Number(editNutrients.protein) || 0,
                      carbs: Number(editNutrients.carbs) || 0,
                      fat: Number(editNutrients.fat) || 0,
                      fiber: Number(editNutrients.fiber) || 0,
                      sodium: Number(editNutrients.sodium) || 0,
                      sugar: Number(editNutrients.sugar) || 0,
                    });
                    hapticSuccess();
                    setEditingLog(null);
                  }}
                >
                  <Text style={styles.editQtySaveText}>儲存修改</Text>
                </Pressable>
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* 快速記錄飲食面板 */}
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
              <Text style={styles.quickModalTitle}>選擇記錄飲食方式</Text>
              <Pressable onPress={() => setShowQuickFoodModal(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <View style={styles.quickGrid}>
              <Pressable
                style={styles.quickTile}
                onPress={() => {
                  hapticLight();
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
                  hapticLight();
                  setShowQuickFoodModal(false);
                  router.push('/scanner');
                }}
              >
                <Ionicons name="barcode-outline" size={26} color={colors.fat} />
                <Text style={styles.quickTileTitle}>條碼掃描</Text>
                <Text style={styles.quickTileSub}>按份 / 100g 切換</Text>
              </Pressable>

              <Pressable
                style={styles.quickTile}
                onPress={() => {
                  hapticLight();
                  setShowQuickFoodModal(false);
                  router.push({ pathname: '/(tabs)/food', params: { tab: 'favorites' } });
                }}
              >
                <Ionicons name="star-outline" size={26} color={colors.carbs} />
                <Text style={styles.quickTileTitle}>我的收藏</Text>
                <Text style={styles.quickTileSub}>常吃清單秒記</Text>
              </Pressable>

              <Pressable
                style={styles.quickTile}
                onPress={() => {
                  hapticMedium();
                  setShowQuickFoodModal(false);
                  router.push({
                    pathname: '/ai-assistant',
                    params: { mode: 'photo', autoCamera: '1' },
                  });
                }}
              >
                <Ionicons name="camera-outline" size={26} color={colors.accent} />
                <Text style={styles.quickTileTitle}>AI 拍照識餐</Text>
                <Text style={styles.quickTileSub}>直開相機秒算</Text>
              </Pressable>

              <Pressable
                style={[styles.quickTile, styles.quickTileWide]}
                onPress={() => {
                  hapticMedium();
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
    brandLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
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
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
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
    heroCard: {
      marginBottom: Spacing.md,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.lg,
    },
    heroStats: {
      flex: 1,
      gap: 9,
    },
    statItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
    },
    statLabel: {
      fontSize: 13,
      color: colors.textSecondary,
      fontWeight: '500',
    },
    statValue: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    statUnit: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
    },
    bonusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-end',
      gap: 4,
      backgroundColor: colors.accentLight,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    bonusBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.accent,
    },
    heroDivider: {
      height: 1,
      backgroundColor: colors.borderSubtle,
      marginVertical: Spacing.md,
    },
    macroHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    macroSectionTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    pagerDotsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      marginTop: 10,
    },
    pagerDot: {
      width: 6,
      height: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    pagerDotActive: {
      width: 18,
      backgroundColor: colors.primary,
    },
    sodiumAlertPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.warningBg,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: Radius.full,
    },
    sodiumAlertText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.warning,
      includeFontPadding: false,
    },
    macroGrid: {
      flexDirection: 'row',
      gap: 8,
    },
    macroTile: {
      flex: 1,
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 10,
    },
    macroTileTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 5,
    },
    macroDot: {
      width: 6,
      height: 6,
      borderRadius: Radius.full,
    },
    macroTileLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    macroTileValue: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      marginBottom: 7,
    },
    macroTileTarget: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textMuted,
    },
    macroTrack: {
      height: 5,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    macroFill: {
      height: '100%',
      borderRadius: Radius.full,
    },
    threeActionRow: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: Spacing.md,
    },
    btnPressed: {
      transform: [{ scale: 0.97 }],
      opacity: 0.92,
    },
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
    bentoPairRow: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: Spacing.lg,
    },
    bentoHalfCard: {
      flex: 1,
    },
    bentoHalfPressable: {
      flex: 1,
    },
    bentoHalfCardFull: {
      flex: 1,
    },
    bentoHalfInner: {
      padding: 13,
      flex: 1,
      justifyContent: 'space-between',
    },
    bentoCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    bentoTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    bentoCardTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    bentoPercent: {
      fontSize: 11,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    bentoBigNumber: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      marginBottom: 8,
    },
    bentoBigUnit: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
    },
    waterTrack: {
      height: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
      marginBottom: 10,
    },
    waterFill: {
      height: '100%',
      borderRadius: Radius.full,
      backgroundColor: colors.water,
    },
    waterMiniRow: {
      flexDirection: 'row',
      gap: 5,
    },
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
    metaSubRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 8,
    },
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
    bentoHintText: {
      fontSize: 11,
      color: colors.primary,
      fontWeight: '600',
    },
    sectionHeadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
    },
    sectionHeading: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    sectionHeadingSub: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textMuted,
    },
    mealCard: {
      marginBottom: Spacing.md,
    },
    mealHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    mealHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    mealIconWrap: {
      width: 34,
      height: 34,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    mealTitleLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    mealTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    mealCalories: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 1,
      fontVariant: ['tabular-nums'],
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
      fontVariant: ['tabular-nums'],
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
    editQtyHint: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.primary,
      marginBottom: 12,
    },
    editQtyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 12,
    },
    editQtyStepBtn: {
      width: 44,
      height: 44,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    editQtyInput: {
      flex: 1,
      height: 44,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      textAlign: 'center',
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    editQtyPresets: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: 16,
    },
    editQtyPill: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    editQtyPillActive: {
      backgroundColor: colors.primaryLight,
    },
    editQtyPillText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    editQtyPillTextActive: {
      color: colors.primaryDark,
    },
    editQtySaveBtn: {
      height: 46,
      borderRadius: Radius.lg,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    editQtySaveText: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textInverse,
    },
    editMealLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 8,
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
    recommendTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.primaryDark,
    },
    recommendSub: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: 1,
    },
    mealCardDropTarget: {
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    dropTargetPill: {
      backgroundColor: colors.primary,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: Radius.full,
    },
    dropTargetPillText: {
      fontSize: 10,
      fontWeight: '800',
      color: colors.textInverse,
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
    editSubMeta: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 2,
    },
    detailNutriCard: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 12,
      marginBottom: 14,
      gap: 10,
    },
    detailKcalRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: colors.borderSubtle,
      paddingBottom: 8,
    },
    detailKcalLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    detailKcalVal: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.primaryDark,
      fontVariant: ['tabular-nums'],
    },
    detailMacroGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      rowGap: 10,
    },
    detailMacroCell: {
      width: '33.33%',
      alignItems: 'center',
      gap: 2,
    },
    detailMacroLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
    },
    detailMacroVal: {
      fontSize: 14,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    nutriEditToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 12,
      gap: 6,
    },
    nutriEditToggleText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    nutriEditGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 14,
    },
    nutriEditCell: {
      width: '30.5%',
      gap: 4,
    },
    nutriEditLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    nutriEditInput: {
      height: 36,
      borderRadius: Radius.sm,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 8,
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
      textAlign: 'center',
    },
  });
