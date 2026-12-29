import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Badge, Notice, Screen, Title } from './ui';
import { Icon } from './Icon';
import { HelpTip } from './HelpTip';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';

/** Cabecera con botón de vuelta para las pantallas de ajustes. */import { t } from "../lib/i18n";
export function SettingsHeader({
  title,
  badge,
  help

}: {title: string;badge?: string;help?: string;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.headerWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("Volver")}
        onPress={() => router.back()}
        hitSlop={8}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Icon name="chevron-back" size={18} color={colors.primary} />
        <Text style={styles.backText}>{t("Volver")}</Text>
      </Pressable>
      <View style={styles.titleRow}>
        <View style={styles.titleMain}>
          <Title>{title}</Title>
          {help ? <HelpTip text={help} title={title} /> : null}
        </View>
        {badge ? <Badge label={badge} /> : null}
      </View>
    </View>);

}

export function SettingsScreen({
  title,
  badge,
  help,
  children,
  onRefresh,
  refreshing






}: {title: string;badge?: string;help?: string;children: ReactNode;onRefresh?: () => void;refreshing?: boolean;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <SettingsHeader title={title} badge={badge} help={help} />
      {children}
    </Screen>);

}

export function SettingsGroup({ children }: {children: ReactNode;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return <View style={styles.group}>{children}</View>;
}

export function ChoiceRow({
  label,
  hint,
  selected,
  onPress





}: {label: string;hint?: string;selected: boolean;onPress: () => void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
    >
      <View style={styles.choiceText}>
        <View style={styles.choiceLabelRow}>
          <Text style={styles.choiceLabel}>{label}</Text>
          {hint ? <HelpTip text={hint} title={label} /> : null}
        </View>
      </View>
      <View style={styles.check}>
        {selected ?
        <Icon name="checkmark" size={18} color={colors.primary} /> :
        null}
      </View>
    </Pressable>);

}

export function UnavailableNotice({ children }: {children: ReactNode;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return <Notice tone="info">{children}</Notice>;
}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  headerWrap: {
    gap: spacing.xs
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  titleMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  back: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    paddingRight: spacing.sm
  },
  backText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2
  },
  pressed: {
    opacity: 0.6
  },
  group: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden'
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  choiceText: {
    flex: 1,
    gap: 2
  },
  choiceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs
  },
  choiceLabel: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600'
  },
  check: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
