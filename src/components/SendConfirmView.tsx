import {
  BackButton,
  Button,
  Card,
  CopyField,
  ErrorBanner,
  Notice,
  Row,
  Screen,
  Title,
} from './ui';
import type { NetworkConfig } from '../constants/network';
import type { CollaborativeExitPlan } from '../lib/arkade/offboard';
import {
  destinationKindLabel,
  type ParsedDestinationKind,
} from '../lib/bip21';
import { formatSats, shorten } from '../lib/format';
import { t } from '../lib/i18n';

type Props = {
  assetMode: boolean;
  assetTicker: string;
  assetAmountText: string;
  availableText: string;
  kind: ParsedDestinationKind;
  destination: string;
  invoiceHasAmount: boolean;
  parsedAmountSats?: number;
  amountSats: number;
  fiatPreview: string;
  isArkade: boolean;
  feeSats: number;
  onchainQuote: CollaborativeExitPlan | null;
  network: NetworkConfig;
  note: string;
  localError: string | null;
  errorDetails: string | null;
  busy: boolean;
  onBack: () => void;
  onConfirm: () => void;
};

export function SendConfirmView({
  assetMode,
  assetTicker,
  assetAmountText,
  availableText,
  kind,
  destination,
  invoiceHasAmount,
  parsedAmountSats,
  amountSats,
  fiatPreview,
  isArkade,
  feeSats,
  onchainQuote,
  network,
  note,
  localError,
  errorDetails,
  busy,
  onBack,
  onConfirm,
}: Props) {
  return (
    <Screen>
      <BackButton onPress={onBack} />

      <Title>{t('Confirmar envío')}</Title>

      {localError ? <ErrorBanner message={localError} /> : null}
      {errorDetails ? (
        <CopyField
          label={t('Copiar detalles del error')}
          value={errorDetails}
          displayValue={errorDetails.split('\n').slice(0, 3).join('\n')}
        />
      ) : null}

      <Card
        title={
          assetMode ? t('Enviar {0}', [assetTicker]) : destinationKindLabel(kind)
        }
        help={`${t('Comprueba destino, importe, red y comisión antes de confirmar.')} ${
          assetMode
            ? t(
                'Este activo solo se envía a una dirección Arkade. El destinatario necesita la misma red y recibirá también los sats de BTC que acompañan al activo.'
              )
            : kind === 'lightning'
              ? t(
                  'El solver paga la factura y el swap mueve tus fondos dentro de Arkade. Revisa el importe y el límite de comisión antes de confirmar. Es un Arkade Intent (developer preview).'
                )
              : kind === 'arkade'
                ? t(
                    'Este envío va a otra billetera Arkade de la misma red. Se registra dentro de Arkade y no necesita esperar una confirmación de Bitcoin.'
                  )
                : ''
        }`}
      >
        <Row label={t('Destino')} value={shorten(destination, 14, 10)} mono />
        <Row
          label={t('Importe')}
          value={
            assetMode
              ? assetAmountText || `— ${assetTicker}`
              : kind === 'lightning'
                ? invoiceHasAmount
                  ? `${formatSats(parsedAmountSats ?? 0)} sats`
                  : amountSats > 0
                    ? `${formatSats(amountSats)} sats`
                    : t('Sin importe en la factura')
                : `${formatSats(amountSats)} sats`
          }
        />
        {fiatPreview ? (
          <Row label={t('Equivalente aprox.')} value={`≈ ${fiatPreview}`} />
        ) : null}
        <Row
          label={t('Comisión máxima')}
          value={
            isArkade ? t('La cobra el operador') : `${formatSats(feeSats)} sats`
          }
        />
        {kind === 'onchain' && onchainQuote ? (
          <>
            <Row
              label={t('Salidas virtuales usadas')}
              value={String(onchainQuote.inputs.length)}
            />
            <Row
              label={t('Comisión estimada')}
              value={`${formatSats(onchainQuote.feeSats)} sats`}
            />
            {onchainQuote.changeSats > 0 ? (
              <Row
                label={t('Cambio')}
                value={`${formatSats(onchainQuote.changeSats)} sats`}
              />
            ) : null}
          </>
        ) : null}
        <Row label={t('Red')} value={network.label} />
        <Row label={t('Saldo disponible')} value={availableText} />
        {note.trim() ? <Row label={t('Nota')} value={note.trim()} /> : null}
      </Card>

      {kind === 'onchain' ? (
        <Notice tone="warning">
          {t(
            'Para esta salida, el operador coordina la liquidación y la transacción de Bitcoin paga la dirección que pegaste. No interviene un solver. Puede tardar más que un envío dentro de Arkade porque requiere liquidación y confirmación en Bitcoin. Mantén CanoArk abierta hasta que la liquidación termine.'
          )}
        </Notice>
      ) : null}

      <Button
        title={t('Confirmar y enviar')}
        onPress={onConfirm}
        loading={busy}
        disabled={busy}
      />
      <Button
        title={t('Cancelar')}
        variant="ghost"
        onPress={onBack}
        disabled={busy}
      />
    </Screen>
  );
}
