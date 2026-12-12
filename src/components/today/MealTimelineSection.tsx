import React, { useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodLog, MealType } from '@/src/types/models';
import { hapticLight, hapticMedium, hapticSelection, hapticSuccess } from '@/src/utils/haptics';

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

const MEAL_ICONS: Record<MealType, keyof typeof Ionicons.glyphMap> = {
  breakfast: 'sunny-outline',
  lunch: 'restaurant-outline',
  dinner: 'moon-outline',
  snack: 'cafe-outline',
};

export interface MealDragPreviewState {
  log: FoodLog;
  pageY: number;
  hoverMeal: MealType | null;
}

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

interface MealTimelineSectionProps {
  selectedDate: string;
  foodLogs: FoodLog[];
  onSelectMealForAdd: (meal: MealType) => void;
  onEditLog: (entry: FoodLog) => void;
  onRemoveLog: (id: string) => Promise<void>;
  onMoveLogMeal: (id: string, targetMeal: MealType) => Promise<void>;
  onCopyYesterdayMeal: (meal: MealType) => Promise<number>;
  onSaveMealPreset: (meal: MealType, presetName: string) => Promise<boolean>;
  onDragStateChange: (preview: MealDragPreviewState | null) => void;
}

export function MealTimelineSection({
  selectedDate,
  foodLogs,
  onSelectMealForAdd,
  onEditLog,
  onRemoveLog,
  onMoveLogMeal,
  onCopyYesterdayMeal,
  onSaveMealPreset,
  onDragStateChange,
}: MealTimelineSectionProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [draggingLog, setDraggingLog] = useState<FoodLog | null>(null);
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
    setHoverMeal(entry.meal_type);
    onDragStateChange({ log: entry, pageY, hoverMeal: entry.meal_type });
  };

  const handleDragMove = (pageY: number) => {
    const hit = resolveMealAtPageY(pageY);
    if (hit && hit !== hoverMealRef.current) {
      hoverMealRef.current = hit;
      setHoverMeal(hit);
      hapticSelection();
    } else if (!hit && hoverMealRef.current !== null) {
      hoverMealRef.current = null;
      setHoverMeal(null);
    }
    if (draggingLog) {
      onDragStateChange({ log: draggingLog, pageY, hoverMeal: hoverMealRef.current });
    }
  };

  const handleDragEnd = async (entry: FoodLog, pageY: number) => {
    const targetMeal = resolveMealAtPageY(pageY) ?? hoverMealRef.current;
    setDraggingLog(null);
    setHoverMeal(null);
    hoverMealRef.current = null;
    onDragStateChange(null);

    if (targetMeal && targetMeal !== entry.meal_type) {
      await onMoveLogMeal(entry.id, targetMeal);
      hapticSuccess();
    }
  };

  const handleCopyYesterday = async (meal: MealType) => {
    hapticLight();
    const copied = await onCopyYesterdayMeal(meal);
    if (copied === 0) {
      Alert.alert('暫無可複製記錄', `昨天${t(`meals.${meal}`)}沒有飲食記錄。`);
    } else {
      hapticSuccess();
    }
  };

  const handleSavePreset = async (meal: MealType) => {
    hapticLight();
    const presetName = `${t(`meals.${meal}`)}套餐 (${selectedDate.slice(5)})`;
    const ok = await onSaveMealPreset(meal, presetName);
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
    <>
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
                      onSelectMealForAdd(meal);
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
                              onEditLog(entry);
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
                                onRemoveLog(entry.id);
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
    </>
  );
}

export function FloatingMealDragCard({ preview }: { preview: MealDragPreviewState | null }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  if (!preview) return null;

  return (
    <View
      pointerEvents="none"
      style={[styles.floatingDragCard, { top: Math.max(48, preview.pageY - 34) }]}
    >
      <Ionicons name="reorder-two-outline" size={18} color={colors.primaryDark} />
      <Text style={styles.floatingDragName} numberOfLines={1}>
        {preview.log.food_name_snapshot}
      </Text>
      <View style={styles.floatingDragBadge}>
        <Text style={styles.floatingDragBadgeText}>
          {preview.hoverMeal && preview.hoverMeal !== preview.log.meal_type
            ? `→ ${t(`meals.${preview.hoverMeal}`)}`
            : `${Math.round(preview.log.calories)} kcal`}
        </Text>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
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
