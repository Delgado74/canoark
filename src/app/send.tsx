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
  Row,
  Screen,
  Title } from
'../components/ui';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { QrScannerModal } from '../components/QrScannerModal';
import { NfcScanModal } from '../components/NfcScanModal';
import { AmountInput } from '../components/AmountInput';
import { HelpTip } from '../components/HelpTip';
import { isNfcSupported } from '../lib/nfc';
import { SendConfirmView } from '../components/SendConfirmView';
import {
  isSuccessSendOutcome,
  isTerminalSendOutcome,
  SendSuccessView,
  type SendResult } from
'../components/SendSuccessView';
import { Icon } from '../components/Icon';
import { useAssetInfo } from '../hooks/useAssetInfo';
import { useWallet } from '../hooks/useWallet';
import { useFiatPrices, usePreferences } from '../hooks/usePreferences';
import { bareAssetId } from '../lib/arkade/assetInfo';
import { formatUnits, parseUnits } from '../lib/arkade/assets';
import type { CollaborativeExitPlan } from '../lib/arkade/offboard';
import { arkadeAddressHrp } from '../lib/arkade/lightning';
import {
  destinationKindLabel,
  parseDestination,
  type ParsedDestinationKind } from
'../lib/bip21';
import {
  errorMessage,
  formatSats,
  parseSatsInput,
  satsFromInput } from
'../lib/format';
import { saveTransactionNote } from '../lib/storage/appData';import { t } from "../lib/i18n";

