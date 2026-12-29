import { SectionLabel } from '../../components/ui';
import {
  ChoiceRow,
  SettingsGroup,
  SettingsScreen,
} from '../../components/SettingsScreen';
import type { ThemeName } from '../../constants/theme';
import { usePreferences } from '../../hooks/usePreferences';

const THEMES: { value: ThemeName; label: string; hint: string }[] = [
  {
    value: 'dark',
    label: 'Oscuro',
    hint: 'Fondo oscuro, ideal con poca luz y para ahorrar batería.',
  },
  {
    value: 'light',
    label: 'Claro',
    hint: 'Fondo claro, con mayor legibilidad bajo el sol.',
  },
];

export default function ThemeSettingsScreen() {
  const { preferences, setTheme } = usePreferences();

  return (
    <SettingsScreen title="Tema">
      <SectionLabel>Apariencia</SectionLabel>
      <SettingsGroup>
        {THEMES.map(option => (
          <ChoiceRow
            key={option.value}
            label={option.label}
            hint={option.hint}
            selected={preferences.theme === option.value}
            onPress={() => setTheme(option.value)}
          />
        ))}
      </SettingsGroup>
    </SettingsScreen>
  );
}
