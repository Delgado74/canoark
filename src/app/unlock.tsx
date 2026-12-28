import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
import { colors, spacing } from '../constants/theme';
import { useWallet } from '../hooks/useWallet';
import { errorMessage } from '../lib/format';
import { hasPendingClaim, usePendingClaim } from '../lib/pendingClaim';

export default function UnlockScreen() {
  const {
    status,
    busy,
    unlock,
    network,
    error,
    biometricAvailable,
    savedPassphraseMode,
  } = useWallet();
  const [localError, setLocalError] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [remember, setRemember] = useState(false);
  const pendingClaim = usePendingClaim();

  if (status === 'unlocked')
    return pendingClaim ? null : <Redirect href="/(tabs)" />;
  if (status === 'empty') return <Redirect href="/welcome" />;

  const onUnlockWithPassphrase = async () => {
    setLocalError(null);
    if (!passphrase) {
      setLocalError('Escribe tu passphrase para desbloquear.');
      return;
    }
    try {
      await unlock({ passphrase, savePassphrase: remember });
      if (!hasPendingClaim()) router.replace('/(tabs)');
    } catch (err) {
      setLocalError(errorMessage(err));
    }
  };

  const onUnlockWithBiometrics = async () => {
    setLocalError(null);
    try {
      await unlock({ useBiometrics: true });
      if (!hasPendingClaim()) router.replace('/(tabs)');
    } catch (err) {
      setLocalError(errorMessage(err));
    }
  };

  const onUnlockWithSavedPassphrase = async () => {
    setLocalError(null);
    try {
      await unlock({ useSavedPassphrase: true });
      if (!hasPendingClaim()) router.replace('/(tabs)');
    } catch (err) {
      setLocalError(errorMessage(err));
    }
  };

  const canUseBiometricsButton =
    biometricAvailable && savedPassphraseMode === 'biometric';
  const canUseSavedButton = savedPassphraseMode === 'device';
  const canRememberPassphrase = savedPassphraseMode === 'none';

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Text style={styles.logo}>◈</Text>
          <Title>CanoArk</Title>
        </View>
        <Badge label={network.label} tone="primary" />
      </View>

      <Card
        title="Billetera bloqueada"
        subtitle="Desbloquea para abrir la sesión con el operador de Arkade."
      >
        <Text style={styles.lockIcon}>🔒</Text>
        <Paragraph muted>
          Escribe tu passphrase para descifrar la billetera en este dispositivo.
        </Paragraph>
        {localError ? <ErrorBanner message={localError} /> : null}
        {!localError && error ? <ErrorBanner message={error} /> : null}

        <Field
          label="Passphrase"
          value={passphrase}
          onChangeText={setPassphrase}
          placeholder="Tu passphrase de desbloqueo"
          secureTextEntry
          showPasswordToggle
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
        />
        {canRememberPassphrase ? (
          <Pressable
            onPress={() => setRemember(value => !value)}
            style={styles.checkRow}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: remember }}
          >
            <View style={[styles.checkbox, remember && styles.checkboxChecked]}>
              <Text style={styles.checkboxMark}>{remember ? '✓' : ''}</Text>
            </View>
            <Text style={styles.checkLabel}>
              {biometricAvailable
                ? 'Guardar para desbloquear con huella o rostro.'
                : 'Guardar para desbloquear sin escribirla (cifrada en el dispositivo).'}
            </Text>
          </Pressable>
        ) : null}
        <Button
          title="Desbloquear"
          onPress={onUnlockWithPassphrase}
          loading={busy}
        />
        {canUseBiometricsButton ? (
          <Button
            title="Desbloquear con huella"
            variant="secondary"
            onPress={onUnlockWithBiometrics}
            disabled={busy}
          />
        ) : null}
        {canUseSavedButton ? (
          <Button
            title="Desbloquear con passphrase guardada"
            variant="secondary"
            onPress={onUnlockWithSavedPassphrase}
            disabled={busy}
          />
        ) : null}
      </Card>

      {!biometricAvailable ? (
        <Notice tone="info">
          Este dispositivo no ofrece biometría compatible. Puedes desbloquear con
          tu passphrase o guardarla cifrada en el dispositivo para no escribirla
          cada vez.
        </Notice>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  logo: {
    color: colors.primary,
    fontSize: 26,
  },
  lockIcon: {
    fontSize: 34,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
  checkboxMark: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '800',
  },
  checkLabel: {
    color: colors.textMuted,
    fontSize: 13,
    flex: 1,
  },
});