type Stage = 'form' | 'confirm' | 'success';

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
    network
  } = useWallet();
  const { formatBitcoin, preferences } = usePreferences();
  const { formatFiatValue } = useFiatPrices();
  const params = useLocalSearchParams<{
    assetId?: string;
    destination?: string | string[];
  }>();
  const initialDestination = Array.isArray(params.destination)
    ? (params.destination[0] ?? '').trim()
    : (params.destination ?? '').trim();
  const appliedDestinationRef = useRef('');
  const assetId =
  typeof params.assetId === 'string' && params.assetId ?
  bareAssetId(params.assetId) :
  '';
  const assetMode = Boolean(assetId);
  const assetInfoMap = useAssetInfo(assetId ? [assetId] : []);
  const assetInfo = assetId ? assetInfoMap[assetId] : undefined;
  const assetTicker = assetInfo?.ticker ?? 'activo';
  const assetDecimals = assetInfo?.decimals ?? 0;
  const assetBalance = assetId ?
  balance?.assets.find((entry) => bareAssetId(entry.assetId) === assetId) :
  undefined;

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
  const [nfcOpen, setNfcOpen] = useState(false);
  const [nfcSupported, setNfcSupported] = useState(false);
  const unsubscribeRef = useRef<null | (() => void)>(null);

  useEffect(() => {
    let active = true;
    void isNfcSupported().then((supported) => {
      if (active) setNfcSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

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
  parsed.amountSats && parsed.amountSats > 0 ?
  parsed.amountSats :
  satsFromInput(amount);
  const feeSats = satsFromInput(maxFee);
  const invoiceHasAmount =
  kind === 'lightning' &&
  Boolean(parsed.amountSats && parsed.amountSats > 0);
  const needsAmount =
  kind === 'onchain' ||
  kind === 'arkade' ||
  kind === 'lnurl' ||
  kind === 'lightning' && !invoiceHasAmount;
  const isArkade = kind === 'arkade';
  const fiatPreview =
  !assetMode && preferences.currency !== 'BTC' && amountSats > 0 ?
  formatFiatValue(amountSats) :
  '';
  const amountEditable = kind !== 'lightning' || !invoiceHasAmount;
  const applyQuickAmount = (nextValue: string) => {
    setAmount(nextValue);
    setOnchainQuote(null);
    if (localError) setLocalError(null);
    if (errorDetails) setErrorDetails(null);
  };
  const assetAmountText =
  assetAmountAtomic !== null ?
  `${formatUnits(assetAmountAtomic, assetDecimals)} ${assetTicker}` :
  '';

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

  useEffect(() => {
    if (!initialDestination || appliedDestinationRef.current === initialDestination) {
      return;
    }
    appliedDestinationRef.current = initialDestination;
    fillFromParsed(initialDestination);
  }, [initialDestination]);

  const paste = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text) fillFromParsed(text.trim());
    } catch (error) {
      setLocalError(errorMessage(error));
    }
  };

  const handleScanDestination = (
    data: string,
    source: 'qr' | 'nfc' = 'qr'
  ): string | null => {
    const raw = data.trim();
    if (!raw) {
      return source === 'nfc'
        ? t("La tarjeta NFC está vacía.")
        : t("El QR está vacío.");
    }
    const next = parseDestination(raw);
    if (
      next.kind === 'unknown' ||
      (source === 'nfc' &&
        next.kind !== 'arkade' &&
        next.kind !== 'lightning' &&
        next.kind !== 'lnurl')
    ) {
      const hrp = arkadeAddressHrp(raw);
      if (hrp) {
        return t("Esa dirección Arkade es de {0}. CanoArk está conectado a {1}: usa una dirección {2}….", [
        hrp === 'ark' ? t("Bitcoin mainnet") : t("otra red de pruebas"),
        network.label, network.addressPrefix]);
      }
      return source === 'nfc'
        ? t("Esa tarjeta NFC no contiene una dirección Arkade o dirección Lightning compatible.")
        : t("Ese QR no contiene una dirección, factura Lightning ni BIP21 compatible.");
    }
    if (assetMode && next.kind !== 'arkade') {
      return t("Los activos sólo se pueden enviar a una dirección Arkade. Una {0} no puede llevarlos.", [destinationKindLabel(
        next.kind
      ).toLowerCase()]);
    }
    fillFromParsed(raw);
    if (source === 'nfc') setNfcOpen(false);
    else setScannerOpen(false);
    return null;
  };

  const validate = (): string | null => {
    if (assetMode) {
      if (kind === 'unknown') {
        const hrp = arkadeAddressHrp(parsed.raw || destination);
        if (hrp) {
          return t("Esa dirección Arkade es de {0}. CanoArk está conectado a {1}: usa una dirección {2}….", [
          hrp === 'ark' ? t("Bitcoin mainnet") : t("otra red de pruebas"),
          network.label, network.addressPrefix]);
        }
        return t("Para enviar un activo necesitas una dirección Arkade (ark1… / tark1…).");
      }
      if (kind !== 'arkade') {
        return t("Los activos sólo se pueden enviar a una dirección Arkade. Una {0} no puede llevarlos.", [destinationKindLabel(
          kind
        ).toLowerCase()]);
      }
      if (assetAmountAtomic === null) {
        return t("Indica una cantidad válida de {0} (hasta {1} decimales).", [assetTicker, assetDecimals]);
      }
      if (assetAmountAtomic <= 0n) {
        return t("Indica una cantidad mayor que cero.");
      }
      const held = assetBalance?.amount ?? 0n;
      if (assetAmountAtomic > held) {
        return t("Saldo insuficiente: tienes {0} {1}.", [formatUnits(
          held,
          assetDecimals
        ), assetTicker]);
      }
      return null;
    }

    if (kind === 'unknown') {
      const hrp = arkadeAddressHrp(parsed.raw || destination);
      if (hrp) {
        return t("Esa dirección Arkade es de {0}. CanoArk está conectado a {1}: usa una dirección {2}….", [
        hrp === 'ark' ? t("Bitcoin mainnet") : t("otra red de pruebas"),
        network.label, network.addressPrefix]);
      }
      return t("Destino no reconocido. Usa una factura Lightning (lnbc…), una dirección onchain (bc1… / tb1…), una dirección Arkade (ark1… / tark1…) o una Lightning Address (usuario@dominio). También puedes pegar un BIP21.");
    }
    if (needsAmount) {
      const checked = parseSatsInput(
        amount, t("Indica cuántos sats quieres enviar.")

      );
      if (!checked.ok) return checked.message;
    }
    if (!isArkade && feeSats <= 0) {
      return t("Indica una comisión máxima en sats.");
    }
    if (balance && amountSats > 0 && amountSats > balance.available) {
      return t("Saldo insuficiente: tienes {0} sats disponibles.", [formatSats(
        balance.available
      )]);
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
          setLocalError(t("La comisión estimada es {0} sats y el máximo es {1}. Sube el máximo para continuar.", [
          formatSats(
            quote.feeSats
          ), formatSats(
            feeSats
          )])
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
        createdAt: Date.now()
      });
    } catch (error) {
      setNoteWarning(t("El envío se completó, pero no se pudo guardar la nota: {0}", [
      errorMessage(
        error
      )])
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
          address: parsed.raw || destination.trim()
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
          changeSats: outcome.changeSats
        });
        setStage('success');
      } else {
        const swapId = outcome.swap.id;
        persistNote(`swap:${swapId}`, amountSats);
        setResult({
          kind: 'swap',
          id: swapId,
          outcome: outcome.swap.outcome,
          amountSats
        });
        setStage('success');
        unsubscribeRef.current = watchOutcome(swapId, (next) => {
          setResult((previous) =>
          previous && previous.kind === 'swap' ?
          { ...previous, outcome: next } :
          previous
          );
          if (isTerminalSendOutcome(next)) {
            unsubscribeRef.current?.();
            unsubscribeRef.current = null;
            if (isSuccessSendOutcome(next)) void refresh();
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
    const sentSats =
      result.kind === 'swap' ? result.amountSats : amountSats;
    const successFiat =
      !assetMode && preferences.currency !== 'BTC' && sentSats > 0
        ? formatFiatValue(sentSats)
        : '';

    return (
      <SendSuccessView
        result={result}
        amountSats={amountSats}
        fiatText={successFiat}
        formatBitcoin={formatBitcoin}
        note={note}
        noteWarning={noteWarning}
        network={network}
        onReset={reset}
      />
    );
  }

  if (stage === 'confirm') {
    const availableText = assetMode
      ? `${formatUnits(assetBalance?.amount ?? 0n, assetDecimals)} ${assetTicker}`
      : balance
        ? `${formatSats(balance.available)} sats`
        : '—';

    return (
      <SendConfirmView
        assetMode={assetMode}
        assetTicker={assetTicker}
        assetAmountText={assetAmountText}
        availableText={availableText}
        kind={kind}
        destination={parsed.raw || destination}
        invoiceHasAmount={invoiceHasAmount}
        parsedAmountSats={parsed.amountSats}
        amountSats={amountSats}
        fiatPreview={fiatPreview}
        isArkade={isArkade}
        feeSats={feeSats}
        onchainQuote={onchainQuote}
        network={network}
        note={note}
        localError={localError}
        errorDetails={errorDetails}
        busy={busy}
        onBack={() => {
          setStage('form');
          setLocalError(null);
        }}
        onConfirm={send}
      />
    );
  }

  /* ---------------------------------------------------------------- */
  /* Formulario                                                        */
  /* ---------------------------------------------------------------- */

  return (
    <Screen>
      <BackButton />
      <View style={styles.header}>
        <Title>{assetMode ? t("Enviar {0}", [assetTicker]) : t("Enviar")}</Title>
        <Badge
          label={
          assetMode ?
          `${formatUnits(assetBalance?.amount ?? 0n, assetDecimals)} ${assetTicker}` :
          balance ?
          formatBitcoin(balance.available) : t("sin datos")

          }
          tone="neutral"
        />
      </View>

      {localError ?
      <ErrorBanner
        message={localError}
        detail={errorDetails}
        onDismiss={() => {
          setLocalError(null);
          setErrorDetails(null);
        }}
      /> :
      null}

      <Card
        help={assetMode
          ? `${t("Envía")} ${assetTicker}${t("a otra billetera Arkade. El destinatario recibirá el activo en su dirección; los sats de portador los pone tu saldo.")}`
          : undefined}
      >
        <Field
          label={t("Destino")}
          hint={`${t("Pega un destino para que CanoArk adapte los campos. Direcciones Arkade:")} ${network.addressPrefix}${t("… · Bitcoin onchain:")} ${network.isMainnet ? 'bc1…' : 'tb1…'}${t("· Lightning: lnbc… o usuario@dominio.")}`}
          value={destination}
          onChangeText={fillFromParsed}
          placeholder={
          assetMode ? t("{0}… (dirección Arkade)", [
          network.addressPrefix]) : t("lnbc… / bc1… / tb1… / tark1… / usuario@dominio")

          }
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          numberOfLines={3}
        />
        <View style={styles.metaRow}>
          {destination.trim() ?
          <Badge
            label={destinationKindLabel(kind)}
            tone={
            kind === 'unknown' || assetMode && kind !== 'arkade' ?
            'danger' :
            'success'
            }
          /> :

          <Text style={styles.metaMuted}>{t("Pega una factura o dirección; CanoArk detectará el tipo.")}

          </Text>
          }
        </View>
        <View style={styles.destinationActions}>
          <Pressable
            onPress={() => setScannerOpen(true)}
            style={({ pressed }) => [
            styles.destinationAction,
            pressed && styles.pressed]
            }
            accessibilityRole="button"
            accessibilityLabel={t("Escanear código QR del destino")}
            hitSlop={4}
          >
            <Icon name="qr-code-outline" size={17} color={colors.primary} />
            <Text style={styles.destinationActionText}>{t("Escanear QR")}</Text>
          </Pressable>
          {nfcSupported ?
          <Pressable
            onPress={() => setNfcOpen(true)}
            style={({ pressed }) => [
            styles.destinationAction,
            pressed && styles.pressed]
            }
            accessibilityRole="button"
            accessibilityLabel={t("Leer destino desde tarjeta NFC")}
            hitSlop={4}
          >
            <Icon name="radio-outline" size={17} color={colors.primary} />
            <Text style={styles.destinationActionText}>{t("NFC")}</Text>
          </Pressable> :
          null}
          <Pressable
            onPress={paste}
            style={({ pressed }) => [
            styles.destinationAction,
            pressed && styles.pressed]
            }
            accessibilityRole="button"
            accessibilityLabel={t("Pegar destino")}
            hitSlop={4}
          >
            <Icon name="clipboard-outline" size={17} color={colors.primary} />
            <Text style={styles.destinationActionText}>{t("Pegar")}</Text>
          </Pressable>
        </View>

        {assetMode ?
        <Field
          label={t("Cantidad ({0})", [assetTicker])}
          value={amount}
          onChangeText={(value) => {
            setAmount(value);
            setOnchainQuote(null);
            if (localError) setLocalError(null);
            if (errorDetails) setErrorDetails(null);
          }}
          placeholder="0"
          keyboardType="decimal-pad"
          editable={amountEditable}
          hint={
          assetDecimals > 0 ? t("Hasta {0} decimales. Tienes {1} {2}.", [
          assetDecimals, formatUnits(
            assetBalance?.amount ?? 0n,
            assetDecimals
          ), assetTicker]) : t("Unidades enteras de {0}. Tienes {1} {2}.", [
          assetTicker, formatUnits(
            assetBalance?.amount ?? 0n,
            assetDecimals
          ), assetTicker])
          }
        /> :
        <AmountInput
          satsValue={amount}
          onChangeSats={(value) => {
            setAmount(value);
            setOnchainQuote(null);
            if (localError) setLocalError(null);
            if (errorDetails) setErrorDetails(null);
          }}
          editable={amountEditable}
          hint={
          kind === 'lightning' ?
          invoiceHasAmount ? t("La factura ya incluye {0} sats; este campo se rellena solo.", [
          formatSats(
            parsed.amountSats ?? 0
          )]) : t("La factura no lleva importe: indica cuántos sats pagar.") :

          kind === 'lnurl' ? t("Obligatorio: se pedirá una factura a la dirección por este importe.") :

          parsed.amountSats ? t("Importe detectado en el BIP21: {0} sats.", [
          formatSats(
            parsed.amountSats
          )]) : t("Obligatorio para direcciones onchain y Arkade.")
          }
        />}

        {amountEditable && !assetMode && balance && balance.available > 0 ?
        <View style={styles.quickRow}>
            {[
          { label: '25%', value: Math.floor(balance.available * 0.25) },
          { label: '50%', value: Math.floor(balance.available * 0.5) },
          { label: t("Máx"), value: balance.available }].
          filter((preset) => preset.value > 0).
          map((preset) =>
          <Pressable
            key={preset.label}
            accessibilityRole="button"
            accessibilityLabel={preset.label}
            onPress={() => applyQuickAmount(String(preset.value))}
            style={({ pressed }) => [
            styles.quickChip,
            pressed && styles.pressed]
            }
          >
                <Text style={styles.quickChipText}>{preset.label}</Text>
              </Pressable>
          )}
          </View> :
        null}

        {amountEditable && assetMode && assetBalance && assetBalance.amount > 0n ?
        <View style={styles.quickRow}>
            <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Máx")}
            onPress={() =>
            applyQuickAmount(
              formatUnits(assetBalance.amount, assetDecimals)
            )
            }
            style={({ pressed }) => [
            styles.quickChip,
            pressed && styles.pressed]
            }
          >
              <Text style={styles.quickChipText}>{t("Máx")}</Text>
            </Pressable>
          </View> :
        null}

        {!isArkade && !assetMode ?
        <Field
          label={
          kind === 'onchain' ? t("Comisión máxima de la salida (sats)") : t("Comisión máxima del solver (sats)")


          }
          value={maxFee}
          onChangeText={(value) => {
            setMaxFee(value);
            setLocalError(null);
          }}
          placeholder="500"
          keyboardType="number-pad"
          hint={
          kind === 'onchain' ? t("Se rechaza antes de firmar si el intercambio por lotes del operador cuesta más.") : t("Se rechaza el pago antes de mover fondos si el solver pide más.")


          }
        /> :
        null}

        {kind === 'onchain' && onchainQuote ?
        <Card
          title={t("Salida onchain")}
          help={t("Estimación del operador para este importe")}
        >
            <Row
            label={t("Salidas virtuales usadas")}
            value={String(onchainQuote.inputs.length)}
          />
            <Row
            label={t("Comisión estimada")}
            value={`${formatSats(onchainQuote.feeSats)} sats`}
          />
            {onchainQuote.changeSats > 0 ?
          <Row
            label={t("Cambio")}
            value={`${formatSats(onchainQuote.changeSats)} sats`}
          /> :
          null}
            {onchainQuote.feeSats > feeSats ?
          <Button
            title={t("Usar {0} sats como máximo", [formatSats(
              onchainQuote.feeSats
            )])}
            variant="secondary"
            onPress={() => {
              setMaxFee(String(onchainQuote.feeSats));
              setLocalError(null);
            }}
          /> :
          null}
          </Card> :
        null}

        {kind === 'onchain' ? (
          <HelpTip text={t("Este envío usa el operador. Si quieres usar el solver, hazlo desde Cambiar → BTC → onchain.")} />
        ) : null}

        <Field
          label={t("Nota (opcional)")}
          value={note}
          onChangeText={setNote}
          placeholder={t("Ej.: cena, alquiler, pago a Ana…")}
          multiline
          numberOfLines={2}
          hint={t("Se guarda en este dispositivo y aparece en el detalle del pago.")}
        />

        <Button
          title={t("Revisar envío")}
          onPress={review}
          loading={quoting}
          disabled={quoting}
        />
      </Card>

      {!assetMode && !destination.trim() ?
      <Card
        title={t("¿Pago al portador?")}
        help={t("Si no tienes una dirección de destino, puedes emitir un vale y entregarlo a quien deba cobrarlo.")}
      >
          <Button
          title={t("Emitir un vale")}
          variant="secondary"
          onPress={() =>
          router.push({
            pathname: '/settings/cash',
            params: { mode: 'create' }
          })
          }
        />
        </Card> :
      null}

      <Notice tone="warning">{t("Antes de confirmar, compara el destino y la red con los datos que te dio el destinatario. Una dirección de otra red puede no aceptar el pago.")}


      </Notice>

      <QrScannerModal
        visible={scannerOpen}
        title={t("Escanear QR del destino")}
        hint={t("Apunta al QR con una dirección Arkade, onchain, factura Lightning o BIP21.")}
        onClose={() => setScannerOpen(false)}
        onScanned={(data) => handleScanDestination(data, 'qr')}
      />
      <NfcScanModal
        visible={nfcOpen}
        title={t("Leer destino NFC")}
        hint={
          assetMode
            ? t("Acerca una tarjeta NFC con una dirección Arkade.")
            : t("Acerca una tarjeta NFC con una dirección Arkade o dirección Lightning.")
        }
        onClose={() => setNfcOpen(false)}
        onRead={(data) => handleScanDestination(data, 'nfc')}
      />
    </Screen>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  back: {
    alignSelf: 'flex-start',
    paddingVertical: 4
  },
  backText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  metaMuted: {
    color: colors.textMuted,
    fontSize: 12,
    flexShrink: 1
  },
  destinationActions: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.sm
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
    backgroundColor: colors.surfaceAlt
  },
  destinationActionText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700'
  },
  fiatPreview: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    marginTop: -spacing.xs
  },
  quickRow: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  quickChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm
  },
  quickChipText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700'
  },
  pressed: {
    opacity: 0.75
  }
});
