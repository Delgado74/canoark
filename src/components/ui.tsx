import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View } from
'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { fonts, radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { copyToClipboard } from '../lib/device';
import { Icon, type IconName } from './Icon';
import { HelpTip } from './HelpTip';

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */import { t } from "../lib/i18n";

export function Screen({
  children,
  scroll = true,
  refreshing = false,
  onRefresh,
  bottomInset = true






}: {children: ReactNode;scroll?: boolean;refreshing?: boolean;onRefresh?: () => void;bottomInset?: boolean;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const content = <View style={styles.content}>{children}</View>;

  return (
    <SafeAreaView
      style={styles.safe}
      edges={bottomInset ? ['top', 'bottom'] : ['top']}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {scroll ?
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          refreshControl={
          onRefresh ?
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          /> :
          undefined
          }
        >
            {content}
          </ScrollView> :

        content
        }
      </KeyboardAvoidingView>
    </SafeAreaView>);

}

export function Card({
  title,
  subtitle,
  help,
  children,
  tone = 'surface'
}: {title?: string;subtitle?: string;help?: string;children?: ReactNode;tone?: 'surface' | 'alt';}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={[styles.card, tone === 'alt' && styles.cardAlt]}>
      {title || help ?
      <View style={[styles.cardHeaderRow, !title && styles.cardHeaderRowEnd]}>
          {title ?
        <Text style={styles.cardTitle} accessibilityRole="header">
            {title}
          </Text> :
        null}
          {help ? <HelpTip text={help} title={title} /> : null}
        </View> :
      null}
      {subtitle ? <Text style={styles.cardSubtitle}>{subtitle}</Text> : null}
      {children}
    </View>);

}

/* ------------------------------------------------------------------ */
/* Text                                                                */
/* ------------------------------------------------------------------ */

export function Title({ children }: {children: ReactNode;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <Text style={styles.title} accessibilityRole="header">
      {children}
    </Text>);

}

export function Paragraph({
  children,
  muted = false



}: {children: ReactNode;muted?: boolean;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <Text style={[styles.paragraph, muted && styles.muted]}>{children}</Text>);

}

export function Balance({
  sats,
  caption



}: {sats: string;caption?: string;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View>
      <View style={styles.balanceRow}>
        <Text style={styles.balanceValue} numberOfLines={1} adjustsFontSizeToFit>
          {sats}
        </Text>
        <Text style={styles.balanceUnit}>sats</Text>
      </View>
      {caption ? <Text style={styles.muted}>{caption}</Text> : null}
    </View>);

}

export function Badge({
  label,
  tone = 'neutral'



}: {label: string;tone?: 'neutral' | 'success' | 'danger' | 'warning' | 'primary';}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const toneColor =
  tone === 'success' ?
  colors.success :
  tone === 'danger' ?
  colors.danger :
  tone === 'warning' ?
  colors.warning :
  tone === 'primary' ?
  colors.primary :
  colors.textMuted;

  return (
    <View style={[styles.badge, { borderColor: toneColor }]}>
      <Text style={[styles.badgeText, { color: toneColor }]}>{label}</Text>
    </View>);

}

export function Row({
  label,
  value,
  mono = false




}: {label: string;value: string;mono?: boolean;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, mono && styles.mono]} numberOfLines={1}>
        {value}
      </Text>
    </View>);

}

export function SectionLabel({
  children,
  help

}: {children: ReactNode;help?: string;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  if (!help) {
    return (
      <Text style={styles.sectionLabel} accessibilityRole="header">
        {children}
      </Text>);
  }
  return (
    <View style={styles.sectionLabelRow}>
      <Text style={styles.sectionLabelText} accessibilityRole="header">
        {children}
      </Text>
      <HelpTip text={help} />
    </View>);

}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange




}: {options: {value: T;label: string;}[];value: T;onChange: (value: T) => void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.segmented}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <Text
              style={[styles.segmentLabel, active && styles.segmentLabelActive]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>);

      })}
    </View>);

}

export function MenuRow({
  icon,
  label,
  value,
  help,
  expanded = false,
  last = false,
  onPress






}: {icon?: IconName;label: string;value?: string;help?: string;expanded?: boolean;last?: boolean;onPress: () => void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityState={expanded !== undefined ? { expanded } : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        last && styles.menuRowLast,
        pressed && styles.pressed
      ]}
    >
      {icon ?
      <View style={styles.menuIcon}>
          <Icon name={icon} size={18} color={colors.textMuted} />
        </View> :
      null}
      <Text style={styles.menuLabel}>{label}</Text>
      {value ?
      <Text style={styles.menuValue} numberOfLines={1}>
          {value}
        </Text> :
      null}
      {help ? <HelpTip text={help} title={label} /> : null}
      <View
        style={[styles.menuChevron, expanded && styles.menuChevronOpen]}
      >
        <Icon name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Pressable>);

}

/* ------------------------------------------------------------------ */
/* Inputs                                                              */
/* ------------------------------------------------------------------ */

