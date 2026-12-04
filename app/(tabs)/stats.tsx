import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { calculateWeightMovingAverage } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';

export default function StatsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const weightLogs = useAppStore((s) => s.weightLogs);
  const logWeight = useAppStore((s) => s.logWeight);

  const [weightInput, setWeightInput] = useState('');

  const trendPoints = useMemo(() => calculateWeightMovingAverage(weightLogs), [weightLogs]);
  const latestTrend = trendPoints.length > 0 ? trendPoints[trendPoints.length - 1] : null;

  const handleSaveWeight = async () => {
    const val = Number(weightInput);
    if (!Number.isFinite(val) || val < 25 || val > 250) return;
    await logWeight(val);
    setWeightInput('');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>{t('stats.title')}</Text>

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

        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('stats.logWeight')}</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder={t('stats.weightPlaceholder')}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              value={weightInput}
              onChangeText={setWeightInput}
            />
            <Pressable style={styles.saveBtn} onPress={handleSaveWeight}>
              <Text style={styles.saveBtnText}>{t('stats.saveWeight')}</Text>
            </Pressable>
          </View>
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('stats.trendTitle')}</Text>
          {trendPoints.length === 0 ? (
            <Text style={styles.emptyText}>{t('stats.emptyWeight')}</Text>
          ) : (
            [...trendPoints].reverse().slice(0, 14).map((pt) => (
              <View key={pt.log_date} style={styles.trendRow}>
                <Text style={styles.trendDate}>{pt.log_date}</Text>
                <Text style={styles.trendRaw}>{pt.weight_kg.toFixed(1)} kg</Text>
                <Text style={styles.trendAvg}>7D: {pt.moving_avg_7d.toFixed(2)} kg</Text>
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
      paddingBottom: 32,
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
      justifyContent: 'space-between',
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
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
  });
