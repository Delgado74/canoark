import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Notice,
  Paragraph,
  Row,
  SectionLabel } from
'../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import { usePreferences } from '../../hooks/usePreferences';
import type { CoinView } from '../../types/wallet';
import type { ConsolidationPlan } from '../../lib/arkade/offboard';
import { errorMessage, formatSats } from '../../lib/format';import { t } from "../../lib/i18n";

const STATUS_LABEL: Record<CoinView['status'], string> = {
  settled: 'Liquidado',
  preconfirmed: 'Preconfirmado',
  unconfirmed: 'Sin confirmar',
  recoverable: 'Recuperable',
  spent: 'Gastado',
  swept: 'Barrido'
};

const statusTone = (status: CoinView['status']) => {
  if (status === 'settled') return 'success' as const;
  if (status === 'spent' || status === 'swept') return 'neutral' as const;
  if (status === 'unconfirmed') return 'warning' as const;
  return 'primary' as const;
};

function expiryLabel(expiresAt: number | null): string {
  if (!expiresAt) return t("Sin vencimiento");
  const delta = expiresAt - Date.now();
  if (delta <= 0) return t("Expirado");
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return t("Vence en {0} min", [minutes]);
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return t("Vence en {0} h", [hours]);
  const days = Math.floor(hours / 24);
  return t("Vence en {0} días", [days]);
}

