import { useState } from 'react';
import { Alert } from 'react-native';
import {
  Button,
  ErrorBanner,
  Field,
  Notice,
  Paragraph,
  SectionLabel } from
'../../components/ui';
import {
  ChoiceRow,
  SettingsGroup,
  SettingsScreen } from
'../../components/SettingsScreen';
import { passphraseStrength } from '../../components/Onboarding';
import { useWallet } from '../../hooks/useWallet';
import { errorMessage } from '../../lib/format';
import { MIN_PASSPHRASE_LENGTH } from '../../lib/arkade/identity';
import { router } from 'expo-router';import { t } from "../../lib/i18n";
import { usePreferences } from '../../hooks/usePreferences';

export default function ChangePasswordScreen() {
  usePreferences();
  const {
    changePassphrase,
    biometricAvailable,
    savedPassphraseMode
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
      setError(t("La nueva contraseña debe tener al menos {0} caracteres.", [
      MIN_PASSPHRASE_LENGTH])
      );
      return;
    }
    if (passphraseStrength(next) === 'weak') {
      setError(t("La nueva contraseña es demasiado débil. Usa al menos {0} caracteres combinando mayúsculas, minúsculas, números o símbolos.", [
      MIN_PASSPHRASE_LENGTH])
      );
      return;
    }
    if (next !== confirmation) {
      setError(t("La confirmación no coincide con la nueva contraseña."));
      return;
    }
    setBusy(true);
    try {
      const result = await changePassphrase(current, next, useBiometrics);
      Alert.alert(t("Contraseña actualizada"),

      result.savedPassphraseMode === 'biometric' ? t("La semilla se volvió a cifrar y el desbloqueo biométrico sigue activo.") :

      result.savedPassphraseMode === 'device' ? t("La semilla se volvió a cifrar y la nueva contraseña quedó guardada cifrada en el dispositivo.") : t("La semilla se volvió a cifrar con la nueva contraseña.")


      );
      router.back();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsScreen title={t("Cambiar contraseña")}>
      <SectionLabel>{t("Contraseña actual")}</SectionLabel>
      <Field
        label={t("Contraseña actual")}
        value={current}
        onChangeText={setCurrent}
        showPasswordToggle
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <SectionLabel>{t("Nueva contraseña")}</SectionLabel>
      <Field
        label={t("Nueva contraseña")}
        value={next}
        onChangeText={setNext}
        showPasswordToggle
        hint={t("Mínimo {0} caracteres.", [MIN_PASSPHRASE_LENGTH])}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <Field
        label={t("Repite la nueva contraseña")}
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
          biometricAvailable ? t("Desbloqueo biométrico") : t("Recordar contraseña en este dispositivo")


          }
          hint={
          useBiometrics ?
          biometricAvailable ? t("Se guardará la nueva contraseña tras la biometría.") : t("Se guardará cifrada por el Keystore del dispositivo.") : t("Solo contraseña (no se guarda).")



          }
          selected={useBiometrics}
          onPress={() => setUseBiometrics((value) => !value)}
        />
      </SettingsGroup>
      {error ? <ErrorBanner message={error} /> : null}
      <Button
        title={t("Guardar contraseña")}
        onPress={save}
        loading={busy}
        disabled={!current || !next || !confirmation}
      />
      <Notice tone="warning">{t("No cambia la semilla ni la frase de recuperación. Si olvidas la nueva contraseña, deberás restaurar con las 12 palabras.")}


      </Notice>
      <Paragraph muted>{t("La semilla sigue cifrada en este dispositivo con SecureStore, tal como se creó.")}


      </Paragraph>
    </SettingsScreen>);

}
