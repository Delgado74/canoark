import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useSegments } from 'expo-router';
import { Button } from './ui';
import { Icon } from './Icon';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { useAssetInfo } from '../hooks/useAssetInfo';
import { usePreferences } from '../hooks/usePreferences';
import { useWallet } from '../hooks/useWallet';
import { formatUnits } from '../lib/arkade/assets';
import { shortAssetId } from '../lib/arkade/assetInfo';
import { formatSats } from '../lib/format';

/**
 * Aviso de pago recibido. Se muestra sobre cualquier pantalla en cuanto el
 * saldo sube, con el mismo lenguaje visual que la pantalla de éxito del envío.
 *
 * Los activos no tienen dirección propia, así que un envío de activo también
 * suma unos sats de portador: cuando llegan los dos, se listan ambos.
 */import { t } from "../lib/i18n";

const AUTH_SEGMENTS = new Set([
  'unlock',
  'welcome',
  'create',
  'restore',
  'index',
]);

export function ReceivedPayment() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { receivedPayment, dismissReceivedPayment, balance, network } =
  useWallet();
  const { formatBitcoin } = usePreferences();
  const segments = useSegments();
  const assetIds = receivedPayment?.assets.map((line) => line.assetId) ?? [];
  const infos = useAssetInfo(assetIds);

  if (!receivedPayment) return null;

  const handleDismiss = () => {
    dismissReceivedPayment();
    const [first, second] = segments as string[];
    if (!first || AUTH_SEGMENTS.has(first)) return;
    if (first === '(tabs)' && (!second || second === 'index')) return;
    router.replace('/(tabs)');
  };

  const { sats, assets, recoverableSats } = receivedPayment;
  const hasAssets = assets.length > 0;
  const title = hasAssets ? t("Pago con activo recibido") : t("Pago recibido");

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleDismiss}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={t("Cerrar el aviso de pago recibido")}
          onPress={handleDismiss}
        />

        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.icon}>
            <Icon name="checkmark" size={26} color={colors.success} />
          </View>

          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>

          {!hasAssets && sats > 0 ?
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
              {formatBitcoin(sats)}
            </Text> :
          null}

          {hasAssets ?
          <View style={styles.assets}>
              {assets.map((line) => {
              const info = infos[line.assetId];
              const ticker =
              info?.ticker ?? shortAssetId(line.assetId);
              const decimals = info?.decimals ?? 0;
              return (
                <View key={line.assetId} style={styles.assetRow}>
                    <Text style={styles.assetTicker}>{ticker}</Text>
                    <Text style={styles.assetAmount} numberOfLines={1}>
                      {formatUnits(line.amount, decimals)} {ticker}
                    </Text>
                  </View>);

            })}
              {sats > 0 ?
            <Text style={styles.carrier}>
                  + {formatSats(sats)}{' '}{t("sats de portador")}
            </Text> :
            null}
            </View> :
          null}

          <Text style={styles.text}>
            {hasAssets ? t("El activo ya está en tu dirección Arkade de {0}, junto a los sats de portador.", [
            network.label]) :
            recoverableSats > 0 ? t("{0} sats llegaron por debajo del dust del operador: figuran como recuperables y se liquidan en un intercambio por lotes desde Configuración → Avanzado → Salidas virtuales.", [
            formatSats(
              recoverableSats
            )]) : t("Los sats ya están en tu saldo. No hace falta hacer nada más.")
            }
          </Text>

          {balance ?
          <View style={styles.balanceRow}>
              <Text style={styles.balanceLabel}>
                {balance.recoverable > 0 ? t("Saldo total") : t("Saldo disponible")}
              </Text>
              <Text style={styles.balanceValue}>
                {formatSats(balance.available + balance.recoverable)} sats
              </Text>
            </View> :
          null}

          <View style={styles.actions}>
            <Button
              title={t("Ver historial")}
              variant="secondary"
              onPress={() => {
                dismissReceivedPayment();
                router.replace('/(tabs)/history');
              }}
            />
            <Button title={t("Entendido")} onPress={handleDismiss} />
          </View>
        </View>
      </View>
    </Modal>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg
  },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.successSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.success
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center'
  },
  amount: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
    textAlign: 'center'
  },
  assets: {
    alignSelf: 'stretch',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 6,
    marginTop: spacing.xs
  },
  assetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  assetTicker: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6
  },
  assetAmount: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1
  },
  carrier: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'right'
  },
  text: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center'
  },
  balanceRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    marginTop: spacing.xs
  },
  balanceLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700'
  },
  balanceValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700'
  },
  actions: {
    alignSelf: 'stretch',
    gap: spacing.sm,
    marginTop: spacing.sm
  }
});
