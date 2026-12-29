import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { ArkTransaction } from '@arkade-os/sdk';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { useAssetInfo } from '../hooks/useAssetInfo';
import { usePreferences } from '../hooks/usePreferences';
import { formatUnits } from '../lib/arkade/assets';
import { bareAssetId, shortAssetId } from '../lib/arkade/assetInfo';
import { formatSats, shorten } from '../lib/format';
import { Icon } from './Icon';import { getLocale, t } from "../lib/i18n";

export function transactionKey(tx: ArkTransaction): string {
  return (
    tx.key.arkTxid ??
    tx.key.boardingTxid ??
    tx.key.commitmentTxid ??
    String(tx.createdAt));

}

/** El identificador más representativo de la transacción, de más a menos específico. */
export function transactionTxid(tx: ArkTransaction): string {
  if (tx.tag === 'boarding') {
    return tx.key.boardingTxid ?? tx.key.arkTxid ?? tx.key.commitmentTxid ?? '';
  }
  return (
    tx.key.arkTxid ??
    tx.key.boardingTxid ??
    tx.key.commitmentTxid ??
    '');

}

export function tagLabel(tag?: string): string {
  switch (tag) {
    case 'offchain':
      return t("Arkade");
    case 'boarding':
      return t("Onchain");
    case 'exit':
      return t("Salida");
    case 'batch':
      return t("Lote");
    case 'gated':
      return t("Contrato");
    default:
      return t("Movimiento");
  }
}

/** `settled` es definitivo; el resto sigue pendiente de un batch o confirmación. */
export function transactionStatus(tx: {
  settled: boolean;
  tag?: string;
}): {
  label: string;
  tone: 'success' | 'warning';
} {
  if (tx.settled) return { label: t("Liquidada"), tone: 'success' };
  if (tx.tag === 'boarding') {
    return { label: t("Pendiente de confirmación"), tone: 'warning' };
  }
  return { label: t("Preconfirmada"), tone: 'warning' };
}

export function formatDate(timestamp: number): string {
  if (!timestamp) return t("Sin fecha");
  const date = new Date(timestamp);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month} · ${hours}:${minutes}`;
}

export function formatFullDate(timestamp: number): string {
  if (!timestamp) return t("Sin fecha");
  const date = new Date(timestamp);
  return date.toLocaleString(getLocale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export const TransactionRow = memo(function TransactionRow({
  tx


}: {tx: ArkTransaction;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const { formatBitcoin, bitcoinParts } = usePreferences();
  const incoming = tx.type === 'RECEIVED';
  const sign = incoming ? '+' : '−';
  const color = incoming ? colors.success : colors.text;
  const status = transactionStatus(tx);
  const txid = transactionTxid(tx);

  const assets = tx.assets ?? [];
  const infos = useAssetInfo(assets.map((asset) => asset.assetId));
  const hasAssets = assets.length > 0;
  const assetText = assets.
  map((asset) => {
    const id = bareAssetId(asset.assetId);
    const info = infos[id];
    const ticker = info?.ticker ?? shortAssetId(id);
    return `${formatUnits(asset.amount, info?.decimals ?? 0)} ${ticker}`;
  }).
  join(' · ');

  const openDetail = () => {
    router.push({
      pathname: '/transaction',
      params: {
        type: tx.type,
        amount: String(tx.amount),
        settled: tx.settled ? '1' : '0',
        createdAt: String(tx.createdAt),
        tag: tx.tag ?? '',
        arkTxid: tx.key.arkTxid ?? '',
        boardingTxid: tx.key.boardingTxid ?? '',
        commitmentTxid: tx.key.commitmentTxid ?? '',
        assets: hasAssets ?
        JSON.stringify(
          assets.map((asset) => ({
            assetId: bareAssetId(asset.assetId),
            amount: asset.amount.toString()
          }))
        ) :
        ''
      }
    });
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${incoming ? t("Recibido") : t("Enviado")} ${
      hasAssets ? assetText : formatBitcoin(Math.abs(tx.amount))}, ${
      status.label}`}
      onPress={openDetail}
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
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {incoming ? t("Recibido") : t("Enviado")} ·{' '}
            {hasAssets ? t("Activo") : tagLabel(tx.tag)}
          </Text>
        </View>
        <Text style={styles.date} numberOfLines={1}>
          {formatDate(tx.createdAt)}
          {txid ? ` · ${shorten(txid, 8, 6)}` : ''}
        </Text>
        <Text
          style={[
          styles.status,
          { color: status.tone === 'success' ? colors.success : colors.warning }]
          }
          numberOfLines={1}
        >
          {status.label}
        </Text>
      </View>
      <View style={styles.right}>
        {hasAssets ?
        <>
            <Text style={[styles.amount, { color }]} numberOfLines={1}>
              {sign}
              {assetText}
            </Text>
            <Text style={styles.unit} numberOfLines={1}>
              {t("{0} sats · portador", [formatSats(Math.abs(tx.amount))])}
            </Text>
          </> :

        <>
            <Text style={[styles.amount, { color }]} numberOfLines={1}>
              {sign}
              {bitcoinParts(Math.abs(tx.amount)).value}
            </Text>
            {bitcoinParts(Math.abs(tx.amount)).unit ?
          <Text style={styles.unit}>
                {bitcoinParts(Math.abs(tx.amount)).unit}
              </Text> :
          null}
          </>
        }
      </View>
    </Pressable>);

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
    borderBottomColor: colors.border
  },
  pressed: {
    opacity: 0.75
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center'
  },
  iconIn: {
    backgroundColor: colors.successSoft
  },
  iconOut: {
    backgroundColor: colors.surfaceAlt
  },
  middle: {
    flex: 1,
    gap: 2
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1
  },
  date: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'monospace'
  },
  status: {
    fontSize: 11,
    fontWeight: '700'
  },
  right: {
    alignItems: 'flex-end'
  },
  amount: {
    fontSize: 14,
    fontWeight: '800'
  },
  unit: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600'
  }
});
