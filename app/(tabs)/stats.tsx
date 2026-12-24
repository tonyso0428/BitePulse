import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CalorieBarChart } from '@/src/components/CalorieBarChart';
import { Card } from '@/src/components/Card';
import { EnergyBalanceSummaryGrid } from '@/src/components/EnergyBalanceSummaryGrid';
import { StatsAiMiniChat } from '@/src/components/StatsAiMiniChat';
import { WeightTrendChart } from '@/src/components/WeightTrendChart';
import { DailyAggregate, DateRangeStats, getDateRangeStats } from '@/src/db/database';
import {
  isValidBodyFatPct,
  MAX_VALID_BODY_FAT_PCT,
  MIN_VALID_BODY_FAT_PCT,
} from '@/src/domain/bodyMetrics';
import { getActiveBmrFormula } from '@/src/domain/metabolism';
import { generatePeriodCoachingUnified, hasConfiguredAIKey } from '@/src/services/ai';
import { exportRecordsToExcel } from '@/src/services/excelExport';
import {
  calculateAdaptiveTDEE,
  calculateDailyTargets,
  calculateGoalProgressForecast,
  calculatePeriodEnergyBalance,
  calculateWeightMovingAverage,
} from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { formatDateISO, shiftDateISO } from '@/src/utils/date';

type RangePreset = '7d' | '14d' | '30d' | 'custom';

