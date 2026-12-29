import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { formatDate } from './TransactionRow';
import { formatSats, shorten } from '../lib/format';
import type { SavedCashToken } from '../lib/storage/appData';
import { Icon } from './Icon';

export const CashMovementRow = memo(function CashMovementRow({
  entry,
  txid,
  amount,
  direction,
  label,
  createdAt,
}: {
  entry: SavedCashToken;
  txid: string;
  amount: number;
  direction: 'sent' | 'received';
  label: string;
  createdAt: number;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const incoming = direction === 'received';
  const sign = incoming ? '+' : '−';
  const color = incoming ? colors.success : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${formatSats(amount)} sats`}
      onPress={() =>
        router.push({
          pathname: '/cash/[id]',
          params: { id: entry.id },
        })
      }
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.icon, incoming ? styles.iconIn : styles.iconOut]}>
        <Icon
          name={incoming ? 'arrow-down' : 'arrow-up'}
          size={16}
          color={incoming ? colors.success : colors.text}
        />
      </View>
      <View style={styles.middle}>
        <Text style={styles.title} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.date} numberOfLines={1}>
          {formatDate(createdAt)} · {shorten(txid, 8, 6)}
        </Text>
        <Text style={styles.status} numberOfLines={1}>
          Vale
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.amount, { color }]} numberOfLines={1}>
          {sign}
          {formatSats(amount)}
        </Text>
        <Text style={styles.unit}>sats</Text>
      </View>
    </Pressable>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: {
    opacity: 0.75,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconIn: {
    backgroundColor: colors.successSoft,
  },
  iconOut: {
    backgroundColor: colors.surfaceAlt,
  },
  middle: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  date: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  status: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  right: {
    alignItems: 'flex-end',
  },
  amount: {
    fontSize: 14,
    fontWeight: '800',
  },
  unit: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
});
