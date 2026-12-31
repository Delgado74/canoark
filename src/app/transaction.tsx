import { StyleSheet, Text, View } from 'react-native';
import { useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  BackButton,
  Badge,
  Button,
  Card,
  CopyField,
  Notice,
  Row,
  Screen,
  Title } from
'../components/ui';
import { HelpTip } from '../components/HelpTip';
import { TransactionNote } from '../components/TransactionNote';
import { Icon } from '../components/Icon';
import { fonts, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { useAssetInfo } from '../hooks/useAssetInfo';
import { useFiatPrices, usePreferences } from '../hooks/usePreferences';
import { useWallet } from '../hooks/useWallet';
import { formatUnits } from '../lib/arkade/assets';
import { bareAssetId, shortAssetId } from '../lib/arkade/assetInfo';
import {
  arkadeExplorerTxUrl,
  onchainExplorerTxUrl } from
'../lib/arkade/explorer';
import { openExternalUrl } from '../lib/device';
import { formatSats } from '../lib/format';
import {
  formatFullDate,
  tagLabel,
  transactionStatus } from
'../components/TransactionRow';import { t } from "../lib/i18n";

type ParamValue = string | string[] | undefined;

const asString = (value: ParamValue): string => {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
};

export default function TransactionDetailScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { bitcoinParts, preferences } = usePreferences();
  const { formatFiatValue } = useFiatPrices();
  const { network } = useWallet();
  const params = useLocalSearchParams<{
    type?: string;
    amount?: string;
    settled?: string;
    createdAt?: string;
    tag?: string;
    arkTxid?: string;
    boardingTxid?: string;
    commitmentTxid?: string;
    assets?: string;
  }>();

  const type = asString(params.type);
  const incoming = type === 'RECEIVED';
  const amount = Number(asString(params.amount)) || 0;
  const settled = asString(params.settled) === '1';
  const createdAt = Number(asString(params.createdAt)) || 0;
  const tag = asString(params.tag);

  const rawAssets = asString(params.assets);
  const assets = useMemo(() => {
    if (!rawAssets) return [];
    try {
      const parsed: unknown = JSON.parse(rawAssets);
      if (!Array.isArray(parsed)) return [];
      return parsed.
      map((entry) => {
        if (!entry || typeof entry !== 'object') return null;
        const { assetId, amount: rawAmount } = entry as {
          assetId?: unknown;
          amount?: unknown;
        };
        if (typeof assetId !== 'string' || typeof rawAmount !== 'string') {
          return null;
        }
        try {
          return { assetId, amount: BigInt(rawAmount) };
        } catch {
          return null;
        }
      }).
      filter(
        (entry): entry is {assetId: string;amount: bigint;} =>
        entry !== null
      );
    } catch {
      return [];
    }
  }, [rawAssets]);

  const assetInfos = useAssetInfo(assets.map((asset) => asset.assetId));

  const txids = [
  {
    label: t("Arkade TXID"),
    value: asString(params.arkTxid),
    chain: 'arkade' as const
  },
  {
    label: t("Boarding TXID"),
    value: asString(params.boardingTxid),
    chain: 'onchain' as const
  },
  {
    label: t("Commitment TXID"),
    value: asString(params.commitmentTxid),
    chain: 'onchain' as const
  }].
  filter((entry) => entry.value);

  const status = transactionStatus({ settled, tag });

  return (
    <Screen>
      <BackButton />
      <View style={styles.header}>
        <Title>{t("Transacción")}</Title>
        <Badge label={status.label} tone={status.tone} />
      </View>

      <Card>
        <View style={styles.amountBlock}>
          <View style={[styles.icon, incoming ? styles.iconIn : styles.iconOut]}>
            <Icon
              name={incoming ? 'arrow-down' : 'arrow-up'}
              size={22}
              color={incoming ? colors.success : colors.text}
            />
          </View>
          <Text style={styles.kind}>{incoming ? t("Recibido") : t("Enviado")}</Text>
          <Text style={[styles.amount, { color: incoming ? colors.success : colors.text }]}>
            {incoming ? '+' : '−'}
            {bitcoinParts(Math.abs(amount)).value}
            {bitcoinParts(Math.abs(amount)).unit ?
            <Text style={styles.unit}>
                {' '}
                {bitcoinParts(Math.abs(amount)).unit}
              </Text> :
            null}
          </Text>
          {preferences.currency !== 'BTC' &&
          amount !== 0 &&
          formatFiatValue(Math.abs(amount)) ?
          <Text style={styles.fiat}>
              ≈ {formatFiatValue(Math.abs(amount))}
            </Text> :
          null}
        </View>

        <Row label={t("Estado")} value={status.label} />
        <Row label={t("Tipo")} value={tagLabel(tag)} />
        <Row label={t("Fecha")} value={formatFullDate(createdAt)} />
        <Row label={t("Sentido")} value={incoming ? t("Entrante") : t("Saliente")} />
      </Card>

      {assets.length > 0 ?
      <Card title={incoming ? t("Activo recibido") : t("Activo enviado")}>
          {assets.map((asset) => {
          const id = bareAssetId(asset.assetId);
          const info = assetInfos[id];
          const ticker = info?.ticker ?? shortAssetId(id);
          const value = `${incoming ? '+' : '−'}${formatUnits(
            asset.amount,
            info?.decimals ?? 0
          )} ${ticker}`;
          return (
            <Row
              key={`${id}:${asset.amount.toString()}`}
              label={info?.name ?? ticker}
              value={value}
            />);

        })}
          <Text style={styles.note}>
            {t("Los {0} sats de este movimiento son el portador BTC del activo, no un cargo aparte: viajan en la misma salida virtual y siguen en tu saldo disponible.", [
              formatSats(Math.abs(amount))
            ])}
        </Text>
        </Card> :
      null}

      <Card title={t("Identificadores")}>
        {txids.length === 0 ?
        <HelpTip text={t("El SDK todavía no ha asignado un TXID a este movimiento. Actualiza el historial cuando la transacción avance.")} /> :

        txids.map((entry) =>
        <View key={entry.label} style={styles.txBlock}>
              <CopyField label={entry.label} value={entry.value} />
              <Button
            title={t("Ver en el explorador")}
            variant="secondary"
            onPress={() => {
              void openExternalUrl(
                entry.chain === 'arkade' ?
                arkadeExplorerTxUrl(entry.value, network) :
                onchainExplorerTxUrl(entry.value, network)
              );
            }}
          />
            </View>
        )
        }
      </Card>

      <TransactionNote
        keys={[
        asString(params.arkTxid),
        asString(params.boardingTxid),
        asString(params.commitmentTxid)]
        }
        direction={incoming ? 'received' : 'sent'}
        amount={Math.abs(amount)}
        createdAt={createdAt}
      />

    </Screen>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md
  },
  amountBlock: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center'
  },
  iconIn: {
    backgroundColor: colors.successSoft
  },
  iconOut: {
    backgroundColor: colors.surfaceAlt
  },
  kind: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase'
  },
  amount: {
    fontFamily: fonts.monoMedium,
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.5
  },
  unit: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 14,
    fontWeight: '600'
  },
  fiat: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 14,
    fontWeight: '600'
  },
  note: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: spacing.sm
  },
  txBlock: {
    gap: spacing.sm,
    paddingBottom: spacing.sm
  }
});
