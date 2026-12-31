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
    background: '#0B0E11',
    surface: '#141A21',
    surfaceAlt: '#1C242E',
    border: '#2A3542',
    text: '#F2F5F8',
    textMuted: '#8B98A7',
    primary: '#F7931A',
    primaryText: '#141005',
    success: '#3CCB7F',
    danger: '#F0616D',
    warning: '#F4C95D',
    successSoft: 'rgba(60, 203, 127, 0.14)',
    dangerSoft: 'rgba(240, 97, 109, 0.12)',
    warningSoft: 'rgba(244, 201, 93, 0.12)',
    primarySoft: 'rgba(255, 153, 0, 0.10)',
    overlay: 'rgba(11, 14, 17, 0.94)',
    scrim: 'rgba(0, 0, 0, 0.60)',
  },
  light: {
    background: '#F5F7FA',
    surface: '#FFFFFF',
    surfaceAlt: '#EDF1F6',
    border: '#D4DCE5',
    text: '#101820',
    textMuted: '#5D6B7A',
    primary: '#B45F00',
    primaryText: '#FFFFFF',
    success: '#16804A',
    danger: '#C22F3D',
    warning: '#946600',
    successSoft: 'rgba(22, 128, 74, 0.12)',
    dangerSoft: 'rgba(194, 47, 61, 0.10)',
    warningSoft: 'rgba(148, 102, 0, 0.12)',
    primarySoft: 'rgba(180, 95, 0, 0.10)',
    overlay: 'rgba(245, 247, 250, 0.96)',
    scrim: 'rgba(16, 24, 32, 0.45)',
  },
};

/** Paleta oscura para módulos que aún no participan del tema (y tests). */
export const colors = themes.dark;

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
