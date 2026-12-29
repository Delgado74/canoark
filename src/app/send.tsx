import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  BackButton,
  Badge,
  Button,
  Card,
  CopyField,
  ErrorBanner,
  Field,
  Notice,
  Paragraph,
  Row,
  Screen,
  Title,
} from '../components/ui';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { QrScannerModal } from '../components/QrScannerModal';
import { Icon } from '../components/Icon';
import { useAssetInfo } from '../hooks/useAssetInfo';
import { useWallet } from '../hooks/useWallet';
import { usePreferences } from '../hooks/usePreferences';
import { bareAssetId } from '../lib/arkade/assetInfo';
import { formatUnits, parseUnits } from '../lib/arkade/assets';
import type { CollaborativeExitPlan } from '../lib/arkade/offboard';
import {
  arkadeExplorerTxUrl,
  onchainExplorerTxUrl,
} from '../lib/arkade/explorer';
import { arkadeAddressHrp } from '../lib/arkade/lightning';
import {
  destinationKindLabel,
  parseDestination,
  type ParsedDestinationKind,
} from '../lib/bip21';
import { openExternalUrl } from '../lib/device';
import {
  errorMessage,
  formatSats,
  parseSatsInput,
  satsFromInput,
  shorten,
} from '../lib/format';
import { saveTransactionNote } from '../lib/storage/appData';

type Stage = 'form' | 'confirm' | 'success';

type SendResult =
  | { kind: 'arkade'; txid: string; assetText?: string }
  | {
      kind: 'onchain';
      txid: string;
      feeSats: number;
      changeSats: number;
    }
  | { kind: 'swap'; id: string; outcome: string; amountSats: number };

function outcomeLabel(outcome: string): string {
  switch (outcome) {
    case 'accepted':
      return 'Swap aceptado. Preparando el lockup…';
    case 'funding':
      return 'Fondeando el lockup…';
    case 'funded':
    case 'open':
      return 'Esperando que el solver complete el pago…';
    case 'paid':
      return 'Pago completado. El solver pagó el destino.';
    case 'claimed':
      return 'Pago completado y reclamado.';
    case 'refunded':
      return 'El solver no completó el pago. Tus sats fueron reembolsados.';
    case 'lapsed':
      return 'La ventana del swap expiró.';
    case 'needs_recovery':
      return 'El swap necesita recuperación manual desde Configuración → Avanzado → Solvers.';
    case 'failed':
      return 'El swap falló.';
    default:
      return `Estado: ${outcome}`;
  }
}

const isTerminal = (outcome: string) =>
  ['paid', 'claimed', 'refunded', 'lapsed', 'failed', 'needs_recovery'].includes(
    outcome
  );

const isSuccess = (outcome: string) => outcome === 'paid' || outcome === 'claimed';

/** Detalle técnico del error, para poder copiarlo y reportarlo. */
function describeError(error: unknown): string {
  if (error instanceof Error) {
    const stack = error.stack ? `\n\n${error.stack}` : '';
    return `${error.name}: ${error.message}${stack}`;
  }
  return String(error);
}

