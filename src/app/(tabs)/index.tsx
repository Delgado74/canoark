import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View } from
'react-native';
import { router } from 'expo-router';
import { ArkadeCash } from '@arkade-os/sdk';
import {
  Badge,
  Card,
  ErrorBanner,
  Notice,
  Screen } from
'../../components/ui';
import { fonts, spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import { useFiatPrices, usePreferences } from '../../hooks/usePreferences';
import { arkadeAddressHrp } from '../../lib/arkade/lightning';
import { parseDestination } from '../../lib/bip21';
import { formatSats } from '../../lib/format';
import { BrandMark, BrandWordmark } from '../../components/BrandMark';
import { Icon, type IconName } from '../../components/Icon';
import { QrScannerModal } from '../../components/QrScannerModal';
import { NfcScanModal } from '../../components/NfcScanModal';
import { AssetBalances } from '../../components/AssetBalances';
import { isNfcSupported } from '../../lib/nfc';
import {
  TransactionRow,
  transactionKey } from
'../../components/TransactionRow';import { t } from "../../lib/i18n";

function QuickAction({
  icon,
  label,
  onPress




}: {icon: IconName;label: string;onPress: () => void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <View style={styles.actionIcon}>
        <Icon name={icon} size={20} color={colors.primary} />
      </View>
      <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
    </Pressable>);

}

export default function WalletScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    balance,
    history,
    network,
    refresh,
    refreshing,
    error,
    syncError,
    syncWarning,
    walletMode
  } = useWallet();
  const { bitcoinParts, preferences } = usePreferences();
  const { formatFiatValue } = useFiatPrices();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [nfcOpen, setNfcOpen] = useState(false);
  const [nfcSupported, setNfcSupported] = useState(false);

  useEffect(() => {
    let active = true;
    void isNfcSupported().then((supported) => {
      if (active) setNfcSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleHomePayload = (
    data: string,
    source: 'qr' | 'nfc'
  ): string | null => {
    const raw = data.trim();
    if (!raw) {
      return source === 'nfc'
        ? t("La tarjeta NFC está vacía.")
        : t("El QR está vacío.");
    }

    try {
      ArkadeCash.fromString(raw);
      if (source === 'nfc') setNfcOpen(false);
      else setScannerOpen(false);
      router.push({
        pathname: '/settings/cash',
        params: { mode: 'claim', token: raw }
      });
      return null;
    } catch {
      // No es un vale; intentamos como destino de pago.
    }

    const parsed = parseDestination(raw);
    if (parsed.kind === 'unknown') {
      const hrp = arkadeAddressHrp(raw);
      if (hrp) {
        return t("Esa dirección Arkade es de {0}. CanoArk está conectado a {1}: usa una dirección {2}….", [
          hrp === 'ark' ? t("Bitcoin mainnet") : t("otra red de pruebas"),
          network.label,
          network.addressPrefix
        ]);
      }
      return source === 'nfc'
        ? t("Esa tarjeta NFC no contiene una dirección Arkade, dirección Lightning ni vale válido.")
        : t("Ese QR no contiene una dirección, factura Lightning ni vale válido.");
    }

    if (source === 'nfc') setNfcOpen(false);
    else setScannerOpen(false);
    router.push({ pathname: '/send', params: { destination: raw } });
    return null;
  };
  /*
   * El subdust recibido no es gastable suelto (`available`), pero sí es dinero
   * de la wallet: se muestra sumado en el total y se discrimina en el desglose.
   */
  const displayBalance = balance ?
  balance.available + balance.recoverable :
  0;
  const hasRecoverable = (balance?.recoverable ?? 0) > 0;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} bottomInset={false}>
      <View style={styles.header}>
        <View style={styles.brandGroup}>
          <BrandMark size={40} rocking={refreshing} />
          <View>
            <BrandWordmark size={23} />
            <Text style={styles.brandSub}>
              {walletMode === 'hd' ? t("Direcciones rotativas") : t("Dirección estática")}
            </Text>
          </View>
        </View>
        <Badge label={network.label} tone="primary" />
      </View>

      {error ? <ErrorBanner message={error} /> : null}
      {!error && syncError ?
      <ErrorBanner
        message={t("No se pudo actualizar el saldo: {0}", [syncError])}
      /> :
      null}
      {syncWarning ? <Notice tone="warning">{syncWarning}</Notice> : null}

      <Card>
        <View style={styles.balanceHead}>
          <Text style={styles.eyebrow}>
            {hasRecoverable ? t("Saldo total") : t("Saldo disponible")}
          </Text>
          {refreshing ?
          <View style={styles.syncing}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.syncingText}>{t("Sincronizando")}</Text>
            </View> :
          null}
        </View>
        {balance ?
        <>
            <View style={styles.balanceRow}>
              <Text
              style={styles.balanceValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
                {bitcoinParts(displayBalance).value}
              </Text>
              {bitcoinParts(displayBalance).unit ?
            <Text style={styles.balanceUnit}>
                  {bitcoinParts(displayBalance).unit}
                </Text> :
            null}
            </View>
            {preferences.currency !== 'BTC' &&
          formatFiatValue(displayBalance) ?
          <Text style={styles.fiat}>
                ≈ {formatFiatValue(displayBalance)}
              </Text> :
          null}

            {balance.preconfirmed > 0 || balance.recoverable > 0 || balance.boarding > 0 ?
            <View style={styles.breakdown}>
              {hasRecoverable ?
            <View style={styles.breakdownItem}>
                  <Text style={styles.breakdownLabel}>{t("Gastable")}</Text>
                  <Text style={styles.breakdownValue}>
                    {formatSats(balance.available)} sats
                  </Text>
                </View> :
            null}
              <View style={styles.breakdownItem}>
                <Text style={styles.breakdownLabel}>{t("Liquidado")}</Text>
                <Text style={styles.breakdownValue}>
                  {formatSats(balance.settled)} sats
                </Text>
              </View>
              <View style={styles.breakdownItem}>
                <Text style={styles.breakdownLabel}>{t("Preconfirmado")}</Text>
                <Text style={styles.breakdownValue}>
                  {formatSats(balance.preconfirmed)} sats
                </Text>
              </View>
              {balance.recoverable > 0 ?
            <View style={styles.breakdownItem}>
                  <Text style={styles.breakdownLabel}>{t("Recuperable")}</Text>
                  <Text style={styles.breakdownValue}>
                    {formatSats(balance.recoverable)} sats
                  </Text>
                </View> :
            null}
              {balance.boarding > 0 ?
            <View style={styles.breakdownItem}>
                  <Text style={styles.breakdownLabel}>{t("Boarding")}</Text>
                  <Text style={styles.breakdownValue}>
                    {formatSats(balance.boarding)} sats
                  </Text>
                </View> :
            null}
            </View> :
            null}

            {balance.boarding > 0 ?
          <View style={styles.boarding}>
                <Text style={styles.boardingTitle}>{t("Boarding pendiente:")}{' '}
              {bitcoinParts(balance.boarding).value}{' '}
                  {bitcoinParts(balance.boarding).unit}
                </Text>
                <Text style={styles.boardingText}>
                  {balance.boardingUnconfirmed > 0 ? t("{0} sats sin confirmar.", [
              formatSats(balance.boardingUnconfirmed)]) : t("{0} sats confirmados, en cola de liquidación.", [
              formatSats(balance.boardingConfirmed)])}{' '}{t("Al confirmarse se convierten en saldo Arkade automáticamente.")}

            </Text>
              </View> :
          null}

            {balance.recoverable > 0 ?
          <Pressable
            onPress={() => router.push('/advanced/vtxos')}
            accessibilityRole="button"
          >
                <Text style={styles.recoverableText}>
                  {formatSats(balance.recoverable)}{' '}{t("sats están en salidas virtuales por debajo del dust del operador o ya barridas. Toca para abrir Salidas virtuales →")}


            </Text>
              </Pressable> :
          null}
          </> :

        <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>{t("Sincronizando…")}</Text>
          </View>
        }
      </Card>

      {balance && balance.assets.length > 0 ?
      <AssetBalances assets={balance.assets} /> :
      null}

      <View style={styles.actions}>
        <QuickAction
          icon="arrow-down"
          label={t("Recibir")}
          onPress={() => router.push({ pathname: '/receive', params: { tab: 'arkade' } })}
        />
        <QuickAction
          icon="qr-code-outline"
          label={t("Escanear")}
          onPress={() => setScannerOpen(true)}
        />
        {nfcSupported ?
        <QuickAction
          icon="radio-outline"
          label={t("NFC")}
          onPress={() => setNfcOpen(true)}
        /> :
        null}
        <QuickAction
          icon="swap-horizontal"
          label={t("Swap")}
          onPress={() => router.push('/swap')}
        />
        <QuickAction
          icon="arrow-up"
          label={t("Enviar")}
          onPress={() => router.push('/send')}
        />
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} accessibilityRole="header">{t("Últimos movimientos")}

        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Ver todo el historial")}
          onPress={() => router.push('/(tabs)/history')}
          hitSlop={10}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <Text style={styles.sectionLink}>{t("Ver todo")}</Text>
        </Pressable>
      </View>

      {history.length === 0 ?
      <Card>
          <Text style={styles.muted}>{t("Aún no hay movimientos. Recibe tus primeros sats para empezar. Puedes depositar onchain desde Recibir → Onchain.")}


        </Text>
        </Card> :

      <View style={styles.list}>
          {history.slice(0, 4).map((tx, index) =>
        <TransactionRow key={`${transactionKey(tx)}-${index}`} tx={tx} />
        )}
        </View>
      }

      <QrScannerModal
        visible={scannerOpen}
        title={t("Escanear QR")}
        hint={t("Apunta a un QR de pago o vale, o elige una imagen de tu galería.")}
        onClose={() => setScannerOpen(false)}
        onScanned={(data) => handleHomePayload(data, 'qr')}
      />
      <NfcScanModal
        visible={nfcOpen}
        title={t("Pagar con NFC")}
        hint={t("Acerca una tarjeta NFC con una dirección Arkade o Lightning para pagar.")}
        onClose={() => setNfcOpen(false)}
        onRead={(data) => handleHomePayload(data, 'nfc')}
      />
    </Screen>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  brandSub: {
    color: colors.textMuted,
    fontFamily: fonts.sans,
    fontSize: 11,
    fontWeight: '600',
    paddingTop: 1
  },
  balanceHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  eyebrow: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase'
  },
  syncing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs
  },
  syncingText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600'
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm
  },
  balanceValue: {
    color: colors.text,
    fontFamily: fonts.monoMedium,
    fontSize: 40,
    fontWeight: '700',
    letterSpacing: -1,
    flexShrink: 1
  },
  balanceUnit: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 16,
    fontWeight: '600',
    paddingBottom: 7
  },
  fiat: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 14
  },
  breakdown: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingTop: spacing.xs
  },
  breakdownItem: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    gap: 1
  },
  breakdownLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4
  },
  breakdownValue: {
    color: colors.text,
    fontFamily: fonts.monoMedium,
    fontSize: 12,
    fontWeight: '600'
  },
  boarding: {
    backgroundColor: colors.warningSoft,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.warning,
    padding: spacing.sm,
    gap: 2
  },
  boardingTitle: {
    color: colors.warning,
    fontSize: 13,
    fontWeight: '700'
  },
  boardingText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17
  },
  recoverableText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.xs
  },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: spacing.xs
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft
  },
  actionLabel: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700'
  },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm
  },
  muted: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm
  },
  sectionTitle: {
    color: colors.text,
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '700'
  },
  sectionLink: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700'
  },
  list: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden'
  },
  pressed: {
    opacity: 0.75
  }
});
