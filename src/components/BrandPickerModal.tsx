import React, { useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BrandLogo } from '@/src/components/BrandLogo';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { hapticLight, hapticSelection } from '@/src/utils/haptics';

const PAGE_SIZE = 8; // 每版 8 個大格（2 列 × 4 行）

// 熱門香港連鎖餐廳優先排前面，一般基礎類別放後面
const PRIORITY_BRANDS = [
  '麥當勞 HK',
  '譚仔三哥',
  '大家樂',
  '大快活',
  '美心MX',
  'KFC HK',
  'Subway HK',
  'Starbucks HK',
  '壽司郎 HK',
  '吉野家 HK',
  '薩莉亞 HK',
  'Mos Burger HK',
  'Five Guys HK',
  'Pizza Hut HK',
  '7-Eleven',
  'OK便利店',
  '元氣壽司',
  '太興',
  '敏華冰廳',
  '一粥麵',
  'Pacific Coffee',
  '兩餸飯',
  '港式點心',
  '港式糖水',
];

interface BrandPickerModalProps {
  visible: boolean;
  brands: string[];
  selectedBrand: string | null;
  onSelect: (brand: string | null) => void;
  onClose: () => void;
}

export function BrandPickerModal({
  visible,
  brands,
  selectedBrand,
  onSelect,
  onClose,
}: BrandPickerModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [filterText, setFilterText] = useState('');
  const [pageWidth, setPageWidth] = useState(0);
  const [currentPage, setCurrentPage] = useState(0);
  const pagerRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const sortedBrands = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? brands.filter((b) => b.toLowerCase().includes(q))
      : brands;

    return [...filtered].sort((a, b) => {
      const ia = PRIORITY_BRANDS.indexOf(a);
      const ib = PRIORITY_BRANDS.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, 'zh-Hant');
    });
  }, [brands, filterText]);

  const pages = useMemo(() => {
    const chunks: string[][] = [];
    for (let i = 0; i < sortedBrands.length; i += PAGE_SIZE) {
      chunks.push(sortedBrands.slice(i, i + PAGE_SIZE));
    }
    return chunks.length > 0 ? chunks : [[]];
  }, [sortedBrands]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== pageWidth) {
      setPageWidth(w);
    }
  };

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageWidth <= 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    if (next !== currentPage) {
      hapticSelection();
      setCurrentPage(next);
    }
  };

  const handlePick = (brand: string | null) => {
    hapticLight();
    onSelect(brand);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          {/* 標題列 */}
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.title}>按餐廳 / 品牌選擇</Text>
              <Text style={styles.subtitle}>
                左右滑動切換分頁（共 {sortedBrands.length} 個 · 第 {Math.min(currentPage + 1, pages.length)}/{pages.length} 頁）
              </Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* 快速過濾輸入 + 全部按鈕 */}
          <View style={styles.toolbarRow}>
            <View style={styles.searchWrap}>
              <Ionicons name="search-outline" size={16} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="快搜餐廳名稱..."
                placeholderTextColor={colors.textMuted}
                value={filterText}
                onChangeText={(txt) => {
                  setFilterText(txt);
                  setCurrentPage(0);
                  pagerRef.current?.scrollTo({ x: 0, animated: false });
                }}
              />
              {filterText.length > 0 && (
                <Pressable onPress={() => setFilterText('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                </Pressable>
              )}
            </View>
            <Pressable
              style={[
                styles.allResetBtn,
                selectedBrand === null && styles.allResetBtnActive,
              ]}
              onPress={() => handlePick(null)}
            >
              <Text
                style={[
                  styles.allResetText,
                  selectedBrand === null && styles.allResetTextActive,
                ]}
              >
                全部
              </Text>
            </Pressable>
          </View>

          {/* 8 個一版可左右滑動網格 */}
          <View style={styles.pagerContainer} onLayout={handleLayout}>
            {pageWidth > 0 && (
              <ScrollView
                ref={pagerRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                onMomentumScrollEnd={handleMomentumEnd}
              >
                {pages.map((pageBrands, pIdx) => (
                  <View key={pIdx} style={[styles.gridPage, { width: pageWidth }]}>
                    {pageBrands.length === 0 ? (
                      <View style={styles.emptyBox}>
                        <Text style={styles.emptyText}>找不到相符的餐廳</Text>
                      </View>
                    ) : (
                      pageBrands.map((brand) => {
                        const active = selectedBrand === brand;
                        return (
                          <Pressable
                            key={brand}
                            style={({ pressed }) => [
                              styles.brandTile,
                              active && styles.brandTileActive,
                              pressed && styles.tilePressed,
                            ]}
                            onPress={() => handlePick(active ? null : brand)}
                          >
                            <BrandLogo brand={brand} size={44} />
                            <Text
                              style={[
                                styles.brandName,
                                active && styles.brandNameActive,
                              ]}
                              numberOfLines={1}
                            >
                              {brand}
                            </Text>
                          </Pressable>
                        );
                      })
                    )}
                  </View>
                ))}
              </ScrollView>
            )}
          </View>

          {/* 底部頁碼圓點 */}
          {pages.length > 1 && (
            <View style={styles.dotsRow}>
              {pages.map((_, idx) => (
                <Pressable
                  key={idx}
                  hitSlop={6}
                  onPress={() => {
                    hapticSelection();
                    setCurrentPage(idx);
                    pagerRef.current?.scrollTo({ x: idx * pageWidth, animated: true });
                  }}
                  style={[styles.dot, currentPage === idx && styles.dotActive]}
                />
              ))}
            </View>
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
      backgroundColor: 'rgba(0,0,0,0.62)',
      justifyContent: 'center',
      padding: Spacing.lg,
    },
    sheet: {
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      padding: Spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      marginBottom: Spacing.md,
    },
    title: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    subtitle: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    closeBtn: {
      width: 32,
      height: 32,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    toolbarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: Spacing.md,
    },
    searchWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      paddingHorizontal: 10,
      height: 38,
    },
    searchInput: {
      flex: 1,
      fontSize: 13,
      color: colors.textPrimary,
      paddingVertical: 0,
    },
    allResetBtn: {
      height: 38,
      paddingHorizontal: 14,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    allResetBtnActive: {
      backgroundColor: colors.primary,
    },
    allResetText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    allResetTextActive: {
      color: colors.textInverse,
    },
    pagerContainer: {
      minHeight: 376,
    },
    gridPage: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 10,
    },
    brandTile: {
      width: '48.2%',
      height: 86,
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.lg,
      borderWidth: 1.5,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      gap: 6,
    },
    brandTileActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    tilePressed: {
      transform: [{ scale: 0.96 }],
      opacity: 0.9,
    },
    brandName: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary,
      includeFontPadding: false,
    },
    brandNameActive: {
      color: colors.primaryDark,
      fontWeight: '800',
    },
    emptyBox: {
      width: '100%',
      paddingVertical: 48,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: 13,
      color: colors.textMuted,
    },
    dotsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      marginTop: Spacing.md,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    dotActive: {
      width: 18,
      backgroundColor: colors.primary,
    },
  });
