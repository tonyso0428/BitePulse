/**
 * BitePulse UI/UX 2.0 設計系統：清爽翡翠綠 + 暗色三層色階（Tonal Elevation）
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
  water: string;
  waterBg: string;

  success: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
}

export const LightColors: ThemeColors = {
  background: '#F4F7F6',
  surface: '#FFFFFF',
  surfaceMuted: '#EDF3F0',
  border: '#DAE4E0',
  borderSubtle: '#E8EFEA',

  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#8B9BB0',
  textInverse: '#FFFFFF',

  primary: '#10B981',
  primaryDark: '#047857',
  primaryLight: '#E6FAF2',

  accent: '#F97316',
  accentLight: '#FFF7ED',
  accentBorder: '#FED7AA',

  protein: '#EC4899',
  proteinBg: '#FDF2F8',
  carbs: '#F59E0B',
  carbsBg: '#FFFBEB',
  fat: '#3B82F6',
  fatBg: '#EFF6FF',
  fiber: '#10B981',
  fiberBg: '#ECFDF5',
  sodium: '#8B5CF6',
  sodiumBg: '#F5F3FF',
  sugar: '#F43F5E',
  sugarBg: '#FFF1F2',
  water: '#0EA5E9',
  waterBg: '#E0F2FE',

  success: '#10B981',
  warning: '#F59E0B',
  warningBg: '#FEF3C7',
  danger: '#EF4444',
  dangerBg: '#FEF2F2',
};

export const DarkColors: ThemeColors = {
  background: '#0A0F1A',
  surface: '#121B2B',
  surfaceMuted: '#1B273C',
  border: '#2B3A55',
  borderSubtle: 'rgba(255, 255, 255, 0.07)',

  textPrimary: '#E8EEF7',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textInverse: '#071310',

  primary: '#2DD4A0',
  primaryDark: '#6EE7B7',
  primaryLight: '#0B3328',

  accent: '#FB923C',
  accentLight: '#361A09',
  accentBorder: '#6B2F12',

  protein: '#F472B6',
  proteinBg: '#42122A',
  carbs: '#FBBF24',
  carbsBg: '#3B2306',
  fat: '#60A5FA',
  fatBg: '#13264A',
  fiber: '#34D399',
  fiberBg: '#0B3328',
  sodium: '#A78BFA',
  sodiumBg: '#271754',
  sugar: '#FB7185',
  sugarBg: '#3D101B',
  water: '#38BDF8',
  waterBg: '#0C2D48',

  success: '#2DD4A0',
  warning: '#FBBF24',
  warningBg: '#3B2606',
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
