import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BrandLogo } from '@/src/components/BrandLogo';
import { importDiscoveredMenuItems } from '@/src/db/database';
import {
  DiscoveredMenuItem,
  DISCOVERY_HK_CHAINS,
  discoverLatestMenuWithAI,
} from '@/src/services/aiMenuDiscovery';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { hapticLight, hapticSelection, hapticSuccess } from '@/src/utils/haptics';

interface AiMenuDiscoveryModalProps {
  visible: boolean;
  initialBrand?: string | null;
  onClose: () => void;
  onImported?: (count: number) => void;
}

export function AiMenuDiscoveryModal({
  visible,
  initialBrand,
  onClose,
  onImported,
}: AiMenuDiscoveryModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const profile = useAppStore((s) => s.profile);

  const [targetBrand, setTargetBrand] = useState<string>(
    initialBrand && DISCOVERY_HK_CHAINS.includes(initialBrand)
      ? initialBrand
      : initialBrand || '麥當勞 HK'
  );
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [results, setResults] = useState<DiscoveredMenuItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  React.useEffect(() => {
    if (visible && initialBrand) {
      setTargetBrand(initialBrand);
    }
  }, [visible, initialBrand]);

  const handleSearch = async () => {
    if (searching) return;
    hapticLight();
    setSearching(true);
    setResults([]);
    setSelectedIds(new Set());
    try {
      const items = await discoverLatestMenuWithAI(profile, targetBrand);
      setResults(items);
      const freshIds = new Set(items.filter((i) => !i.isDuplicate).map((i) => i.id));
      setSelectedIds(freshIds);
      hapticSuccess();
    } catch (err) {
      Alert.alert(
        'AI 搜尋新品失敗',
        err instanceof Error ? err.message : '請檢查網路與 AI 引擎設定後重試。'
      );
    } finally {
      setSearching(false);
    }
  };

  const toggleSelect = (id: string) => {
    hapticSelection();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleImportSelected = async () => {
    if (importing) return;
    const toImport = results.filter((r) => selectedIds.has(r.id) && !r.isDuplicate);
    if (toImport.length === 0) return;

    setImporting(true);
    try {
      const count = await importDiscoveredMenuItems(toImport);
      hapticSuccess();
      onImported?.(count);
      Alert.alert(
        '新品入庫完成',
        `已將 ${count} 款「${targetBrand}」最新新品寫入本機食物庫，現在即可搜尋與記錄！`
      );
      setResults([]);
      onClose();
    } catch (err) {
      Alert.alert('入庫失敗', err instanceof Error ? err.message : '請稍後重試');
    } finally {
      setImporting(false);
    }
  };

  const selectedFreshCount = results.filter(
    (r) => selectedIds.has(r.id) && !r.isDuplicate
  ).length;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>AI 聯網搜尋香港餐廳新品</Text>
              <Text style={styles.subtitle}>
                自動依 SOP 搜尋近 2 個月真新品・Atwater 校驗・自動過濾重複項
              </Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* 餐廳選擇橫向條 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.brandRow}
            style={{ maxHeight: 46, marginBottom: 12 }}
          >
            {DISCOVERY_HK_CHAINS.map((b) => {
              const active = targetBrand === b;
              return (
                <Pressable
                  key={b}
                  style={[styles.brandChip, active && styles.brandChipActive]}
                  onPress={() => {
                    hapticSelection();
                    setTargetBrand(b);
                    setResults([]);
                  }}
                >
                  <BrandLogo brand={b} size={18} />
                  <Text style={[styles.brandChipText, active && styles.brandChipTextActive]}>
                    {b}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            style={[styles.searchBtn, searching && { opacity: 0.7 }]}
            disabled={searching}
            onPress={handleSearch}
          >
            {searching ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <Ionicons name="sparkles" size={16} color={colors.textInverse} />
            )}
            <Text style={styles.searchBtnText}>
              {searching
                ? `AI 正在聯網檢索「${targetBrand}」近 2 個月新品...`
                : `開始聯網搜尋「${targetBrand}」最新新品`}
            </Text>
          </Pressable>

          {/* 結果預覽與勾選列表 */}
          <ScrollView style={styles.resultList} showsVerticalScrollIndicator={false}>
            {results.length === 0 && !searching && (
              <Text style={styles.emptyHint}>
                點擊上方按鈕，AI 會讀取《營養推敲 SOP》並聯網搜尋「{targetBrand}」近期限定／聯乘新品，再讓你勾選確認入庫。
              </Text>
            )}

            {results.map((item) => {
              const checked = selectedIds.has(item.id) && !item.isDuplicate;
              return (
                <Pressable
                  key={item.id}
                  disabled={item.isDuplicate}
                  style={[
                    styles.itemCard,
                    checked && styles.itemCardChecked,
                    item.isDuplicate && styles.itemCardDup,
                  ]}
                  onPress={() => toggleSelect(item.id)}
                >
                  <View style={styles.itemTopRow}>
                    <Ionicons
                      name={
                        item.isDuplicate
                          ? 'checkmark-done-circle'
                          : checked
                          ? 'checkbox'
                          : 'square-outline'
                      }
                      size={20}
                      color={
                        item.isDuplicate
                          ? colors.textMuted
                          : checked
                          ? colors.primary
                          : colors.textSecondary
                      }
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName}>{item.name_tc}</Text>
                      <Text style={styles.itemSource}>
                        {item.confidence_tier} · {item.source_ref}
                      </Text>
                    </View>
                    {item.isDuplicate ? (
                      <View style={styles.dupBadge}>
                        <Text style={styles.dupBadgeText}>已在庫中</Text>
                      </View>
                    ) : (
                      <Text style={styles.itemKcal}>{item.calories} kcal</Text>
                    )}
                  </View>
                  <Text style={styles.itemMacros}>
                    {item.serving_label} ({item.serving_grams}g) · P {item.protein}g · C{' '}
                    {item.carbs}g · F {item.fat}g · Na {item.sodium}mg
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {results.length > 0 && (
            <Pressable
              style={[
                styles.importBtn,
                (selectedFreshCount === 0 || importing) && { opacity: 0.5 },
              ]}
              disabled={selectedFreshCount === 0 || importing}
              onPress={handleImportSelected}
            >
              <Text style={styles.importBtnText}>
                {importing
                  ? '寫入本機資料庫中...'
                  : selectedFreshCount > 0
                  ? `一鍵入庫已勾選的 ${selectedFreshCount} 款新品`
                  : '無可入庫的新增項目（皆已存在）'}
              </Text>
            </Pressable>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'center',
      padding: Spacing.lg,
    },
    sheet: {
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      padding: Spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      maxHeight: '85%',
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      marginBottom: 12,
    },
    title: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    subtitle: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 2,
    },
    closeBtn: {
      width: 30,
      height: 30,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    brandRow: {
      gap: 8,
      alignItems: 'center',
    },
    brandChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    brandChipActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    brandChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    brandChipTextActive: {
      color: colors.primaryDark,
    },
    searchBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 44,
      borderRadius: Radius.lg,
      backgroundColor: colors.primary,
      marginBottom: 12,
    },
    searchBtnText: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textInverse,
    },
    resultList: {
      maxHeight: 310,
    },
    emptyHint: {
      fontSize: 12,
      lineHeight: 19,
      color: colors.textMuted,
      textAlign: 'center',
      paddingVertical: 26,
      paddingHorizontal: 10,
    },
    itemCard: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 12,
      marginBottom: 8,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    itemCardChecked: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    itemCardDup: {
      opacity: 0.55,
    },
    itemTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 4,
    },
    itemName: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    itemSource: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 1,
    },
    itemKcal: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.primaryDark,
      fontVariant: ['tabular-nums'],
    },
    dupBadge: {
      backgroundColor: colors.surface,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    dupBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.textMuted,
    },
    itemMacros: {
      fontSize: 11,
      color: colors.textSecondary,
      paddingLeft: 28,
      fontVariant: ['tabular-nums'],
    },
    importBtn: {
      marginTop: 10,
      height: 46,
      borderRadius: Radius.lg,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    importBtnText: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textInverse,
    },
  });
