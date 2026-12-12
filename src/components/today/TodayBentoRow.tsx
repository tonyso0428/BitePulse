import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Card } from '@/src/components/Card';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { DailyNutritionTarget } from '@/src/types/models';
import { hapticLight, hapticSuccess } from '@/src/utils/haptics';

interface TodayBentoRowProps {
  waterTotalMl: number;
  waterGoal: number;
  targets: DailyNutritionTarget;
  latestWeight: number;
  activeBodyFat: number | null;
  onAddWater: (deltaMl: number) => Promise<void>;
}

export function TodayBentoRow({
  waterTotalMl,
  waterGoal,
  targets,
  latestWeight,
  activeBodyFat,
  onAddWater,
}: TodayBentoRowProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const waterRatio = Math.min(1, waterTotalMl / Math.max(1, waterGoal));

  const handleWaterDelta = async (delta: number) => {
    const nextTotal = Math.max(0, waterTotalMl + delta);
    if (delta > 0 && waterTotalMl < waterGoal && nextTotal >= waterGoal) {
      hapticSuccess();
    } else {
      hapticLight();
    }
    await onAddWater(delta);
  };

  return (
    <View style={styles.bentoPairRow}>
      <Card style={styles.bentoHalfCard} padded={false}>
        <View style={styles.bentoHalfInner}>
          <View style={styles.bentoCardHeader}>
            <View style={styles.bentoTitleWrap}>
              <Ionicons name="water" size={15} color={colors.water} />
              <Text style={styles.bentoCardTitle}>今日飲水</Text>
            </View>
            <Text style={[styles.bentoPercent, { color: colors.water }]}>
              {Math.round(waterRatio * 100)}%
            </Text>
          </View>
          <Text style={styles.bentoBigNumber}>
            {waterTotalMl}
            <Text style={styles.bentoBigUnit}> / {waterGoal} ml</Text>
          </Text>
          <View style={styles.waterTrack}>
            <View style={[styles.waterFill, { width: `${Math.round(waterRatio * 100)}%` }]} />
          </View>
          <View style={styles.waterMiniRow}>
            <Pressable style={styles.waterMiniGhost} onPress={() => handleWaterDelta(-250)}>
              <Text style={styles.waterMiniGhostText}>-250</Text>
            </Pressable>
            <Pressable style={styles.waterMiniPrimary} onPress={() => handleWaterDelta(250)}>
              <Text style={styles.waterMiniPrimaryText}>+250</Text>
            </Pressable>
            <Pressable style={styles.waterMiniPrimary} onPress={() => handleWaterDelta(500)}>
              <Text style={styles.waterMiniPrimaryText}>+500</Text>
            </Pressable>
          </View>
        </View>
      </Card>

      <Pressable
        style={({ pressed }) => [styles.bentoHalfPressable, pressed && styles.btnPressed]}
        onPress={() => {
          hapticLight();
          router.push('/(tabs)/stats');
        }}
      >
        <Card style={styles.bentoHalfCardFull} padded={false}>
          <View style={styles.bentoHalfInner}>
            <View style={styles.bentoCardHeader}>
              <View style={styles.bentoTitleWrap}>
                <Ionicons name="pulse" size={15} color={colors.primary} />
                <Text style={styles.bentoCardTitle}>動態代謝</Text>
              </View>
              <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
            </View>
            <Text style={styles.bentoBigNumber}>
              {targets.tdee}
              <Text style={styles.bentoBigUnit}> kcal</Text>
            </Text>
            <View style={styles.metaSubRow}>
              <View style={styles.metaPill}>
                <Text style={styles.metaPillText}>BMR {targets.bmr}</Text>
              </View>
              <View style={styles.metaPill}>
                <Text style={styles.metaPillText}>{latestWeight.toFixed(1)} kg</Text>
              </View>
              {activeBodyFat !== null && (
                <View style={styles.metaPillActive}>
                  <Text style={styles.metaPillActiveText}>體脂 {activeBodyFat}%</Text>
                </View>
              )}
            </View>
            <Text style={styles.bentoHintText}>
              {activeBodyFat !== null
                ? '✨ Katch-McArdle 瘦體重公式生效中'
                : '查看 7 日體重均線與趨勢'}
            </Text>
          </View>
        </Card>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    btnPressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
    bentoPairRow: { flexDirection: 'row', gap: 10, marginBottom: Spacing.lg },
    bentoHalfCard: { flex: 1 },
    bentoHalfPressable: { flex: 1 },
    bentoHalfCardFull: { flex: 1 },
    bentoHalfInner: { padding: 13, flex: 1, justifyContent: 'space-between' },
    bentoCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    bentoTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    bentoCardTitle: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
    bentoPercent: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
    bentoBigNumber: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      marginBottom: 8,
    },
    bentoBigUnit: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
    waterTrack: {
      height: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
      marginBottom: 10,
    },
    waterFill: { height: '100%', borderRadius: Radius.full, backgroundColor: colors.water },
    waterMiniRow: { flexDirection: 'row', gap: 5 },
    waterMiniGhost: {
      flex: 1,
      paddingVertical: 6,
      borderRadius: Radius.sm,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    waterMiniGhostText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    waterMiniPrimary: {
      flex: 1,
      paddingVertical: 6,
      borderRadius: Radius.sm,
      backgroundColor: colors.waterBg,
      alignItems: 'center',
    },
    waterMiniPrimaryText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.water,
      fontVariant: ['tabular-nums'],
    },
    metaSubRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
    metaPill: {
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: Radius.sm,
    },
    metaPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    metaPillActive: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: Radius.sm,
    },
    metaPillActiveText: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.primaryDark,
      fontVariant: ['tabular-nums'],
    },
    bentoHintText: { fontSize: 11, color: colors.primary, fontWeight: '600' },
  });
