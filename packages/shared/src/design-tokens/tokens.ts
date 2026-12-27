export type ThemeMode = 'light' | 'dark';

export interface ColorPalette {
  primary: string;
  secondary: string;
  background: string;
  surface: string;
  text: string;
  muted_text: string;
  success: string;
  warning: string;
  attention: string;
  error: string;
  info: string;
  border: string;
}

export const LIGHT_COLORS: ColorPalette = {
  primary: '#0F6B5C',
  secondary: '#B45309',
  background: '#FAFAF7',
  surface: '#FFFFFF',
  text: '#1C2321',
  muted_text: '#55615D',
  success: '#1B6E34',
  warning: '#7A5800',
  attention: '#A84300',
  error: '#B3261E',
  info: '#1D5FA8',
  border: '#DCE3E0',
};

export const DARK_COLORS: ColorPalette = {
  primary: '#5FD0B8',
  secondary: '#F5B455',
  background: '#121615',
  surface: '#1C2220',
  text: '#EDF2F0',
  muted_text: '#A7B4AF',
  success: '#6FD08C',
  warning: '#EBC45A',
  attention: '#FF9B5C',
  error: '#FF8A80',
  info: '#85BBF5',
  border: '#2E3835',
};

export const COLOR_THEMES: Record<ThemeMode, ColorPalette> = {
  light: LIGHT_COLORS,
  dark: DARK_COLORS,
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const RADIUS = {
  control: 8,
  card: 12,
} as const;

export const FONT_SIZE = {
  secondary: 14,
  body: 16,
  h2: 20,
  h1: 24,
  headcount: 48,
} as const;

export const FONT_FAMILY = {
  latin: 'Noto Sans',
  devanagari: 'Noto Sans Devanagari',
} as const;

export const TOUCH_TARGET = {
  min_size: 48,
} as const;

export const TYPOGRAPHY_STYLE = {
  money_font_variant: ['tabular-nums'] as const,
} as const;

export function get_color_palette(mode: ThemeMode): ColorPalette {
  return mode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
}
