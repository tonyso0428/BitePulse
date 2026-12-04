import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Radius } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';

interface NutritionBarProps {
  label: string;
  current: number;
  target: number;
  unit: string;
  color: string;
  isUpperLimit?: boolean;
}

export function NutritionBar({
  label,
  current,
  target,
  unit,
  color,
  isUpperLimit = false,
}: NutritionBarProps) {
  const { colors } = useTheme();
  const ratio = target > 0 ? Math.min(1, current / target) : 0;
  const isOverLimit = isUpperLimit && current > target;
  const barColor = isOverLimit ? colors.danger : color;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>{label}</Text>
        <Text
          style={[
            styles.value,
            { color: isOverLimit ? colors.danger : colors.textSecondary },
            isOverLimit && styles.overText,
          ]}
        >
          {current} / {target} {unit}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
        <View
          style={[
            styles.fill,
            { width: `${Math.round(ratio * 100)}%`, backgroundColor: barColor },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  value: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  overText: {
    fontWeight: '700',
  },
  track: {
    height: 7,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: Radius.full,
  },
});
