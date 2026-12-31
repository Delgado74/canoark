import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Field,
  Notice,
  Paragraph,
  Screen,
  Title } from
'../components/ui';
import { BrandMark, BrandWordmark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { HelpTip } from '../components/HelpTip';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { useWallet } from '../hooks/useWallet';
import { errorMessage } from '../lib/format';
import { readSavedPassphraseForUnlock } from '../lib/arkade/identity';import { t } from "../lib/i18n";

export default function UnlockScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    status,
    busy,
    unlock,
    network,
    error,
    biometricAvailable,
    savedPassphraseMode,
    forgetSavedPassphrase
  } = useWallet();
  const [localError, setLocalError] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [remember, setRemember] = useState(savedPassphraseMode !== 'none');
  const [editingPassphrase, setEditingPassphrase] = useState(false);

  useEffect(() => {
    setRemember(savedPassphraseMode !== 'none');
    if (savedPassphraseMode !== 'device') {
      setEditingPassphrase(false);
    }
    if (savedPassphraseMode === 'none') {
      setPassphrase('');
    }
  }, [savedPassphraseMode]);

  // Si la contraseña está recordada en el Keystore, se autorrellena al abrir.
  // En modo biométrico no se lee hasta pulsar Desbloquear, que pide la huella.
  useEffect(() => {
    if (status !== 'locked' || savedPassphraseMode !== 'device') return;
    let cancelled = false;
    void readSavedPassphraseForUnlock().then((saved) => {
      if (!cancelled && saved) setPassphrase(saved);
    });
    return () => {
      cancelled = true;
    };
  }, [status, savedPassphraseMode]);

  if (status === 'unlocked') return <Redirect href="/(tabs)" />;
  if (status === 'empty') return <Redirect href="/welcome" />;

  const onUnlock = async () => {
    setLocalError(null);
    try {
      if (!passphrase) {
        if (savedPassphraseMode === 'biometric') {
          await unlock({ useBiometrics: true });
          router.replace('/(tabs)');
          return;
        }
        if (savedPassphraseMode === 'device') {
          await unlock({ useSavedPassphrase: true });
          router.replace('/(tabs)');
          return;
        }
        setLocalError(t("Escribe tu contraseña para desbloquear."));
        return;
      }
      await unlock({
        passphrase,
        savePassphrase: remember && savedPassphraseMode === 'none'
      });
      router.replace('/(tabs)');
    } catch (err) {
      setLocalError(errorMessage(err));
    }
  };

  const onToggleRemember = () => {
    if (!remember) {
      setRemember(true);
      return;
    }
    if (savedPassphraseMode === 'none') {
      setRemember(false);
      return;
    }
    Alert.alert(t("Dejar de recordar la contraseña"), t("Si desmarcas esta opción, la contraseña ya no se guardará en este dispositivo. La próxima vez que se bloquee la billetera tendrás que escribirla."),


    [
    { text: t("Cancelar"), style: 'cancel' },
    {
      text: t("Dejar de recordar"),
      style: 'destructive',
      onPress: () => {
        void (async () => {
          try {
            await forgetSavedPassphrase();
            setRemember(false);
          } catch (err) {
            Alert.alert(t("Error"), errorMessage(err));
          }
        })();
      }
    }]

    );
  };

  const unlockDescription =
  savedPassphraseMode === 'biometric' ? t("Pulsa Desbloquear para confirmar con huella o rostro, o escribe tu contraseña.") :

  savedPassphraseMode === 'device' ? t("Tu contraseña está recordada en este dispositivo. Pulsa Desbloquear para entrar.") : t("Escribe tu contraseña para descifrar la billetera en este dispositivo.");

  const unlockHelp = biometricAvailable
    ? unlockDescription
    : `${unlockDescription}\n\n${
        remember
          ? t("Este dispositivo no ofrece biometría compatible. La contraseña quedará guardada cifrada por el Keystore del dispositivo.")
          : t("Este dispositivo no ofrece biometría compatible. Puedes marcar «Recordar contraseña» para guardarla cifrada en el dispositivo.")
      }`;



  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <BrandMark size={38} />
          <BrandWordmark size={22} />
        </View>
        <Badge label={network.label} tone="primary" />
      </View>

      <Card
        title={t("Billetera bloqueada")}
        help={unlockHelp}
      >
        <View style={styles.lockIconWrap}>
          <Icon name="lock-closed-outline" size={32} color={colors.textMuted} />
        </View>
        {localError ?
        <ErrorBanner
          message={localError}
          onDismiss={() => setLocalError(null)}
        /> :
        null}
        {!localError && error ? <ErrorBanner message={error} /> : null}

        {savedPassphraseMode === 'device' && !editingPassphrase ? (
          <View style={styles.savedBox}>
            <View style={styles.savedBoxRow}>
              <Icon name="key-outline" size={18} color={colors.primary} />
              <Text style={styles.savedBoxText}>
                {t("Contraseña guardada en este dispositivo")}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPassphrase('');
                setEditingPassphrase(true);
              }}
              hitSlop={8}
            >
              <Text style={styles.savedBoxLink}>{t("Escribir otra contraseña")}</Text>
            </Pressable>
          </View>
        ) : (
          <Field
            label={t("Contraseña")}
            value={passphrase}
            onChangeText={(value) => {
              setPassphrase(value);
              if (localError) setLocalError(null);
            }}
            placeholder={
              savedPassphraseMode === 'biometric'
                ? t("Huella, rostro o tu contraseña")
                : t("Tu contraseña de desbloqueo")
            }
            secureTextEntry
            showPasswordToggle
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            onSubmitEditing={() => void onUnlock()}
          />
        )}
        <Pressable
          onPress={onToggleRemember}
          style={styles.checkRow}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: remember }}
          accessibilityLabel={t("Recordar contraseña")}
        >
          <View style={[styles.checkbox, remember && styles.checkboxChecked]}>
            {remember ?
            <Icon name="checkmark" size={16} color={colors.primaryText} /> :
            null}
          </View>
          <View style={styles.checkText}>
            <View style={styles.checkLabelRow}>
              <Text style={styles.checkLabel}>{t("Recordar contraseña")}</Text>
              <HelpTip
                text={
                  remember
                    ? biometricAvailable
                      ? t("Se guardará para desbloquear con huella o rostro.")
                      : t("Se guardará cifrada en este dispositivo.")
                    : t("Tendrás que escribirla cada vez que se bloquee.")
                }
                title={t("Recordar contraseña")}
              />
            </View>
          </View>
        </Pressable>
        <Button title={t("Desbloquear")} onPress={onUnlock} loading={busy} />
      </Card>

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
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  lockIconWrap: {
    alignItems: 'center',
    paddingVertical: spacing.sm
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  checkText: {
    flex: 1,
    gap: 2
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary
  },
  checkLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs
  },
  checkLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600'
  },
  savedBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs
  },
  savedBoxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  savedBoxText: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '600'
  },
  savedBoxLink: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700'
  }
});
