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
import { AiMenuDiscoveryModal } from '@/src/components/AiMenuDiscoveryModal';
import { BrandLogo } from '@/src/components/BrandLogo';
import { BrandPickerModal } from '@/src/components/BrandPickerModal';
import { Card } from '@/src/components/Card';
import {
  getDistinctBrands,
  getTotalFoodCount,
  searchFoods,
  toggleFoodPinned,
} from '@/src/db/database';
import { resolveMealTypeForFood } from '@/src/domain/mealInference';
import { getLocalizedFoodName } from '@/src/i18n';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodItem, FoodTabFilter, MealType } from '@/src/types/models';
import { hapticLight, hapticSelection, hapticSuccess } from '@/src/utils/haptics';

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
  const syncMealTypeToCurrentTime = useAppStore((s) => s.syncMealTypeToCurrentTime);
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
  const [showBrandPicker, setShowBrandPicker] = useState(false);
  const [showAiDiscovery, setShowAiDiscovery] = useState(false);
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
      syncMealTypeToCurrentTime();
      loadFoods();
    }, [loadFoods, syncMealTypeToCurrentTime])
  );

  const handleQuickLog = async (food: FoodItem) => {
    hapticSuccess();
    const targetMeal = resolveMealTypeForFood({
      food: {
        name: food.name_tc || food.name_sc || food.name_en,
        category: food.category,
        servingLabel: food.serving_label,
      },
      currentMeal: selectedMealType,
      isManualMeal: true,
    });
    await logFoodItem({ food, mealType: targetMeal, quantity: 1, unitMode: 'serving' });
    setLastLoggedId(food.id);
    setTimeout(() => setLastLoggedId(null), 900);
    await loadFoods();
  };

  const handleApplyPreset = async (presetId: string) => {
    hapticSuccess();
    await applyMealPreset(presetId, selectedMealType);
    setLastAppliedPresetId(presetId);
    setTimeout(() => setLastAppliedPresetId(null), 900);
  };

  const handleTogglePin = async (foodId: string) => {
    hapticSelection();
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

        {/* 僅在「全部」視圖下展示清爽的「按餐廳選擇」調出按鈕 */}
        {activeTab === 'all' && (
          <View style={styles.brandTriggerRow}>
            <Pressable
              style={[
                styles.brandTriggerBtn,
                selectedBrand !== null && styles.brandTriggerBtnActive,
              ]}
              onPress={() => {
                hapticLight();
                setShowBrandPicker(true);
              }}
            >
              {selectedBrand ? (
                <BrandLogo brand={selectedBrand} size={22} />
              ) : (
                <Ionicons name="storefront-outline" size={16} color={colors.primary} />
              )}
              <Text
                style={[
                  styles.brandTriggerText,
                  selectedBrand !== null && styles.brandTriggerTextActive,
                ]}
                numberOfLines={1}
              >
                {selectedBrand ? selectedBrand : `按餐廳 / 品牌選擇 (${brands.length})`}
              </Text>
              <Ionicons
                name="chevron-down"
                size={15}
                color={selectedBrand ? colors.primaryDark : colors.textSecondary}
              />
            </Pressable>
            {selectedBrand && (
              <Pressable
                style={styles.clearBrandBtn}
                onPress={() => {
                  hapticSelection();
                  setSelectedBrand(null);
                }}
              >
                <Ionicons name="close" size={15} color={colors.textSecondary} />
              </Pressable>
            )}
            <Pressable
              style={styles.aiDiscoverBtn}
              onPress={() => {
                hapticLight();
                setShowAiDiscovery(true);
              }}
            >
              <Ionicons name="sparkles" size={14} color={colors.primaryDark} />
              <Text style={styles.aiDiscoverText}>搜新品</Text>
            </Pressable>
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
            const justLogged = lastLoggedId === item.id;
            return (
              <Card style={styles.foodCard} padded={false}>
                <View style={styles.foodCardInner}>
                  <Pressable
                    style={styles.foodMain}
                    onPress={() => {
                      hapticLight();
                      router.push({ pathname: '/food-detail', params: { id: item.id } });
                    }}
                  >
                    <Text style={styles.foodName} numberOfLines={1}>
                      {getLocalizedFoodName(item, lang)}
                    </Text>
                    <Text style={styles.foodSub} numberOfLines={1}>
                      {item.brand_or_chain ? `${item.brand_or_chain} · ` : ''}
                      {item.serving_label}
                    </Text>
                  </Pressable>

                  <View style={styles.foodRightRow}>
                    <Text style={styles.foodKcal}>{Math.round(item.calories)} kcal</Text>
                    <Pressable
                      style={styles.pinBtn}
                      onPress={() => handleTogglePin(item.id)}
                      hitSlop={8}
                    >
                      <Ionicons
                        name={item.is_pinned === 1 ? 'star' : 'star-outline'}
                        size={17}
                        color={item.is_pinned === 1 ? colors.carbs : colors.textMuted}
                      />
                    </Pressable>
                    <Pressable
                      style={[styles.quickAddBtn, justLogged && styles.quickAddBtnDone]}
                      onPress={() => handleQuickLog(item)}
                    >
                      <Ionicons
                        name={justLogged ? 'checkmark' : 'add'}
                        size={16}
                        color={justLogged ? colors.textInverse : colors.primaryDark}
                      />
                    </Pressable>
                  </View>
                </View>
              </Card>
            );
          }}
        />
      </View>

      <BrandPickerModal
        visible={showBrandPicker}
        brands={brands}
        selectedBrand={selectedBrand}
        onSelect={setSelectedBrand}
        onClose={() => setShowBrandPicker(false)}
      />

      <AiMenuDiscoveryModal
        visible={showAiDiscovery}
        initialBrand={selectedBrand}
        onClose={() => setShowAiDiscovery(false)}
        onImported={() => {
          loadFoods();
        }}
      />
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
    brandTriggerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: Spacing.md,
    },
    brandTriggerBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      height: 40,
    },
    brandTriggerBtnActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    brandTriggerText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
      includeFontPadding: false,
    },
    brandTriggerTextActive: {
      color: colors.primaryDark,
    },
    clearBrandBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      height: 40,
      paddingHorizontal: 12,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
    },
    clearBrandText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    aiDiscoverBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      height: 40,
      paddingHorizontal: 11,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    aiDiscoverText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.primaryDark,
      includeFontPadding: false,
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
      paddingHorizontal: 14,
      paddingVertical: 12,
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
    foodName: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
      includeFontPadding: false,
    },
    foodSub: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 3,
      includeFontPadding: false,
    },
    foodRightRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    foodKcal: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    pinBtn: {
      padding: 4,
    },
    quickAddBtn: {
      width: 30,
      height: 30,
      borderRadius: Radius.full,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickAddBtnDone: {
      backgroundColor: colors.primary,
    },
  });