export default function SendScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    sendPayment,
    sendAsset,
    quoteOnchainSend,
    watchOutcome,
    balance,
    refresh,
    network,
  } = useWallet();
  const { formatBitcoin } = usePreferences();
  const params = useLocalSearchParams<{ assetId?: string }>();
  const assetId =
    typeof params.assetId === 'string' && params.assetId
      ? bareAssetId(params.assetId)
      : '';
  const assetMode = Boolean(assetId);
  const assetInfoMap = useAssetInfo(assetId ? [assetId] : []);
  const assetInfo = assetId ? assetInfoMap[assetId] : undefined;
  const assetTicker = assetInfo?.ticker ?? 'activo';
  const assetDecimals = assetInfo?.decimals ?? 0;
  const assetBalance = assetId
    ? balance?.assets.find(entry => bareAssetId(entry.assetId) === assetId)
    : undefined;

  const [stage, setStage] = useState<Stage>('form');
  const [destination, setDestination] = useState('');
  const [amount, setAmount] = useState('');
  const [maxFee, setMaxFee] = useState('500');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [onchainQuote, setOnchainQuote] =
    useState<CollaborativeExitPlan | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const [noteWarning, setNoteWarning] = useState<string | null>(null);
  const [result, setResult] = useState<SendResult | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const unsubscribeRef = useRef<null | (() => void)>(null);

  const assetAmountAtomic =
    assetMode && amount.trim() ? parseUnits(amount, assetDecimals) : null;

  useEffect(
    () => () => {
      unsubscribeRef.current?.();
    },
    []
  );

  const parsed = parseDestination(destination);
  const kind: ParsedDestinationKind = parsed.kind;
  const amountSats =
    parsed.amountSats && parsed.amountSats > 0
      ? parsed.amountSats
      : satsFromInput(amount);
  const feeSats = satsFromInput(maxFee);
  const invoiceHasAmount =
    kind === 'lightning' &&
    Boolean(parsed.amountSats && parsed.amountSats > 0);
  const needsAmount =
    kind === 'onchain' ||
    kind === 'arkade' ||
    kind === 'lnurl' ||
    (kind === 'lightning' && !invoiceHasAmount);
  const isArkade = kind === 'arkade';
  const assetAmountText =
    assetAmountAtomic !== null
      ? `${formatUnits(assetAmountAtomic, assetDecimals)} ${assetTicker}`
      : '';

  const fillFromParsed = (value: string) => {
    setDestination(value);
    setResult(null);
    setLocalError(null);
    setErrorDetails(null);
    setOnchainQuote(null);
    const next = parseDestination(value);
    if (!assetMode && next.amountSats && next.amountSats > 0) {
      setAmount(String(next.amountSats));
    }
  };

  const paste = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text) fillFromParsed(text.trim());
    } catch (error) {
      setLocalError(errorMessage(error));
    }
  };

  const handleScanDestination = (data: string): string | null => {
    const raw = data.trim();
    if (!raw) return 'El QR está vacío.';
    const next = parseDestination(raw);
    if (next.kind === 'unknown') {
      const hrp = arkadeAddressHrp(raw);
      if (hrp) {
        return `Esa dirección Arkade es de ${
          hrp === 'ark' ? 'Bitcoin mainnet' : 'otra red de pruebas'
        }. CanoArk está conectado a ${network.label}: usa una dirección ${network.addressPrefix}….`;
      }
      return 'Ese QR no contiene una dirección, factura Lightning ni BIP21 compatible.';
    }
    if (assetMode && next.kind !== 'arkade') {
      return `Los activos sólo se pueden enviar a una dirección Arkade. Una ${destinationKindLabel(
        next.kind
      ).toLowerCase()} no puede llevarlos.`;
    }
    fillFromParsed(raw);
    setScannerOpen(false);
    return null;
  };

  const validate = (): string | null => {
    if (assetMode) {
      if (kind === 'unknown') {
        const hrp = arkadeAddressHrp(parsed.raw || destination);
        if (hrp) {
          return `Esa dirección Arkade es de ${
            hrp === 'ark' ? 'Bitcoin mainnet' : 'otra red de pruebas'
          }. CanoArk está conectado a ${network.label}: usa una dirección ${network.addressPrefix}….`;
        }
        return 'Para enviar un activo necesitas una dirección Arkade (ark1… / tark1…).';
      }
      if (kind !== 'arkade') {
        return `Los activos sólo se pueden enviar a una dirección Arkade. Una ${destinationKindLabel(
          kind
        ).toLowerCase()} no puede llevarlos.`;
      }
      if (assetAmountAtomic === null) {
        return `Indica una cantidad válida de ${assetTicker} (hasta ${assetDecimals} decimales).`;
      }
      if (assetAmountAtomic <= 0n) {
        return 'Indica una cantidad mayor que cero.';
      }
      const held = assetBalance?.amount ?? 0n;
      if (assetAmountAtomic > held) {
        return `Saldo insuficiente: tienes ${formatUnits(
          held,
          assetDecimals
        )} ${assetTicker}.`;
      }
      return null;
    }

    if (kind === 'unknown') {
      const hrp = arkadeAddressHrp(parsed.raw || destination);
      if (hrp) {
        return `Esa dirección Arkade es de ${
          hrp === 'ark' ? 'Bitcoin mainnet' : 'otra red de pruebas'
        }. CanoArk está conectado a ${network.label}: usa una dirección ${network.addressPrefix}….`;
      }
      return 'Destino no reconocido. Usa una factura Lightning (lnbc…), una dirección onchain (bc1… / tb1…), una dirección Arkade (ark1… / tark1…) o una Lightning Address (usuario@dominio). También puedes pegar un BIP21.';
    }
    if (needsAmount) {
      const checked = parseSatsInput(
        amount,
        'Indica cuántos sats quieres enviar.'
      );
      if (!checked.ok) return checked.message;
    }
    if (!isArkade && feeSats <= 0) {
      return 'Indica una comisión máxima en sats.';
    }
    if (balance && amountSats > 0 && amountSats > balance.available) {
      return `Saldo insuficiente: tienes ${formatSats(
        balance.available
      )} sats disponibles.`;
    }
    return null;
  };

  const review = async () => {
    const problem = validate();
    if (problem) {
      setLocalError(problem);
      return;
    }

    if (kind === 'onchain') {
      setQuoting(true);
      setErrorDetails(null);
      try {
        const quote = await quoteOnchainSend(
          parsed.raw || destination.trim(),
          amountSats
        );
        setOnchainQuote(quote);
        if (quote.feeSats > feeSats) {
          setLocalError(
            `La comisión estimada es ${formatSats(
              quote.feeSats
            )} sats y el máximo es ${formatSats(
              feeSats
            )}. Sube el máximo para continuar.`
          );
          return;
        }
      } catch (err) {
        setOnchainQuote(null);
        setLocalError(errorMessage(err));
        return;
      } finally {
        setQuoting(false);
      }
    } else {
      setOnchainQuote(null);
    }

    setLocalError(null);
    setStage('confirm');
  };

  const persistNote = async (key: string, sats: number) => {
    const text = note.trim();
    if (!text) return;
    try {
      await saveTransactionNote({
        key,
        note: text,
        direction: 'sent',
        amount: sats,
        createdAt: Date.now(),
      });
    } catch (error) {
      setNoteWarning(
        `El envío se completó, pero no se pudo guardar la nota: ${errorMessage(
          error
        )}`
      );
    }
  };

  const sendInFlightRef = useRef(false);

  const send = async () => {
    if (sendInFlightRef.current) return;
    sendInFlightRef.current = true;
    setLocalError(null);
    setErrorDetails(null);
    setNoteWarning(null);
    setBusy(true);
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;

    try {
      if (assetMode) {
        const sent = await sendAsset({
          assetId,
          amount: assetAmountAtomic ?? 0n,
          address: parsed.raw || destination.trim(),
        });
        persistNote(sent.txid, 0);
        setResult({ kind: 'arkade', txid: sent.txid, assetText: assetAmountText });
        setStage('success');
        return;
      }

      const outcome = await sendPayment(
        parsed.raw || destination.trim(),
        amountSats,
        feeSats
      );
      if (outcome.kind === 'payment') {
        persistNote(outcome.txid, amountSats);
        setResult({ kind: 'arkade', txid: outcome.txid });
        setStage('success');
      } else if (outcome.kind === 'arkade') {
        persistNote(outcome.txid, amountSats);
        setResult({ kind: 'arkade', txid: outcome.txid });
        setStage('success');
      } else if (outcome.kind === 'onchain') {
        persistNote(outcome.txid, amountSats);
        setResult({
          kind: 'onchain',
          txid: outcome.txid,
          feeSats: outcome.feeSats,
          changeSats: outcome.changeSats,
        });
        setStage('success');
      } else {
        const swapId = outcome.swap.id;
        persistNote(`swap:${swapId}`, amountSats);
        setResult({
          kind: 'swap',
          id: swapId,
          outcome: outcome.swap.outcome,
          amountSats,
        });
        setStage('success');
        unsubscribeRef.current = watchOutcome(swapId, next => {
          setResult(previous =>
            previous && previous.kind === 'swap'
              ? { ...previous, outcome: next }
              : previous
          );
          if (isTerminal(next)) {
            unsubscribeRef.current?.();
            unsubscribeRef.current = null;
            if (isSuccess(next)) void refresh();
          }
        });
      }
    } catch (error) {
      setLocalError(errorMessage(error));
      setErrorDetails(describeError(error));
      setStage('form');
    } finally {
      sendInFlightRef.current = false;
      setBusy(false);
    }
  };

  const reset = () => {
    setStage('form');
    setDestination('');
    setAmount('');
    setMaxFee('500');
    setNote('');
    setResult(null);
    setLocalError(null);
    setErrorDetails(null);
    setNoteWarning(null);
    setOnchainQuote(null);
  };

  /* ---------------------------------------------------------------- */
  /* Éxito                                                             */
  /* ---------------------------------------------------------------- */

  if (stage === 'success' && result) {
    const pending = result.kind === 'swap' && !isTerminal(result.outcome);
    const failed =
      result.kind === 'swap' &&
      ['refunded', 'lapsed', 'failed', 'needs_recovery'].includes(
        result.outcome
      );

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
                ? 'El envío no se completó'
                : isSuccess(result.outcome)
                  ? 'Pago enviado'
                  : 'Pago en curso'
              : result.kind === 'onchain'
                ? 'Salida onchain enviada'
                : result.assetText
                  ? 'Activo enviado'
                  : 'Pago Arkade enviado'}
          </Title>
          <Text style={styles.successAmount}>
            {result.kind === 'swap'
              ? result.amountSats
                ? formatBitcoin(result.amountSats)
                : 'Según factura'
              : result.kind === 'arkade' && result.assetText
                ? result.assetText
                : formatBitcoin(amountSats)}
          </Text>
          <Text style={styles.successText}>
            {result.kind === 'swap'
              ? outcomeLabel(result.outcome)
              : result.kind === 'onchain'
                ? 'El operador incluyó la salida en un intercambio por lotes. El destinatario recibe el pago en la transacción de compromiso.'
                : result.kind === 'arkade' && result.assetText
                  ? 'El activo viaja en una salida virtual del destinatario, junto a los sats de portador que exige el operador.'
                  : 'La transacción se envió al operador. El saldo se actualizará en unos segundos.'}
          </Text>
        </View>

        {result.kind === 'swap' ? (
          <CopyField label="ID del swap" value={result.id} />
        ) : (
          <CopyField label="TXID" value={result.txid} />
        )}

        {noteWarning ? <Notice tone="warning">{noteWarning}</Notice> : null}

        {note.trim() ? (
          <Card title="Nota">
            <Paragraph>{note.trim()}</Paragraph>
          </Card>
        ) : null}

        {result.kind === 'onchain' ? (
          <Row
            label="Comisión de la salida"
            value={`${formatSats(result.feeSats)} sats`}
          />
        ) : null}

        {result.kind === 'arkade' ? (
          <Button
            title="Ver en el explorador Arkade"
            variant="secondary"
            onPress={() => {
              void openExternalUrl(arkadeExplorerTxUrl(result.txid, network));
            }}
          />
        ) : null}

        {result.kind === 'onchain' ? (
          <Button
            title="Ver en el explorador onchain"
            variant="secondary"
            onPress={() => {
              void openExternalUrl(onchainExplorerTxUrl(result.txid, network));
            }}
          />
        ) : null}

        {pending ? (
          <Notice tone="warning">
            Mantén la app abierta hasta que el swap llegue a un estado final. El
            cliente de swaps reclama o reembolsa solo.
          </Notice>
        ) : null}

        {failed ? (
          <Notice tone="danger">
            Si el lockup se reembolsó, el saldo volverá a estar disponible. Si
            figura como recuperación pendiente, revísalo en Configuración →
            Avanzado → Solvers.
          </Notice>
        ) : null}

        <Button title="Hacer otro envío" variant="secondary" onPress={reset} />
        <Button
          title="Ver historial"
          variant="ghost"
          onPress={() => router.replace('/(tabs)/history')}
        />
      </Screen>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Confirmación                                                      */
  /* ---------------------------------------------------------------- */

  if (stage === 'confirm') {
    return (
      <Screen>
        <BackButton
          onPress={() => {
            setStage('form');
            setLocalError(null);
          }}
        />

        <Title>Confirmar envío</Title>

        {localError ? <ErrorBanner message={localError} /> : null}
        {errorDetails ? (
          <CopyField
            label="Copiar detalles del error"
            value={errorDetails}
            displayValue={errorDetails.split('\n').slice(0, 3).join('\n')}
          />
        ) : null}

        <Card
          title={assetMode ? `Enviar ${assetTicker}` : destinationKindLabel(kind)}
          subtitle="Comprueba destino, importe, red y comisión antes de confirmar."
        >
          <Row label="Destino" value={shorten(parsed.raw || destination, 14, 10)} mono />
          <Row
            label="Importe"
            value={
              assetMode
                ? assetAmountText || `— ${assetTicker}`
                : kind === 'lightning'
                  ? invoiceHasAmount
                    ? `${formatSats(parsed.amountSats ?? 0)} sats`
                    : amountSats > 0
                      ? `${formatSats(amountSats)} sats`
                      : 'Sin importe en la factura'
                  : `${formatSats(amountSats)} sats`
            }
          />
          <Row
            label="Comisión máxima"
            value={
              isArkade
                ? 'La cobra el operador'
                : `${formatSats(feeSats)} sats`
            }
          />
          {kind === 'onchain' && onchainQuote ? (
            <>
              <Row
                label="Salidas virtuales usadas"
                value={String(onchainQuote.inputs.length)}
              />
              <Row
                label="Comisión estimada"
                value={`${formatSats(onchainQuote.feeSats)} sats`}
              />
              {onchainQuote.changeSats > 0 ? (
                <Row
                  label="Cambio"
                  value={`${formatSats(onchainQuote.changeSats)} sats`}
                />
              ) : null}
            </>
          ) : null}
          <Row label="Red" value={network.label} />
          <Row
            label="Saldo disponible"
            value={
              assetMode
                ? `${formatUnits(
                    assetBalance?.amount ?? 0n,
                    assetDecimals
                  )} ${assetTicker}`
                : balance
                  ? `${formatSats(balance.available)} sats`
                  : '—'
            }
          />
          {note.trim() ? <Row label="Nota" value={note.trim()} /> : null}
        </Card>

        {assetMode ? (
          <Notice tone="info">
            Este activo solo se envía a una dirección Arkade. El destinatario
            necesita la misma red y recibirá también los sats de BTC que
            acompañan al activo.
          </Notice>
        ) : null}
        {kind === 'lightning' ? (
          <Notice tone="info">
            El solver paga la factura y el swap mueve tus fondos dentro de
            Arkade. Revisa el importe y el límite de comisión antes de
            confirmar. Es un Arkade Intent (developer preview).
          </Notice>
        ) : null}
        {kind === 'onchain' ? (
          <Notice tone="warning">
            Para esta salida, el operador coordina la liquidación y la
            transacción de Bitcoin paga la dirección que pegaste. No interviene
            un solver. Puede tardar más que un envío dentro de Arkade porque
            requiere liquidación y confirmación en Bitcoin. Mantén CanoArk
            abierta hasta que la liquidación termine.
          </Notice>
        ) : null}
        {kind === 'arkade' ? (
          <Notice tone="info">
            Este envío va a otra billetera Arkade de la misma red. Se registra
            dentro de Arkade y no necesita esperar una confirmación de Bitcoin.
          </Notice>
        ) : null}

        <Button
          title="Confirmar y enviar"
          onPress={send}
          loading={busy}
          disabled={busy}
        />
        <Button
          title="Cancelar"
          variant="ghost"
          onPress={() => {
            setStage('form');
            setLocalError(null);
          }}
          disabled={busy}
        />
      </Screen>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Formulario                                                        */
  /* ---------------------------------------------------------------- */

  return (
    <Screen>
      <BackButton />
      <View style={styles.header}>
        <Title>{assetMode ? `Enviar ${assetTicker}` : 'Enviar'}</Title>
        <Badge
          label={
            assetMode
              ? `${formatUnits(assetBalance?.amount ?? 0n, assetDecimals)} ${assetTicker}`
              : balance
                ? formatBitcoin(balance.available)
                : 'sin datos'
          }
          tone="neutral"
        />
      </View>

      {localError ? (
        <ErrorBanner
          message={localError}
          detail={errorDetails}
          onDismiss={() => {
            setLocalError(null);
            setErrorDetails(null);
          }}
        />
      ) : null}

      {assetMode ? (
        <Notice tone="info">
          Envía {assetTicker} a otra billetera Arkade. El destinatario recibirá
          el activo en su dirección; los sats de portador los pone tu saldo.
        </Notice>
      ) : null}

      <Card>
        <Field
          label="Destino"
          value={destination}
          onChangeText={fillFromParsed}
          placeholder={
            assetMode
              ? `${network.addressPrefix}… (dirección Arkade)`
              : 'lnbc… / bc1… / tb1… / tark1… / usuario@dominio'
          }
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          numberOfLines={3}
        />
        <View style={styles.metaRow}>
          {destination.trim() ? (
            <Badge
              label={destinationKindLabel(kind)}
              tone={
                kind === 'unknown' || (assetMode && kind !== 'arkade')
                  ? 'danger'
                  : 'success'
              }
            />
          ) : (
            <Text style={styles.metaMuted}>
              Pega una factura o dirección; CanoArk detectará el tipo.
            </Text>
          )}
        </View>
        <View style={styles.destinationActions}>
          <Pressable
            onPress={() => setScannerOpen(true)}
            style={({ pressed }) => [
              styles.destinationAction,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Escanear código QR del destino"
            hitSlop={4}
          >
            <Icon name="qr-code-outline" size={17} color={colors.primary} />
            <Text style={styles.destinationActionText}>Escanear QR</Text>
          </Pressable>
          <Pressable
            onPress={paste}
            style={({ pressed }) => [
              styles.destinationAction,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Pegar destino"
            hitSlop={4}
          >
            <Icon name="clipboard-outline" size={17} color={colors.primary} />
            <Text style={styles.destinationActionText}>Pegar</Text>
          </Pressable>
        </View>

        <Field
          label={assetMode ? `Cantidad (${assetTicker})` : 'Importe (sats)'}
          value={amount}
          onChangeText={value => {
            setAmount(value);
            setOnchainQuote(null);
            if (localError) setLocalError(null);
            if (errorDetails) setErrorDetails(null);
          }}
          placeholder="0"
          keyboardType={assetMode ? 'decimal-pad' : 'number-pad'}
          editable={kind !== 'lightning' || !invoiceHasAmount}
          hint={
            assetMode
              ? assetDecimals > 0
                ? `Hasta ${assetDecimals} decimales. Tienes ${formatUnits(
                    assetBalance?.amount ?? 0n,
                    assetDecimals
                  )} ${assetTicker}.`
                : `Unidades enteras de ${assetTicker}. Tienes ${formatUnits(
                    assetBalance?.amount ?? 0n,
                    assetDecimals
                  )} ${assetTicker}.`
              : kind === 'lightning'
                ? invoiceHasAmount
                  ? `La factura ya incluye ${formatSats(
                      parsed.amountSats ?? 0
                    )} sats; este campo se rellena solo.`
                  : 'La factura no lleva importe: indica cuántos sats pagar.'
                : kind === 'lnurl'
                  ? 'Obligatorio: se pedirá una factura a la dirección por este importe.'
                  : parsed.amountSats
                    ? `Importe detectado en el BIP21: ${formatSats(
                        parsed.amountSats
                      )} sats.`
                    : 'Obligatorio para direcciones onchain y Arkade.'
          }
        />

        {!isArkade && !assetMode ? (
          <Field
            label={
              kind === 'onchain'
                ? 'Comisión máxima de la salida (sats)'
                : 'Comisión máxima del solver (sats)'
            }
            value={maxFee}
            onChangeText={value => {
              setMaxFee(value);
              setLocalError(null);
            }}
            placeholder="500"
            keyboardType="number-pad"
            hint={
              kind === 'onchain'
                ? 'Se rechaza antes de firmar si el intercambio por lotes del operador cuesta más.'
                : 'Se rechaza el pago antes de mover fondos si el solver pide más.'
            }
          />
        ) : null}

        {kind === 'onchain' && onchainQuote ? (
          <Card
            title="Salida onchain"
            subtitle="Estimación del operador para este importe"
          >
            <Row
              label="Salidas virtuales usadas"
              value={String(onchainQuote.inputs.length)}
            />
            <Row
              label="Comisión estimada"
              value={`${formatSats(onchainQuote.feeSats)} sats`}
            />
            {onchainQuote.changeSats > 0 ? (
              <Row
                label="Cambio"
                value={`${formatSats(onchainQuote.changeSats)} sats`}
              />
            ) : null}
            {onchainQuote.feeSats > feeSats ? (
              <Button
                title={`Usar ${formatSats(
                  onchainQuote.feeSats
                )} sats como máximo`}
                variant="secondary"
                onPress={() => {
                  setMaxFee(String(onchainQuote.feeSats));
                  setLocalError(null);
                }}
              />
            ) : null}
          </Card>
        ) : null}

        {kind === 'onchain' ? (
          <Notice tone="info">
            Este envío usa el operador. Si quieres usar el solver, hazlo desde
            Swap → BTC → onchain.
          </Notice>
        ) : null}

        <Field
          label="Nota (opcional)"
          value={note}
          onChangeText={setNote}
          placeholder="Ej.: cena, alquiler, pago a Ana…"
          multiline
          numberOfLines={2}
          hint="Se guarda en este dispositivo y aparece en el detalle del pago."
        />

        <Button
          title="Revisar envío"
          onPress={review}
          loading={quoting}
          disabled={quoting}
        />
      </Card>

      {!assetMode && !destination.trim() ? (
        <Card
          title="¿Pago al portador?"
          subtitle="Si no tienes una dirección de destino, puedes emitir un vale y entregarlo a quien deba cobrarlo."
        >
          <Button
            title="Emitir un vale"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/settings/cash',
                params: { mode: 'create' },
              })
            }
          />
        </Card>
      ) : null}

      <Paragraph muted>
        Pega un destino para que CanoArk adapte los campos. Direcciones Arkade:{' '}
        {network.addressPrefix}… · Bitcoin onchain:{' '}
        {network.isMainnet ? 'bc1…' : 'tb1…'} · Lightning: lnbc… o
        usuario@dominio.
      </Paragraph>
      <Notice tone="warning">
        Antes de confirmar, compara el destino y la red con los datos que te dio
        el destinatario. Una dirección de otra red puede no aceptar el pago.
      </Notice>

      <QrScannerModal
        visible={scannerOpen}
        title="Escanear QR del destino"
        hint="Apunta al QR con una dirección Arkade, onchain, factura Lightning o BIP21."
        onClose={() => setScannerOpen(false)}
        onScanned={handleScanDestination}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  back: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  backText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  metaMuted: {
    color: colors.textMuted,
    fontSize: 12,
    flexShrink: 1,
  },
  destinationActions: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  destinationAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  destinationActionText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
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
  successText: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 340,
  },
});
