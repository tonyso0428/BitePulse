import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { formatDateISO, shiftDateISO } from '@/src/utils/date';
import { hapticSelection } from '@/src/utils/haptics';

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];
// 顯示最近 8 週（含本週），索引 7 為最近 7 天（今天在最右）
const TOTAL_WEEKS = 8;

interface WeekStripProps {
  selectedDate: string;
  checkedInDates: Set<string>;
  onSelectDate: (date: string) => void;
}

export function WeekStrip({
  selectedDate,
  checkedInDates,
  onSelectDate,
}: WeekStripProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const todayIso = formatDateISO();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [pageWidth, setPageWidth] = useState(0);
  const hasInitialScrolled = useRef(false);

  // 生成 8 個 7 天分頁，每頁 7 天，最後一頁最右為今天
  const weeks = useMemo(() => {
    const result: Array<
      Array<{ iso: string; weekday: string; dayNum: number; isToday: boolean }>
    > = [];
    for (let w = TOTAL_WEEKS - 1; w >= 0; w -= 1) {
      const endOffset = -w * 7;
      const weekEnd = shiftDateISO(todayIso, endOffset);
      const days: Array<{ iso: string; weekday: string; dayNum: number; isToday: boolean }> = [];
      for (let i = -6; i <= 0; i += 1) {
        const iso = shiftDateISO(weekEnd, i);
        const [y, m, d] = iso.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        days.push({
          iso,
          weekday: WEEKDAY_LABELS[dt.getDay()],
          dayNum: d,
          isToday: iso === todayIso,
        });
      }
      result.push(days);
    }
    return result;
  }, [todayIso]);

  // 找到目前選中日期所在頁
  const selectedWeekIndex = useMemo(() => {
    const idx = weeks.findIndex((week) => week.some((d) => d.iso === selectedDate));
    return idx >= 0 ? idx : TOTAL_WEEKS - 1;
  }, [weeks, selectedDate]);

  useEffect(() => {
    if (pageWidth <= 0 || !scrollRef.current) return;
    scrollRef.current.scrollTo({
      x: selectedWeekIndex * pageWidth,
      animated: hasInitialScrolled.current,
    });
    hasInitialScrolled.current = true;
  }, [pageWidth, selectedWeekIndex]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== pageWidth) {
      setPageWidth(w);
    }
  };

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageWidth <= 0) return;
    const pageIdx = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    const targetWeek = weeks[pageIdx];
    if (!targetWeek) return;
    // 若滑到新的一週且目前選中日期不在該週內，自動選中該週最後一天並輕觸覺回饋
    if (!targetWeek.some((d) => d.iso === selectedDate)) {
      hapticSelection();
      onSelectDate(targetWeek[targetWeek.length - 1].iso);
    }
  };

  return (
    <View style={styles.container} onLayout={handleLayout}>
      {pageWidth > 0 && (
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          onMomentumScrollEnd={handleMomentumEnd}
          contentOffset={{ x: selectedWeekIndex * pageWidth, y: 0 }}
        >
          {weeks.map((week, wIdx) => (
            <View key={wIdx} style={[styles.weekPage, { width: pageWidth }]}>
              {week.map((item) => {
                const isSelected = item.iso === selectedDate;
                const isCheckedIn = checkedInDates.has(item.iso);

                return (
                  <Pressable
                    key={item.iso}
                    style={styles.dayCell}
                    onPress={() => {
                      if (!isSelected) {
                        hapticSelection();
                        onSelectDate(item.iso);
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.weekdayText,
                        isSelected && styles.weekdayTextSelected,
                        item.isToday && !isSelected && styles.weekdayTextToday,
                      ]}
                    >
                      {item.weekday}
                    </Text>

                    <View
                      style={[
                        styles.dayCircle,
                        isSelected && styles.dayCircleSelected,
                        item.isToday && !isSelected && styles.dayCircleToday,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNumText,
                          isSelected && styles.dayNumTextSelected,
                          item.isToday && !isSelected && styles.dayNumTextToday,
                        ]}
                      >
                        {item.dayNum}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.checkDot,
                        isCheckedIn ? styles.checkDotActive : styles.checkDotEmpty,
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      paddingVertical: 10,
      marginBottom: Spacing.md,
      overflow: 'hidden',
    },
    weekPage: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 8,
    },
    dayCell: {
      flex: 1,
      alignItems: 'center',
      gap: 4,
    },
    weekdayText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
      includeFontPadding: false,
    },
    weekdayTextSelected: {
      color: colors.primary,
      fontWeight: '700',
    },
    weekdayTextToday: {
      color: colors.textPrimary,
    },
    dayCircle: {
      width: 32,
      height: 32,
      borderRadius: Radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCircleSelected: {
      backgroundColor: colors.primary,
    },
    dayCircleToday: {
      backgroundColor: colors.primaryLight,
    },
    dayNumText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      includeFontPadding: false,
    },
    dayNumTextSelected: {
      color: colors.textInverse,
      fontWeight: '800',
    },
    dayNumTextToday: {
      color: colors.primaryDark,
    },
    checkDot: {
      width: 5,
      height: 5,
      borderRadius: Radius.full,
    },
    checkDotActive: {
      backgroundColor: colors.primary,
    },
    checkDotEmpty: {
      backgroundColor: 'transparent',
    },
  });
