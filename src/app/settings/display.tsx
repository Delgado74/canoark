import { router } from 'expo-router';
import {
  MenuRow,
  Notice,
  Paragraph,
  SectionLabel } from
'../../components/ui';
import {
  SettingsGroup,
  SettingsScreen } from
'../../components/SettingsScreen';
import { usePreferences } from '../../hooks/usePreferences';import { t } from "../../lib/i18n";

export default function DisplaySettingsScreen() {
  const { preferences } = usePreferences();

  return (
    <SettingsScreen title={t("Pantalla")}>
      <SectionLabel>{t("Preferencias")}</SectionLabel>
      <SettingsGroup>
        <MenuRow
          label={t("Unidad de bitcoin")}
          value={
          preferences.unit === 'BIP177' ? t("₿ (BIP177)") : preferences.unit
          }
          onPress={() => router.push('/settings/bitcoin-unit')}
        />
        <MenuRow
          label={t("Tema")}
          value={preferences.theme === 'dark' ? t("Oscuro") : t("Claro")}
          onPress={() => router.push('/settings/theme')}
        />
      </SettingsGroup>
      <Notice tone="info">{t("El tema se aplica a toda la app y se guarda solo en este dispositivo.")}

      </Notice>
      <Paragraph muted>{t("La unidad se aplica al saldo, al historial y a los formularios de envío y recepción.")}


      </Paragraph>
    </SettingsScreen>);

}
