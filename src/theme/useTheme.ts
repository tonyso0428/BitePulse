import { useColorScheme } from 'react-native';
import { useAppStore } from '@/src/stores/useAppStore';
import { DarkColors, LightColors, ThemeColors } from '@/src/theme/tokens';
import { ThemeMode } from '@/src/types/models';

export interface ActiveTheme {
  colors: ThemeColors;
  isDark: boolean;
  themeMode: ThemeMode;
}

export function useTheme(): ActiveTheme {
  const systemScheme = useColorScheme();
  const themeMode = useAppStore((s) => s.profile?.theme_mode ?? 'system');

  const isDark =
    themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');

  return {
    colors: isDark ? DarkColors : LightColors,
    isDark,
    themeMode,
  };
}
