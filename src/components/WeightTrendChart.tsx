import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { WeightTrendPoint } from '@/src/services/tdee';
import { useTheme } from '@/src/theme/useTheme';

interface WeightTrendChartProps {
  points: WeightTrendPoint[];
  height?: number;
}

/**
 * 轻量级 SVG 双折线图：浅灰散点/细线为每日原始体重，薄荷绿粗线为 7 日移动平均趋势线
 */
export function WeightTrendChart({ points, height = 160 }: WeightTrendChartProps) {
  const { colors } = useTheme();
  const visible = points.slice(-21);

  if (visible.length < 2) {
    return null;
  }

  const width = 300;
  const padX = 14;
  const padY = 16;

  const allValues = visible.flatMap((p) => [p.weight_kg, p.moving_avg_7d]);
  const minVal = Math.min(...allValues) - 0.5;
  const maxVal = Math.max(...allValues) + 0.5;
  const range = Math.max(0.5, maxVal - minVal);

  const getX = (index: number) =>
    padX + (index / Math.max(1, visible.length - 1)) * (width - padX * 2);
  const getY = (val: number) =>
    padY + (1 - (val - minVal) / range) * (height - padY * 2);

  const rawLinePoints = visible.map((p, i) => `${getX(i)},${getY(p.weight_kg)}`).join(' ');
  const avgLinePoints = visible.map((p, i) => `${getX(i)},${getY(p.moving_avg_7d)}`).join(' ');

  return (
    <View style={styles.wrap}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        {/* 水平参考线 */}
        {[0.25, 0.5, 0.75].map((ratio) => {
          const y = padY + ratio * (height - padY * 2);
          return (
            <Line
              key={ratio}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke={colors.borderSubtle}
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          );
        })}

        {/* 原始体重折线 */}
        <Polyline
          points={rawLinePoints}
          fill="none"
          stroke={colors.textMuted}
          strokeWidth={1.5}
          opacity={0.55}
        />

        {/* 7 日移动平均趋势线 */}
        <Polyline
          points={avgLinePoints}
          fill="none"
          stroke={colors.primary}
          strokeWidth={2.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 每日原始散点 */}
        {visible.map((p, i) => (
          <Circle
            key={p.id || p.log_date}
            cx={getX(i)}
            cy={getY(p.weight_kg)}
            r={3}
            fill={colors.surface}
            stroke={colors.textMuted}
            strokeWidth={1.5}
          />
        ))}
      </Svg>

      <View style={styles.legendRow}>
        <Text style={[styles.legendText, { color: colors.textMuted }]}>
          ● 每日體重 ({visible[0].log_date.slice(5)} – {visible[visible.length - 1].log_date.slice(5)})
        </Text>
        <Text style={[styles.legendText, { color: colors.primaryDark, fontWeight: '700' }]}>
          ━ 7 日趨勢均線
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 12,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  legendText: {
    fontSize: 11,
  },
});
