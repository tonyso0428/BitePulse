import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '@/src/theme/useTheme';

interface CalorieRingProps {
  consumed: number;
  target: number;
  remainingLabel: string;
  exceededLabel: string;
  size?: number;
  strokeWidth?: number;
}

export function CalorieRing({
  consumed,
  target,
  remainingLabel,
  exceededLabel,
  size = 138,
  strokeWidth = 11,
}: CalorieRingProps) {
  const { colors } = useTheme();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = target > 0 ? Math.min(1, consumed / target) : 0;
  const strokeDashoffset = circumference * (1 - ratio);

  const diff = target - consumed;
  const isExceeded = diff < 0;
  // 無羞恥感超標設計：改用溫和琥珀色而非刺眼警報紅
  const ringColor = isExceeded ? colors.warning : colors.primary;

  return (
    <View style={[styles.wrapper, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={colors.surfaceMuted}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={ringColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={styles.centerText}>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {isExceeded ? exceededLabel : remainingLabel}
        </Text>
        <Text
          style={[
            styles.value,
            { color: isExceeded ? colors.warning : colors.textPrimary },
          ]}
        >
          {Math.abs(Math.round(diff))}
        </Text>
        <Text style={[styles.unit, { color: colors.textMuted }]}>kcal</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerText: {
    position: 'absolute',
    alignItems: 'center',
  },
  caption: {
    fontSize: 11,
    fontWeight: '600',
    includeFontPadding: false,
  },
  value: {
    fontSize: 28,
    fontWeight: '800',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
    includeFontPadding: false,
  },
  unit: {
    fontSize: 11,
    fontWeight: '600',
    includeFontPadding: false,
  },
});
