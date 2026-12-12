import React, { useMemo, useRef, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { CalorieRing } from '@/src/components/CalorieRing';
import { Card } from '@/src/components/Card';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { DailyNutritionTarget, NutritionFacts } from '@/src/types/models';
import { hapticSelection } from '@/src/utils/haptics';

interface HeroNutritionCardProps {
  consumed: NutritionFacts;
  targets: DailyNutritionTarget;
  workoutBurned: number;
}

export function HeroNutritionCard({
  consumed,
  targets,
  workoutBurned,
}: HeroNutritionCardProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [macroPage, setMacroPage] = useState<0 | 1>(0);
  const [macroPagerWidth, setMacroPagerWidth] = useState(0);
  const macroScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const isHighSodium = consumed.sodium > targets.sodium;

  const goToMacroPage = (page: 0 | 1) => {
    hapticSelection();
    setMacroPage(page);
    if (macroPagerWidth > 0 && macroScrollRef.current) {
      macroScrollRef.current.scrollTo({ x: page * macroPagerWidth, animated: true });
    }
  };

  const handleMacroPagerLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== macroPagerWidth) {
      setMacroPagerWidth(w);
    }
  };

  const handleMacroMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (macroPagerWidth <= 0) return;
    const nextPage = Math.round(e.nativeEvent.contentOffset.x / macroPagerWidth) === 1 ? 1 : 0;
    if (nextPage !== macroPage) {
      hapticSelection();
      setMacroPage(nextPage);
    }
  };

  const primaryMacroItems = [
    {
      key: 'protein',
      label: t('today.protein'),
      current: consumed.protein,
      target: targets.protein,
      unit: 'g',
      color: colors.protein,
      isUpperLimit: false,
    },
    {
      key: 'carbs',
      label: t('today.carbs'),
      current: consumed.carbs,
      target: targets.carbs,
      unit: 'g',
      color: colors.carbs,
      isUpperLimit: false,
    },
    {
      key: 'fat',
      label: t('today.fat'),
      current: consumed.fat,
      target: targets.fat,
      unit: 'g',
      color: colors.fat,
      isUpperLimit: false,
    },
  ];

  const limitMacroItems = [
    {
      key: 'fiber',
      label: t('today.fiber'),
      current: consumed.fiber,
      target: targets.fiber,
      unit: 'g',
      color: colors.fiber,
      isUpperLimit: false,
    },
    {
      key: 'sodium',
      label: t('today.sodium'),
      current: consumed.sodium,
      target: targets.sodium,
      unit: 'mg',
      color: colors.sodium,
      isUpperLimit: true,
    },
    {
      key: 'sugar',
      label: t('today.sugar'),
      current: consumed.sugar,
      target: targets.sugar,
      unit: 'g',
      color: colors.sugar,
      isUpperLimit: true,
    },
  ];

  return (
    <Card style={styles.heroCard}>
      <View style={styles.heroTopRow}>
        <CalorieRing
          consumed={consumed.calories}
          target={targets.calories}
          remainingLabel={t('today.remaining')}
          exceededLabel={t('today.exceeded')}
          size={134}
          strokeWidth={11}
        />
        <View style={styles.heroStats}>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>{t('today.target')}</Text>
            <Text style={styles.statValue}>
              {targets.calories} <Text style={styles.statUnit}>kcal</Text>
            </Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>{t('today.intake')}</Text>
            <Text style={[styles.statValue, { color: colors.primary }]}>
              {consumed.calories} <Text style={styles.statUnit}>kcal</Text>
            </Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>{t('today.burned')}</Text>
            <Text style={[styles.statValue, { color: colors.accent }]}>
              {Math.round(workoutBurned)} <Text style={styles.statUnit}>kcal</Text>
            </Text>
          </View>
          {targets.workout_bonus_calories > 0 && (
            <View style={styles.bonusBadge}>
              <Ionicons name="flash" size={11} color={colors.accent} />
              <Text style={styles.bonusBadgeText}>
                運動回饋 +{targets.workout_bonus_calories} kcal
              </Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.heroDivider} />

      <View style={styles.macroHeaderRow}>
        <Text style={styles.macroSectionTitle}>
          {macroPage === 0
            ? '三大營養素（左右滑動查看纖維・鈉・糖）'
            : '纖維・鈉・糖（右滑返回三大營養素）'}
        </Text>
        {isHighSodium && (
          <Pressable style={styles.sodiumAlertPill} onPress={() => goToMacroPage(1)}>
            <Ionicons name="alert-circle" size={12} color={colors.warning} />
            <Text style={styles.sodiumAlertText}>鈉偏高</Text>
          </Pressable>
        )}
      </View>

      <View onLayout={handleMacroPagerLayout}>
        {macroPagerWidth > 0 && (
          <ScrollView
            ref={macroScrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            onMomentumScrollEnd={handleMacroMomentumEnd}
          >
            {[primaryMacroItems, limitMacroItems].map((group, gIdx) => (
              <View key={gIdx} style={[styles.macroGrid, { width: macroPagerWidth }]}>
                {group.map((item) => {
                  const ratio = item.target > 0 ? Math.min(1, item.current / item.target) : 0;
                  const isOver = item.isUpperLimit && item.current > item.target;
                  const barColor = isOver ? colors.warning : item.color;
                  const displayCurrent =
                    item.unit === 'mg'
                      ? Math.round(item.current)
                      : Math.round(item.current * 10) / 10;

                  return (
                    <View key={item.key} style={styles.macroTile}>
                      <View style={styles.macroTileTop}>
                        <View style={[styles.macroDot, { backgroundColor: barColor }]} />
                        <Text style={styles.macroTileLabel} numberOfLines={1}>
                          {item.label}
                        </Text>
                      </View>
                      <Text style={styles.macroTileValue} numberOfLines={1}>
                        {displayCurrent}
                        <Text style={styles.macroTileTarget}>
                          /{Math.round(item.target)}
                          {item.unit}
                        </Text>
                      </Text>
                      <View style={styles.macroTrack}>
                        <View
                          style={[
                            styles.macroFill,
                            {
                              width: `${Math.round(ratio * 100)}%`,
                              backgroundColor: barColor,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      <View style={styles.pagerDotsRow}>
        <Pressable
          onPress={() => goToMacroPage(0)}
          hitSlop={8}
          style={[styles.pagerDot, macroPage === 0 && styles.pagerDotActive]}
        />
        <Pressable
          onPress={() => goToMacroPage(1)}
          hitSlop={8}
          style={[styles.pagerDot, macroPage === 1 && styles.pagerDotActive]}
        />
      </View>
    </Card>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    heroCard: { marginBottom: Spacing.md },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.lg,
    },
    heroStats: { flex: 1, gap: 9 },
    statItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
    },
    statLabel: { fontSize: 13, color: colors.textSecondary, fontWeight: '500' },
    statValue: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    statUnit: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
    bonusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-end',
      gap: 4,
      backgroundColor: colors.accentLight,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    bonusBadgeText: { fontSize: 11, fontWeight: '700', color: colors.accent },
    heroDivider: {
      height: 1,
      backgroundColor: colors.borderSubtle,
      marginVertical: Spacing.md,
    },
    macroHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    macroSectionTitle: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
    sodiumAlertPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.warningBg,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: Radius.full,
    },
    sodiumAlertText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.warning,
      includeFontPadding: false,
    },
    macroGrid: { flexDirection: 'row', gap: 8 },
    macroTile: {
      flex: 1,
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 10,
    },
    macroTileTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 5,
    },
    macroDot: { width: 6, height: 6, borderRadius: Radius.full },
    macroTileLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    macroTileValue: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      marginBottom: 7,
    },
    macroTileTarget: { fontSize: 10, fontWeight: '600', color: colors.textMuted },
    macroTrack: {
      height: 5,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    macroFill: { height: '100%', borderRadius: Radius.full },
    pagerDotsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      marginTop: 10,
    },
    pagerDot: {
      width: 6,
      height: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    pagerDotActive: { width: 18, backgroundColor: colors.primary },
  });
