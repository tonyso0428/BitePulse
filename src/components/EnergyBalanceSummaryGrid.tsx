import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DateRangeStats } from '@/src/db/database';
import {
  buildRangeDetailMetrics,
  formatRangeLabel,
  StatsRangePreset,
} from '@/src/domain/rangeStatsMetrics';
import { PeriodEnergyBalanceSummary } from '@/src/services/tdee';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { hapticSelection } from '@/src/utils/haptics';

type MetricMode = 'avg' | 'total';

interface EnergyBalanceSummaryGridProps {
  rangeStats: DateRangeStats;
  periodEnergy: PeriodEnergyBalanceSummary;
  rangePreset: StatsRangePreset;
  proteinTarget: number;
  workoutCalorieRatio: number;
}

export function EnergyBalanceSummaryGrid({
  rangeStats,
  periodEnergy,
  rangePreset,
  proteinTarget,
  workoutCalorieRatio,
}: EnergyBalanceSummaryGridProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [metricMode, setMetricMode] = useState<MetricMode>('avg');
  const [expanded, setExpanded] = useState(false);

  const rangeLabel = formatRangeLabel(rangePreset, periodEnergy.calendarDays);
  const isTotalDeficit = periodEnergy.totalDeficitCalories >= 0;
  const isAvgDeficit = periodEnergy.avgDailyDeficitCalories >= 0;
  const isAvgOnDynamicTarget =
    periodEnergy.loggedDays === 0 ||
    periodEnergy.avgIntakeCalories <= Math.round(periodEnergy.avgDynamicTargetCalories * 1.03);
  const proteinPct = Math.round((rangeStats.avgProtein / Math.max(1, proteinTarget)) * 100);
  const onTargetPct =
    periodEnergy.loggedDays > 0
      ? Math.round((periodEnergy.onTargetDays / periodEnergy.loggedDays) * 100)
      : 0;

  const details = useMemo(
    () =>
      buildRangeDetailMetrics({
        dailyBreakdown: rangeStats.dailyBreakdown,
        calendarDays: periodEnergy.calendarDays,
        loggedDays: periodEnergy.loggedDays,
        baseTdeeCalories: periodEnergy.baseTdeeCalories,
        avgDynamicTargetCalories: periodEnergy.avgDynamicTargetCalories,
        workoutDays: rangeStats.workoutDays,
        totalWorkoutCalories: rangeStats.totalWorkoutCalories,
      }),
    [rangeStats, periodEnergy]
  );

  const isTotalMode = metricMode === 'total';
  const deficitPositive = isTotalMode ? isTotalDeficit : isAvgDeficit;
  const deficitVal = isTotalMode
    ? Math.abs(periodEnergy.totalDeficitCalories)
    : Math.abs(periodEnergy.avgDailyDeficitCalories);

  return (
    <View style={styles.wrapper}>
      {/* 跟隨所選區間動態調整的熱量總缺口重點看板 */}
      <View style={[styles.deficitHero, !isTotalDeficit && styles.deficitHeroSurplus]}>
        <View style={styles.deficitHeroTop}>
          <View style={styles.deficitTitleRow}>
            <Ionicons
              name={isTotalDeficit ? 'trending-down' : 'trending-up'}
              size={18}
              color={isTotalDeficit ? colors.primaryDark : colors.accent}
            />
            <Text style={styles.deficitHeroTitle}>
              {rangeLabel}熱量總{isTotalDeficit ? '缺口' : '盈餘'}
            </Text>
          </View>
          {periodEnergy.loggedDays > 0 && (
            <View style={styles.fatPill}>
              <Text style={[styles.fatPillText, !isTotalDeficit && { color: colors.accent }]}>
                ≈ {isTotalDeficit ? '減去' : '增加'}{' '}
                {Math.abs(periodEnergy.estimatedFatDeltaKg).toFixed(2)} kg 脂肪
              </Text>
            </View>
          )}
        </View>

        <View style={styles.deficitHeroMain}>
          <Text
            style={[
              styles.deficitHeroValue,
              { color: isTotalDeficit ? colors.primaryDark : colors.accent },
            ]}
          >
            {periodEnergy.loggedDays === 0
              ? '尚無飲食記錄'
              : `${isTotalDeficit ? '-' : '+'}${Math.abs(
                  periodEnergy.totalDeficitCalories
                ).toLocaleString()} kcal`}
          </Text>
          {periodEnergy.loggedDays > 0 && (
            <Text style={styles.deficitHeroSub}>
              統計 {periodEnergy.loggedDays}/{periodEnergy.calendarDays} 天完整收支（總消耗{' '}
              {periodEnergy.totalBurnCalories.toLocaleString()} − 總攝入{' '}
              {periodEnergy.totalIntakeCalories.toLocaleString()} kcal）
            </Text>
          )}
        </View>

        {periodEnergy.overBaseButSavedByWorkoutDays > 0 && (
          <Text style={styles.workoutSavedHint}>
            ✨ 有 {periodEnergy.overBaseButSavedByWorkoutDays} 天攝入高於基礎目標{' '}
            {periodEnergy.baseTargetCalories} kcal，計入當日運動消耗後仍順利達標！
          </Text>
        )}
      </View>

      {/* 日均 / 區間總計 一鍵切換欄 */}
      <View style={styles.modeBar}>
        <Text style={styles.modeBarCaption}>
          {rangeLabel}數據檢視（有效記錄 {rangeStats.loggedDays} 天）
        </Text>
        <View style={styles.modeToggle}>
          {([
            { id: 'avg', label: '日均' },
            { id: 'total', label: '區間總計' },
          ] as const).map((opt) => {
            const active = metricMode === opt.id;
            return (
              <Pressable
                key={opt.id}
                style={[styles.modePill, active && styles.modePillActive]}
                onPress={() => {
                  hapticSelection();
                  setMetricMode(opt.id);
                }}
              >
                <Text style={[styles.modePillText, active && styles.modePillTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 核心收支與營養 2x3 網格（支援日均 / 區間總計即時切換） */}
      <View style={styles.statsGrid}>
        <View style={styles.statTile}>
          <View style={styles.tileHeaderRow}>
            <Text style={styles.statTileLabel}>{isTotalMode ? '區間總攝入' : '日均攝入熱量'}</Text>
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
          <Text style={styles.statTileValue}>
            {(isTotalMode ? periodEnergy.totalIntakeCalories : rangeStats.avgCalories).toLocaleString()} kcal
          </Text>
          <Text style={styles.statTileHint}>
            {isTotalMode
              ? `動態目標合計 ${details.totalDynamicTarget.toLocaleString()} kcal`
              : `含運動目標 ${periodEnergy.avgDynamicTargetCalories} · 達標 ${periodEnergy.onTargetDays}/${periodEnergy.loggedDays}天`}
          </Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>
            {isTotalMode ? '區間總消耗（含運動）' : '日均消耗量（含運動）'}
          </Text>
          <Text style={[styles.statTileValue, { color: colors.primaryDark }]}>
            {(isTotalMode
              ? periodEnergy.totalBurnCalories
              : periodEnergy.avgDailyBurnCalories
            ).toLocaleString()}{' '}
            kcal
          </Text>
          <Text style={styles.statTileHint}>
            {isTotalMode
              ? `基礎 ${details.totalBaseTdee.toLocaleString()} + 運動 ${rangeStats.totalWorkoutCalories.toLocaleString()}`
              : `基礎 ${periodEnergy.baseTdeeCalories} + 運動 ${periodEnergy.avgWorkoutCalories} kcal`}
          </Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>
            {isTotalMode
              ? deficitPositive
                ? '區間熱量總缺口'
                : '區間熱量總盈餘'
              : deficitPositive
              ? '日均熱量缺口'
              : '日均熱量盈餘'}
          </Text>
          <Text
            style={[
              styles.statTileValue,
              { color: deficitPositive ? colors.primaryDark : colors.accent },
            ]}
          >
            {periodEnergy.loggedDays === 0
              ? '--'
              : `${deficitPositive ? '-' : '+'}${deficitVal.toLocaleString()} kcal`}
          </Text>
          <Text style={styles.statTileHint}>
            {isTotalMode ? '區間總消耗 − 區間總攝入' : '日均總消耗 − 日均總攝入'}
          </Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>{isTotalMode ? '區間總蛋白質' : '日均蛋白質'}</Text>
          <Text style={[styles.statTileValue, { color: colors.protein }]}>
            {(isTotalMode ? details.totalProtein : rangeStats.avgProtein).toLocaleString()} g
          </Text>
          <Text style={styles.statTileHint}>
            {isTotalMode
              ? `日均 ${rangeStats.avgProtein}g（達成 ${proteinPct}%）`
              : `目標 ${proteinTarget}g（達成 ${proteinPct}%）`}
          </Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>{isTotalMode ? '區間總纖維 / 總糖' : '日均纖維 / 糖'}</Text>
          <Text style={styles.statTileValue}>
            {isTotalMode
              ? `${details.totalFiber}g / ${details.totalSugar}g`
              : `${rangeStats.avgFiber}g / ${rangeStats.avgSugar}g`}
          </Text>
          <Text style={styles.statTileHint}>高糖天數 {rangeStats.highSugarDays} 天（&gt;50g）</Text>
        </View>

        <View style={styles.statTile}>
          <Text style={styles.statTileLabel}>{isTotalMode ? '區間總鈉 · 高鈉天數' : '日均鈉 · 高鈉天數'}</Text>
          <Text
            style={[
              styles.statTileValue,
              rangeStats.highSodiumDays > 0 && { color: colors.danger },
            ]}
          >
            {(isTotalMode ? details.totalSodium : rangeStats.avgSodium).toLocaleString()}mg ·{' '}
            {rangeStats.highSodiumDays}天
          </Text>
          <Text style={styles.statTileHint}>
            {isTotalMode ? `日均 ${rangeStats.avgSodium}mg` : '建議上限 2000mg / 日'}
          </Text>
        </View>
      </View>

      {/* 查看更多數據 展開 / 收起按鈕 */}
      <Pressable
        style={styles.expandBtn}
        onPress={() => {
          hapticSelection();
          setExpanded((v) => !v);
        }}
      >
        <Text style={styles.expandBtnText}>
          {expanded ? '收起更多數據' : '查看更多數據（運動量・宏量佔比・高低攝入日）'}
        </Text>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={colors.primaryDark}
        />
      </Pressable>

      {/* 展開後的進階數據面板 */}
      {expanded && (
        <View style={styles.morePanel}>
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statTileLabel}>區間運動量</Text>
              <Text style={[styles.statTileValue, { color: colors.accent }]}>
                {rangeStats.totalWorkoutCalories.toLocaleString()} kcal
              </Text>
              <Text style={styles.statTileHint}>
                運動 {rangeStats.workoutDays}/{periodEnergy.calendarDays} 天 · 運動日均{' '}
                {details.avgWorkoutOnWorkoutDays} kcal
              </Text>
            </View>

            <View style={styles.statTile}>
              <Text style={styles.statTileLabel}>日均攝入 vs 達標率</Text>
              <Text style={styles.statTileValue}>
                {rangeStats.avgCalories.toLocaleString()} kcal · {onTargetPct}%
              </Text>
              <Text style={styles.statTileHint}>
                動態達標 {periodEnergy.onTargetDays}/{periodEnergy.loggedDays} 天（運動計入{' '}
                {Math.round(workoutCalorieRatio * 100)}%）
              </Text>
            </View>

            <View style={styles.statTile}>
              <Text style={styles.statTileLabel}>{isTotalMode ? '區間總碳水' : '日均碳水'}</Text>
              <Text style={[styles.statTileValue, { color: colors.carbs }]}>
                {(isTotalMode ? details.totalCarbs : rangeStats.avgCarbs).toLocaleString()} g
              </Text>
              <Text style={styles.statTileHint}>佔總攝入熱量 {details.macroPct.carbs}%</Text>
            </View>

            <View style={styles.statTile}>
              <Text style={styles.statTileLabel}>{isTotalMode ? '區間總脂肪' : '日均脂肪'}</Text>
              <Text style={[styles.statTileValue, { color: colors.fat }]}>
                {(isTotalMode ? details.totalFat : rangeStats.avgFat).toLocaleString()} g
              </Text>
              <Text style={styles.statTileHint}>佔總攝入熱量 {details.macroPct.fat}%</Text>
            </View>
          </View>

          <View style={styles.moreFooterBox}>
            <Text style={styles.moreFooterLine}>
              宏量熱量佔比：蛋白 {details.macroPct.protein}% · 碳水 {details.macroPct.carbs}% · 脂肪{' '}
              {details.macroPct.fat}%
            </Text>
            {details.highestIntakeDay && details.lowestIntakeDay && (
              <Text style={styles.moreFooterLine}>
                最高攝入：{details.highestIntakeDay.log_date.slice(5)}（
                {details.highestIntakeDay.calories.toLocaleString()} kcal） · 最低：
                {details.lowestIntakeDay.log_date.slice(5)}（
                {details.lowestIntakeDay.calories.toLocaleString()} kcal）
              </Text>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: { gap: 10, marginBottom: Spacing.md },
    deficitHero: {
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: colors.primary,
      padding: 12,
      gap: 6,
    },
    deficitHeroSurplus: { backgroundColor: colors.accentLight, borderColor: colors.accentBorder },
    deficitHeroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
    deficitTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    deficitHeroTitle: { fontSize: 13, fontWeight: '800', color: colors.textPrimary },
    fatPill: { backgroundColor: colors.surface, paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.full },
    fatPillText: { fontSize: 11, fontWeight: '800', color: colors.primaryDark },
    deficitHeroMain: { gap: 2 },
    deficitHeroValue: { fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
    deficitHeroSub: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
    workoutSavedHint: { fontSize: 11, color: colors.primaryDark, fontWeight: '600', lineHeight: 16 },
    modeBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    modeBarCaption: { flex: 1, fontSize: 11.5, fontWeight: '700', color: colors.textSecondary },
    modeToggle: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.full,
      padding: 3,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    modePill: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: Radius.full },
    modePillActive: { backgroundColor: colors.primary },
    modePillText: { fontSize: 11.5, fontWeight: '700', color: colors.textSecondary },
    modePillTextActive: { color: colors.textInverse },
    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    statTile: { width: '48%', backgroundColor: colors.surfaceMuted, borderRadius: Radius.md, padding: 10 },
    tileHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
    miniStatusTag: { fontSize: 10, fontWeight: '800' },
    statTileLabel: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
    statTileValue: { fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginTop: 4, fontVariant: ['tabular-nums'] },
    statTileHint: { fontSize: 10, color: colors.textMuted, marginTop: 3, fontWeight: '600' },
    expandBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 9,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    expandBtnText: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },
    morePanel: { gap: 8 },
    moreFooterBox: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 10,
      gap: 4,
    },
    moreFooterLine: { fontSize: 11, color: colors.textSecondary, fontWeight: '600', lineHeight: 16 },
  });
