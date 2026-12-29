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
  Title } from
'../../components/ui';
import type { IconName } from '../../components/Icon';
import { spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import { usePreferences } from '../../hooks/usePreferences';
import { walletModeLabel, type WalletMode } from '../../lib/arkade/walletMode';
import { openExternalUrl } from '../../lib/device';
import { errorMessage } from '../../lib/format';
import { AUTO_LOCK_OPTIONS, autoLockLabel } from '../../lib/preferences';
import { languageLabel, t } from '../../lib/i18n';

const REPO_URL = 'https://github.com/Delgado74/canoark';

function SettingsItem({
  icon,
  label,
  value,
  open,
  onToggle,
  children







}: {icon: IconName;label: string;value?: string;open: boolean;onToggle: () => void;children: ReactNode;}) {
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
    </View>);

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
    applyWalletMode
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
  setOpen((current) => {
    const next = current === id ? null : id;
    if (next !== 'backup') setRevealed(null);
    return next;
  });

  const confirmLock = () => {
    void lock();
  };

  const confirmWipe = () => {
    Alert.alert(t("Borrar billetera"), t("Se eliminan la frase cifrada, la sesión y las bases de datos locales. Si no guardaste la frase, los fondos se pierden para siempre."),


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
    }]

    );
  };

  const reveal = () => {
    Alert.alert(t("Mostrar frase de recuperación"), t("Asegúrate de que nadie más pueda ver la pantalla. No la compartas."),


    [
    { text: t("Cancelar"), style: 'cancel' },
    {
      text: t("Mostrar"),
      onPress: () => {
        const phrase = revealMnemonic();
        if (!phrase) {
          Alert.alert(t("Error"), t("La billetera está bloqueada."));
          return;
        }
        setRevealed(phrase);
      }
    }]

    );
  };

  const unitValue =
  preferences.unit === 'BIP177' ? t("₿ (BIP177)") : preferences.unit;

  const rememberPassphrase = async () => {
    setSavingPassphrase(true);
    try {
      const mode = await savePassphrase(passToSave, {
        useBiometrics: biometricAvailable
      });
      setPassToSave('');
      Alert.alert(t("Contraseña guardada"),

      mode === 'biometric' ? t("La próxima vez podrás desbloquear con huella o rostro.") : t("La contraseña quedó cifrada por el Keystore del dispositivo. Podrás desbloquear con un toque.")


      );
    } catch (err) {
      Alert.alert(t("Error"), errorMessage(err));
    } finally {
      setSavingPassphrase(false);
    }
  };

  const forgetPassphrase = () => {
    Alert.alert(t("Olvidar contraseña guardada"), t("Tendrás que escribir tu contraseña la próxima vez que se bloquee la billetera."),


    [
    { text: t("Cancelar"), style: 'cancel' },
    {
      text: t("Olvidar"),
      style: 'destructive',
      onPress: () => {
        void (async () => {
          try {
            await forgetSavedPassphrase();
          } catch (err) {
            Alert.alert(t("Error"), errorMessage(err));
          }
        })();
      }
    }]

    );
  };

  const changeWalletMode = (mode: WalletMode) => {
    if (mode === walletMode) return;
    Alert.alert(t("Cambiar direcciones de recepción"), t("Se reabrirá la sesión con el operador para aplicar el cambio. Las direcciones anteriores siguen siendo válidas y tus fondos no se mueven."),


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
    }]

    );
  };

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

        <SettingsItem
          icon="notifications-outline"
          label={t("Notificaciones")}
          value={t("Desactivadas")}
          open={open === 'notifications'}
          onToggle={() => toggle('notifications')}
        >
          <Paragraph muted>{t("Las recepciones Lightning requieren la app abierta hasta completar el swap. Las notificaciones push todavía no están disponibles.")}


          </Paragraph>
        </SettingsItem>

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

        <SettingsItem
          icon="help-buoy-outline"
          label={t("Soporte")}
          open={open === 'support'}
          onToggle={() => toggle('support')}
        >
          <Paragraph muted>{t("Reporta problemas o consulta el código fuente en GitHub.")}

          </Paragraph>
          <Button
            title={t("Abrir GitHub")}
            variant="secondary"
            onPress={() => {
              void openExternalUrl(REPO_URL);
            }}
          />
        </SettingsItem>

        <MenuRow
          icon="extension-puzzle-outline"
          label={t("Avanzado")}
          value={t("Mint, monedas, solvers, LNURL")}
          onPress={() => router.push('/advanced')}
        />
      </View>

      <SectionLabel>{t("Seguridad")}</SectionLabel>
      <View style={styles.group}>
        <SettingsItem
          icon="key-outline"
          label={t("Respaldo")}
          value={revealed ? t("Visible") : t("Frase de recuperación")}
          open={open === 'backup'}
          onToggle={() => toggle('backup')}
        >
          {revealed ?
          <>
              <View style={styles.words}>
                {revealed.split(' ').map((word, index) =>
              <View key={`${word}-${index}`} style={styles.word}>
                    <Text style={styles.wordIndex}>{index + 1}</Text>
                    <Text style={styles.wordText}>{word}</Text>
                  </View>
              )}
              </View>
              <Notice tone="danger">{t("Quien tenga esta frase puede gastar tus fondos. Guárdala offline.")}


            </Notice>
              <Button
              title={t("Ocultar frase")}
              variant="secondary"
              onPress={() => setRevealed(null)}
            />
            </> :

          <>
              <Paragraph muted>{t("Muestra las 12 palabras para respaldarlas. Se requiere confirmación y la billetera debe estar desbloqueada.")}


            </Paragraph>
              <Button title={t("Mostrar frase")} onPress={reveal} />
            </>
          }
        </SettingsItem>

        <SettingsItem
          icon="lock-closed-outline"
          label={t("Bloqueo")}
          value={
          savedPassphraseMode === 'biometric' ? t("Biometría") :

          savedPassphraseMode === 'device' ? t("Contraseña guardada") : t("Contraseña")


          }
          open={open === 'lock'}
          onToggle={() => toggle('lock')}
        >
          <Paragraph muted>{t("La billetera se bloquea sola tras")}
            {' '}
            {autoLockLabel(preferences.autoLockMinutes)}{t("en segundo plano y cierra la sesión con el operador. Al volver, desbloquea con")}
            {' '}
            {savedPassphraseMode === 'biometric' ? t("huella o rostro.") :

            savedPassphraseMode === 'device' ? t("un toque usando la contraseña guardada.") : t("tu contraseña.")

            }
          </Paragraph>
          <Segmented
            value={preferences.autoLockMinutes}
            onChange={setAutoLockMinutes}
            options={AUTO_LOCK_OPTIONS}
          />
          {savedPassphraseMode === 'none' ?
          <>
              <Paragraph muted>
                {biometricAvailable ? t("Marca Recordar contraseña para desbloquear con huella o rostro sin escribirla. Se cifra con el Keystore del dispositivo y exige biometría al usarla.") : t("Sin biometría compatible, puedes marcar Recordar contraseña para guardarla cifrada por el Keystore del dispositivo y desbloquear sin escribirla. Cualquiera con acceso al teléfono desbloqueado y a CanoArk podría abrirla.")

              }
              </Paragraph>
              <Field
              label={t("Contraseña actual")}
              value={passToSave}
              onChangeText={setPassToSave}
              placeholder={t("Escribe tu contraseña para guardarla")}
              secureTextEntry
              showPasswordToggle
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
            />
              <Button
              title={
              biometricAvailable ? t("Recordar contraseña con biometría") : t("Recordar contraseña en este dispositivo")


              }
              onPress={rememberPassphrase}
              loading={savingPassphrase}
              disabled={!passToSave || savingPassphrase}
            />
            </> :

          <>
              <Paragraph muted>
                {savedPassphraseMode === 'biometric' ? t("Tu contraseña está guardada cifrada y protegida por biometría. Puedes olvidarla y volver a escribirla siempre que quieras.") : t("Tu contraseña está guardada cifrada por el Keystore del dispositivo. Cualquiera con acceso al teléfono desbloqueado y a CanoArk puede abrir la billetera.")

              }
              </Paragraph>
              <Button
              title={t("Olvidar contraseña guardada")}
              variant="secondary"
              onPress={forgetPassphrase}
            />
            </>
          }
          <Button
            title={t("Bloquear ahora")}
            variant="secondary"
            onPress={confirmLock}
          />
        </SettingsItem>

        <SettingsItem
          icon="navigate-outline"
          label={t("Direcciones")}
          value={walletModeLabel(walletMode)}
          open={open === 'addresses'}
          onToggle={() => toggle('addresses')}
        >
          <Paragraph muted>{t("CanoArk usa una única dirección Arkade y una única de boarding, como Arkade Wallet. Tus fondos no se mueven y la dirección antigua sigue siendo válida.")}



          </Paragraph>
          {walletMode === 'hd' ?
          <Button
            title={t("Usar dirección estática")}
            variant="secondary"
            onPress={() => changeWalletMode('static')}
          /> :
          null}
        </SettingsItem>

        <SettingsItem
          icon="trash-outline"
          label={t("Reset")}
          value={t("Borrar billetera")}
          open={open === 'reset'}
          onToggle={() => toggle('reset')}
        >
          <Paragraph muted>{t("Borra todos los datos locales de CanoArk en este dispositivo. No afecta a los fondos si conservas la frase de recuperación.")}


          </Paragraph>
          <Button
            title={t("Borrar billetera de este dispositivo")}
            variant="danger"
            onPress={confirmWipe}
            disabled={busy || status !== 'unlocked'}
          />
        </SettingsItem>
      </View>

      <Card title={t("Red y operador")}>
        <Row label={t("Dirección Arkade")} value={address ?? '—'} mono />
        <Row label={t("Boarding")} value={boardingAddress ?? '—'} mono />
        <Row
          label={t("Boarding pendiente")}
          value={balance ? `${balance.boarding} sats` : '—'}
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
  },
  words: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm
  },
  word: {
    width: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 8,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8
  },
  wordIndex: {
    color: colors.textMuted,
    fontSize: 11,
    width: 16,
    textAlign: 'right'
  },
  wordText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600'
  }
});