export default function VtxosScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    coins,
    coinsLoaded,
    loadCoins,
    settleBoarding,
    quoteVtxoConsolidation,
    consolidateVtxos,
    recoverVtxos,
    quoteVtxoRecovery,
    status,
    balance,
    cashDustSats,
    boardingAddress,
    network
  } = useWallet();
  const { formatBitcoin } = usePreferences();
  const [busy, setBusy] = useState(false);
  const [settling, setSettling] = useState(false);
  const [quotingConsolidation, setQuotingConsolidation] = useState(false);
  const [consolidating, setConsolidating] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [consolidation, setConsolidation] =
  useState<ConsolidationPlan | null>(null);
  const [recovery, setRecovery] = useState<{
    recoverable: bigint;
    subdust: bigint;
    vtxoCount: number;
    includesSubdust: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  const loadRecovery = useCallback(async () => {
    try {
      setRecovery(await quoteVtxoRecovery());
      setRecoveryError(null);
    } catch (err) {
      setRecovery(null);
      setRecoveryError(errorMessage(err));
    }
  }, [quoteVtxoRecovery]);

  useEffect(() => {
    if (status !== 'unlocked' || coinsLoaded) return;
    let cancelled = false;
    void (async () => {
      try {
        await loadCoins();
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, coinsLoaded, loadCoins]);

  useEffect(() => {
    if (status !== 'unlocked') return;
    void loadRecovery();
  }, [status, loadRecovery]);

  const refresh = async () => {
    setBusy(true);
    setError(null);
    try {
      await loadCoins();
      await loadRecovery();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const { virtual, boarding } = useMemo(() => {
    const active = coins.filter(
      (coin) => coin.status !== 'spent' && coin.status !== 'swept'
    );
    return {
      virtual: active.filter((coin) => coin.kind === 'vtxo'),
      boarding: active.filter((coin) => coin.kind === 'boarding')
    };
  }, [coins]);

  const totalVirtual = virtual.reduce((sum, coin) => sum + coin.value, 0);
  const totalBoarding = boarding.reduce((sum, coin) => sum + coin.value, 0);
  const confirmedBoarding = boarding.filter(
    (coin) => coin.status === 'settled'
  );
  /*
   * `WalletBalance.recoverable` es el bruto; el batch solo devuelve lo que
   * sobrevive a sus comisiones. Con poco polvo el neto baja a 0 y no hay nada
   * que liquidar todavía.
   */
  const recoverableBruto = balance?.recoverable ?? 0;
  const recoveryEmpty =
  recovery !== null &&
  recovery.recoverable <= 0n &&
  recovery.subdust <= 0n;

  const settle = async () => {
    setSettling(true);
    setError(null);
    try {
      const sats = await settleBoarding();
      Alert.alert(t("Boarding liquidado"), t("{0} ya forma parte de tu saldo Arkade.", [

      formatBitcoin(sats)])
      );
      await loadCoins();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSettling(false);
    }
  };

  const quoteConsolidation = async () => {
    setQuotingConsolidation(true);
    setError(null);
    try {
      setConsolidation(await quoteVtxoConsolidation());
    } catch (err) {
      setConsolidation(null);
      setError(errorMessage(err));
    } finally {
      setQuotingConsolidation(false);
    }
  };

  const consolidate = async () => {
    if (!consolidation) return;
    setConsolidating(true);
    setError(null);
    try {
      const result = await consolidateVtxos();
      setConsolidation(null);
      await loadCoins();
      Alert.alert(t("Salidas virtuales consolidadas"), t("{0} salidas virtuales se unieron en una de {1}. La comisión fue de {2} sats.", [

      result.inputCount, formatBitcoin(
        result.outputSats
      ), formatSats(result.feeSats)])
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setConsolidating(false);
    }
  };

  const recover = async () => {
    setRecovering(true);
    setError(null);
    try {
      const result = await recoverVtxos();
      await loadCoins();
      await loadRecovery();
      Alert.alert(t("Saldo recuperado"), t("Se liquidaron {0} salidas virtuales recuperables{1}.", [

      result.vtxoCount,
      result.subdustSats > 0n ? t(", incluidos {0} sats de polvo", [
      formatSats(Number(result.subdustSats))]) :
      ''])

      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRecovering(false);
    }
  };

  return (
    <SettingsScreen
      title={t("Salidas virtuales")}
      onRefresh={() => void refresh()}
      refreshing={busy}
    >
      <Notice tone="info">{t("Una salida virtual es una salida de Bitcoin que puedes gastar al instante dentro de Arkade. Se liquida en Bitcoin mediante un intercambio por lotes que cofirma el operador.")}



      </Notice>
      <SectionLabel>{t("Resumen")}</SectionLabel>
      <Row
        label={t("Saldo Arkade")}
        value={balance ? formatBitcoin(balance.available) : '—'}
      />
      <Row label={t("Salidas virtuales activas")} value={`${virtual.length}`} />
      <Row
        label={t("Total salidas virtuales")}
        value={formatBitcoin(totalVirtual)}
      />
      <Row
        label={t("Outputs onchain de boarding")}
        value={formatBitcoin(totalBoarding)}
      />
      <Row
        label={t("Recuperable / polvo")}
        value={balance ? formatBitcoin(balance.recoverable) : '—'}
      />
      {recovery ?
      <Row
        label={t("Neto tras comisiones")}
        value={formatBitcoin(Number(recovery.recoverable))}
      /> :
      null}
      <Row label={t("Dirección onchain")} value={boardingAddress ?? '—'} mono />
      <Row label={t("Esplora")} value={network.esploraUrl} mono />

      {error ? <ErrorBanner message={error} /> : null}
      {recoveryError ?
      <ErrorBanner
        message={t("No se pudo calcular el neto tras comisiones: {0}", [recoveryError])}
      /> :
      null}

      <SectionLabel>{t("Optimizar")}</SectionLabel>
      {consolidation ?
      <Card title={t("Consolidar salidas virtuales")}>
          <Row
          label={t("Salidas virtuales")}
          value={String(consolidation.inputCount)}
        />
          <Row
          label={t("Quedaría")}
          value={`${formatSats(consolidation.outputSats)} sats`}
        />
          <Row
          label={t("Comisión")}
          value={`${formatSats(consolidation.feeSats)} sats`}
        />
          <Paragraph muted>{t("Reinicia la profundidad de la cadena, pero no abarata un envío onchain inmediato: añade un intercambio por lotes.")}


        </Paragraph>
          <Button
          title={t("Consolidar ahora")}
          onPress={() => void consolidate()}
          loading={consolidating}
        />
          <Button
          title={t("Cancelar")}
          variant="ghost"
          onPress={() => setConsolidation(null)}
          disabled={consolidating}
        />
        </Card> :

      <Button
        title={t("Calcular consolidación")}
        variant="secondary"
        onPress={() => void quoteConsolidation()}
        loading={quotingConsolidation}
        disabled={quotingConsolidation || busy}
      />
      }
      <Button
        title={t("Recuperar salidas virtuales vencidas o polvo")}
        variant="secondary"
        onPress={() => void recover()}
        loading={recovering}
        disabled={recovering || recoveryEmpty}
      />
      {recoveryEmpty && recoverableBruto > 0 ?
      <Notice tone="warning">
          {recoverableBruto < cashDustSats ? t("Tienes {0} sats en polvo, por debajo del mínimo del operador ({1} sats). El polvo solo entra en un intercambio por lotes cuando el total recuperable alcanza ese mínimo: faltan {2} sats. Sigue recibiendo en esta misma billetera.", [
        formatSats(
          recoverableBruto
        ), formatSats(
          cashDustSats
        ), formatSats(
          cashDustSats - recoverableBruto
        )]) : t("Tienes {0} sats recuperables, pero las comisiones del intercambio por lotes se los comen: el neto que devolvería hoy es 0. Sigue acumulando sats en esta billetera.", [
        formatSats(
          recoverableBruto
        )])}
        </Notice> :
      null}
      {recovery && recovery.recoverable > 0n ?
      <Notice tone="info">{t("El batch devolvería")}
        {formatSats(Number(recovery.recoverable))}{t("sats netos de")}
        {recovery.vtxoCount} salida
          {recovery.vtxoCount === 1 ? '' : 's'} virtual
          {recovery.vtxoCount === 1 ? '' : 'es'}.
        </Notice> :
      null}
      <Notice tone="info">{t("Consolidar reduce el número de inputs y acorta la rama de salida unilateral, pero cuesta un intercambio por lotes. Hazlo mientras el operador esté disponible; si ya cayó, solo queda el plan de salida.")}



      </Notice>

      <SectionLabel>{t("Salidas virtuales")}</SectionLabel>
      {virtual.length === 0 ?
      <Paragraph muted>{t("No hay salidas virtuales activas.")}</Paragraph> :

      <View style={styles.list}>
          {virtual.map((coin) =>
        <CoinCard key={coin.id} coin={coin} amount={formatBitcoin(coin.value)} />
        )}
        </View>
      }

      <SectionLabel>{t("Boarding (onchain)")}</SectionLabel>
      {boarding.length === 0 ?
      <Paragraph muted>{t("No hay depósitos onchain pendientes.")}</Paragraph> :

      <View style={styles.list}>
          {boarding.map((coin) =>
        <CoinCard key={coin.id} coin={coin} amount={formatBitcoin(coin.value)} />
        )}
        </View>
      }

      <Button
        title={t("Actualizar salidas virtuales")}
        onPress={refresh}
        loading={busy}
      />
      <Button
        title={t("Convertir boarding a saldo Arkade")}
        variant="secondary"
        onPress={settle}
        loading={settling}
        disabled={confirmedBoarding.length === 0 || busy}
      />
      <Notice tone="info">{t("El SDK barre los depósitos onchain confirmados automáticamente cada minuto. Este botón fuerza la liquidación sin esperar al siguiente ciclo.")}


      </Notice>
      <Notice tone="info">{t("Las salidas virtuales se renuevan automáticamente antes de vencer. Si el vencimiento ya pasó, el SDK las recupera en el siguiente ciclo.")}


      </Notice>
      <Notice tone="info">{t("«Preconfirmado» significa que el operador ya aceptó la salida virtual, pero todavía no tiene finalidad en Bitcoin. «Liquidado» significa que ya está incluida en la transacción de compromiso.")}



      </Notice>
    </SettingsScreen>);

}

function CoinCard({ coin, amount }: {coin: CoinView;amount: string;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.amount}>{amount}</Text>
        <Badge
          label={t(STATUS_LABEL[coin.status])}
          tone={statusTone(coin.status)}
        />
      </View>
      <Text style={styles.meta}>
        {coin.kind === 'vtxo' ? t("Salida virtual") : t("Output onchain")} ·{' '}
        {expiryLabel(coin.expiresAt)}
      </Text>
      <Text style={styles.txid} numberOfLines={1}>
        {coin.txid}:{coin.vout}
      </Text>
    </View>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  list: {
    gap: spacing.sm
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 4
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  amount: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700'
  },
  meta: {
    color: colors.textMuted,
    fontSize: 13
  },
  txid: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'monospace'
  }
});
