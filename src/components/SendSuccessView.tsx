import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  BackButton,
  Button,
  Card,
  CopyField,
  Notice,
  Paragraph,
  Row,
  Screen,
  Title,
} from './ui';
import { Icon } from './Icon';
import { spacing, type ThemeColors } from '../constants/theme';
import type { NetworkConfig } from '../constants/network';
import { useThemedStyles } from '../hooks/useTheme';
import {
  arkadeExplorerTxUrl,
  onchainExplorerTxUrl,
} from '../lib/arkade/explorer';
import { openExternalUrl } from '../lib/device';
import { formatSats } from '../lib/format';
import { t } from '../lib/i18n';

export type SendResult =
  | { kind: 'arkade'; txid: string; assetText?: string }
  | {
      kind: 'onchain';
      txid: string;
      feeSats: number;
      changeSats: number;
    }
  | { kind: 'swap'; id: string; outcome: string; amountSats: number };

export function sendOutcomeLabel(outcome: string): string {
  switch (outcome) {
    case 'accepted':
      return t('Cambio aceptado. Preparando el lockup…');
    case 'funding':
      return t('Fondeando el lockup…');
    case 'funded':
    case 'open':
      return t('Esperando que el solver complete el pago…');
    case 'paid':
      return t('Pago completado. El solver pagó el destino.');
    case 'claimed':
      return t('Pago completado y reclamado.');
    case 'refunded':
      return t('El solver no completó el pago. Tus sats fueron reembolsados.');
    case 'lapsed':
      return t('La ventana del cambio expiró.');
    case 'needs_recovery':
      return t(
        'El swap necesita recuperación manual desde Configuración → Avanzado → Solvers.'
      );
    case 'failed':
      return t('El cambio falló.');
    default:
      return t('Estado: {0}', [outcome]);
  }
}

export const isTerminalSendOutcome = (outcome: string) =>
  ['paid', 'claimed', 'refunded', 'lapsed', 'failed', 'needs_recovery'].includes(
    outcome
  );

export const isSuccessSendOutcome = (outcome: string) =>
  outcome === 'paid' || outcome === 'claimed';

type Props = {
  result: SendResult;
  amountSats: number;
  fiatText: string;
  formatBitcoin: (sats: number | null | undefined) => string;
  note: string;
  noteWarning: string | null;
  network: NetworkConfig;
  onReset: () => void;
};

export function SendSuccessView({
  result,
  amountSats,
  fiatText,
  formatBitcoin,
  note,
  noteWarning,
  network,
  onReset,
}: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  const pending =
    result.kind === 'swap' && !isTerminalSendOutcome(result.outcome);
  const failed =
    result.kind === 'swap' &&
    ['refunded', 'lapsed', 'failed', 'needs_recovery'].includes(result.outcome);
  const showFiat =
    Boolean(fiatText) && !(result.kind === 'arkade' && result.assetText);

  return (
    <Screen>
      <BackButton onPress={() => router.replace('/(tabs)')} />
      <View style={styles.success}>
        <View
          style={[
            styles.successIcon,
            failed && styles.successIconFailed,
            pending && styles.successIconPending,
          ]}
        >
          <Icon
            name={
              failed
                ? 'alert-circle-outline'
                : pending
                  ? 'time-outline'
                  : 'checkmark'
            }
            size={44}
            color={
              failed
                ? colors.danger
                : pending
                  ? colors.warning
                  : colors.success
            }
          />
        </View>
        <Title>
          {result.kind === 'swap'
            ? failed
              ? t('El envío no se completó')
              : isSuccessSendOutcome(result.outcome)
                ? t('Pago enviado')
                : t('Pago en curso')
            : result.kind === 'onchain'
              ? t('Salida onchain enviada')
              : result.assetText
                ? t('Activo enviado')
                : t('Pago Arkade enviado')}
        </Title>
        <Text style={styles.successAmount}>
          {result.kind === 'swap'
            ? result.amountSats
              ? formatBitcoin(result.amountSats)
              : t('Según factura')
            : result.kind === 'arkade' && result.assetText
              ? result.assetText
              : formatBitcoin(amountSats)}
        </Text>
        {showFiat ? <Text style={styles.successFiat}>≈ {fiatText}</Text> : null}
        <Text style={styles.successText}>
          {result.kind === 'swap'
            ? sendOutcomeLabel(result.outcome)
            : result.kind === 'onchain'
              ? t(
                  'El operador incluyó la salida en un intercambio por lotes. El destinatario recibe el pago en la transacción de compromiso.'
                )
              : result.kind === 'arkade' && result.assetText
                ? t(
                    'El activo viaja en una salida virtual del destinatario, junto a los sats de portador que exige el operador.'
                  )
                : t(
                    'La transacción se envió al operador. El saldo se actualizará en unos segundos.'
                  )}
        </Text>
      </View>

      {result.kind === 'swap' ? (
        <CopyField label={t('ID del cambio')} value={result.id} />
      ) : (
        <CopyField label={t('TXID')} value={result.txid} />
      )}

      {noteWarning ? <Notice tone="warning">{noteWarning}</Notice> : null}

      {note.trim() ? (
        <Card title={t('Nota')}>
          <Paragraph>{note.trim()}</Paragraph>
        </Card>
      ) : null}

      {result.kind === 'onchain' ? (
        <Row
          label={t('Comisión de la salida')}
          value={`${formatSats(result.feeSats)} sats`}
        />
      ) : null}

      {result.kind === 'arkade' ? (
        <Button
          title={t('Ver en el explorador Arkade')}
          variant="secondary"
          onPress={() => {
            void openExternalUrl(arkadeExplorerTxUrl(result.txid, network));
          }}
        />
      ) : null}

      {result.kind === 'onchain' ? (
        <Button
          title={t('Ver en el explorador onchain')}
          variant="secondary"
          onPress={() => {
            void openExternalUrl(onchainExplorerTxUrl(result.txid, network));
          }}
        />
      ) : null}

      {pending ? (
        <Notice tone="warning">
          {t(
            'Mantén la app abierta hasta que el swap llegue a un estado final. El cliente de swaps reclama o reembolsa solo.'
          )}
        </Notice>
      ) : null}

      {failed ? (
        <Notice tone="danger">
          {t(
            'Si el lockup se reembolsó, el saldo volverá a estar disponible. Si figura como recuperación pendiente, revísalo en Configuración → Avanzado → Solvers.'
          )}
        </Notice>
      ) : null}

      <Button title={t('Hacer otro envío')} variant="secondary" onPress={onReset} />
      <Button
        title={t('Ver historial')}
        variant="ghost"
        onPress={() => router.replace('/(tabs)/history')}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    success: {
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.lg,
    },
    successIcon: {
      width: 88,
      height: 88,
      borderRadius: 44,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.successSoft,
      borderWidth: 1,
      borderColor: colors.success,
    },
    successIconPending: {
      backgroundColor: colors.warningSoft,
      borderColor: colors.warning,
    },
    successIconFailed: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
    },
    successAmount: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '800',
    },
    successFiat: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '600',
    },
    successText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
      textAlign: 'center',
      maxWidth: 340,
    },
  });
