import { useState } from 'react';
import { Alert } from 'react-native';
import {
  Button,
  ErrorBanner,
  Field,
  Notice,
  Paragraph,
  SectionLabel,
} from '../../components/ui';
import {
  ChoiceRow,
  SettingsGroup,
  SettingsScreen,
} from '../../components/SettingsScreen';
import { passphraseStrength } from '../../components/Onboarding';
import { useWallet } from '../../hooks/useWallet';
import { errorMessage } from '../../lib/format';
import { MIN_PASSPHRASE_LENGTH } from '../../lib/arkade/identity';
import { router } from 'expo-router';

export default function ChangePasswordScreen() {
  const {
    changePassphrase,
    biometricAvailable,
    savedPassphraseMode,
  } = useWallet();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [useBiometrics, setUseBiometrics] = useState(
    savedPassphraseMode !== 'none'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (next.length < MIN_PASSPHRASE_LENGTH) {
      setError(
        `La nueva contraseña debe tener al menos ${MIN_PASSPHRASE_LENGTH} caracteres.`
      );
      return;
    }
    if (passphraseStrength(next) === 'weak') {
      setError(
        `La nueva contraseña es demasiado débil. Usa al menos ${MIN_PASSPHRASE_LENGTH} caracteres combinando mayúsculas, minúsculas, números o símbolos.`
      );
      return;
    }
    if (next !== confirmation) {
      setError('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    setBusy(true);
    try {
      const result = await changePassphrase(current, next, useBiometrics);
      Alert.alert(
        'Contraseña actualizada',
        result.savedPassphraseMode === 'biometric'
          ? 'La semilla se volvió a cifrar y el desbloqueo biométrico sigue activo.'
          : result.savedPassphraseMode === 'device'
            ? 'La semilla se volvió a cifrar y la nueva contraseña quedó guardada cifrada en el dispositivo.'
            : 'La semilla se volvió a cifrar con la nueva contraseña.'
      );
      router.back();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsScreen title="Cambiar contraseña">
      <SectionLabel>Contraseña actual</SectionLabel>
      <Field
        label="Contraseña actual"
        value={current}
        onChangeText={setCurrent}
        showPasswordToggle
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <SectionLabel>Nueva contraseña</SectionLabel>
      <Field
        label="Nueva contraseña"
        value={next}
        onChangeText={setNext}
        showPasswordToggle
        hint={`Mínimo ${MIN_PASSPHRASE_LENGTH} caracteres.`}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <Field
        label="Repite la nueva contraseña"
        value={confirmation}
        onChangeText={setConfirmation}
        showPasswordToggle
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <SettingsGroup>
        <ChoiceRow
          label={
            biometricAvailable
              ? 'Desbloqueo biométrico'
              : 'Recordar contraseña en este dispositivo'
          }
          hint={
            useBiometrics
              ? biometricAvailable
                ? 'Se guardará la nueva contraseña tras la biometría.'
                : 'Se guardará cifrada por el Keystore del dispositivo.'
              : 'Solo contraseña (no se guarda).'
          }
          selected={useBiometrics}
          onPress={() => setUseBiometrics(value => !value)}
        />
      </SettingsGroup>
      {error ? <ErrorBanner message={error} /> : null}
      <Button
        title="Guardar contraseña"
        onPress={save}
        loading={busy}
        disabled={!current || !next || !confirmation}
      />
      <Notice tone="warning">
        No cambia la semilla ni la frase de recuperación. Si olvidas la nueva
        contraseña, deberás restaurar con las 12 palabras.
      </Notice>
      <Paragraph muted>
        La semilla sigue cifrada en este dispositivo con SecureStore, tal como
        se creó.
      </Paragraph>
    </SettingsScreen>
  );
}
