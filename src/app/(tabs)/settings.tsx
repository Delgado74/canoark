import { useCallback, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Constants from 'expo-constants';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Field,
  MenuRow,
  Notice,
  Paragraph,
  Row,
  Screen,
  SectionLabel,
  Segmented,
  Title,
} from '../../components/ui';
import type { IconName } from '../../components/Icon';
import { spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import { usePreferences } from '../../hooks/usePreferences';
import { walletModeLabel, type WalletMode } from '../../lib/arkade/walletMode';
import { openExternalUrl } from '../../lib/device';
import { errorMessage } from '../../lib/format';
import { AUTO_LOCK_OPTIONS, autoLockLabel } from '../../lib/preferences';

const REPO_URL = 'https://github.com/Delgado74/canoark';

function SettingsItem({
  icon,
  label,
  value,
  open,
  onToggle,
  children,
}: {
  icon: IconName;
  label: string;
  value?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View>
      <MenuRow
        icon={icon}
        label={label}
        value={value}
        expanded={open}
        onPress={onToggle}
      />
      {open ? <View style={styles.itemBody}>{children}</View> : null}
    </View>
  );
}

export default function SettingsScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    network,
    status,
    address,
    boardingAddress,
    balance,
    refresh,
    refreshing,
    lock,
    wipe,
    busy,
    error,
    biometricAvailable,
    savedPassphraseMode,
    savePassphrase,
    forgetSavedPassphrase,
    revealMnemonic,
    walletMode,
    applyWalletMode,
  } = useWallet();
  const { preferences, setAutoLockMinutes } = usePreferences();

  const version = Constants.expoConfig?.version ?? '0.2.0';

  const [open, setOpen] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [passToSave, setPassToSave] = useState('');
  const [savingPassphrase, setSavingPassphrase] = useState(false);

  useFocusEffect(
    useCallback(
      () => () => {
        setRevealed(null);
      },
      []
    )
  );

  const toggle = (id: string) =>
    setOpen(current => {
      const next = current === id ? null : id;
      if (next !== 'backup') setRevealed(null);
      return next;
    });

  const confirmLock = () => {
    void lock();
  };

  const confirmWipe = () => {
    Alert.alert(
      'Borrar billetera',
      'Se eliminan la frase cifrada, la sesión y las bases de datos locales. Si no guardaste la frase, los fondos se pierden para siempre.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar todo',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await wipe();
              } catch (err) {
                Alert.alert('Error', errorMessage(err));
              }
            })();
          },
        },
      ]
    );
  };

  const reveal = () => {
    Alert.alert(
      'Mostrar frase de recuperación',
      'Asegúrate de que nadie más pueda ver la pantalla. No la compartas.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Mostrar',
          onPress: () => {
            const phrase = revealMnemonic();
            if (!phrase) {
              Alert.alert('Error', 'La billetera está bloqueada.');
              return;
            }
            setRevealed(phrase);
          },
        },
      ]
    );
  };

  const unitValue =
    preferences.unit === 'BIP177' ? '₿ (BIP177)' : preferences.unit;

  const rememberPassphrase = async () => {
    setSavingPassphrase(true);
    try {
      const mode = await savePassphrase(passToSave, {
        useBiometrics: biometricAvailable,
      });
      setPassToSave('');
      Alert.alert(
        'Contraseña guardada',
        mode === 'biometric'
          ? 'La próxima vez podrás desbloquear con huella o rostro.'
          : 'La contraseña quedó cifrada por el Keystore del dispositivo. Podrás desbloquear con un toque.'
      );
    } catch (err) {
      Alert.alert('Error', errorMessage(err));
    } finally {
      setSavingPassphrase(false);
    }
  };

  const forgetPassphrase = () => {
    Alert.alert(
      'Olvidar contraseña guardada',
      'Tendrás que escribir tu contraseña la próxima vez que se bloquee la billetera.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Olvidar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await forgetSavedPassphrase();
              } catch (err) {
                Alert.alert('Error', errorMessage(err));
              }
            })();
          },
        },
      ]
    );
  };

  const changeWalletMode = (mode: WalletMode) => {
    if (mode === walletMode) return;
    Alert.alert(
      'Cambiar direcciones de recepción',
      'Se reabrirá la sesión con el operador para aplicar el cambio. Las direcciones anteriores siguen siendo válidas y tus fondos no se mueven.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Aplicar',
          onPress: () => {
            void (async () => {
              try {
                await applyWalletMode(mode);
              } catch (err) {
                Alert.alert('Error', errorMessage(err));
              }
            })();
          },
        },
      ]
    );
  };

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} bottomInset={false}>
      <View style={styles.header}>
        <Title>Configuración</Title>
        <Badge label={`v${version}`} tone="neutral" />
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      <SectionLabel>General</SectionLabel>
      <View style={styles.group}>
        <MenuRow
          icon="cash-outline"
          label="Moneda"
          value={preferences.currency}
          onPress={() => router.push('/settings/currency')}
        />
        <MenuRow
          icon="phone-portrait-outline"
          label="Pantalla"
          value={unitValue}
          onPress={() => router.push('/settings/display')}
        />

        <SettingsItem
          icon="notifications-outline"
          label="Notificaciones"
          value="Desactivadas"
          open={open === 'notifications'}
          onToggle={() => toggle('notifications')}
        >
          <Paragraph muted>
            Las recepciones Lightning requieren la app abierta hasta completar
            el swap. Las notificaciones push todavía no están disponibles.
          </Paragraph>
        </SettingsItem>

        <SettingsItem
          icon="language-outline"
          label="Idioma"
          value="Español"
          open={open === 'language'}
          onToggle={() => toggle('language')}
        >
          <Paragraph muted>Idioma de la interfaz: español.</Paragraph>
        </SettingsItem>

        <MenuRow
          icon="document-text-outline"
          label="Notas"
          value="Canjear ArkNote"
          onPress={() => router.push('/settings/notes')}
        />

        <MenuRow
          icon="ticket-outline"
          label="Vales"
          value="Emitir y reclamar"
          onPress={() => router.push('/settings/cash')}
        />

        <SettingsItem
          icon="information-circle-outline"
          label="Acerca de"
          value={`v${version}`}
          open={open === 'about'}
          onToggle={() => toggle('about')}
        >
          <Row label="Versión" value={version} />
          <Row label="Red" value={network.label} />
          <Row label="Dinero real" value={network.isMainnet ? 'Sí' : 'No'} />
          <Row label="Operador" value={network.operatorUrl} mono />
          <Row label="Indexer" value={network.indexerUrl} mono />
          <Row label="Delegador" value={network.delegateUrl ?? '—'} mono />
          <Row label="LNURL" value={network.lnurlServer} mono />
          <Button
            title="Abrir explorador"
            variant="secondary"
            onPress={() => {
              void openExternalUrl(network.explorerUrl);
            }}
          />
        </SettingsItem>

        <SettingsItem
          icon="help-buoy-outline"
          label="Soporte"
          open={open === 'support'}
          onToggle={() => toggle('support')}
        >
          <Paragraph muted>
            Reporta problemas o consulta el código fuente en GitHub.
          </Paragraph>
          <Button
            title="Abrir GitHub"
            variant="secondary"
            onPress={() => {
              void openExternalUrl(REPO_URL);
            }}
          />
        </SettingsItem>

        <MenuRow
          icon="extension-puzzle-outline"
          label="Avanzado"
          value="Mint, monedas, solvers, LNURL"
          onPress={() => router.push('/advanced')}
        />
      </View>

      <SectionLabel>Seguridad</SectionLabel>
      <View style={styles.group}>
        <SettingsItem
          icon="key-outline"
          label="Respaldo"
          value={revealed ? 'Visible' : 'Frase de recuperación'}
          open={open === 'backup'}
          onToggle={() => toggle('backup')}
        >
          {revealed ? (
            <>
              <View style={styles.words}>
                {revealed.split(' ').map((word, index) => (
                  <View key={`${word}-${index}`} style={styles.word}>
                    <Text style={styles.wordIndex}>{index + 1}</Text>
                    <Text style={styles.wordText}>{word}</Text>
                  </View>
                ))}
              </View>
              <Notice tone="danger">
                Quien tenga esta frase puede gastar tus fondos. Guárdala
                offline.
              </Notice>
              <Button
                title="Ocultar frase"
                variant="secondary"
                onPress={() => setRevealed(null)}
              />
            </>
          ) : (
            <>
              <Paragraph muted>
                Muestra las 12 palabras para respaldarlas. Se requiere
                confirmación y la billetera debe estar desbloqueada.
              </Paragraph>
              <Button title="Mostrar frase" onPress={reveal} />
            </>
          )}
        </SettingsItem>

        <SettingsItem
          icon="lock-closed-outline"
          label="Bloqueo"
          value={
            savedPassphraseMode === 'biometric'
              ? 'Biometría'
              : savedPassphraseMode === 'device'
                ? 'Contraseña guardada'
                : 'Contraseña'
          }
          open={open === 'lock'}
          onToggle={() => toggle('lock')}
        >
          <Paragraph muted>
            La billetera se bloquea sola tras{' '}
            {autoLockLabel(preferences.autoLockMinutes)} en segundo plano y
            cierra la sesión con el operador. Al volver, desbloquea con{' '}
            {savedPassphraseMode === 'biometric'
              ? 'huella o rostro.'
              : savedPassphraseMode === 'device'
                ? 'un toque usando la contraseña guardada.'
                : 'tu contraseña.'}
          </Paragraph>
          <Segmented
            value={preferences.autoLockMinutes}
            onChange={setAutoLockMinutes}
            options={AUTO_LOCK_OPTIONS}
          />
          {savedPassphraseMode === 'none' ? (
            <>
              <Paragraph muted>
                {biometricAvailable
                  ? 'Marca Recordar contraseña para desbloquear con huella o rostro sin escribirla. Se cifra con el Keystore del dispositivo y exige biometría al usarla.'
                  : 'Sin biometría compatible, puedes marcar Recordar contraseña para guardarla cifrada por el Keystore del dispositivo y desbloquear sin escribirla. Cualquiera con acceso al teléfono desbloqueado y a CanoArk podría abrirla.'}
              </Paragraph>
              <Field
                label="Contraseña actual"
                value={passToSave}
                onChangeText={setPassToSave}
                placeholder="Escribe tu contraseña para guardarla"
                secureTextEntry
                showPasswordToggle
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
              />
              <Button
                title={
                  biometricAvailable
                    ? 'Recordar contraseña con biometría'
                    : 'Recordar contraseña en este dispositivo'
                }
                onPress={rememberPassphrase}
                loading={savingPassphrase}
                disabled={!passToSave || savingPassphrase}
              />
            </>
          ) : (
            <>
              <Paragraph muted>
                {savedPassphraseMode === 'biometric'
                  ? 'Tu contraseña está guardada cifrada y protegida por biometría. Puedes olvidarla y volver a escribirla siempre que quieras.'
                  : 'Tu contraseña está guardada cifrada por el Keystore del dispositivo. Cualquiera con acceso al teléfono desbloqueado y a CanoArk puede abrir la billetera.'}
              </Paragraph>
              <Button
                title="Olvidar contraseña guardada"
                variant="secondary"
                onPress={forgetPassphrase}
              />
            </>
          )}
          <Button
            title="Bloquear ahora"
            variant="secondary"
            onPress={confirmLock}
          />
        </SettingsItem>

        <SettingsItem
          icon="navigate-outline"
          label="Direcciones"
          value={walletModeLabel(walletMode)}
          open={open === 'addresses'}
          onToggle={() => toggle('addresses')}
        >
          <Paragraph muted>
            CanoArk usa una única dirección Arkade y una única de boarding, como
            Arkade Wallet. Tus fondos no se mueven y la dirección antigua sigue
            siendo válida.
          </Paragraph>
          {walletMode === 'hd' ? (
            <Button
              title="Usar dirección estática"
              variant="secondary"
              onPress={() => changeWalletMode('static')}
            />
          ) : null}
        </SettingsItem>

        <SettingsItem
          icon="trash-outline"
          label="Reset"
          value="Borrar billetera"
          open={open === 'reset'}
          onToggle={() => toggle('reset')}
        >
          <Paragraph muted>
            Borra todos los datos locales de CanoArk en este dispositivo. No
            afecta a los fondos si conservas la frase de recuperación.
          </Paragraph>
          <Button
            title="Borrar billetera de este dispositivo"
            variant="danger"
            onPress={confirmWipe}
            disabled={busy || status !== 'unlocked'}
          />
        </SettingsItem>
      </View>

      <Card title="Red y operador">
        <Row label="Dirección Arkade" value={address ?? '—'} mono />
        <Row label="Boarding" value={boardingAddress ?? '—'} mono />
        <Row
          label="Boarding pendiente"
          value={balance ? `${balance.boarding} sats` : '—'}
        />
      </Card>

      <Notice tone="warning">
        CanoArk es software experimental.{' '}
        {network.isMainnet
          ? 'Usa dinero real: verifica direcciones y comisiones.'
          : 'En Mutinynet usa bitcoin de prueba.'}
      </Notice>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  group: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  itemBody: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    paddingTop: spacing.xs,
    backgroundColor: colors.surface,
  },
  words: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  word: {
    width: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 8,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
  wordIndex: {
    color: colors.textMuted,
    fontSize: 11,
    width: 16,
    textAlign: 'right',
  },
  wordText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
});
