import { Alert } from 'react-native';
import { Button, Paragraph } from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { useWallet } from '../../hooks/useWallet';
import { walletModeLabel, type WalletMode } from '../../lib/arkade/walletMode';
import { errorMessage } from '../../lib/format';
import { t } from '../../lib/i18n';

export default function AddressesSettingsScreen() {
  const { walletMode, applyWalletMode } = useWallet();

  const changeWalletMode = (mode: WalletMode) => {
    if (mode === walletMode) return;
    Alert.alert(
      t("Cambiar direcciones de recepción"),
      t("Se reabrirá la sesión con el operador para aplicar el cambio. Las direcciones anteriores siguen siendo válidas y tus fondos no se mueven."),
      [
        { text: t("Cancelar"), style: 'cancel' },
        {
          text: t("Aplicar"),
          onPress: () => {
            void (async () => {
              try {
                await applyWalletMode(mode);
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
    <SettingsScreen title={t("Direcciones")}>
      <Paragraph muted>
        {t("CanoArk usa una única dirección Arkade y una única de boarding, como Arkade Wallet. Tus fondos no se mueven y la dirección antigua sigue siendo válida.")}
      </Paragraph>
      <Paragraph muted>{walletModeLabel(walletMode)}</Paragraph>
      {walletMode === 'hd' ? (
        <Button
          title={t("Usar dirección estática")}
          variant="secondary"
          onPress={() => changeWalletMode('static')}
        />
      ) : null}
    </SettingsScreen>
  );
}
