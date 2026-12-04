import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import {
  getDistinctBrands,
  getTotalFoodCount,
  searchFoods,
  toggleFoodPinned,
} from '@/src/db/database';
import { getLocalizedFoodName } from '@/src/i18n';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodItem, FoodTabFilter, MealType } from '@/src/types/models';

const MEAL_TABS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const VIEW_TABS: Array<{ id: FoodTabFilter; label: string; icon: 'grid-outline' | 'star' | 'create-outline' | 'time-outline' }> = [
  { id: 'all', label: '全部', icon: 'grid-outline' },
  { id: 'favorites', label: '收藏', icon: 'star' },
  { id: 'custom', label: '自訂', icon: 'create-outline' },
  { id: 'recent', label: '最近', icon: 'time-outline' },
];

export default function FoodLibraryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const lang = useAppStore((s) => s.profile?.language ?? 'zh-HK');
  const selectedMealType = useAppStore((s) => s.selectedMealType);
  const setSelectedMealType = useAppStore((s) => s.setSelectedMealType);
  const logFoodItem = useAppStore((s) => s.logFoodItem);
  const mealPresets = useAppStore((s) => s.mealPresets);
  const applyMealPreset = useAppStore((s) => s.applyMealPreset);
  const removeMealPreset = useAppStore((s) => s.removeMealPreset);

  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<FoodTabFilter>('all');

  useEffect(() => {
    if (
      params.tab === 'favorites' ||
      params.tab === 'custom' ||
      params.tab === 'recent' ||
      params.tab === 'all'
    ) {
      setActiveTab(params.tab);
    }
  }, [params.tab]);
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);
  const [brands, setBrands] = useState<string[]>([]);
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [lastLoggedId, setLastLoggedId] = useState<string | null>(null);
  const [lastAppliedPresetId, setLastAppliedPresetId] = useState<string | null>(null);

  const loadFoods = useCallback(async () => {
    const [brandList, foodList, count] = await Promise.all([
      getDistinctBrands(),
      searchFoods({
        query,
        brand: activeTab === 'all' ? selectedBrand : null,
        filter: activeTab,
      }),
      getTotalFoodCount(),
    ]);
    setBrands(brandList);
    setFoods(foodList);
    setTotalCount(count);
  }, [query, selectedBrand, activeTab]);

  useEffect(() => {
    loadFoods();
  }, [loadFoods]);

  useFocusEffect(
    useCallback(() => {
      loadFoods();
    }, [loadFoods])
  );

  const handleQuickLog = async (food: FoodItem) => {
    await logFoodItem({ food, quantity: 1, unitMode: 'serving' });
    setLastLoggedId(food.id);
    setTimeout(() => setLastLoggedId(null), 900);
    await loadFoods();
  };

  const handleApplyPreset = async (presetId: string) => {
    await applyMealPreset(presetId, selectedMealType);
    setLastAppliedPresetId(presetId);
    setTimeout(() => setLastAppliedPresetId(null), 900);
  };

  const handleTogglePin = async (foodId: string) => {
    await toggleFoodPinned(foodId);
    await loadFoods();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.pageTitle}>{t('food.title')}</Text>
            {totalCount > 0 && (
              <Text style={styles.countSub}>本地已收錄 {totalCount} 項（FTS5 秒搜）</Text>
            )}
          </View>
          <View style={styles.actionRow}>
            <Pressable
              style={styles.aiIconBtn}
              onPress={() => router.push('/ai-assistant')}
            >
              <Ionicons name="sparkles" size={16} color={colors.primaryDark} />
            </Pressable>
            <Pressable style={styles.iconBtn} onPress={() => router.push('/scanner')}>
              <Ionicons name="barcode-outline" size={18} color={colors.textPrimary} />
            </Pressable>
            <Pressable style={styles.primaryBtn} onPress={() => router.push('/food-editor')}>
              <Ionicons name="add" size={16} color={colors.textInverse} />
              <Text style={styles.primaryBtnText}>{t('food.newCustom')}</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.mealChipRow}>
          {MEAL_TABS.map((meal) => {
            const active = selectedMealType === meal;
            return (
              <Pressable
                key={meal}
                style={[styles.mealChip, active && styles.mealChipActive]}
                onPress={() => setSelectedMealType(meal)}
              >
                <Text style={[styles.mealChipText, active && styles.mealChipTextActive]}>
                  {t(`meals.${meal}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 四大食物库视图分类：全部 / 收藏 / 自訂 / 最近 */}
        <View style={styles.viewTabRow}>
          {VIEW_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                style={[styles.viewTabBtn, active && styles.viewTabBtnActive]}
                onPress={() => setActiveTab(tab.id)}
              >
                <Ionicons
                  name={tab.icon}
                  size={13}
                  color={active ? colors.textInverse : colors.textSecondary}
                />
                <Text style={[styles.viewTabText, active && styles.viewTabTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={t('food.searchPlaceholder')}
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        {/* 仅在「全部」视图下展示横向餐厅/品牌筛选条，并修复 Android 高度裁切 */}
        {activeTab === 'all' && (
          <View style={styles.brandScrollWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.brandRow}
            >
              <Pressable
                style={[styles.brandChip, selectedBrand === null && styles.brandChipActive]}
                onPress={() => setSelectedBrand(null)}
              >
                <Text style={[styles.brandText, selectedBrand === null && styles.brandTextActive]}>
                  {t('food.allBrands')}
                </Text>
              </Pressable>
              {brands.map((brand) => {
                const active = selectedBrand === brand;
                return (
                  <Pressable
                    key={brand}
                    style={[styles.brandChip, active && styles.brandChipActive]}
                    onPress={() => setSelectedBrand(active ? null : brand)}
                  >
                    <Text style={[styles.brandText, active && styles.brandTextActive]}>{brand}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* 常吃组合餐模板快捷区 */}
        {mealPresets.length > 0 && (
          <View style={styles.presetSection}>
            <Text style={styles.presetSectionTitle}>常吃組合餐模板（一鍵整套記錄）</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetRow}
            >
              {mealPresets.map((preset) => {
                const applied = lastAppliedPresetId === preset.id;
                return (
                  <View key={preset.id} style={styles.presetCard}>
                    <Pressable
                      style={styles.presetMain}
                      onPress={() => handleApplyPreset(preset.id)}
                    >
                      <Text style={styles.presetName} numberOfLines={1}>
                        {applied ? '✓ 已記錄' : preset.name}
                      </Text>
                      <Text style={styles.presetKcal}>{Math.round(preset.total_calories)} kcal</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => removeMealPreset(preset.id)}
                      hitSlop={6}
                      style={{ paddingLeft: 6 }}
                    >
                      <Ionicons name="close-circle-outline" size={16} color={colors.textMuted} />
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        )}

        <FlatList
          data={foods}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>{t('food.noResults')}</Text>
              {query.trim().length > 0 && (
                <Pressable
                  style={styles.aiFallbackBtn}
                  onPress={() =>
                    router.push({
                      pathname: '/ai-assistant',
                      params: { mode: 'dish', query: query.trim() },
                    })
                  }
                >
                  <Ionicons name="sparkles" size={15} color={colors.textInverse} />
                  <Text style={styles.aiFallbackBtnText}>
                    用 AI 估算「{query.trim()}」
                  </Text>
                </Pressable>
              )}
            </View>
          }
          renderItem={({ item }) => {
            const isHighSodium = item.sodium >= 1000;
            const justLogged = lastLoggedId === item.id;
            return (
              <Card style={styles.foodCard} padded={false}>
                <View style={styles.foodCardInner}>
                  <Pressable
                    style={styles.foodMain}
                    onPress={() =>
                      router.push({ pathname: '/food-detail', params: { id: item.id } })
                    }
                  >
                    <View style={styles.foodNameRow}>
                      {item.is_pinned === 1 && (
                        <Ionicons
                          name="star"
                          size={14}
                          color={colors.carbs}
                          style={{ marginRight: 4 }}
                        />
                      )}
                      <Text style={styles.foodName} numberOfLines={1}>
                        {getLocalizedFoodName(item, lang)}
                      </Text>
                    </View>
                    <Text style={styles.foodSub}>
                      {item.brand_or_chain ? `${item.brand_or_chain} · ` : ''}
                      {item.serving_label} ({item.serving_grams}g)
                    </Text>
                    <View style={styles.macroPillRow}>
                      <Text
                        style={[
                          styles.tierBadge,
                          item.confidence_tier === 'L1'
                            ? styles.tierL1
                            : item.confidence_tier === 'L2'
                            ? styles.tierL2
                            : styles.tierL3,
                        ]}
                      >
                        {item.confidence_tier === 'L1'
                          ? 'L1 官方'
                          : item.confidence_tier === 'L2'
                          ? 'L2 標準'
                          : 'L3 估算'}
                      </Text>
                      <Text style={styles.macroTag}>P {item.protein}g</Text>
                      <Text style={styles.macroTag}>C {item.carbs}g</Text>
                      <Text style={styles.macroTag}>F {item.fat}g</Text>
                      <Text style={[styles.macroTag, isHighSodium && styles.highSodiumTag]}>
                        Na {item.sodium}mg
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.foodRight}>
                    <Text style={styles.foodKcal}>{item.calories} kcal</Text>
                    <View style={styles.foodBtnRow}>
                      <Pressable
                        style={styles.pinBtn}
                        onPress={() => handleTogglePin(item.id)}
                        hitSlop={8}
                      >
                        <Ionicons
                          name={item.is_pinned === 1 ? 'star' : 'star-outline'}
                          size={18}
                          color={item.is_pinned === 1 ? colors.carbs : colors.textMuted}
                        />
                      </Pressable>
                      <Pressable
                        style={[styles.quickAddBtn, justLogged && styles.quickAddBtnDone]}
                        onPress={() => handleQuickLog(item)}
                      >
                        <Text
                          style={[
                            styles.quickAddText,
                            justLogged && { color: colors.textInverse },
                          ]}
                        >
                          {justLogged ? '✓' : t('food.quickAdd')}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              </Card>
            );
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.md,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.md,
    },
    pageTitle: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    countSub: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 2,
    },
    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    iconBtn: {
      width: 36,
      height: 36,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    aiIconBtn: {
      width: 36,
      height: 36,
      borderRadius: Radius.full,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primary,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: Radius.full,
      gap: 4,
    },
    primaryBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textInverse,
    },
    mealChipRow: {
      flexDirection: 'row',
      gap: 6,
      marginBottom: Spacing.sm,
    },
    viewTabRow: {
      flexDirection: 'row',
      gap: 6,
      marginBottom: Spacing.sm,
    },
    viewTabBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 7,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    viewTabBtnActive: {
      backgroundColor: colors.primary,
    },
    viewTabText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    viewTabTextActive: {
      color: colors.textInverse,
    },
    mealChip: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: Radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      alignItems: 'center',
    },
    mealChipActive: {
      backgroundColor: colors.primaryLight,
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
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      height: 44,
      gap: 8,
      marginBottom: Spacing.sm,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: colors.textPrimary,
    },
    brandScrollWrap: {
      marginBottom: Spacing.md,
    },
    brandRow: {
      gap: 8,
      alignItems: 'center',
      paddingVertical: 2,
    },
    brandChip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      justifyContent: 'center',
    },
    brandChipActive: {
      backgroundColor: colors.textPrimary,
      borderColor: colors.textPrimary,
    },
    brandText: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    brandTextActive: {
      color: colors.textInverse,
    },
    presetSection: {
      marginBottom: Spacing.md,
    },
    presetSectionTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 6,
    },
    presetRow: {
      gap: 8,
    },
    presetCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: Radius.md,
      paddingHorizontal: 10,
      paddingVertical: 8,
      maxWidth: 200,
    },
    presetMain: {
      flexShrink: 1,
    },
    presetName: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    presetKcal: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 2,
    },
    listContent: {
      paddingBottom: 28,
      gap: 10,
    },
    emptyWrap: {
      alignItems: 'center',
      marginTop: 32,
      gap: 14,
    },
    emptyText: {
      textAlign: 'center',
      color: colors.textMuted,
      fontSize: 14,
    },
    aiFallbackBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: Radius.full,
    },
    aiFallbackBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textInverse,
    },
    foodCard: {
      padding: 14,
    },
    foodCardInner: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 10,
    },
    foodMain: {
      flex: 1,
    },
    foodNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    foodName: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
      flex: 1,
    },
    foodSub: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 3,
    },
    macroPillRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 6,
    },
    macroTag: {
      fontSize: 11,
      color: colors.textSecondary,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    tierBadge: {
      fontSize: 10,
      fontWeight: '700',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    tierL1: {
      backgroundColor: colors.primaryLight,
      color: colors.primaryDark,
    },
    tierL2: {
      backgroundColor: colors.proteinBg,
      color: colors.protein,
    },
    tierL3: {
      backgroundColor: colors.accentLight,
      color: colors.accent,
    },
    highSodiumTag: {
      backgroundColor: colors.dangerBg,
      color: colors.danger,
      fontWeight: '700',
    },
    foodRight: {
      alignItems: 'flex-end',
      gap: 8,
    },
    foodKcal: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    foodBtnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    pinBtn: {
      padding: 4,
    },
    quickAddBtn: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: Radius.full,
    },
    quickAddBtnDone: {
      backgroundColor: colors.primary,
    },
    quickAddText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryDark,
    },
  });
