import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from '@/src/components/Card';
import { getCurrentAppVersion } from '@/src/services/appUpdater';
import { Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';

export function AboutSection() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const appVersion = getCurrentAppVersion();

  return (
    <Card style={styles.card}>
      <Text style={styles.aboutHeading}>BitePulse v{appVersion}</Text>
      <Text style={styles.aboutText}>
        為日常減脂與健康管理打造的本地優先飲食與運動追蹤應用，專注香港本地化餐飲資料庫、簡繁互通秒搜、完整「4+3」七項營養追蹤與多引擎 AI 輔助分析。
      </Text>
      <View style={styles.divider} />
      <Text style={styles.aboutSubheading}>數據來源與開源署名</Text>
      <Text style={styles.aboutText}>
        • 條碼商品資料部分來源於 Open Food Facts（依據 Open Database License, ODbL 1.0 協議授權使用）。{'\n'}
        • 香港本地連鎖及茶餐廳參考香港食物安全中心（CFS）公開營養資料、官方營養表及結構化估算（於卡片標示 L1/L2/L3 可信度分級）。{'\n'}
        • 本應用營養數據與 AI 建議僅供日常健康管理參考，不構成專業醫療意見。
      </Text>
    </Card>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { marginBottom: Spacing.lg },
    divider: { height: 1, backgroundColor: colors.borderSubtle, marginVertical: Spacing.md },
    aboutHeading: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: 8,
    },
    aboutSubheading: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6,
    },
    aboutText: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 21,
    },
  });
