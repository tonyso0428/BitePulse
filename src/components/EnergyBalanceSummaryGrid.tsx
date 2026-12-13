import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DateRangeStats } from '@/src/db/database';
import { PeriodEnergyBalanceSummary } from '@/src/services/tdee';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';

interface EnergyBalanceSummaryGridProps {
  rangeStats: DateRangeStats;
  periodEnergy: PeriodEnergyBalanceSummary;
  weeklyEnergy: PeriodEnergyBalanceSummary;
  isWeeklyPreset: boolean;
  proteinTarget: number;
  workoutCalorieRatio: number;
}

export function EnergyBalanceSummaryGrid({
  rangeStats,
  periodEnergy,
  weeklyEnergy,
  isWeeklyPreset,
  proteinTarget,
  workoutCalorieRatio,
}: EnergyBalanceSummaryGridProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const primaryTotalEnergy = isWeeklyPreset ? periodEnergy : weeklyEnergy;
  const isWeeklyDeficit = primaryTotalEnergy.totalDeficitCalories >= 0;
  const isAvgDeficit = periodEnergy.avgDailyDeficitCalories >= 0;
  const isAvgOnDynamicTarget =
    periodEnergy.loggedDays === 0 ||
    periodEnergy.avgIntakeCalories <= Math.round(periodEnergy.avgDynamicTargetCalories * 1.03);
  const proteinPct = Math.round((rangeStats.avgProtein / Math.max(1, proteinTarget)) * 100);

  return (
    <View style={styles.wrapper}>
      {/* 本週 / 區間累計總熱量缺口重點看板 */}
      <View style={[styles.deficitHero, !isWeeklyDeficit && styles.deficitHeroSurplus]}>
        <View style={styles.deficitHeroTop}>
          <View style={styles.deficitTitleRow}>
            <Ionicons
              name={isWeeklyDeficit ? 'trending-down' : 'trending-up'}
              size={18}
              color={isWeeklyDeficit ? colors.primaryDark : colors.accent}
            />
            <Text style={styles.deficitHeroTitle}>
              本週（近 7 天）熱量總{isWeeklyDeficit ? '缺口' : '盈餘'}
            </Text>
          </View>
          {primaryTotalEnergy.loggedDays > 0 && (
            <View
              style={[
                styles.fatPill,
                !isWeeklyDeficit && { backgroundColor: colors.surface },
              ]}
            >
              <Text
                style={[
                  styles.fatPillText,
                  !isWeeklyDeficit && { color: colors.accent },
                ]}
              >
                ≈ {isWeeklyDeficit ? '減去' : '增加'}{' '}
                {Math.abs(primaryTotalEnergy.estimatedFatDeltaKg).toFixed(2)} kg 脂肪
              </Text>
            </View>
          )}
        </View>

        <View style={styles.deficitHeroMain}>
          <Text
            style={[
              styles.deficitHeroValue,
              { color: isWeeklyDeficit ? colors.primaryDark : colors.accent },
            ]}
          >
            {primaryTotalEnergy.loggedDays === 0
              ? '尚無飲食記錄'
              : `${isWeeklyDeficit ? '-' : '+'}${Math.abs(
                  primaryTotalEnergy.totalDeficitCalories
                ).toLocaleString()} kcal`}
          </Text>
          {primaryTotalEnergy.loggedDays > 0 && (
            <Text style={styles.deficitHeroSub}>
              統計 {primaryTotalEnergy.loggedDays} 天完整收支（總消耗{' '}
              {primaryTotalEnergy.totalBurnCalories.toLocaleString()} − 總攝入{' '}
              {primaryTotalEnergy.totalIntakeCalories.toLocaleString()} kcal）
            </Text>
          )}
        </View>

        {!isWeeklyPreset && periodEnergy.loggedDays > 0 && (
          <View style={styles.periodSubDivider}>
            <Text style={styles.periodSubText}>
              所選區間（{periodEnergy.loggedDays} 天）累計
              {periodEnergy.totalDeficitCalories >= 0 ? '總缺口 ' : '總盈餘 +'}
              {Math.abs(periodEnergy.totalDeficitCalories).toLocaleString()} kcal（≈{' '}
              {Math.abs(periodEnergy.estimatedFatDeltaKg).toFixed(2)} kg 脂肪）
            </Text>
          </View>
        )}

        {periodEnergy.overBaseButSavedByWorkoutDays > 0 && (
          <Text style={styles.workoutSavedHint}>
            ✨ 有 {periodEnergy.overBaseButSavedByWorkoutDays} 天攝入高於基礎目標{' '}
            {periodEnergy.baseTargetCalories} kcal，計入當日運動消耗後仍順利達標！
          </Text>
        )}
      </View>

      {/* 核心收支與營養 2x3 網格 */}
      <View style={styles.statsGrid}>
        <View style={styles.statTile}>
          <View style={styles.tileHeaderRow}>
            <Text style={styles.statTileLabel}>日均熱量 ({rangeStats.loggedDays}天)</Text>
            {periodEnergy.loggedDays > 0 && (
              <Text
                style={[
                  styles.miniStatusTag,
                  { color: isAvgOnDynamicTarget ? colors.primaryDark : colors.accent },
                ]}
              >
                {isAvgOnDynamicTarget ? '動態達標' : '略超配額'}
              </Text>
            )}
          </View>
          <Text style={styles.statTileValue}>{rangeStats.avgCalories} kcal</Text>
          <Text style={styles.statTileHint}>
            含運動目標 {periodEnergy.avgDynamicTargetCalories} · 達標 {periodEnergy.onTargetDays}/
            {periodEnergy.loggedDays}天
          </Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>日均消耗量（含運動）</Text>
          <Text style={[styles.statTileValue, { color: colors.primaryDark }]}>
            {periodEnergy.avgDailyBurnCalories} kcal
          </Text>
          <Text style={styles.statTileHint}>
            基礎 {periodEnergy.baseTdeeCalories} + 運動 {periodEnergy.avgWorkoutCalories} kcal
          </Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>
            {isAvgDeficit ? '日均熱量缺口' : '日均熱量盈餘'}
          </Text>
          <Text
            style={[
              styles.statTileValue,
              { color: isAvgDeficit ? colors.primaryDark : colors.accent },
            ]}
          >
            {periodEnergy.loggedDays === 0
              ? '--'
              : `${isAvgDeficit ? '-' : '+'}${Math.abs(periodEnergy.avgDailyDeficitCalories)} kcal`}
          </Text>
          <Text style={styles.statTileHint}>日均總消耗 − 日均總攝入</Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>日均蛋白質</Text>
          <Text style={[styles.statTileValue, { color: colors.protein }]}>
            {rangeStats.avgProtein} g
          </Text>
          <Text style={styles.statTileHint}>
            目標 {proteinTarget}g（達成 {proteinPct}%）
          </Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>日均纖維 / 糖</Text>
          <Text style={styles.statTileValue}>
            {rangeStats.avgFiber}g / {rangeStats.avgSugar}g
          </Text>
          <Text style={styles.statTileHint}>高糖天數 {rangeStats.highSugarDays} 天</Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>日均鈉 · 高鈉天數</Text>
          <Text
            style={[
              styles.statTileValue,
              rangeStats.highSodiumDays > 0 && { color: colors.danger },
            ]}
          >
            {rangeStats.avgSodium}mg · {rangeStats.highSodiumDays}天
          </Text>
          <Text style={styles.statTileHint}>建議上限 2000mg / 日</Text>
        </View>

        <View style={styles.statTileFull}>
          <Text style={styles.statTileLabel}>
            區間運動累計：{rangeStats.workoutDays} 天 · 共消耗 {rangeStats.totalWorkoutCalories} kcal（按{' '}
            {Math.round(workoutCalorieRatio * 100)}% 自動計入每日可攝入目標）
          </Text>
        </View>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      gap: 10,
      marginBottom: Spacing.md,
    },
    deficitHero: {
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: colors.primary,
      padding: 12,
      gap: 6,
    },
    deficitHeroSurplus: {
      backgroundColor: colors.accentLight,
      borderColor: colors.accentBorder,
    },
    deficitHeroTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 6,
    },
    deficitTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    deficitHeroTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    fatPill: {
      backgroundColor: colors.surface,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    fatPillText: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.primaryDark,
    },
    deficitHeroMain: {
      gap: 2,
    },
    deficitHeroValue: {
      fontSize: 22,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    deficitHeroSub: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    periodSubDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      paddingTop: 6,
      marginTop: 2,
    },
    periodSubText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    workoutSavedHint: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      marginTop: 2,
    },
    statsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    statTile: {
      width: '48.5%',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 10,
    },
    tileHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 4,
    },
    miniStatusTag: {
      fontSize: 10,
      fontWeight: '800',
    },
    statTileFull: {
      width: '100%',
      backgroundColor: colors.accentLight,
      borderRadius: Radius.md,
      padding: 10,
    },
    statTileLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    statTileValue: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 4,
      fontVariant: ['tabular-nums'],
    },
    statTileHint: {
      fontSize: 10,
      fontWeight: '500',
      color: colors.textMuted,
      marginTop: 3,
    },
  });