export function Field({
  label,
  hint,
  showPasswordToggle = false,
  secureTextEntry,
  style,
  ...props




}: TextInputProps & {label: string;hint?: string;showPasswordToggle?: boolean;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [hidden, setHidden] = useState(true);
  const isSecure = showPasswordToggle ? hidden : secureTextEntry;

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {hint ? <HelpTip text={hint} title={label} /> : null}
      </View>
      {showPasswordToggle ?
      <View style={styles.inputRow}>
          <TextInput
          accessibilityLabel={props.accessibilityLabel ?? label}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          secureTextEntry={isSecure}
          style={[
          styles.input,
          styles.inputFlex,
          props.multiline && styles.inputMultiline,
          style]
          }
          {...props}
        />
          <Pressable
          accessibilityRole="button"
          accessibilityLabel={
          hidden ? t("Mostrar contraseña") : t("Ocultar contraseña")
          }
          onPress={() => setHidden((value) => !value)}
          hitSlop={8}
          style={({ pressed }) => [
          styles.eyeButton,
          pressed && styles.pressed]
          }
        >
            <Icon
            name={hidden ? 'eye-outline' : 'eye-off-outline'}
            size={20}
            color={colors.text}
          />
          </Pressable>
        </View> :

      <TextInput
        accessibilityLabel={props.accessibilityLabel ?? label}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.primary}
        secureTextEntry={secureTextEntry}
        style={[styles.input, props.multiline && styles.inputMultiline, style]}
        {...props}
      />
      }
    </View>);

}

export function BackButton({
  onPress,
  label = t("Volver")



}: {onPress?: () => void;label?: string;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress ?? (() => router.back())}
      hitSlop={8}
      style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
    >
      <Icon name="chevron-back" size={18} color={colors.primary} />
      <Text style={styles.backButtonText}>{label}</Text>
    </Pressable>);

}

export function CopyField({
  label,
  value,
  displayValue,
  onCopied





}: {label: string;value: string;displayValue?: string;onCopied?: () => void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const copy = async () => {
    const ok = await copyToClipboard(value);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 1800);
    onCopied?.();
  };

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.copyRow}>
        <Text style={styles.copyValue} selectable>
          {displayValue ?? value}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
          copied ? t("{0} copiado", [label]) : t("Copiar {0}", [label])
          }
          onPress={copy}
          hitSlop={8}
          style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
        >
          <View style={styles.copyButtonContent}>
            {copied ?
            <Icon name="checkmark" size={14} color={colors.primary} /> :
            null}
            <Text style={styles.copyButtonText}>
              {copied ? t("Copiado") : t("Copiar")}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>);

}

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false






}: {title: string;onPress: () => void;variant?: ButtonVariant;loading?: boolean;disabled?: boolean;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
      styles.button,
      variant === 'primary' && styles.buttonPrimary,
      variant === 'secondary' && styles.buttonSecondary,
      variant === 'danger' && styles.buttonDanger,
      variant === 'ghost' && styles.buttonGhost,
      pressed && !isDisabled && styles.pressed,
      isDisabled && styles.disabled]
      }
    >
      {loading ?
      <ActivityIndicator
        color={variant === 'primary' ? colors.primaryText : colors.text}
      /> :

      <Text
        style={[
        styles.buttonText,
        variant === 'primary' && styles.buttonTextPrimary,
        variant === 'danger' && styles.buttonTextDanger]
        }
      >
          {title}
        </Text>
      }
    </Pressable>);

}

export function ErrorBanner({
  message,
  detail,
  onDismiss




}: {message: string;detail?: string | null;onDismiss?: () => void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setExpanded(false);
    setCopied(false);
  }, [message, detail]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const cleanDetail =
  detail && detail.trim() && detail.trim() !== message.trim() ?
  detail.trim() :
  null;

  const copyDetail = async () => {
    if (!cleanDetail) return;
    const ok = await copyToClipboard(cleanDetail);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  return (
    <View
      style={styles.errorBanner}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.errorHeader}>
        <Text style={[styles.errorText, styles.errorMessage]}>{message}</Text>
        {onDismiss ?
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Cerrar aviso de error")}
          onPress={onDismiss}
          hitSlop={10}
          style={({ pressed }) => [
          styles.errorDismiss,
          pressed && styles.pressed]
          }
        >
            <Icon name="close" size={18} color={colors.danger} />
          </Pressable> :
        null}
      </View>
      {cleanDetail ?
      <View style={styles.errorDetailWrap}>
          <View style={styles.errorDetailActions}>
            <Pressable
            accessibilityRole="button"
            accessibilityLabel={
            expanded ? t("Ocultar detalle técnico") : t("Ver detalle técnico")


            }
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((prev) => !prev)}
            hitSlop={8}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
              <Text style={styles.errorDetailToggle}>
                {expanded ? t("Ocultar detalle técnico") : t("Ver detalle técnico")}
              </Text>
            </Pressable>
            {expanded ?
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
            copied ? t("Detalle copiado") : t("Copiar detalle técnico")
            }
            onPress={() => void copyDetail()}
            hitSlop={8}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
                <View style={styles.copyButtonContent}>
                  {copied ?
              <Icon name="checkmark" size={13} color={colors.danger} /> :
              null}
                  <Text style={styles.errorDetailToggle}>
                    {copied ? t("Copiado") : t("Copiar detalle")}
                  </Text>
                </View>
              </Pressable> :
          null}
          </View>
          {expanded ?
        <Text style={styles.errorDetailText} selectable>
              {cleanDetail}
            </Text> :
        null}
        </View> :
      null}
    </View>);

}

