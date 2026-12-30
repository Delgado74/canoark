import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  Field,
  Notice,
  Paragraph,
  Segmented } from
'./ui';
import { Icon } from './Icon';
import { HelpTip } from './HelpTip';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import {
  MIN_PASSPHRASE_LENGTH,
  normalizeMnemonic } from
'../lib/arkade/identity';
import type { WalletMode } from '../lib/arkade/walletMode';

/* ------------------------------------------------------------------ */
/* Cabecera de paso                                                    */
/* ------------------------------------------------------------------ */import { t } from "../lib/i18n";

export function StepHeader({
  title,
  subtitle,
  step,
  total,
  onBack






}: {title: string;subtitle?: string;step?: number;total?: number;onBack?: () => void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        {onBack ?
        <Pressable
          onPress={onBack}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={t("Volver")}
          hitSlop={8}
        >
            <Icon name="chevron-back" size={18} color={colors.primary} />
            <Text style={styles.backText}>{t("Volver")}</Text>
          </Pressable> :

        <View />
        }
        {step && total ?
        <Badge label={t("Paso {0} de {1}", [step, total])} tone="neutral" /> :
        null}
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>);

}

/* ------------------------------------------------------------------ */
/* Semilla                                                             */
/* ------------------------------------------------------------------ */

export function SeedGrid({ words }: {words: string[];}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.words}>
      {words.map((word, index) =>
      <View key={`${word}-${index}`} style={styles.word}>
          <Text style={styles.wordIndex}>{index + 1}</Text>
          <Text style={styles.wordText}>{word}</Text>
        </View>
      )}
    </View>);

}

/** Tres posiciones aleatorias y estables para el paso de verificación. */
export function pickSeedIndexes(wordCount: number, seed: string): number[] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = hash * 31 + seed.charCodeAt(i) >>> 0;
  }
  const chosen = new Set<number>();
  const positions = [0, 1, 2];
  for (const offset of positions) {
    const index = (hash + offset * 7 + offset * offset * 13) % wordCount;
    let candidate = index;
    while (chosen.has(candidate)) candidate = (candidate + 1) % wordCount;
    chosen.add(candidate);
    hash = hash * 17 + candidate + 3 >>> 0;
  }
  return Array.from(chosen).sort((a, b) => a - b);
}

export function SeedVerification({
  words,
  indexes,
  answers,
  onChange





}: {words: string[];indexes: number[];answers: Record<number, string>;onChange: (index: number, value: string) => void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.verify}>
      <HelpTip text={t("Escribe las palabras que faltan para confirmar que guardaste la frase.")} />
      {indexes.map((index) =>
      <Field
        key={index}
        label={t("Palabra #{0}", [index + 1])}
        value={answers[index] ?? ''}
        onChangeText={(value) => onChange(index, value)}
        placeholder={t("Escribe la palabra {0}", [index + 1])}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      )}
    </View>);

}

export function verifySeedAnswers(
words: string[],
indexes: number[],
answers: Record<number, string>)
: boolean {
  return indexes.every(
    (index) =>
    normalizeMnemonic(answers[index] ?? '').replace(/\s+/g, ' ') ===
    normalizeMnemonic(words[index] ?? '')
  );
}

/* ------------------------------------------------------------------ */
/* Seguridad                                                           */
/* ------------------------------------------------------------------ */

export type PassphraseStrength = 'weak' | 'fair' | 'strong';

export function passphraseStrength(value: string): PassphraseStrength {
  if (value.length < MIN_PASSPHRASE_LENGTH) return 'weak';
  const classes =
  (/[a-z]/.test(value) ? 1 : 0) + (
  /[A-Z]/.test(value) ? 1 : 0) + (
  /[0-9]/.test(value) ? 1 : 0) + (
  /[^A-Za-z0-9]/.test(value) ? 1 : 0);
  if (value.length >= 14 && classes >= 3) return 'strong';
  if (value.length >= MIN_PASSPHRASE_LENGTH && classes >= 2) return 'fair';
  return 'weak';
}

const strengthLabel: Record<PassphraseStrength, string> = {
  weak: 'Débil',
  fair: 'Aceptable',
  strong: 'Fuerte'
};

