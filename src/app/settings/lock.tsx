import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Field,
  Paragraph
} from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { radius, spacing, type ThemeColors } from '../../constants/theme';
import { usePreferences } from '../../hooks/usePreferences';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import { AUTO_LOCK_OPTIONS, autoLockLabel } from '../../lib/preferences';
import { errorMessage } from '../../lib/format';
import { t } from '../../lib/i18n';

export default function LockSettingsScreen() {
  const { styles } = useThemedStyles(createStyles);
  const {
    lock,
    biometricAvailable,
    savedPassphraseMode,
    savePassphrase,
    forgetSavedPassphrase
  } = useWallet();
  const { preferences, setAutoLockMinutes } = usePreferences();
  const [passToSave, setPassToSave] = useState('');
  const [savingPassphrase, setSavingPassphrase] = useState(false);

  const lockHelp = [
    t("La billetera se bloquea sola tras {0} en segundo plano y cierra la sesión con el operador. Al volver, desbloquea con {1}", [
      autoLockLabel(preferences.autoLockMinutes),
      savedPassphraseMode === 'biometric'
        ? t("huella o rostro.")
        : savedPassphraseMode === 'device'
          ? t("un toque usando la contraseña guardada.")
          : t("tu contraseña.")
    ]),
    savedPassphraseMode === 'none'
      ? biometricAvailable
        ? t("Marca Recordar contraseña para desbloquear con huella o rostro sin escribirla. Se cifra con el Keystore del dispositivo y exige biometría al usarla.")
        : t("Sin biometría compatible, puedes marcar Recordar contraseña para guardarla cifrada por el Keystore del dispositivo y desbloquear sin escribirla. Cualquiera con acceso al teléfono desbloqueado y a CanoArk podría abrirla.")
      : savedPassphraseMode === 'biometric'
        ? t("Tu contraseña está guardada cifrada y protegida por biometría. Puedes olvidarla y volver a escribirla siempre que quieras.")
        : t("Tu contraseña está guardada cifrada por el Keystore del dispositivo. Cualquiera con acceso al teléfono desbloqueado y a CanoArk puede abrir la billetera.")
  ].join('\n\n');

  const confirmLock = () => {
    void lock();
  };

  const rememberPassphrase = async () => {
    setSavingPassphrase(true);
    try {
      const mode = await savePassphrase(passToSave, {
        useBiometrics: biometricAvailable
      });
      setPassToSave('');
      Alert.alert(
        t("Contraseña guardada"),
        mode === 'biometric'
          ? t("La próxima vez podrás desbloquear con huella o rostro.")
          : t("La contraseña quedó cifrada por el Keystore del dispositivo. Podrás desbloquear con un toque.")
      );
    } catch (err) {
      Alert.alert(t("Error"), errorMessage(err));
    } finally {
      setSavingPassphrase(false);
    }
  };

  const forgetPassphrase = () => {
    Alert.alert(
      t("Olvidar contraseña guardada"),
      t("Tendrás que escribir tu contraseña la próxima vez que se bloquee la billetera."),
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
        }
      ]
    );
  };

  return (
    <SettingsScreen title={t("Bloqueo")}>
      <Paragraph muted>{lockHelp}</Paragraph>

      <View style={styles.optionGrid} accessibilityRole="radiogroup">
        {AUTO_LOCK_OPTIONS.map((option) => {
          const active = option.value === preferences.autoLockMinutes;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => setAutoLockMinutes(option.value)}
              style={({ pressed }) => [
                styles.optionChip,
                active && styles.optionChipActive,
                pressed && styles.pressed
              ]}
            >
              <Text
                style={[
                  styles.optionLabel,
                  active && styles.optionLabelActive
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {savedPassphraseMode === 'none' ? (
        <>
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
              biometricAvailable
                ? t("Recordar contraseña con biometría")
                : t("Recordar contraseña en este dispositivo")
            }
            onPress={rememberPassphrase}
            loading={savingPassphrase}
            disabled={!passToSave || savingPassphrase}
          />
        </>
      ) : (
        <Button
          title={t("Olvidar contraseña guardada")}
          variant="secondary"
          onPress={forgetPassphrase}
        />
      )}
      <Button
        title={t("Bloquear ahora")}
        variant="secondary"
        onPress={confirmLock}
      />
    </SettingsScreen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    optionGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm
    },
    optionChip: {
      minWidth: 72,
      minHeight: 40,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center'
    },
    optionChipActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary
    },
    optionLabel: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '700'
    },
    optionLabelActive: {
      color: colors.primary
    },
    pressed: {
      opacity: 0.75
    }
  });