export default function StatsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const weightLogs = useAppStore((s) => s.weightLogs);
  const logWeight = useAppStore((s) => s.logWeight);
  const removeWeightLog = useAppStore((s) => s.removeWeightLog);

  const [weightInput, setWeightInput] = useState('');
  const [bodyFatInput, setBodyFatInput] = useState('');

  // 自定义日期区间状态
  const todayISO = formatDateISO();
  const [preset, setPreset] = useState<RangePreset>('7d');
  const [startDate, setStartDate] = useState(shiftDateISO(todayISO, -6));
  const [endDate, setEndDate] = useState(todayISO);
  const [rangeStats, setRangeStats] = useState<DateRangeStats | null>(null);
  const [recent28Breakdown, setRecent28Breakdown] = useState<DailyAggregate[]>([]);

  // AI 周期复盘状态
  const [coachingLoading, setCoachingLoading] = useState(false);
  const [coachingText, setCoachingText] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const trendPoints = useMemo(() => calculateWeightMovingAverage(weightLogs), [weightLogs]);
  const latestTrend = trendPoints.length > 0 ? trendPoints[trendPoints.length - 1] : null;

  const targets = useMemo(() => {
    if (!profile) return null;
    return calculateDailyTargets(profile, 0);
  }, [profile]);

  const workoutRatio = profile?.workout_calorie_ratio ?? 0.8;

  const periodEnergy = useMemo(() => {
    if (!rangeStats || !targets) return null;
    return calculatePeriodEnergyBalance({
      dailyBreakdown: rangeStats.dailyBreakdown,
      startDate,
      endDate,
      baseTargetCalories: targets.base_calories,
      baseTdeeCalories: targets.tdee,
      workoutCalorieRatio: workoutRatio,
    });
  }, [rangeStats, targets, startDate, endDate, workoutRatio]);

  // 本地 0 延遲智能一句話身體總結（對標 Oura / MacroFactor，計入運動配額）
  const localInsight = useMemo(() => {
    if (!rangeStats || !targets || !periodEnergy) return null;
    const parts: string[] = [];
    if (rangeStats.loggedDays > 0) {
      parts.push(
        `熱量動態達標 ${periodEnergy.onTargetDays}/${periodEnergy.loggedDays} 天（已計入運動配額）`
      );
      if (periodEnergy.avgDailyDeficitCalories > 0) {
        parts.push(`日均缺口 ${periodEnergy.avgDailyDeficitCalories} kcal`);
      }
      const proteinPct = Math.round((rangeStats.avgProtein / Math.max(1, targets.protein)) * 100);
      parts.push(`蛋白質達成 ${proteinPct}%`);
      if (rangeStats.highSodiumDays > 0) {
        parts.push(`${rangeStats.highSodiumDays} 天鈉偏高`);
      }
    }
    const rangeTrend = trendPoints.filter(
      (pt) => pt.log_date >= startDate && pt.log_date <= endDate
    );
    if (rangeTrend.length >= 2) {
      const firstAvg = rangeTrend[0].moving_avg_7d;
      const lastAvg = rangeTrend[rangeTrend.length - 1].moving_avg_7d;
      const delta = Math.round((lastAvg - firstAvg) * 10) / 10;
      if (delta < 0) parts.push(`7 日均線下降 ${Math.abs(delta)} kg`);
      else if (delta > 0) parts.push(`7 日均線上升 +${delta} kg`);
    }
    if (parts.length === 0) return '持續記錄飲食與體重 3 天以上，這裡會自動生成你的本週身體洞察。';
    return `區間洞察：${parts.join('，')}。`;
  }, [rangeStats, targets, periodEnergy, trendPoints, startDate, endDate]);

  const loadRangeStats = useCallback(async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return;
    }
    const now = formatDateISO();
    const [stats, recent28] = await Promise.all([
      getDateRangeStats(startDate, endDate),
      getDateRangeStats(shiftDateISO(now, -27), now),
    ]);
    setRangeStats(stats);
    setRecent28Breakdown(recent28.dailyBreakdown);
  }, [startDate, endDate]);

  const adaptiveTdee = useMemo(() => {
    if (!targets) return null;
    return calculateAdaptiveTDEE({
      dailyIntakeRows: recent28Breakdown.map((d) => ({
        log_date: d.log_date,
        calories: d.calories,
      })),
      weightTrend: trendPoints,
      formulaTdee: targets.tdee,
      windowEndDate: formatDateISO(),
    });
  }, [recent28Breakdown, trendPoints, targets]);

  const goalForecast = useMemo(() => {
    if (!profile || !targets) return null;
    const effectiveBurnTdee = adaptiveTdee?.ready
      ? adaptiveTdee.estimatedTdee
      : periodEnergy && periodEnergy.loggedDays > 0
      ? periodEnergy.avgDailyBurnCalories
      : targets.tdee;
    return calculateGoalProgressForecast({
      profile,
      weightTrend: trendPoints,
      tdee: effectiveBurnTdee,
      avgDailyCalories: rangeStats?.avgCalories,
      loggedDays: rangeStats?.loggedDays ?? 0,
    });
  }, [profile, targets, trendPoints, adaptiveTdee, periodEnergy, rangeStats]);

  useEffect(() => {
    loadRangeStats();
  }, [loadRangeStats]);

  useFocusEffect(
    useCallback(() => {
      loadRangeStats();
    }, [loadRangeStats])
  );

  const handleSelectPreset = (next: RangePreset) => {
    setPreset(next);
    const now = formatDateISO();
    if (next === '7d') {
      setStartDate(shiftDateISO(now, -6));
      setEndDate(now);
    } else if (next === '14d') {
      setStartDate(shiftDateISO(now, -13));
      setEndDate(now);
    } else if (next === '30d') {
      setStartDate(shiftDateISO(now, -29));
      setEndDate(now);
    }
  };

  const handleSaveWeight = async () => {
    const val = Number(weightInput);
    if (!Number.isFinite(val) || val < 25 || val > 250) {
      Alert.alert('數值無效', '請輸入合理體重（25–250 kg）');
      return;
    }

    const rawBf = bodyFatInput.trim();
    let explicitBf: number | undefined = undefined;
    if (rawBf !== '') {
      const parsedBf = Number(rawBf);
      if (!isValidBodyFatPct(parsedBf)) {
        Alert.alert(
          '體脂率數值無效',
          `請輸入 ${MIN_VALID_BODY_FAT_PCT}% – ${MAX_VALID_BODY_FAT_PCT}% 之間的體脂率，或留空以保留現有體脂設定。`
        );
        return;
      }
      explicitBf = Math.round(parsedBf * 10) / 10;
    }

    await logWeight(val, explicitBf);
    setWeightInput('');
    setBodyFatInput('');
  };

  const handleDeleteWeightLog = (id: string, logDate: string, weightKg: number) => {
    Alert.alert(
      '刪除體重記錄',
      `確定要刪除 ${logDate}（${weightKg.toFixed(1)} kg）的記錄嗎？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '刪除',
          style: 'destructive',
          onPress: () => {
            removeWeightLog(id);
          },
        },
      ]
    );
  };

  const handleExportRangeExcel = async () => {
    setExportingExcel(true);
    try {
      await exportRecordsToExcel({
        startDate,
        endDate,
        label: `${startDate}_to_${endDate}`,
      });
    } catch (err) {
      Alert.alert(
        '匯出 Excel 失敗',
        err instanceof Error ? err.message : '無法產生 .xlsx 檔案，請重試。'
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const handleGenerateCoaching = async () => {
    if (!profile || !targets || !rangeStats) return;
    if (!hasConfiguredAIKey(profile)) {
      Alert.alert(
        '尚未設定 AI API Key',
        '請先前往「設定」頁選擇阿里雲百煉（通義千問）並貼上 API Key，即可啟用 AI 週期復盤建議。'
      );
      return;
    }

    setCoachingLoading(true);
    try {
      const st = useAppStore.getState();
      const advice = await generatePeriodCoachingUnified({
        profile,
        targets,
        rangeStats,
        weightTrend: trendPoints,
        language: profile.language,
        modelSelection: st.aiModelSelection,
        exhaustedModels: st.exhaustedAiModels,
        onModelExhausted: st.markAiModelExhausted,
      });
      setCoachingText(advice);
    } catch (err) {
      Alert.alert(
        '生成建議失敗',
        err instanceof Error ? err.message : '請檢查網絡連線與 AI API Key 是否有效。'
      );
    } finally {
      setCoachingLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>{t('stats.title')}</Text>

        {/* 本週智能一句話洞察橫幅（0 延遲本地規則引擎） */}
        {localInsight && (
          <View style={styles.insightBanner}>
            <Ionicons name="sparkles" size={16} color={colors.primary} />
            <Text style={styles.insightBannerText}>{localInsight}</Text>
          </View>
        )}

        {/* 三指标概览 */}
        <View style={styles.metricGrid}>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>{t('stats.currentWeight')}</Text>
            <Text style={styles.metricValue}>
              {profile ? `${profile.current_weight_kg} kg` : '--'}
            </Text>
          </Card>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>{t('stats.movingAvg')}</Text>
            <Text style={[styles.metricValue, { color: colors.primaryDark }]}>
              {latestTrend ? `${latestTrend.moving_avg_7d} kg` : '--'}
            </Text>
          </Card>
          <Card style={styles.metricCard}>
            <Text style={styles.metricLabel}>{t('stats.targetWeight')}</Text>
            <Text style={styles.metricValue}>
              {profile ? `${profile.target_weight_kg} kg` : '--'}
            </Text>
          </Card>
        </View>

        {/* 減脂 / 增肌進度條 + 預計達標日期預測卡 */}
        {goalForecast && (
          <Card style={styles.sectionCard}>
            <View style={styles.adaptiveHeader}>
              <Text style={styles.cardTitle}>
                {goalForecast.isCutDirection ? '🎯 減脂進度與達標預測' : '🎯 體重目標進度預測'}
              </Text>
              <View style={styles.adaptiveBadge}>
                <Text style={styles.adaptiveBadgeText}>
                  {goalForecast.isAchieved
                    ? '已達標 🎉'
                    : `${Math.round(goalForecast.progressRatio * 100)}%`}
                </Text>
              </View>
            </View>

            <View style={styles.goalProgressRow}>
              <Text style={styles.goalProgressLabel}>起點 {goalForecast.startWeightKg} kg</Text>
              <Text style={styles.goalProgressCurrent}>
                目前 {goalForecast.currentWeightKg} kg
              </Text>
              <Text style={styles.goalProgressLabel}>目標 {goalForecast.targetWeightKg} kg</Text>
            </View>

            <View style={styles.goalProgressTrack}>
              <View
                style={[
                  styles.goalProgressFill,
                  { width: `${Math.max(4, Math.round(goalForecast.progressRatio * 100))}%` },
                ]}
              />
            </View>

            {goalForecast.isAchieved ? (
              <Text style={styles.goalForecastHighlight}>{goalForecast.basisNote}</Text>
            ) : (
              <>
                <View style={styles.goalForecastStats}>
                  <View style={styles.goalStatBox}>
                    <Text style={styles.statTileLabel}>
                      {goalForecast.isCutDirection ? '累計已減 / 剩餘' : '累計已增 / 剩餘'}
                    </Text>
                    <Text style={styles.goalStatValue}>
                      {goalForecast.movedKg >= 0 ? `${goalForecast.movedKg}` : '0'} kg / 還差{' '}
                      {goalForecast.remainingKg} kg
                    </Text>
                  </View>
                  <View style={[styles.goalStatBox, { alignItems: 'flex-end' }]}>
                    <Text style={styles.statTileLabel}>預計達標日期</Text>
                    <Text style={[styles.goalStatValue, { color: colors.primaryDark }]}>
                      {goalForecast.estimatedDateStr}
                    </Text>
                  </View>
                </View>
                <Text style={styles.emptyText}>
                  約剩 {goalForecast.estimatedDays} 天 · {goalForecast.basisNote}
                </Text>
              </>
            )}
          </Card>
        )}

        {/* 自适应真实 TDEE 卡片（对标 MacroFactor） */}
        {adaptiveTdee && (
          <Card style={styles.sectionCard}>
            <View style={styles.adaptiveHeader}>
              <Text style={styles.cardTitle}>自適應真實 TDEE</Text>
              <View style={styles.adaptiveBadge}>
                <Text style={styles.adaptiveBadgeText}>
                  {adaptiveTdee.ready ? '已校準' : '累積數據中'}
                </Text>
              </View>
            </View>
            <View style={styles.adaptiveRow}>
              <View>
                <Text style={styles.statTileLabel}>反推真實消耗</Text>
                <Text style={styles.adaptiveValue}>{adaptiveTdee.estimatedTdee} kcal</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.statTileLabel}>公式估算對比</Text>
                <Text style={styles.adaptiveCompare}>
                  {adaptiveTdee.formulaTdee} kcal (
                  {adaptiveTdee.deltaFromFormula >= 0 ? '+' : ''}
                  {adaptiveTdee.deltaFromFormula})
                </Text>
              </View>
            </View>
            <Text style={styles.emptyText}>{adaptiveTdee.reason}</Text>
          </Card>
        )}

        {/* 自由日期区间统计 + AI 周期复盘 */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>自由區間復盤統計</Text>
          <View style={styles.presetRow}>
            {[
              { id: '7d' as RangePreset, label: '近 7 天' },
              { id: '14d' as RangePreset, label: '近 14 天' },
              { id: '30d' as RangePreset, label: '近 30 天' },
              { id: 'custom' as RangePreset, label: '自訂區間' },
            ].map((item) => {
              const active = preset === item.id;
              return (
                <Pressable
                  key={item.id}
                  style={[styles.presetChip, active && styles.presetChipActive]}
                  onPress={() => handleSelectPreset(item.id)}
                >
                  <Text style={[styles.presetText, active && styles.presetTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {preset === 'custom' && (
            <View style={styles.customDateRow}>
              <TextInput
                style={styles.dateInput}
                value={startDate}
                onChangeText={setStartDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
              />
              <Text style={styles.dateSep}>至</Text>
              <TextInput
                style={styles.dateInput}
                value={endDate}
                onChangeText={setEndDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          )}

          {rangeStats && targets && (
            <CalorieBarChart
              dailyBreakdown={rangeStats.dailyBreakdown}
              startDate={startDate}
              endDate={endDate}
              targetCalories={targets.base_calories}
              baseTdeeCalories={targets.tdee}
              workoutCalorieRatio={workoutRatio}
            />
          )}

          {rangeStats && targets && periodEnergy && (
            <EnergyBalanceSummaryGrid
              rangeStats={rangeStats}
              periodEnergy={periodEnergy}
              rangePreset={preset}
              proteinTarget={targets.protein}
              workoutCalorieRatio={workoutRatio}
            />
          )}

          <Pressable
            style={[styles.aiBtn, coachingLoading && { opacity: 0.7 }]}
            onPress={handleGenerateCoaching}
            disabled={coachingLoading}
          >
            {coachingLoading ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <>
                <Ionicons name="sparkles" size={16} color={colors.textInverse} />
                <Text style={styles.aiBtnText}>生成 AI 週期復盤與建議</Text>
              </>
            )}
          </Pressable>

          <Pressable
            style={[styles.excelBtn, exportingExcel && { opacity: 0.7 }]}
            onPress={handleExportRangeExcel}
            disabled={exportingExcel}
          >
            {exportingExcel ? (
              <ActivityIndicator color={colors.primaryDark} />
            ) : (
              <>
                <Ionicons name="document-outline" size={16} color={colors.primaryDark} />
                <Text style={styles.excelBtnText}>
                  匯出此區間 Excel (.xlsx)
                </Text>
              </>
            )}
          </Pressable>

          {coachingText && (
            <View style={styles.coachingBox}>
              <Text style={styles.coachingHeader}>✨ AI 個人化建議</Text>
              <Text style={styles.coachingBody}>{coachingText}</Text>
            </View>
          )}
        </Card>

        {profile && targets && rangeStats && periodEnergy && (
          <StatsAiMiniChat
            profile={profile}
            targets={targets}
            rangeStats={rangeStats}
            periodEnergy={periodEnergy}
            weightDeltaText={(() => {
              const rangeTrend = trendPoints.filter(
                (pt) => pt.log_date >= startDate && pt.log_date <= endDate
              );
              if (rangeTrend.length < 2) return '所選區間暫無足夠體重數據';
              const delta =
                rangeTrend[rangeTrend.length - 1].moving_avg_7d - rangeTrend[0].moving_avg_7d;
              return `${delta >= 0 ? '+' : ''}${delta.toFixed(2)} kg`;
            })()}
          />
        )}

        {/* 快捷录入今日体重与选填体脂率 */}
        <Card style={styles.sectionCard}>
          <View style={styles.adaptiveHeader}>
            <Text style={[styles.cardTitle, { marginBottom: 0 }]}>{t('stats.logWeight')}</Text>
            {profile && (
              <View style={styles.adaptiveBadge}>
                <Text style={styles.adaptiveBadgeText}>
                  {getActiveBmrFormula(profile) === 'katch_mcardle'
                    ? `✨ 瘦體重公式 (${profile.body_fat_pct}%)`
                    : '標準 Mifflin 公式'}
                </Text>
              </View>
            )}
          </View>
          <View style={[styles.inputRow, { marginTop: Spacing.sm }]}>
            <TextInput
              style={[styles.input, { flex: 1.15 }]}
              placeholder={t('stats.weightPlaceholder')}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              value={weightInput}
              onChangeText={setWeightInput}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder={
                profile && isValidBodyFatPct(profile.body_fat_pct)
                  ? `體脂% (留空保留 ${profile.body_fat_pct}%)`
                  : '體脂% (選填)'
              }
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              value={bodyFatInput}
              onChangeText={setBodyFatInput}
            />
            <Pressable style={styles.saveBtn} onPress={handleSaveWeight}>
              <Text style={styles.saveBtnText}>{t('stats.saveWeight')}</Text>
            </Pressable>
          </View>
        </Card>

        {/* 7 日移动平均趋势图与列表 */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('stats.trendTitle')}</Text>
          <WeightTrendChart points={trendPoints} />
          {trendPoints.length === 0 ? (
            <Text style={styles.emptyText}>{t('stats.emptyWeight')}</Text>
          ) : (
            [...trendPoints].reverse().slice(0, 14).map((pt) => (
              <View key={pt.id || pt.log_date} style={styles.trendRow}>
                <Text style={styles.trendDate}>{pt.log_date}</Text>
                <Text style={styles.trendRaw}>
                  {pt.weight_kg.toFixed(1)} kg
                  {isValidBodyFatPct(pt.body_fat_pct) ? ` · 體脂 ${pt.body_fat_pct}%` : ''}
                </Text>
                <View style={styles.trendRight}>
                  <Text style={styles.trendAvg}>7D: {pt.moving_avg_7d.toFixed(2)} kg</Text>
                  {pt.id ? (
                    <Pressable
                      hitSlop={8}
                      onPress={() => handleDeleteWeightLog(pt.id, pt.log_date, pt.weight_kg)}
                    >
                      <Ionicons name="trash-outline" size={15} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: Spacing.lg,
      paddingBottom: 36,
    },
    pageTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: Spacing.lg,
    },
    metricGrid: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginBottom: Spacing.lg,
    },
    metricCard: {
      flex: 1,
      padding: Spacing.md,
    },
    metricLabel: {
      fontSize: 11,
      color: colors.textSecondary,
      fontWeight: '600',
    },
    metricValue: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 4,
    },
    sectionCard: {
      marginBottom: Spacing.lg,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: Spacing.md,
    },
    adaptiveHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
    },
    adaptiveBadge: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: Radius.full,
    },
    adaptiveBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    adaptiveRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
      marginBottom: 8,
    },
    adaptiveValue: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.primaryDark,
      marginTop: 2,
    },
    adaptiveCompare: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textSecondary,
      marginTop: 2,
    },
    presetRow: {
      flexDirection: 'row',
      gap: 6,
      marginBottom: Spacing.md,
    },
    presetChip: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    presetChipActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    presetText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    presetTextActive: {
      color: colors.primaryDark,
    },
    customDateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: Spacing.md,
    },
    dateInput: {
      flex: 1,
      height: 38,
      borderRadius: Radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      fontSize: 13,
      color: colors.textPrimary,
    },
    dateSep: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    statsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: Spacing.md,
    },
    statTile: {
      width: '48.5%',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 10,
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
    },
    aiBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 44,
    },
    aiBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textInverse,
    },
    excelBtn: {
      marginTop: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      height: 42,
    },
    excelBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    coachingBox: {
      marginTop: Spacing.md,
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      padding: 14,
      gap: 6,
    },
    coachingHeader: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.primaryDark,
    },
    coachingBody: {
      fontSize: 13,
      color: colors.textPrimary,
      lineHeight: 20,
    },
    inputRow: {
      flexDirection: 'row',
      gap: 10,
    },
    input: {
      flex: 1,
      height: 44,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      fontSize: 14,
      color: colors.textPrimary,
    },
    saveBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 16,
      height: 44,
      borderRadius: Radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textInverse,
    },
    emptyText: {
      fontSize: 13,
      color: colors.textMuted,
      lineHeight: 20,
    },
    trendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
    },
    trendRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    trendDate: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    trendRaw: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    trendAvg: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    insightBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: Radius.lg,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: Spacing.md,
    },
    insightBannerText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    goalProgressRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
    },
    goalProgressLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
    },
    goalProgressCurrent: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.primaryDark,
    },
    goalProgressTrack: {
      height: 10,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
      marginBottom: 10,
    },
    goalProgressFill: {
      height: '100%',
      borderRadius: Radius.full,
      backgroundColor: colors.primary,
    },
    goalForecastStats: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
      gap: 8,
    },
    goalStatBox: {
      flex: 1,
    },
    goalStatValue: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 2,
    },
    goalForecastHighlight: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
  });
