import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import {
  deleteFood,
  getFoodById,
  saveCustomFood,
  toggleFoodPinned,
} from '@/src/db/database';
import { getLocalizedFoodName } from '@/src/i18n';
import {
  applyOrderModifiers,
  getOrderModifierGroups,
  OrderModifierGroup,
} from '@/src/services/orderModifiers';
import { resolveMealTypeForFood } from '@/src/domain/mealInference';
import { isSuspectedSodiumSugarSwap } from '@/src/domain/nutrition';
import { scaleNutrition } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodItem, MealType, UnitMode } from '@/src/types/models';
import { hapticSelection, hapticSuccess } from '@/src/utils/haptics';

const MEAL_TABS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export default function FoodDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const lang = useAppStore((s) => s.profile?.language ?? 'zh-HK');
  const selectedMealType = useAppStore((s) => s.selectedMealType);
  const logFoodItem = useAppStore((s) => s.logFoodItem);

  const [food, setFood] = useState<FoodItem | null>(null);
  const [targetMeal, setTargetMeal] = useState<MealType>(selectedMealType);
  const [loading, setLoading] = useState(true);
  const [unitMode, setUnitMode] = useState<UnitMode>('serving');
  const [quantityStr, setQuantityStr] = useState('1');
  const [selectedModifierIds, setSelectedModifierIds] = useState<string[]>([]);

  // 内联编辑营养模式
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editServingLabel, setEditServingLabel] = useState('');
  const [editServingGrams, setEditServingGrams] = useState('100');
  const [editCalories, setEditCalories] = useState('0');
  const [editProtein, setEditProtein] = useState('0');
  const [editCarbs, setEditCarbs] = useState('0');
  const [editFat, setEditFat] = useState('0');
  const [editFiber, setEditFiber] = useState('0');
  const [editSodium, setEditSodium] = useState('0');
  const [editSugar, setEditSugar] = useState('0');

  const loadFood = useCallback(async () => {
    if (!params.id || typeof params.id !== 'string') {
      setLoading(false);
      return;
    }
    const item = await getFoodById(params.id);
    setFood(item);
    if (item) {
      const storeState = useAppStore.getState();
      setTargetMeal(
        resolveMealTypeForFood({
          food: {
            name: item.name_tc || item.name_sc || item.name_en,
            category: item.category,
            servingLabel: item.serving_label,
          },
          currentMeal: storeState.selectedMealType,
          isManualMeal: storeState.mealTypeManuallyChosen,
        })
      );
      setEditName(getLocalizedFoodName(item, lang));
      setEditServingLabel(item.serving_label);
      setEditServingGrams(String(item.serving_grams));
      setEditCalories(String(item.calories));
      setEditProtein(String(item.protein));
      setEditCarbs(String(item.carbs));
      setEditFat(String(item.fat));
      setEditFiber(String(item.fiber));
      setEditSodium(String(item.sodium));
      setEditSugar(String(item.sugar));
    }
    setLoading(false);
  }, [params.id, lang]);

  useEffect(() => {
    loadFood();
  }, [loadFood]);

  const parsedQty = Math.max(0.1, Number(quantityStr) || 0);
  const modifierGroups = useMemo(
    () => (food ? getOrderModifierGroups(food) : []),
    [food]
  );

  // 初始化單選組預設值（如「正常飯」「正常麵」「正常甜」）
  useEffect(() => {
    const defaults = modifierGroups
      .filter((g) => g.selectionMode === 'single' && g.defaultOptionId)
      .map((g) => g.defaultOptionId as string);
    setSelectedModifierIds(defaults);
  }, [modifierGroups]);

  const basePreview = useMemo(() => {
    if (!food) return null;
    return scaleNutrition(food, parsedQty, unitMode);
  }, [food, parsedQty, unitMode]);

  const servingMultiplier = useMemo(() => {
    if (!food) return 1;
    if (unitMode === 'serving') return parsedQty;
    return food.serving_grams > 0 ? parsedQty / food.serving_grams : 1;
  }, [food, parsedQty, unitMode]);

  const adjusted = useMemo(() => {
    if (!basePreview) return null;
    return applyOrderModifiers(
      basePreview,
      modifierGroups,
      selectedModifierIds,
      servingMultiplier
    );
  }, [basePreview, modifierGroups, selectedModifierIds, servingMultiplier]);

  const preview = adjusted?.nutrition ?? basePreview;

  const handleToggleModifier = (group: OrderModifierGroup, optionId: string) => {
    hapticSelection();
    setSelectedModifierIds((prev) => {
      if (group.selectionMode === 'single') {
        const groupIds = new Set(group.options.map((o) => o.id));
        const filtered = prev.filter((id) => !groupIds.has(id));
        return [...filtered, optionId];
      }
      if (prev.includes(optionId)) {
        return prev.filter((id) => id !== optionId);
      }
      return [...prev, optionId];
    });
  };

  const handleResetModifiers = () => {
    hapticSelection();
    const defaults = modifierGroups
      .filter((g) => g.selectionMode === 'single' && g.defaultOptionId)
      .map((g) => g.defaultOptionId as string);
    setSelectedModifierIds(defaults);
  };

  const handleStepQty = (delta: number) => {
    const step = unitMode === 'serving' ? 0.5 : 25;
    const current = Number(quantityStr) || 0;
    const next = Math.max(unitMode === 'serving' ? 0.5 : 10, Math.round((current + delta * step) * 10) / 10);
    setQuantityStr(String(next));
  };

  const handleToggleFavorite = async () => {
    if (!food) return;
    await toggleFoodPinned(food.id);
    await loadFood();
  };

  const persistFoodEdits = async (sodiumVal: number, sugarVal: number) => {
    if (!food) return;
    const cleanName = editName.trim() || food.name_tc;
    const updated = await saveCustomFood({
      id: food.id,
      name_tc: cleanName,
      name_sc: cleanName,
      name_en: food.name_en === food.name_tc ? cleanName : food.name_en,
      brand_or_chain: food.brand_or_chain,
      category: food.category,
      custom_group: food.custom_group,
      barcode: food.barcode,
      serving_label: editServingLabel.trim() || food.serving_label,
      serving_grams: Math.max(1, Number(editServingGrams) || food.serving_grams),
      calories: Math.max(0, Number(editCalories) || 0),
      protein: Math.max(0, Number(editProtein) || 0),
      carbs: Math.max(0, Number(editCarbs) || 0),
      fat: Math.max(0, Number(editFat) || 0),
      fiber: Math.max(0, Number(editFiber) || 0),
      sodium: sodiumVal,
      sugar: sugarVal,
      is_pinned: food.is_pinned,
      is_one_off: food.is_one_off,
      source: food.source,
      confidence_tier: food.confidence_tier,
      source_ref: food.source_ref,
    });
    setFood(updated);
    setEditSodium(String(updated.sodium));
    setEditSugar(String(updated.sugar));
    setEditing(false);
  };

  const handleSaveEdits = async () => {
    if (!food) return;
    const nextSodium = Math.max(0, Number(editSodium) || 0);
    const nextSugar = Math.max(0, Number(editSugar) || 0);

    if (isSuspectedSodiumSugarSwap(nextSodium, nextSugar)) {
      Alert.alert(
        '偵測到疑似「鈉 / 糖」數值顛倒',
        `目前輸入為「糖 ${nextSugar}g / 鈉 ${nextSodium}mg」。一般單份食物糖極少超過 150g，是否自動對調為「鈉 ${Math.round(nextSugar)}mg / 糖 ${nextSodium}g」？`,
        [
          { text: '取消', style: 'cancel' },
          {
            text: '原樣儲存',
            onPress: () => {
              persistFoodEdits(nextSodium, nextSugar);
            },
          },
          {
            text: '自動對調並儲存',
            onPress: () => {
              persistFoodEdits(Math.round(nextSugar), nextSodium);
            },
          },
        ]
      );
      return;
    }

    await persistFoodEdits(nextSodium, nextSugar);
  };

  const handleDeleteFood = () => {
    if (!food) return;
    Alert.alert(
      '刪除食物',
      `確定要從食物庫永久刪除「${getLocalizedFoodName(food, lang)}」嗎？（不會刪除已記錄的歷史飲食日誌）`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '刪除',
          style: 'destructive',
          onPress: async () => {
            await deleteFood(food.id);
            router.back();
          },
        },
      ]
    );
  };

  const handleConfirmLog = async () => {
    if (!food || !preview || parsedQty <= 0) return;
    const hasModifiers = (adjusted?.activeLabels.length ?? 0) > 0;
    await logFoodItem({
      food,
      mealType: targetMeal,
      quantity: parsedQty,
      unitMode,
      ...(hasModifiers
        ? {
            customNutrition: preview,
            customNameSuffix: adjusted?.activeLabels.join('・'),
          }
        : {}),
    });
    hapticSuccess();
    router.back();
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!food || !preview) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.topTitle}>食物詳情</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.center}>
          <Text style={styles.emptyText}>找不到該食物資料</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isCustomDeletable =
    food.source === 'custom' || food.source === 'ai_estimate' || food.source === 'ocr';

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* 顶部导航 */}
      <View style={styles.topBar}>
        <Pressable style={styles.roundBtn} onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>營養詳情</Text>
        <View style={styles.topActions}>
          <Pressable style={styles.roundBtn} onPress={handleToggleFavorite} hitSlop={6}>
            <Ionicons
              name={food.is_pinned === 1 ? 'star' : 'star-outline'}
              size={18}
              color={food.is_pinned === 1 ? colors.carbs : colors.textSecondary}
            />
          </Pressable>
          <Pressable
            style={[styles.roundBtn, editing && { backgroundColor: colors.primaryLight }]}
            onPress={() => setEditing((v) => !v)}
            hitSlop={6}
          >
            <Ionicons
              name={editing ? 'close' : 'create-outline'}
              size={18}
              color={editing ? colors.primaryDark : colors.textSecondary}
            />
          </Pressable>
          {isCustomDeletable && (
            <Pressable style={styles.roundBtn} onPress={handleDeleteFood} hitSlop={6}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* 食物标题与标签 */}
        <View style={styles.titleSection}>
          <Text style={styles.foodTitle}>{getLocalizedFoodName(food, lang)}</Text>
          <View style={styles.metaRow}>
            {food.brand_or_chain && <Text style={styles.metaText}>{food.brand_or_chain} · </Text>}
            <Text style={styles.metaText}>
              {food.serving_label} ({food.serving_grams}g)
            </Text>
            <View style={styles.tierPill}>
              <Text style={styles.tierPillText}>
                {food.confidence_tier === 'L1'
                  ? 'L1 官方'
                  : food.confidence_tier === 'L2'
                  ? 'L2 標準'
                  : 'L3 估算'}
              </Text>
            </View>
          </View>
        </View>

        {/* 编辑模式：可修改全部 7 项营养与份量规格 */}
        {editing ? (
          <Card style={styles.sectionCard}>
            <Text style={styles.cardHeading}>編輯此食物的每份營養數值</Text>

            <Text style={styles.fieldLabel}>食物名稱</Text>
            <TextInput
              style={styles.input}
              value={editName}
              onChangeText={setEditName}
              placeholderTextColor={colors.textMuted}
            />

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>每份單位</Text>
                <TextInput
                  style={styles.input}
                  value={editServingLabel}
                  onChangeText={setEditServingLabel}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>每份克數 (g)</Text>
                <TextInput
                  style={styles.input}
                  value={editServingGrams}
                  onChangeText={setEditServingGrams}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>熱量 (kcal)</Text>
                <TextInput
                  style={styles.input}
                  value={editCalories}
                  onChangeText={setEditCalories}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>蛋白質 (g)</Text>
                <TextInput
                  style={styles.input}
                  value={editProtein}
                  onChangeText={setEditProtein}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>碳水化合物 (g)</Text>
                <TextInput
                  style={styles.input}
                  value={editCarbs}
                  onChangeText={setEditCarbs}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>脂肪 (g)</Text>
                <TextInput
                  style={styles.input}
                  value={editFat}
                  onChangeText={setEditFat}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            <View style={styles.threeCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>膳食纖維 (g)</Text>
                <TextInput
                  style={styles.input}
                  value={editFiber}
                  onChangeText={setEditFiber}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>鈉 (mg)</Text>
                <TextInput
                  style={styles.input}
                  value={editSodium}
                  onChangeText={setEditSodium}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>糖 (g)</Text>
                <TextInput
                  style={styles.input}
                  value={editSugar}
                  onChangeText={setEditSugar}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            <Pressable style={styles.saveEditBtn} onPress={handleSaveEdits}>
              <Text style={styles.saveEditBtnText}>儲存修改到本地食物庫</Text>
            </Pressable>
          </Card>
        ) : (
          <>
            {/* 4+3 完整营养 6 格大卡 */}
            <Card style={styles.sectionCard}>
              <View style={styles.kcalHeader}>
                <View>
                  <Text style={styles.kcalLabel}>預計攝取</Text>
                  {adjusted && adjusted.activeLabels.length > 0 && (
                    <View
                      style={[
                        styles.deltaPill,
                        adjusted.deltaCalories > 0 && styles.deltaPillPlus,
                      ]}
                    >
                      <Text
                        style={[
                          styles.deltaPillText,
                          adjusted.deltaCalories > 0 && styles.deltaPillTextPlus,
                        ]}
                      >
                        {adjusted.deltaCalories < 0
                          ? `已省 ${Math.abs(adjusted.deltaCalories)} kcal`
                          : adjusted.deltaCalories > 0
                          ? `+${adjusted.deltaCalories} kcal`
                          : '已套用客製'}
                        {adjusted.deltaCarbs !== 0
                          ? ` · ${adjusted.deltaCarbs > 0 ? '+' : ''}${adjusted.deltaCarbs}g 碳水`
                          : ''}
                        {adjusted.deltaProtein >= 4
                          ? ` · +${adjusted.deltaProtein}g 蛋白`
                          : ''}
                        {adjusted.deltaSodium <= -100
                          ? ` · ${adjusted.deltaSodium}mg 鈉`
                          : ''}
                      </Text>
                    </View>
                  )}
                </View>
                <View style={styles.kcalValueWrap}>
                  <Text style={styles.kcalValue}>{preview.calories}</Text>
                  <Text style={styles.kcalUnit}>kcal</Text>
                </View>
              </View>

              <View style={styles.grid}>
                <View style={styles.nutriTile}>
                  <Text style={[styles.nutriLabel, { color: colors.protein }]}>蛋白質</Text>
                  <Text style={styles.nutriVal}>{preview.protein}g</Text>
                </View>
                <View style={styles.nutriTile}>
                  <Text style={[styles.nutriLabel, { color: colors.carbs }]}>碳水</Text>
                  <Text style={styles.nutriVal}>{preview.carbs}g</Text>
                </View>
                <View style={styles.nutriTile}>
                  <Text style={[styles.nutriLabel, { color: colors.fat }]}>脂肪</Text>
                  <Text style={styles.nutriVal}>{preview.fat}g</Text>
                </View>
                <View style={styles.nutriTile}>
                  <Text style={[styles.nutriLabel, { color: colors.fiber }]}>膳食纖維</Text>
                  <Text style={styles.nutriVal}>{preview.fiber}g</Text>
                </View>
                <View style={styles.nutriTile}>
                  <Text style={[styles.nutriLabel, { color: colors.sodium }]}>鈉</Text>
                  <Text
                    style={[
                      styles.nutriVal,
                      preview.sodium >= 1000 && { color: colors.danger },
                    ]}
                  >
                    {preview.sodium}mg
                  </Text>
                </View>
                <View style={styles.nutriTile}>
                  <Text style={[styles.nutriLabel, { color: colors.sugar }]}>糖</Text>
                  <Text style={styles.nutriVal}>{preview.sugar}g</Text>
                </View>
              </View>
            </Card>

            {/* 港式手機點餐客製化試算卡片（少飯 / 走汁 / 走皮 / 唔飲湯 / 少甜等） */}
            {modifierGroups.length > 0 && (
              <Card style={styles.sectionCard}>
                <View style={styles.modHeaderRow}>
                  <View style={styles.modTitleWrap}>
                    <Ionicons name="options-outline" size={16} color={colors.primary} />
                    <Text style={styles.modTitle}>港式點餐客製（即時試算）</Text>
                  </View>
                  {adjusted && adjusted.activeLabels.length > 0 && (
                    <Pressable onPress={handleResetModifiers} hitSlop={8}>
                      <Text style={styles.modResetText}>重置</Text>
                    </Pressable>
                  )}
                </View>

                {modifierGroups.map((group) => (
                  <View key={group.id} style={styles.modGroup}>
                    <Text style={styles.modGroupTitle}>{group.title}</Text>
                    <View style={styles.modChipWrap}>
                      {group.options.map((opt) => {
                        const active = selectedModifierIds.includes(opt.id);
                        return (
                          <Pressable
                            key={opt.id}
                            style={[styles.modChip, active && styles.modChipActive]}
                            onPress={() => handleToggleModifier(group, opt.id)}
                          >
                            <Text style={[styles.modChipLabel, active && styles.modChipLabelActive]}>
                              {opt.label}
                            </Text>
                            {opt.hint && (
                              <Text
                                style={[styles.modChipHint, active && styles.modChipHintActive]}
                              >
                                {opt.hint}
                              </Text>
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </Card>
            )}

            {/* 份量与餐次选择 */}
            <Card style={styles.sectionCard}>
              <Text style={styles.cardHeading}>份量設定</Text>
              <View style={styles.segmentRow}>
                <Pressable
                  style={[styles.segmentBtn, unitMode === 'serving' && styles.segmentBtnActive]}
                  onPress={() => {
                    setUnitMode('serving');
                    setQuantityStr('1');
                  }}
                >
                  <Text
                    style={[styles.segmentText, unitMode === 'serving' && styles.segmentTextActive]}
                  >
                    份數 ({food.serving_label})
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.segmentBtn, unitMode === 'grams' && styles.segmentBtnActive]}
                  onPress={() => {
                    setUnitMode('grams');
                    setQuantityStr(String(food.serving_grams));
                  }}
                >
                  <Text
                    style={[styles.segmentText, unitMode === 'grams' && styles.segmentTextActive]}
                  >
                    克數 (g)
                  </Text>
                </Pressable>
              </View>

              <View style={styles.stepperRow}>
                <Pressable style={styles.stepBtn} onPress={() => handleStepQty(-1)}>
                  <Ionicons name="remove" size={22} color={colors.textPrimary} />
                </Pressable>
                <TextInput
                  style={styles.qtyCenterInput}
                  value={quantityStr}
                  onChangeText={setQuantityStr}
                  keyboardType="decimal-pad"
                  textAlign="center"
                />
                <Pressable style={styles.stepBtn} onPress={() => handleStepQty(1)}>
                  <Ionicons name="add" size={22} color={colors.textPrimary} />
                </Pressable>
              </View>

              {/* 快選份量膠囊 */}
              <View style={styles.quickQtyRow}>
                {(unitMode === 'serving' ? [0.5, 1, 1.5, 2] : [50, 100, 150, 200]).map((val) => {
                  const active = Number(quantityStr) === val;
                  return (
                    <Pressable
                      key={val}
                      style={[styles.quickQtyPill, active && styles.quickQtyPillActive]}
                      onPress={() => {
                        hapticSelection();
                        setQuantityStr(String(val));
                      }}
                    >
                      <Text
                        style={[styles.quickQtyText, active && styles.quickQtyTextActive]}
                      >
                        {val}
                        {unitMode === 'serving' ? ' 份' : 'g'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.mealRow}>
                {MEAL_TABS.map((meal) => {
                  const active = targetMeal === meal;
                  return (
                    <Pressable
                      key={meal}
                      style={[styles.mealChip, active && styles.mealChipActive]}
                      onPress={() => setTargetMeal(meal)}
                    >
                      <Text style={[styles.mealChipText, active && styles.mealChipTextActive]}>
                        {t(`meals.${meal}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          </>
        )}
      </ScrollView>

      {!editing && (
        <View style={styles.footerBar}>
          <Pressable style={styles.confirmBtn} onPress={handleConfirmLog}>
            <Text style={styles.confirmBtnText} numberOfLines={1}>
              記錄到 {t(`meals.${targetMeal}`)} · {preview.calories} kcal
              {adjusted && adjusted.activeLabels.length > 0
                ? `（${adjusted.activeLabels.join('・')}）`
                : ''}
            </Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyText: {
      color: colors.textMuted,
      fontSize: 14,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
    },
    topTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    topActions: {
      flexDirection: 'row',
      gap: 8,
    },
    roundBtn: {
      width: 36,
      height: 36,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    content: {
      paddingHorizontal: Spacing.lg,
      paddingBottom: 28,
    },
    titleSection: {
      marginBottom: Spacing.lg,
    },
    foodTitle: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 4,
      marginTop: 6,
    },
    metaText: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    tierPill: {
      marginLeft: 4,
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: Radius.full,
    },
    tierPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    sectionCard: {
      marginBottom: Spacing.lg,
    },
    cardHeading: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: Spacing.md,
    },
    kcalHeader: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      paddingBottom: Spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderSubtle,
      marginBottom: Spacing.md,
    },
    kcalLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    kcalValueWrap: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 4,
    },
    kcalValue: {
      fontSize: 34,
      fontWeight: '800',
      color: colors.primary,
      fontVariant: ['tabular-nums'],
    },
    kcalUnit: {
      fontSize: 14,
      color: colors.textSecondary,
      fontWeight: '600',
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    nutriTile: {
      width: '31.2%',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      paddingVertical: 12,
      paddingHorizontal: 8,
      alignItems: 'center',
      gap: 4,
    },
    nutriLabel: {
      fontSize: 11,
      fontWeight: '700',
    },
    nutriVal: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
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
      paddingVertical: 9,
      borderRadius: Radius.sm,
      alignItems: 'center',
    },
    segmentBtnActive: {
      backgroundColor: colors.primary,
    },
    segmentText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    segmentTextActive: {
      color: colors.textInverse,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 14,
      marginBottom: Spacing.md,
    },
    stepBtn: {
      width: 46,
      height: 46,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    qtyCenterInput: {
      flex: 1,
      height: 46,
      borderRadius: Radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      fontSize: 20,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    mealRow: {
      flexDirection: 'row',
      gap: 6,
    },
    mealChip: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    mealChipActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    mealChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    mealChipTextActive: {
      color: colors.primaryDark,
    },
    fieldLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 5,
    },
    input: {
      height: 40,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 10,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: Spacing.sm,
    },
    twoCol: {
      flexDirection: 'row',
      gap: 10,
    },
    threeCol: {
      flexDirection: 'row',
      gap: 8,
    },
    saveEditBtn: {
      marginTop: Spacing.sm,
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveEditBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textInverse,
    },
    footerBar: {
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
    },
    confirmBtn: {
      backgroundColor: colors.primary,
      borderRadius: Radius.lg,
      height: 50,
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmBtnText: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textInverse,
    },
    quickQtyRow: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: Spacing.md,
    },
    quickQtyPill: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    quickQtyPillActive: {
      backgroundColor: colors.primaryLight,
    },
    quickQtyText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    quickQtyTextActive: {
      color: colors.primaryDark,
    },
    deltaPill: {
      marginTop: 5,
      alignSelf: 'flex-start',
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    deltaPillPlus: {
      backgroundColor: colors.accentLight,
    },
    deltaPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      fontVariant: ['tabular-nums'],
    },
    deltaPillTextPlus: {
      color: colors.accent,
    },
    modHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
    },
    modTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    modTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    modResetText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
    },
    modGroup: {
      marginTop: 8,
    },
    modGroupTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 8,
    },
    modChipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    modChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    modChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    modChipLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary,
      includeFontPadding: false,
    },
    modChipLabelActive: {
      color: colors.primaryDark,
    },
    modChipHint: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
      includeFontPadding: false,
    },
    modChipHintActive: {
      color: colors.primary,
    },
  });
