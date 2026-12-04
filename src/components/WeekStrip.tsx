import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { formatDateISO, isTodayISO, shiftDateISO } from '@/src/utils/date';
import { hapticSelection } from '@/src/utils/haptics';

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

interface WeekStripProps {
  selectedDate: string;
  checkedInDates: Set<string>;
  onSelectDate: (date: string) => void;
  onShiftWeek: (deltaDays: number) => void;
}

export function WeekStrip({
  selectedDate,
  checkedInDates,
  onSelectDate,
  onShiftWeek,
}: WeekStripProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const todayIso = formatDateISO();

  // 以今天为最右端（若选中日期在更早的周，则以选中日期为窗口右端偏移，保证始终含选中日）
  const days = useMemo(() => {
    const anchor = selectedDate > todayIso ? selectedDate : selectedDate;
    // 若选中日在近 7 天内，锚定在 todayIso，体验像原生健康 App 一样稳定不跳动
    const sevenDaysAgo = shiftDateISO(todayIso, -6);
    const endDate =
      selectedDate >= sevenDaysAgo && selectedDate <= todayIso ? todayIso : anchor;

    const list: { iso: string; weekday: string; dayNum: number; isToday: boolean }[] = [];
    for (let i = -6; i <= 0; i += 1) {
      const iso = shiftDateISO(endDate, i);
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      list.push({
        iso,
        weekday: WEEKDAY_LABELS[dt.getDay()],
        dayNum: d,
        isToday: iso === todayIso,
      });
    }
    return list;
  }, [selectedDate, todayIso]);

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.arrowBtn}
        onPress={() => {
          hapticSelection();
          onShiftWeek(-7);
        }}
        hitSlop={8}
      >
        <Ionicons name="chevron-back" size={16} color={colors.textSecondary} />
      </Pressable>

      <View style={styles.daysRow}>
        {days.map((item) => {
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
                  isCheckedIn
                    ? isSelected
                      ? styles.checkDotSelected
                      : styles.checkDotActive
                    : styles.checkDotEmpty,
                ]}
              />
            </Pressable>
          );
        })}
      </View>

      <Pressable
        style={styles.arrowBtn}
        onPress={() => {
          hapticSelection();
          if (!isTodayISO(selectedDate) && selectedDate < todayIso) {
            const next = shiftDateISO(selectedDate, 7);
            onSelectDate(next > todayIso ? todayIso : next);
          } else {
            onShiftWeek(1);
          }
        }}
        hitSlop={8}
      >
        <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      paddingVertical: 10,
      paddingHorizontal: 6,
      marginBottom: Spacing.md,
    },
    arrowBtn: {
      width: 24,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    daysRow: {
      flex: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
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
    checkDotSelected: {
      backgroundColor: colors.primary,
    },
    checkDotEmpty: {
      backgroundColor: 'transparent',
    },
  });
