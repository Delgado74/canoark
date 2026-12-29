import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { ArkadeCashClaimResult } from '@arkade-os/sdk';
import {
  BackButton,
  Badge,
  Button,
  Card,
  CopyField,
  ErrorBanner,
  Notice,
  Paragraph,
  Row,
  Screen,
  SectionLabel,
} from '../../components/ui';
import { QrCode } from '../../components/QrCode';
import { CashClaimResultCard } from '../../components/CashClaimResult';
import { spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useCashTokens } from '../../hooks/useCashTokens';
import { useWallet } from '../../hooks/useWallet';
import {
  CASH_ACTION_LABEL,
  CASH_STATUS_LABEL,
  cashStatusTone,
  formatCashDate,
} from '../../lib/arkade/cash';
import { arkadeExplorerTxUrl } from '../../lib/arkade/explorer';
import { openExternalUrl } from '../../lib/device';
import { errorMessage, formatSats } from '../../lib/format';
import {
  deleteCashTokenById,
  updateCashTokenStatus,
  type CashTokenTx,
} from '../../lib/storage/appData';

function TxBlock({
  label,
  tx,
  onExplorer,
}: {
  label: string;
  tx: CashTokenTx;
  onExplorer: () => void;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.txBlock}>
      <CopyField label={label} value={tx.txid} />
      <Row label="Importe del vale" value={`${formatSats(tx.amount)} sats`} />
      <Button
        title="Ver en el explorador Arkade"
        variant="secondary"
        onPress={onExplorer}
      />
    </View>
  );
}