export function PassphraseStrengthBar({ value }: {value: string;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  if (!value) return null;
  const level = passphraseStrength(value);
  const strengthColor: Record<PassphraseStrength, string> = {
    weak: colors.danger,
    fair: colors.warning,
    strong: colors.success
  };
  return (
    <View style={styles.strengthRow}>
      <View style={styles.strengthTrack}>
        <View
          style={[
          styles.strengthFill,
          {
            width:
            level === 'weak' ? '33%' : level === 'fair' ? '66%' : '100%',
            backgroundColor: strengthColor[level]
          }]
          }
        />
      </View>
      <View style={styles.strengthHelpRow}>
        <Text style={[styles.strengthText, { color: strengthColor[level] }]}>
          {t(strengthLabel[level])}
        </Text>
        <HelpTip
          text={t(strengthTip[level], [MIN_PASSPHRASE_LENGTH])}
          title={t("Contraseña")}
        />
      </View>
    </View>);

}

const strengthTip: Record<PassphraseStrength, string> = {
  weak: 'Usa al menos {0} caracteres. Mejor si mezclas mayúsculas, números y símbolos.',
  fair: 'Puedes mejorarla añadiendo más longitud o símbolos.',
  strong: 'Buena contraseña: larga y con varios tipos de carácter.'
};

export function SecuritySetup({
  passphrase,
  confirm,
  onChangePassphrase,
  onChangeConfirm,
  useBiometrics,
  onToggleBiometrics,
  biometricAvailable,
  walletMode,
  onChangeWalletMode,
  allowWalletMode = false











}: {passphrase: string;confirm: string;onChangePassphrase: (value: string) => void;onChangeConfirm: (value: string) => void;useBiometrics: boolean;onToggleBiometrics: () => void;biometricAvailable: boolean;walletMode: WalletMode;onChangeWalletMode: (mode: WalletMode) => void;allowWalletMode?: boolean;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const level = passphraseStrength(passphrase);
  return (
    <>
      <Card
        title={t("Contraseña de desbloqueo")}
        help={`${t("Cifra la frase de recuperación en este dispositivo. No se guarda en claro.")} ${t("Si la olvidas, necesitarás la frase de recuperación para volver a entrar. No hay recuperación de la contraseña.")}`}
      >
        <Field
          label={t("Contraseña")}
          value={passphrase}
          onChangeText={onChangePassphrase}
          placeholder={t("Mínimo {0} caracteres", [MIN_PASSPHRASE_LENGTH])}
          secureTextEntry
          showPasswordToggle
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
        />
        <PassphraseStrengthBar value={passphrase} />
        <Field
          label={t("Confirmar contraseña")}
          value={confirm}
          onChangeText={onChangeConfirm}
          placeholder={t("Repite la contraseña")}
          secureTextEntry
          showPasswordToggle
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
        />
        {confirm && confirm !== passphrase ?
        <Text style={styles.mismatch}>{t("Las contraseñas no coinciden.")}</Text> :
        null}
      </Card>

      {allowWalletMode ?
      <Card
        title={t("Direcciones de recepción")}
        help={`${t("Cómo deriva el SDK tus direcciones Arkade.")} ${
          walletMode === 'hd'
            ? t("Recomendado. Cada recepción puede usar una dirección nueva; el SDK sigue vigilando las anteriores. Reduce la reutilización de direcciones.")
            : t("Una sola dirección para siempre. Más simple de compartir, pero reutiliza la misma dirección en cada cobro.")
        } ${t("Puedes cambiarlo después en Configuración → Seguridad. Las direcciones antiguas siguen siendo válidas.")}`}
      >
          <Segmented
          value={walletMode}
          onChange={onChangeWalletMode}
          options={[
          { value: 'hd', label: t("Rotativas (HD)") },
          { value: 'static', label: t("Estática") }]
          }
        />
        </Card> :
      null}

      <Pressable
        onPress={onToggleBiometrics}
        style={styles.checkRow}
        accessibilityRole="checkbox"
        accessibilityLabel={t("Recordar contraseña")}
        accessibilityState={{ checked: useBiometrics }}
      >
        <View style={[styles.checkbox, useBiometrics && styles.checkboxChecked]}>
          {useBiometrics ?
          <Icon name="checkmark" size={16} color={colors.primaryText} /> :
          null}
        </View>
        <View style={styles.checkText}>
          <View style={styles.checkLabelRow}>
            <Text style={styles.checkLabel}>{t("Recordar contraseña")}</Text>
            <HelpTip
              text={
                biometricAvailable
                  ? t("Se guardará para desbloquear con huella o rostro en este dispositivo.")
                  : t("Se guardará cifrada en el Keystore para desbloquear sin escribirla.")
              }
              title={t("Recordar contraseña")}
            />
          </View>
        </View>
      </Pressable>
      {useBiometrics && !biometricAvailable ?
      <Notice tone="warning">{t("Este dispositivo no ofrece biometría compatible. La contraseña quedará cifrada por el Keystore: cualquiera que desbloquee el teléfono y abra CanoArk podrá entrar. Puedes desactivarlo y escribirla cada vez.")}



      </Notice> :
      null}
    </>);

}

/* ------------------------------------------------------------------ */
/* Éxito                                                               */
/* ------------------------------------------------------------------ */

export function OnboardingSuccess({
  title,
  text,
  address,
  onDone,
  doneLabel = t("Ir a la billetera")






}: {title: string;text: string;address?: string | null;onDone: () => void;doneLabel?: string;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <>
      <View style={styles.success}>
        <View style={styles.successIcon}>
          <Icon name="checkmark" size={30} color={colors.success} />
        </View>
        <Text style={styles.successTitle} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.successText}>{text}</Text>
      </View>
      {address ?
      <Card title={t("Tu dirección Arkade")} subtitle={t("Ya puedes recibir sats.")}>
          <Text style={styles.address} selectable>
            {address}
          </Text>
        </Card> :
      null}
      <Button title={doneLabel} onPress={onDone} />
    </>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  header: {
    gap: spacing.xs
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28
  },
  back: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6
  },
  backText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700'
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20
  },
  words: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingVertical: spacing.sm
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
  },
  verify: {
    gap: spacing.md
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.xs
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary
  },
  checkText: {
    flex: 1,
    gap: 2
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
  checkHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16
  },
  strengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  strengthTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden'
  },
  strengthFill: {
    height: '100%',
    borderRadius: 3
  },
  strengthHelpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs
  },
  strengthText: {
    fontSize: 12,
    fontWeight: '700',
    minWidth: 64,
    textAlign: 'right'
  },
  tip: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17
  },
  mismatch: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '600'
  },
  success: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xl
  },
  successIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.success
  },
  successTitle: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center'
  },
  successText: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 340
  },
  address: {
    color: colors.text,
    fontFamily: 'monospace',
    fontSize: 12,
    lineHeight: 18
  }
});