export function Notice({
  children,
  tone = 'warning'



}: {children: ReactNode;tone?: 'warning' | 'info' | 'danger';}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const accent =
  tone === 'danger' ?
  colors.danger :
  tone === 'info' ?
  colors.primary :
  colors.warning;
  return (
    <View style={[styles.notice, { borderLeftColor: accent }]}>
      <Text style={styles.noticeText}>{children}</Text>
    </View>);

}

export function Divider() {
  const { colors, styles } = useThemedStyles(createStyles);
  return <View style={styles.divider} />;
}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background
  },
  flex: {
    flex: 1
  },
  scroll: {
    flexGrow: 1,
    paddingBottom: spacing.xl
  },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    padding: spacing.md,
    gap: spacing.md
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm
  },
  cardAlt: {
    backgroundColor: colors.surfaceAlt
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  cardHeaderRowEnd: {
    justifyContent: 'flex-end'
  },
  cardTitle: {
    flexShrink: 1,
    color: colors.text,
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '700'
  },
  cardSubtitle: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18
  },
  title: {
    color: colors.text,
    fontFamily: fonts.sans,
    fontSize: 24,
    fontWeight: '700'
  },
  paragraph: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 22
  },
  muted: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm
  },
  balanceValue: {
    color: colors.text,
    fontFamily: fonts.monoMedium,
    fontSize: 40,
    fontWeight: '700',
    flexShrink: 1
  },
  balanceUnit: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 16,
    fontWeight: '600',
    paddingBottom: 8
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase'
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    gap: spacing.md
  },
  rowLabel: {
    color: colors.textMuted,
    fontSize: 14
  },
  rowValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right'
  },
  mono: {
    fontFamily: fonts.mono,
    fontSize: 12
  },
  sectionLabel: {
    color: colors.textMuted,
    fontFamily: fonts.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.sm
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.sm
  },
  sectionLabelText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase'
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    gap: 4
  },
  segment: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.sm,
    alignItems: 'center'
  },
  segmentActive: {
    backgroundColor: colors.surfaceAlt
  },
  segmentLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3
  },
  segmentLabelActive: {
    color: colors.text
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  menuRowLast: {
    borderBottomWidth: 0
  },
  menuIcon: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  menuLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: '600'
  },
  menuValue: {
    color: colors.textMuted,
    fontSize: 13,
    maxWidth: '45%',
    textAlign: 'right'
  },
  menuChevron: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2
  },
  menuChevronOpen: {
    transform: [{ rotate: '90deg' }]
  },
  field: {
    gap: spacing.xs
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase'
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: 12
  },
  inputMultiline: {
    minHeight: 88,
    textAlignVertical: 'top'
  },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    gap: spacing.sm
  },
  copyValue: {
    flex: 1,
    color: colors.text,
    fontFamily: fonts.mono,
    fontSize: 12,
    lineHeight: 17
  },
  copyButton: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6
  },
  copyButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  copyButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700'
  },
  button: {
    minHeight: 50,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg
  },
  buttonPrimary: {
    backgroundColor: colors.primary
  },
  buttonSecondary: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border
  },
  buttonDanger: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.danger
  },
  buttonGhost: {
    backgroundColor: 'transparent'
  },
  buttonText: {
    color: colors.text,
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '700'
  },
  buttonTextPrimary: {
    color: colors.primaryText
  },
  buttonTextDanger: {
    color: colors.danger
  },
  pressed: {
    opacity: 0.75
  },
  disabled: {
    opacity: 0.45
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    padding: spacing.md,
    gap: spacing.xs
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm
  },
  errorMessage: {
    flex: 1
  },
  errorDismiss: {
    paddingHorizontal: 4,
    paddingVertical: 2
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    lineHeight: 20
  },
  errorDetailWrap: {
    gap: spacing.xs,
    marginTop: 2
  },
  errorDetailActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  errorDetailToggle: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline'
  },
  errorDetailText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace'
    }),
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    padding: spacing.sm
  },
  notice: {
    backgroundColor: colors.surfaceAlt,
    borderLeftWidth: 3,
    borderRadius: radius.sm,
    padding: spacing.md
  },
  noticeText: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.sm
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  inputFlex: {
    flex: 1
  },
  eyeButton: {
    minWidth: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt
  },
  backButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    paddingRight: spacing.sm
  },
  backButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2
  }
});