export default function CashVoucherDetailScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] ?? '' : params.id ?? '';
  const {
    claimCash,
    readCashStatus,
    network,
    refresh,
    refreshing,
  } = useWallet();
  const { tokens, loading, busy, error, reload, refreshStatuses } =
    useCashTokens({ pollMs: 15000 });
  const entry = useMemo(
    () => tokens.find(token => token.id === id) ?? null,
    [tokens, id]
  );

  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimResult, setClaimResult] = useState<ArkadeCashClaimResult | null>(
    null
  );
  const [localRefreshing, setLocalRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setLocalRefreshing(true);
    try {
      await Promise.all([refresh(), refreshStatuses()]);
    } finally {
      setLocalRefreshing(false);
    }
  }, [refresh, refreshStatuses]);

  const submitClaim = async () => {
    if (!entry?.token) return;
    setClaimError(null);
    setClaimResult(null);
    setClaimBusy(true);
    try {
      const token = entry.token;
      const result = await claimCash(token);
      setClaimResult(result);
      const fallbackStatus =
        result.recovering.amount > 0
          ? ('recovering' as const)
          : result.unclaimed.vtxos.length > 0 &&
              result.unclaimed.vtxos.every(item => item.reason === 'exited')
            ? ('exited' as const)
            : result.swept > 0 ||
                (result.claims?.length ?? 0) > 0 ||
                result.unclaimed.vtxos.some(
                  item => item.reason === 'already-spent'
                )
              ? ('claimed' as const)
              : ('available' as const);
      try {
        const report = await readCashStatus(token);
        await updateCashTokenStatus(
          { id: entry.id },
          {
            status: report.status,
            issues: report.issues,
            claims:
              report.claims.length > 0
                ? report.claims
                : (result.claims ?? []),
          }
        );
      } catch {
        await updateCashTokenStatus(
          { id: entry.id },
          { status: fallbackStatus, claims: result.claims }
        );
      }
      await reload();
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('No VTXOs found')
      ) {
        setClaimError(
          'No hay saldo pendiente en este vale. Puede que ya se haya reclamado o que la salida haya vencido y lo haya barrido el operador.'
        );
      } else if (
        error instanceof Error &&
        error.message.includes('another operator')
      ) {
        setClaimError(
          'Este vale no pertenece al operador activo. CanoArk solo puede reclamar vales del operador de la red configurada.'
        );
      } else {
        setClaimError(errorMessage(error));
      }
    } finally {
      setClaimBusy(false);
      await reload();
    }
  };

  const share = async () => {
    if (!entry?.token) return;
    try {
      await Share.share({ message: entry.token });
    } catch (error) {
      Alert.alert('No se pudo compartir', errorMessage(error));
    }
  };

  const remove = () => {
    if (!entry) return;
    const hasSecret = Boolean(entry.token);
    Alert.alert(
      'Eliminar vale',
      hasSecret
        ? 'Este vale todavía tiene saldo disponible y su token guardado. Si lo eliminas sin haberlo compartido, podrías perder los sats. ¿Continuar?'
        : 'Se eliminará este registro del historial de vales. El secreto ya no está en el dispositivo.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await deleteCashTokenById(entry.id);
                router.back();
              } catch (err) {
                Alert.alert(
                  'No se pudo eliminar el vale',
                  errorMessage(err)
                );
              }
            })();
          },
        },
      ]
    );
  };

  if (loading && !entry) {
    return (
      <Screen refreshing={localRefreshing} onRefresh={handleRefresh}>
        <BackButton />
        <Card>
          <Text style={styles.mutedText}>Cargando vale…</Text>
        </Card>
      </Screen>
    );
  }

  if (!entry) {
    return (
      <Screen refreshing={localRefreshing} onRefresh={handleRefresh}>
        <BackButton />
        <Card title="Vale no encontrado">
          <Paragraph muted>
            Este vale ya no está en la lista local. Puede que se haya eliminado
            o que pertenezca a otra red.
          </Paragraph>
          <Button
            title="Volver a Vales"
            variant="secondary"
            onPress={() => router.replace('/settings/cash')}
          />
        </Card>
      </Screen>
    );
  }

  const statusLabel = CASH_STATUS_LABEL[entry.status];
  const claimButtonTitle =
    entry.status === 'recovering' ||
    entry.status === 'expired' ||
    entry.status === 'unissued'
      ? 'REINTENTAR RECLAMO'
      : 'RECLAMAR EN ESTA BILLETERA';

  return (
    <Screen
      refreshing={localRefreshing || refreshing || busy}
      onRefresh={handleRefresh}
    >
      <BackButton />
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <Text style={styles.eyebrow}>VALE</Text>
          <Text style={styles.title}>{formatSats(entry.amount)} sats</Text>
        </View>
        <Badge label={statusLabel} tone={cashStatusTone(entry.status)} />
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      <Card
        title={CASH_ACTION_LABEL[entry.action] + ' por ti'}
        subtitle={`${network.label} · ${formatCashDate(entry.createdAt)}`}
      >
        <Row label="Estado actual" value={statusLabel} />
        <Row label="Importe del vale" value={`${formatSats(entry.amount)} sats`} />
        <Row label="Tipo" value={CASH_ACTION_LABEL[entry.action]} />
        <Row
          label="Creado"
          value={formatCashDate(entry.createdAt)}
        />
        {entry.claimedAt ? (
          <Row label="Reclamado" value={formatCashDate(entry.claimedAt)} />
        ) : null}
        {entry.updatedAt ? (
          <Row
            label="Última consulta"
            value={formatCashDate(entry.updatedAt)}
          />
        ) : null}
        {entry.note ? <Row label="Nota" value={entry.note} /> : null}
        {!entry.token ? (
          <Notice tone="info">
            El secreto de este vale se eliminó porque su estado es terminal. Se
            conserva el historial con sus TXID, pero ya no se puede reclamar ni
            compartir el token.
          </Notice>
        ) : null}
      </Card>

      {entry.token ? (
        <>
          <SectionLabel>CÓDIGO QR DEL VALE</SectionLabel>
          <Card subtitle="Quien reciba este token puede reclamar los sats en su billetera Arkade.">
            <QrCode value={entry.token} size={250} />
            <CopyField
              label="Token del vale"
              value={entry.token}
              displayValue={entry.token}
            />
            <View style={styles.actions}>
              <Button
                title="Compartir token"
                variant="secondary"
                onPress={() => void share()}
              />
            </View>
            <Notice tone="danger">
              Este token es dinero al portador. No lo publiques ni lo envíes por
              un canal inseguro.
            </Notice>
          </Card>
        </>
      ) : null}

      {entry.token ? (
        <Card title="Reclamar este vale">
          <Paragraph muted>
            {entry.status === 'available'
              ? 'Reclama el vale en esta billetera para barrer su saldo a tu cuenta Arkade.'
              : entry.status === 'recovering'
                ? 'El operador ya había barrido parte del vale o quedó en subdust. Reintenta el reclamo: el SDK volverá a intentar recuperarlo sin perder el token.'
                : entry.status === 'expired'
                  ? 'La salida venció. Reintenta el reclamo para que el SDK intente recuperar el saldo.'
                  : 'El estado todavía no refleja una emisión visible. Puedes reintentar la consulta y el reclamo.'}
          </Paragraph>
          {claimError ? <ErrorBanner message={claimError} /> : null}
          <Button
            title={claimButtonTitle}
            onPress={() => void submitClaim()}
            loading={claimBusy}
            disabled={claimBusy}
          />
          {entry.status === 'recovering' ? (
            <Notice tone="warning">
              El importe recuperable vuelve a tu saldo después de la próxima
              liquidación. Mantén la app abierta y actualiza el estado para
              comprobarlo.
            </Notice>
          ) : null}
        </Card>
      ) : null}

      {claimResult ? <CashClaimResultCard result={claimResult} /> : null}

      <SectionLabel>TXID DEL VALE</SectionLabel>
      <Card title="Financiación">
        {entry.issues.length === 0 ? (
          <Paragraph muted>
            Todavía no hay una transacción de financiación registrada para este
            vale. Desliza para actualizar el estado.
          </Paragraph>
        ) : (
          entry.issues.map((tx, index) => (
            <TxBlock
              key={`issue-${tx.txid}-${index}`}
              label={
                entry.issues.length > 1
                  ? `TXID de financiación ${index + 1}`
                  : 'TXID de financiación'
              }
              tx={tx}
              onExplorer={() => {
                void openExternalUrl(arkadeExplorerTxUrl(tx.txid, network));
              }}
            />
          ))
        )}
      </Card>

      <Card title="Reclamo">
        {entry.claims.length === 0 ? (
          <Paragraph muted>
            No hay ninguna transacción de reclamo registrada. Aparecerá cuando
            alguien reclame el vale.
          </Paragraph>
        ) : (
          entry.claims.map((tx, index) => (
            <TxBlock
              key={`claim-${tx.txid}-${index}`}
              label={
                entry.claims.length > 1
                  ? `TXID de reclamo ${index + 1}`
                  : 'TXID de reclamo'
              }
              tx={tx}
              onExplorer={() => {
                void openExternalUrl(arkadeExplorerTxUrl(tx.txid, network));
              }}
            />
          ))
        )}
      </Card>

      <Button
        title="Actualizar estado"
        variant="secondary"
        onPress={() => void refreshStatuses()}
        loading={busy}
      />

      <Button
        title="Eliminar del historial"
        variant="danger"
        onPress={remove}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTitle: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
  },
  mutedText: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  txBlock: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
});
