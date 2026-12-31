export type ThemeName = 'dark' | 'light';

export type ThemeColors = {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  success: string;
  danger: string;
  warning: string;
  successSoft: string;
  dangerSoft: string;
  warningSoft: string;
  primarySoft: string;
  overlay: string;
  scrim: string;
};

export const themes: Record<ThemeName, ThemeColors> = {
  dark: {
    background: '#071318',
    surface: '#0B1E26',
    surfaceAlt: '#102833',
    border: '#1C3A45',
    text: '#F5EFE6',
    textMuted: '#9DB4BC',
    primary: '#F7931A',
    primaryText: '#071318',
    success: '#1EC8B8',
    danger: '#E8604C',
    warning: '#E8A33D',
    successSoft: 'rgba(30, 200, 184, 0.14)',
    dangerSoft: 'rgba(232, 96, 76, 0.14)',
    warningSoft: 'rgba(232, 163, 61, 0.14)',
    primarySoft: 'rgba(247, 147, 26, 0.12)',
    overlay: 'rgba(7, 19, 24, 0.94)',
    scrim: 'rgba(4, 11, 14, 0.65)',
  },
  light: {
    background: '#F5EFE6',
    surface: '#FFFDF9',
    surfaceAlt: '#EBE3D6',
    border: '#D5C9B6',
    text: '#071318',
    textMuted: '#4E6772',
    primary: '#C96A00',
    primaryText: '#FFFDF9',
    success: '#0E7C72',
    danger: '#C83E2B',
    warning: '#9E6608',
    successSoft: 'rgba(14, 124, 114, 0.12)',
    dangerSoft: 'rgba(200, 62, 43, 0.10)',
    warningSoft: 'rgba(158, 102, 8, 0.12)',
    primarySoft: 'rgba(201, 106, 0, 0.11)',
    overlay: 'rgba(245, 239, 230, 0.96)',
    scrim: 'rgba(7, 19, 24, 0.45)',
  },
};

/** Paleta oscura para módulos que aún no participan del tema (y tests). */
export const colors = themes.dark;

export const fonts = {
  sans: 'SpaceGrotesk',
  mono: 'IBMPlexMono-Regular',
  monoMedium: 'IBMPlexMono-Medium',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 20,
};
