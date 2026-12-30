import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react';
import { Appearance } from 'react-native';
import {
  themes,
  type ThemeColors,
  type ThemeName,
} from '../constants/theme';
import type { Language } from '../lib/i18n';
import { usePreferences } from './usePreferences';

type ThemeContextValue = {
  name: ThemeName;
  colors: ThemeColors;
  isDark: boolean;
  language: Language;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { preferences } = usePreferences();
  const name = preferences.theme;
  const language = preferences.language;
  useEffect(() => {
    // Alinea diálogos nativos, teclado y barras del sistema con el tema elegido.
    Appearance.setColorScheme(name);
  }, [name]);
  const value = useMemo<ThemeContextValue>(
    () => ({
      name,
      colors: themes[name],
      isDark: name === 'dark',
      language,
    }),
    [name, language]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme debe usarse dentro de ThemeProvider.');
  }
  return context;
}

/**
 * Crea los estilos de un módulo a partir de la paleta activa. La fábrica debe
 * declararse a nivel de módulo (referencia estable) para que solo se recree
 * al cambiar de tema.
 */
export function useThemedStyles<T>(
  factory: (colors: ThemeColors) => T
): { colors: ThemeColors; styles: T } {
  // `useTheme` incluye `language`, así un cambio de idioma re-renderiza sin
  // depender del refresco periódico de precios fiat en `usePreferences`.
  const { colors } = useTheme();
  const styles = useMemo(() => factory(colors), [factory, colors]);
  return { colors, styles };
}
