import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { Radius, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { shiftDateISO } from '@/src/utils/date';
import { hapticSelection } from '@/src/utils/haptics';

export interface DailyCaloriePoint {
  log_date: string;
  calories: number;
  protein: number;
  workout_calories?: number;
}

interface ComputedCalorieDay extends DailyCaloriePoint {
  workoutCalories: number;
  workoutBonus: number;
  effectiveTarget: number;
}

interface CalorieBarChartProps {
  dailyBreakdown: DailyCaloriePoint[];
  startDate: string;
  endDate: string;
  targetCalories: number;
  baseTdeeCalories?: number;
  workoutCalorieRatio?: number;
}

export function CalorieBarChart({
  dailyBreakdown,
  startDate,
  endDate,
  targetCalories,
  baseTdeeCalories,
  workoutCalorieRatio = 0.8,
}: CalorieBarChartProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [chartWidth, setChartWidth] = useState(300);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const days = useMemo<ComputedCalorieDay[]>(() => {
    const map = new Map<string, DailyCaloriePoint>();
    for (const row of dailyBreakdown) {
      map.set(row.log_date, row);
    }

    const result: ComputedCalorieDay[] = [];
    let cursor = startDate;
    let guard = 0;
    while (cursor <= endDate && guard < 60) {
      const hit = map.get(cursor);
      const workoutCalories = hit ? Math.max(0, Math.round(hit.workout_calories ?? 0)) : 0;
      const workoutBonus = Math.round(workoutCalories * workoutCalorieRatio);
      result.push({
        log_date: cursor,
        calories: hit ? Math.round(hit.calories) : 0,
        protein: hit ? Math.round(hit.protein) : 0,
        workout_calories: workoutCalories,
        workoutCalories,
        workoutBonus,
        effectiveTarget: targetCalories + workoutBonus,
      });
      cursor = shiftDateISO(cursor, 1);
      guard += 1;
    }

    return result.length > 14 ? result.slice(-14) : result;
  }, [dailyBreakdown, startDate, endDate, targetCalories, workoutCalorieRatio]);

  const stats = useMemo(() => {
    const logged = days.filter((d) => d.calories > 0);
    const onTarget = logged.filter(
      (d) => d.calories <= Math.round(d.effectiveTarget * 1.03)
    ).length;
    return { loggedCount: logged.length, onTargetCount: onTarget };
  }, [days]);

  const activeDay = useMemo(() => {
    if (selectedDate) {
      const found = days.find((d) => d.log_date === selectedDate);
      if (found) return found;
    }
    const lastLogged = [...days].reverse().find((d) => d.calories > 0);
    return lastLogged ?? days[days.length - 1] ?? null;
  }, [days, selectedDate]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - chartWidth) > 2) {
      setChartWidth(w);
    }
  };

  if (days.length === 0) return null;

  const height = 160;
  const padTop = 18;
  const padBottom = 24;
  const padLeft = 6;
  const padRight = 6;
  const innerW = Math.max(120, chartWidth - padLeft - padRight);
  const innerH = height - padTop - padBottom;

  const maxCal = Math.max(
    targetCalories * 1.22,
    ...days.map((d) => Math.max(d.calories, d.effectiveTarget) * 1.12),
    1500
  );

  const slotW = innerW / days.length;
  const barW = Math.max(8, Math.min(24, slotW * 0.62));
  const targetY = padTop + innerH * (1 - targetCalories / maxCal);

  const activeDelta = activeDay ? activeDay.calories - activeDay.effectiveTarget : 0;
  const activeBurn =
    activeDay && typeof baseTdeeCalories === 'number'
      ? baseTdeeCalories + activeDay.workoutCalories
      : null;
  const activeDeficit =
    activeDay && activeBurn !== null && activeDay.calories > 0
      ? activeBurn - activeDay.calories
      : null;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.subTitle}>
          每日熱量動態達標（{days.length} 天 · 達標 {stats.onTargetCount}/{stats.loggedCount} 天）
        </Text>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: colors.primary }]} />
            <Text style={styles.legendText}>達標</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.capSample, { backgroundColor: colors.primaryDark }]} />
            <Text style={styles.legendText}>含運動上限</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: colors.accent }]} />
            <Text style={styles.legendText}>超標</Text>
          </View>
        </View>
      </View>

      <View style={styles.svgWrap} onLayout={handleLayout}>
        <Svg width={chartWidth} height={height}>
          <Line
            x1={padLeft}
            y1={targetY}
            x2={chartWidth - padRight}
            y2={targetY}
            stroke={colors.primaryDark}
            strokeWidth={1.1}
            strokeDasharray="4,4"
            opacity={0.55}
          />
          <SvgText
            x={chartWidth - padRight - 2}
            y={Math.max(11, targetY - 4)}
            fontSize={9}
            fontWeight="700"
            fill={colors.primaryDark}
            textAnchor="end"
          >
            {activeDay && activeDay.workoutBonus > 0
              ? `選中日上限 ${activeDay.effectiveTarget} (基礎 ${targetCalories}+運動 ${activeDay.workoutBonus})`
              : `基礎目標 ${targetCalories}`}
          </SvgText>

          {days.map((d, idx) => {
            const cx = padLeft + idx * slotW + slotW / 2;
            const x = cx - barW / 2;
            const barH = d.calories > 0 ? Math.max(4, (d.calories / maxCal) * innerH) : 3;
            const y = padTop + innerH - barH;
            const effectiveY = padTop + innerH * (1 - d.effectiveTarget / maxCal);
            const isOver = d.calories > Math.round(d.effectiveTarget * 1.03);
            const isSelected = activeDay?.log_date === d.log_date;

            const fill =
              d.calories === 0 ? colors.borderSubtle : isOver ? colors.accent : colors.primary;

            const showLabel =
              days.length <= 7 || idx === 0 || idx === days.length - 1 || idx % 2 === 0;
            const shortDate = d.log_date.slice(5);

            return (
              <React.Fragment key={d.log_date}>
                {d.workoutBonus > 0 && (
                  <Rect
                    x={x - 1}
                    y={effectiveY}
                    width={barW + 2}
                    height={Math.max(2, targetY - effectiveY)}
                    rx={3}
                    fill={colors.primary}
                    opacity={0.14}
                  />
                )}
                <Rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={4}
                  fill={fill}
                  opacity={isSelected ? 1 : 0.84}
                />
                {d.workoutBonus > 0 && (
                  <Line
                    x1={x - 2}
                    y1={effectiveY}
                    x2={x + barW + 2}
                    y2={effectiveY}
                    stroke={colors.primaryDark}
                    strokeWidth={2.2}
                  />
                )}
                {showLabel && (
                  <SvgText
                    x={cx}
                    y={height - 6}
                    fontSize={9}
                    fontWeight={isSelected ? '800' : '600'}
                    fill={isSelected ? colors.textPrimary : colors.textMuted}
                    textAnchor="middle"
                  >
                    {shortDate}
                  </SvgText>
                )}
              </React.Fragment>
            );
          })}
        </Svg>

        <View style={styles.touchOverlay}>
          {days.map((d) => (
            <Pressable
              key={d.log_date}
              style={{ flex: 1, height: '100%' }}
              onPress={() => {
                hapticSelection();
                setSelectedDate(d.log_date);
              }}
            />
          ))}
        </View>
      </View>

      {activeDay && (
        <View style={styles.detailStrip}>
          <View style={styles.detailTopRow}>
            <Text style={styles.detailDate}>{activeDay.log_date}</Text>
            {activeDay.calories > 0 ? (
              <Text style={styles.detailText}>
                攝入 {activeDay.calories} / 目標 {activeDay.effectiveTarget} kcal
                {activeDay.workoutBonus > 0 ? ` (含運動+${activeDay.workoutBonus})` : ''} ·{' '}
                <Text
                  style={{
                    color:
                      activeDelta > activeDay.effectiveTarget * 0.03
                        ? colors.accent
                        : colors.primaryDark,
                    fontWeight: '800',
                  }}
                >
                  {activeDelta > 0 ? `超出 +${activeDelta}` : `剩餘 ${Math.abs(activeDelta)}`} kcal
                </Text>
              </Text>
            ) : (
              <Text style={styles.detailText}>
                當日尚無飲食記錄
                {activeDay.workoutBonus > 0
                  ? `（當日目標已提升至 ${activeDay.effectiveTarget} kcal）`
                  : ''}
              </Text>
            )}
          </View>
          {activeDay.calories > 0 && activeBurn !== null && activeDeficit !== null && (
            <Text style={styles.detailBurnSub}>
              當日總消耗 {activeBurn} kcal
              {activeDay.workoutCalories > 0 ? `（運動 ${activeDay.workoutCalories} kcal）` : ''} ·{' '}
              {activeDeficit >= 0 ? `當日熱量缺口 -${activeDeficit}` : `當日盈餘 +${Math.abs(activeDeficit)}`}{' '}
              kcal · 蛋白 {activeDay.protein}g
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      marginTop: 10,
      marginBottom: 8,
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 10,
      gap: 6,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    subTitle: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    legendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    capSample: {
      width: 10,
      height: 2.5,
      borderRadius: 2,
    },
    legendText: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textMuted,
    },
    svgWrap: {
      position: 'relative',
      width: '100%',
      height: 160,
    },
    touchOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
    },
    detailStrip: {
      backgroundColor: colors.surface,
      borderRadius: Radius.sm,
      paddingHorizontal: 10,
      paddingVertical: 7,
      gap: 3,
    },
    detailTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    detailBurnSub: {
      fontSize: 10.5,
      fontWeight: '600',
      color: colors.textMuted,
      textAlign: 'right',
    },
    detailDate: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    detailText: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
  });
