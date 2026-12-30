import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  MenuRow,
  Notice,
  Row,
  Screen,
  SectionLabel,
  Title } from
'../../components/ui';
import type { IconName } from '../../components/Icon';
import { spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import { usePreferences } from '../../hooks/usePreferences';
import { walletModeLabel } from '../../lib/arkade/walletMode';
import { openExternalUrl } from '../../lib/device';
import { formatSats } from '../../lib/format';
import { languageLabel, t } from '../../lib/i18n';
import { autoLockLabel } from '../../lib/preferences';


function SettingsItem({
  icon,
  label,
  value,
  help,
  open,
  onToggle,
  children







}: {icon: IconName;label: string;value?: string;help?: string;open: boolean;onToggle: () => void;children: ReactNode;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View>
      <MenuRow
        icon={icon}
        label={label}
        value={value}
        help={help}
        expanded={open}
        onPress={onToggle}
      />
      {open ? <View style={styles.itemBody}>{children}</View> : null}
    </View>);

}

export default function SettingsScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    network,
    address,
    boardingAddress,
    balance,
    refresh,
    refreshing,
    error,
    savedPassphraseMode,
    walletMode
  } = useWallet();
  const { preferences } = usePreferences();

  const version = Constants.expoConfig?.version ?? '0.2.0';

  const unitValue =
    preferences.unit === 'BIP177' ? t("₿ (BIP177)") : preferences.unit;

  const [open, setOpen] = useState<string | null>(null);

  const toggle = (id: string) =>
    setOpen((current) => (current === id ? null : id));

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} bottomInset={false}>
      <View style={styles.header}>
        <Title>{t("Configuración")}</Title>
        <Badge label={`v${version}`} tone="neutral" />
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      <SectionLabel>{t("General")}</SectionLabel>
      <View style={styles.group}>
        <MenuRow
          icon="cash-outline"
          label={t("Moneda")}
          value={preferences.currency}
          onPress={() => router.push('/settings/currency')}
        />
        <MenuRow
          icon="phone-portrait-outline"
          label={t("Pantalla")}
          value={unitValue}
          onPress={() => router.push('/settings/display')}
        />

        <MenuRow
          icon="notifications-outline"
          label={t("Notificaciones")}
          value={t("Desactivadas")}
          onPress={() => router.push('/settings/notifications')}
        />

        <MenuRow
          icon="language-outline"
          label={t("Idioma")}
          value={languageLabel(preferences.language)}
          onPress={() => router.push('/settings/language')}
        />

        <MenuRow
          icon="document-text-outline"
          label={t("Notas")}
          value={t("Canjear ArkNote")}
          onPress={() => router.push('/settings/notes')}
        />

        <MenuRow
          icon="ticket-outline"
          label={t("Vales")}
          value={t("Emitir y reclamar")}
          onPress={() => router.push('/settings/cash')}
        />

        <SettingsItem
          icon="information-circle-outline"
          label={t("Acerca de")}
          value={`v${version}`}
          open={open === 'about'}
          onToggle={() => toggle('about')}
        >
          <Row label={t("Versión")} value={version} />
          <Row label={t("Red")} value={network.label} />
          <Row label={t("Dinero real")} value={network.isMainnet ? t("Sí") : t("No")} />
          <Row label={t("Operador")} value={network.operatorUrl} mono />
          <Row label={t("Indexer")} value={network.indexerUrl} mono />
          <Row label={t("Delegador")} value={network.delegateUrl ?? '—'} mono />
          <Row label="LNURL" value={network.lnurlServer} mono />
          <Button
            title={t("Abrir explorador")}
            variant="secondary"
            onPress={() => {
              void openExternalUrl(network.explorerUrl);
            }}
          />
        </SettingsItem>

        <MenuRow
          icon="help-buoy-outline"
          label={t("Soporte")}
          onPress={() => router.push('/settings/support')}
        />

        <MenuRow
          icon="extension-puzzle-outline"
          label={t("Avanzado")}
          value={t("Mint, monedas, solvers, LNURL")}
          last
          onPress={() => router.push('/advanced')}
        />
      </View>

      <SectionLabel>{t("Seguridad")}</SectionLabel>
      <View style={styles.group}>
        <MenuRow
          icon="key-outline"
          label={t("Respaldo")}
          value={t("Frase de recuperación")}
          onPress={() => router.push('/settings/backup')}
        />

        <MenuRow
          icon="lock-closed-outline"
          label={t("Bloqueo")}
          value={`${
            savedPassphraseMode === 'biometric' ? t("Biometría") :
            savedPassphraseMode === 'device' ? t("Contraseña guardada") : t("Contraseña")
          } · ${autoLockLabel(preferences.autoLockMinutes)}`}
          onPress={() => router.push('/settings/lock')}
        />

        <MenuRow
          icon="navigate-outline"
          label={t("Direcciones")}
          value={walletModeLabel(walletMode)}
          onPress={() => router.push('/settings/addresses')}
        />

        <MenuRow
          icon="trash-outline"
          label={t("Reset")}
          value={t("Borrar billetera")}
          last
          onPress={() => router.push('/settings/reset')}
        />
      </View>

      <Card title={t("Red y operador")}>
        <Row label={t("Dirección Arkade")} value={address ?? '—'} mono />
        <Row label={t("Boarding")} value={boardingAddress ?? '—'} mono />
        <Row
          label={t("Boarding pendiente")}
          value={balance ? `${formatSats(balance.boarding)} sats` : '—'}
        />
      </Card>

      <Notice tone="warning">{t("CanoArk es software experimental.")}
        {' '}
        {network.isMainnet ? t("Usa dinero real: verifica direcciones y comisiones.") : t("En Mutinynet usa bitcoin de prueba.")

        }
      </Notice>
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
  group: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden'
  },
  itemBody: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    paddingTop: spacing.xs,
    backgroundColor: colors.surface
  }
});
