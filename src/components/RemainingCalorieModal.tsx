import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getRecommendationPoolFoods } from '@/src/db/database';
import {
  DIETARY_EXCLUSION_PRESETS,
  DietaryExclusionsState,
  filterAndRankRecommendations,
  parseDietaryExclusions,
  RecommendationTab,
  serializeDietaryExclusions,
} from '@/src/services/mealRecommender';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodItem, MealType } from '@/src/types/models';
import { hapticLight, hapticSelection, hapticSuccess } from '@/src/utils/haptics';

interface RemainingCalorieModalProps {
  visible: boolean;
  remainingCalories: number;
  remainingProtein: number;
  onClose: () => void;
}

const TABS: Array<{ id: RecommendationTab; label: string }> = [
  { id: 'all', label: '全部推薦' },
  { id: 'gym', label: '高蛋白 Gym' },
  { id: 'convenience', label: '便利店即食' },
  { id: 'light', label: '低卡輕食' },
];

function guessDefaultMealType(): MealType {
  const hr = new Date().getHours();
  if (hr < 11) return 'breakfast';
  if (hr < 15) return 'lunch';
  if (hr < 21) return 'dinner';
  return 'snack';
}

export function RemainingCalorieModal({
  visible,
  remainingCalories,
  remainingProtein,
  onClose,
}: RemainingCalorieModalProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const patchProfile = useAppStore((s) => s.patchProfile);
  const logFoodItem = useAppStore((s) => s.logFoodItem);
  const setSelectedMealType = useAppStore((s) => s.setSelectedMealType);

  const [pool, setPool] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<RecommendationTab>('all');
  const [showAllergyPanel, setShowAllergyPanel] = useState(false);
  const [customKeyword, setCustomKeyword] = useState('');
  const [loggedId, setLoggedId] = useState<string | null>(null);

  const exclusions = useMemo<DietaryExclusionsState>(
    () => parseDietaryExclusions(profile?.dietary_exclusions),
    [profile?.dietary_exclusions]
  );

  const activeExclusionCount = exclusions.presetIds.length + exclusions.customKeywords.length;

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setLoggedId(null);
    const maxCap = Math.max(remainingCalories + 80, 350);
    getRecommendationPoolFoods(maxCap)
      .then((rows) => {
        if (active) setPool(rows);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, remainingCalories]);

  const { items: recommendations, excludedCount } = useMemo(
    () =>
      filterAndRankRecommendations({
        pool,
        remainingCalories,
        remainingProtein,
        exclusions,
        tab,
        limit: 18,
      }),
    [pool, remainingCalories, remainingProtein, exclusions, tab]
  );

  const saveExclusions = async (next: DietaryExclusionsState) => {
    await patchProfile({
      dietary_exclusions: serializeDietaryExclusions(next),
    });
  };

  const togglePreset = async (presetId: string) => {
    hapticSelection();
    const exists = exclusions.presetIds.includes(presetId);
    const nextPresets = exists
      ? exclusions.presetIds.filter((id) => id !== presetId)
      : [...exclusions.presetIds, presetId];
    await saveExclusions({ ...exclusions, presetIds: nextPresets });
  };

  const handleAddCustomKeyword = async () => {
    const clean = customKeyword.trim();
    if (!clean) return;
    hapticSelection();
    const nextCustom = Array.from(new Set([...exclusions.customKeywords, clean]));
    setCustomKeyword('');
    await saveExclusions({ ...exclusions, customKeywords: nextCustom });
  };

  const handleRemoveCustomKeyword = async (kw: string) => {
    hapticSelection();
    await saveExclusions({
      ...exclusions,
      customKeywords: exclusions.customKeywords.filter((k) => k !== kw),
    });
  };

  const handleQuickLog = async (food: FoodItem) => {
    const targetMeal = guessDefaultMealType();
    await logFoodItem({
      food,
      mealType: targetMeal,
      quantity: 1,
      unitMode: 'serving',
    });
    hapticSuccess();
    setLoggedId(food.id);
    setTimeout(() => {
      onClose();
    }, 320);
  };

  const handleOpenDetail = (food: FoodItem) => {
    hapticLight();
    setSelectedMealType(guessDefaultMealType());
    onClose();
    router.push({ pathname: '/food-detail', params: { id: food.id } });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {/* 頂部標題 */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>🍽️ 剩餘熱量吃什麼？</Text>
              <Text style={styles.subtitle}>
                {remainingCalories >= 150
                  ? `今日剩餘 ${Math.round(remainingCalories)} kcal · 蛋白還差 ${Math.max(0, Math.round(remainingProtein))}g`
                  : `今日熱量已接近上限 · 為你推薦低卡高蛋白輕食`}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* 過敏原 / 忌口過濾折疊條 */}
          <Pressable
            style={[
              styles.allergyBar,
              activeExclusionCount > 0 && styles.allergyBarActive,
            ]}
            onPress={() => {
              hapticSelection();
              setShowAllergyPanel((v) => !v);
            }}
          >
            <View style={styles.allergyBarLeft}>
              <Ionicons
                name="shield-checkmark-outline"
                size={16}
                color={activeExclusionCount > 0 ? colors.primaryDark : colors.textSecondary}
              />
              <Text
                style={[
                  styles.allergyBarText,
                  activeExclusionCount > 0 && { color: colors.primaryDark },
                ]}
                numberOfLines={1}
              >
                {activeExclusionCount > 0
                  ? `已啟用 ${activeExclusionCount} 項過敏原／忌口過濾（已排除 ${excludedCount} 款）`
                  : '設定過敏原／忌口（如海鮮過敏、不吃牛豬、堅果等）'}
              </Text>
            </View>
            <Ionicons
              name={showAllergyPanel ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.textMuted}
            />
          </Pressable>

          {/* 過敏原設定抽屜 */}
          {showAllergyPanel && (
            <View style={styles.allergyPanel}>
              <View style={styles.presetGrid}>
                {DIETARY_EXCLUSION_PRESETS.map((preset) => {
                  const active = exclusions.presetIds.includes(preset.id);
                  return (
                    <Pressable
                      key={preset.id}
                      style={[styles.allergyChip, active && styles.allergyChipActive]}
                      onPress={() => togglePreset(preset.id)}
                    >
                      <Text
                        style={[
                          styles.allergyChipText,
                          active && styles.allergyChipTextActive,
                        ]}
                      >
                        {preset.emoji} {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.customRow}>
                <TextInput
                  style={styles.customInput}
                  value={customKeyword}
                  onChangeText={setCustomKeyword}
                  placeholder="自訂忌口關鍵字（如：菇、蔥、蒜、芒果）"
                  placeholderTextColor={colors.textMuted}
                  returnKeyType="done"
                  onSubmitEditing={handleAddCustomKeyword}
                />
                <Pressable style={styles.customAddBtn} onPress={handleAddCustomKeyword}>
                  <Text style={styles.customAddText}>+ 加入</Text>
                </Pressable>
              </View>

              {exclusions.customKeywords.length > 0 && (
                <View style={styles.customTagRow}>
                  {exclusions.customKeywords.map((kw) => (
                    <Pressable
                      key={kw}
                      style={styles.customTag}
                      onPress={() => handleRemoveCustomKeyword(kw)}
                    >
                      <Text style={styles.customTagText}>🚫 {kw}</Text>
                      <Ionicons name="close-circle" size={14} color={colors.danger} />
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* 4 類快速切換 */}
          <View style={styles.tabRow}>
            {TABS.map((item) => {
              const active = tab === item.id;
              return (
                <Pressable
                  key={item.id}
                  style={[styles.tabPill, active && styles.tabPillActive]}
                  onPress={() => {
                    hapticSelection();
                    setTab(item.id);
                  }}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 推薦列表 */}
          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : recommendations.length === 0 ? (
            <View style={styles.centerBox}>
              <Text style={styles.emptyText}>
                在目前剩餘熱量與忌口條件下暫無符合的單品，可切換分類或放寬部分忌口試試。
              </Text>
            </View>
          ) : (
            <ScrollView
              style={styles.listScroll}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            >
              {recommendations.map(({ food, reasonTag }) => {
                const justLogged = loggedId === food.id;
                return (
                  <Pressable
                    key={food.id}
                    style={styles.foodCard}
                    onPress={() => handleOpenDetail(food)}
                  >
                    <View style={styles.foodInfo}>
                      <View style={styles.foodTitleRow}>
                        <Text style={styles.foodName} numberOfLines={1}>
                          {food.name_tc}
                        </Text>
                      </View>
                      <Text style={styles.foodMeta} numberOfLines={1}>
                        {food.brand_or_chain ? `${food.brand_or_chain} · ` : ''}
                        {food.serving_label} · 蛋白 {food.protein}g · 碳水 {food.carbs}g · 脂肪{' '}
                        {food.fat}g
                      </Text>
                      <View style={styles.reasonBadge}>
                        <Text style={styles.reasonText}>{reasonTag}</Text>
                      </View>
                    </View>

                    <View style={styles.foodRight}>
                      <Text style={styles.foodKcal}>{Math.round(food.calories)}</Text>
                      <Text style={styles.foodKcalUnit}>kcal</Text>
                      <Pressable
                        style={[styles.logBtn, justLogged && styles.logBtnDone]}
                        onPress={(e) => {
                          e.stopPropagation();
                          handleQuickLog(food);
                        }}
                      >
                        <Text style={styles.logBtnText}>{justLogged ? '已記 ✓' : '+ 記錄'}</Text>
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.58)',
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '86%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: Radius.xl,
      borderTopRightRadius: Radius.xl,
      padding: Spacing.lg,
      paddingBottom: 28,
      gap: 10,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 10,
    },
    title: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    subtitle: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primaryDark,
      marginTop: 3,
    },
    closeBtn: {
      padding: 4,
    },
    allergyBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      gap: 8,
    },
    allergyBarActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    allergyBarLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    allergyBarText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    allergyPanel: {
      backgroundColor: colors.background,
      borderRadius: Radius.md,
      padding: 10,
      gap: 8,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    presetGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    allergyChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    allergyChipActive: {
      backgroundColor: colors.dangerBg,
      borderColor: colors.danger,
    },
    allergyChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    allergyChipTextActive: {
      color: colors.danger,
    },
    customRow: {
      flexDirection: 'row',
      gap: 6,
    },
    customInput: {
      flex: 1,
      height: 36,
      borderRadius: Radius.sm,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      fontSize: 12,
      color: colors.textPrimary,
    },
    customAddBtn: {
      height: 36,
      paddingHorizontal: 12,
      borderRadius: Radius.sm,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    customAddText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textInverse,
    },
    customTagRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    customTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: Radius.full,
      backgroundColor: colors.dangerBg,
    },
    customTagText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.danger,
    },
    tabRow: {
      flexDirection: 'row',
      gap: 6,
    },
    tabPill: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    tabPillActive: {
      backgroundColor: colors.primary,
    },
    tabText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    tabTextActive: {
      color: colors.textInverse,
    },
    centerBox: {
      paddingVertical: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyText: {
      fontSize: 13,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 20,
    },
    listScroll: {
      maxHeight: 380,
    },
    listContent: {
      gap: 8,
      paddingBottom: 12,
    },
    foodCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.background,
      borderRadius: Radius.md,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      gap: 10,
    },
    foodInfo: {
      flex: 1,
      gap: 4,
    },
    foodTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    foodName: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    foodMeta: {
      fontSize: 11,
      color: colors.textSecondary,
    },
    reasonBadge: {
      alignSelf: 'flex-start',
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    reasonText: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    foodRight: {
      alignItems: 'flex-end',
      gap: 2,
    },
    foodKcal: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    foodKcalUnit: {
      fontSize: 10,
      color: colors.textMuted,
      marginTop: -2,
      marginBottom: 4,
    },
    logBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: Radius.full,
    },
    logBtnDone: {
      backgroundColor: colors.primaryDark,
    },
    logBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textInverse,
    },
  });
