import React from 'react';
import { StyleSheet, View, ViewProps } from 'react-native';
import { CardShadow, Radius, Spacing } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';

interface CardProps extends ViewProps {
  padded?: boolean;
}

export function Card({ children, style, padded = true, ...rest }: CardProps) {
  const { colors, isDark } = useTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderSubtle,
        },
        !isDark && CardShadow,
        padded && styles.padded,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
  },
  padded: {
    padding: Spacing.lg,
  },
});
