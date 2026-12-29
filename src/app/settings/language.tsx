import { SectionLabel } from '../../components/ui';
import {
  ChoiceRow,
  SettingsGroup,
  SettingsScreen } from
'../../components/SettingsScreen';
import { usePreferences } from '../../hooks/usePreferences';
import { LANGUAGES, t } from '../../lib/i18n';

export default function LanguageSettingsScreen() {
  const { preferences, setLanguage } = usePreferences();

  return (
    <SettingsScreen title={t("Idioma")}>
      <SectionLabel>{t("Idioma de la interfaz")}</SectionLabel>
      <SettingsGroup>
        {LANGUAGES.map((option) =>
        <ChoiceRow
          key={option.value}
          label={option.label}
          hint={t(option.hint)}
          selected={preferences.language === option.value}
          onPress={() => setLanguage(option.value)}
        />
        )}
      </SettingsGroup>
    </SettingsScreen>);

}
