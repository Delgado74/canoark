import { router } from 'expo-router';
import {
  MenuRow,
  Notice,
  Paragraph,
  SectionLabel,
} from '../../components/ui';
import {
  SettingsGroup,
  SettingsScreen,
} from '../../components/SettingsScreen';
import { usePreferences } from '../../hooks/usePreferences';

export default function DisplaySettingsScreen() {
  const { preferences } = usePreferences();

  return (
    <SettingsScreen title="Pantalla">
      <SectionLabel>Preferencias</SectionLabel>
      <SettingsGroup>
        <MenuRow
          label="Unidad de bitcoin"
          value={
            preferences.unit === 'BIP177' ? '₿ (BIP177)' : preferences.unit
          }
          onPress={() => router.push('/settings/bitcoin-unit')}
        />
        <MenuRow
          label="Tema"
          value={preferences.theme === 'dark' ? 'Oscuro' : 'Claro'}
          onPress={() => router.push('/settings/theme')}
        />
      </SettingsGroup>
      <Notice tone="info">
        El tema se aplica a toda la app y se guarda solo en este dispositivo.
      </Notice>
      <Paragraph muted>
        La unidad se aplica al saldo, al historial y a los formularios de envío
        y recepción.
      </Paragraph>
    </SettingsScreen>
  );
}
