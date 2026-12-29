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
  Title,
} from '../components/ui';
import { Icon } from '../components/Icon';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { useWallet } from '../hooks/useWallet';
import { errorMessage } from '../lib/format';
import { readSavedPassphraseForUnlock } from '../lib/arkade/identity';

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
    forgetSavedPassphrase,
  } = useWallet();
  const [localError, setLocalError] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [remember, setRemember] = useState(savedPassphraseMode !== 'none');

  useEffect(() => {
    setRemember(savedPassphraseMode !== 'none');
  }, [savedPassphraseMode]);

  // Si la contraseña está recordada en el Keystore, se autorrellena al abrir.
  // En modo biométrico no se lee hasta pulsar Desbloquear, que pide la huella.
  useEffect(() => {
    if (status !== 'locked' || savedPassphraseMode !== 'device') return;
    let cancelled = false;
    void readSavedPassphraseForUnlock().then(saved => {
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
        setLocalError('Escribe tu contraseña para desbloquear.');
        return;
      }
      await unlock({
        passphrase,
        savePassphrase: remember && savedPassphraseMode === 'none',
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
    Alert.alert(
      'Dejar de recordar la contraseña',
      'Si desmarcas esta opción, la contraseña ya no se guardará en este dispositivo. La próxima vez que se bloquee la billetera tendrás que escribirla.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Dejar de recordar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await forgetSavedPassphrase();
                setRemember(false);
              } catch (err) {
                Alert.alert('Error', errorMessage(err));
              }
            })();
          },
        },
      ]
    );
  };

  const unlockDescription =
    savedPassphraseMode === 'biometric'
      ? 'Pulsa Desbloquear para confirmar con huella o rostro, o escribe tu contraseña.'
      : savedPassphraseMode === 'device'
        ? 'Tu contraseña está recordada en este dispositivo. Pulsa Desbloquear para entrar.'
        : 'Escribe tu contraseña para descifrar la billetera en este dispositivo.';

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Icon name="wallet-outline" size={24} color={colors.primary} />
          <Title>CanoArk</Title>
        </View>
        <Badge label={network.label} tone="primary" />
      </View>

      <Card
        title="Billetera bloqueada"
        subtitle="Desbloquea para abrir la sesión con el operador de Arkade."
      >
        <View style={styles.lockIconWrap}>
          <Icon name="lock-closed-outline" size={32} color={colors.textMuted} />
        </View>
        <Paragraph muted>{unlockDescription}</Paragraph>
        {localError ? (
          <ErrorBanner
            message={localError}
            onDismiss={() => setLocalError(null)}
          />
        ) : null}
        {!localError && error ? <ErrorBanner message={error} /> : null}

        <Field
          label="Contraseña"
          value={passphrase}
          onChangeText={value => {
            setPassphrase(value);
            if (localError) setLocalError(null);
          }}
          placeholder={
            savedPassphraseMode === 'biometric'
              ? 'Huella, rostro o tu contraseña'
              : 'Tu contraseña de desbloqueo'
          }
          secureTextEntry
          showPasswordToggle
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="done"
          onSubmitEditing={() => void onUnlock()}
        />
        <Pressable
          onPress={onToggleRemember}
          style={styles.checkRow}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: remember }}
          accessibilityLabel="Recordar contraseña"
        >
          <View style={[styles.checkbox, remember && styles.checkboxChecked]}>
            {remember ? (
              <Icon name="checkmark" size={16} color={colors.primaryText} />
            ) : null}
          </View>
          <View style={styles.checkText}>
            <Text style={styles.checkLabel}>Recordar contraseña</Text>
            <Text style={styles.checkHint}>
              {remember
                ? biometricAvailable
                  ? 'Se guardará para desbloquear con huella o rostro.'
                  : 'Se guardará cifrada en este dispositivo.'
                : 'Tendrás que escribirla cada vez que se bloquee.'}
            </Text>
          </View>
        </Pressable>
        <Button title="Desbloquear" onPress={onUnlock} loading={busy} />
      </Card>

      {!biometricAvailable ? (
        <Notice tone="info">
          {remember
            ? 'Este dispositivo no ofrece biometría compatible. La contraseña quedará guardada cifrada por el Keystore del dispositivo.'
            : 'Este dispositivo no ofrece biometría compatible. Puedes marcar «Recordar contraseña» para guardarla cifrada en el dispositivo.'}
        </Notice>
      ) : null}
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
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  lockIconWrap: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checkText: {
    flex: 1,
    gap: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  checkHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
  },
});
