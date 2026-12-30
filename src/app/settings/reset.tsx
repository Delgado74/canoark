import { Alert } from 'react-native';
import { Button, Paragraph } from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { useWallet } from '../../hooks/useWallet';
import { errorMessage } from '../../lib/format';
import { t } from '../../lib/i18n';

export default function ResetSettingsScreen() {
  const { wipe, busy, status } = useWallet();

  const confirmWipe = () => {
    Alert.alert(
      t("Borrar billetera"),
      t("Se eliminan la frase cifrada, la sesión y las bases de datos locales. Si no guardaste la frase, los fondos se pierden para siempre."),
      [
        { text: t("Cancelar"), style: 'cancel' },
        {
          text: t("Borrar todo"),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await wipe();
              } catch (err) {
                Alert.alert(t("Error"), errorMessage(err));
              }
            })();
          }
        }
      ]
    );
  };

  return (
    <SettingsScreen title={t("Reset")}>
      <Paragraph muted>
        {t("Borra todos los datos locales de CanoArk en este dispositivo. No afecta a los fondos si conservas la frase de recuperación.")}
      </Paragraph>
      <Button
        title={t("Borrar billetera de este dispositivo")}
        variant="danger"
        onPress={confirmWipe}
        disabled={busy || status !== 'unlocked'}
      />
    </SettingsScreen>
  );
}
