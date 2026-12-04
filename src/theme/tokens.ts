/**
 * BitePulse 视觉设计规范：清爽明快的日常卡片风（支持浅色 & 深色双主题）
 */
export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  borderSubtle: string;

  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  primary: string;
  primaryDark: string;
  primaryLight: string;

  accent: string;
  accentLight: string;
  accentBorder: string;

  protein: string;
  proteinBg: string;
  carbs: string;
  carbsBg: string;
  fat: string;
  fatBg: string;
  fiber: string;
  fiberBg: string;
  sodium: string;
  sodiumBg: string;
  sugar: string;
  sugarBg: string;

  success: string;
  warning: string;
  danger: string;
  dangerBg: string;
}

export const LightColors: ThemeColors = {
  background: '#F5F7FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  border: '#E2E8F0',
  borderSubtle: '#EEF2F6',

  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',

  primary: '#10B981',
  primaryDark: '#059669',
  primaryLight: '#ECFDF5',

  accent: '#F97316',
  accentLight: '#FFF7ED',
  accentBorder: '#FED7AA',

  protein: '#3B82F6',
  proteinBg: '#EFF6FF',
  carbs: '#F59E0B',
  carbsBg: '#FFFBEB',
  fat: '#EC4899',
  fatBg: '#FDF2F8',
  fiber: '#10B981',
  fiberBg: '#ECFDF5',
  sodium: '#8B5CF6',
  sodiumBg: '#F5F3FF',
  sugar: '#EF4444',
  sugarBg: '#FEF2F2',

  success: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
  dangerBg: '#FEF2F2',
};

export const DarkColors: ThemeColors = {
  background: '#0B1120',
  surface: '#131C2E',
  surfaceMuted: '#1E293B',
  border: '#334155',
  borderSubtle: '#1E293B',

  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textInverse: '#0B1120',

  primary: '#34D399',
  primaryDark: '#6EE7B7',
  primaryLight: '#064E3B',

  accent: '#FB923C',
  accentLight: '#431407',
  accentBorder: '#7C2D12',

  protein: '#60A5FA',
  proteinBg: '#172554',
  carbs: '#FBBF24',
  carbsBg: '#451A03',
  fat: '#F472B6',
  fatBg: '#500724',
  fiber: '#34D399',
  fiberBg: '#064E3B',
  sodium: '#A78BFA',
  sodiumBg: '#2E1065',
  sugar: '#F87171',
  sugarBg: '#450A0A',

  success: '#34D399',
  warning: '#FBBF24',
  danger: '#F87171',
  dangerBg: '#450A0A',
};

// 保留默认浅色导出以兼容静态引用
export const Colors = LightColors;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const CardShadow = {
  shadowColor: '#0F172A',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.05,
  shadowRadius: 8,
  elevation: 2,
} as const;
