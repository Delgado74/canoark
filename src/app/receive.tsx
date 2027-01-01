import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View } from
'react-native';
import {
  Redirect,
  router,
  useLocalSearchParams } from
'expo-router';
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
  Segmented,
  Title } from
'../components/ui';
import { QrCode } from '../components/QrCode';
import { HelpTip } from '../components/HelpTip';
import { NfcScanModal } from '../components/NfcScanModal';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { useAssetInfo } from '../hooks/useAssetInfo';
import { useFiatPrices, usePreferences } from '../hooks/usePreferences';
import { useWallet } from '../hooks/useWallet';
import { bareAssetId, shortAssetId } from '../lib/arkade/assetInfo';
import { getLnurlConfig, loadLightningAddress } from '../lib/arkade/lightning';
import {
  assertLnurlWithdrawAmount,
  fetchLnurlWithdraw,
  submitLnurlWithdraw } from
'../lib/arkade/lnurl-withdraw';
import { isNfcSupported } from '../lib/nfc';
import {
  addressNetworkWarning,
  esploraAddressUrl,
  inspectOnchainAddress,
  onchainExplorerAddressUrl,
  type OnchainAddressStatus } from
'../lib/arkade/onchain';
import { buildOnchainUri } from '../lib/bip21';
import { copyToClipboard, openExternalUrl } from '../lib/device';
import {
  errorMessage,
  formatSats,
  parseSatsInput,
  rawErrorMessage,
  satsFromInput,
  shorten } from
'../lib/format';
import { saveTransactionNote } from '../lib/storage/appData';import { t } from "../lib/i18n";

type ReceiveTab = 'arkade' | 'lightning' | 'onchain';

type InvoiceState = {
  id: string;
  invoice: string;
  sats: number;
  outcome: string;
  note?: string;
};

const isTerminal = (outcome: string) =>
['claimed', 'paid', 'refunded', 'lapsed', 'failed', 'needs_recovery'].includes(
  outcome
);

function outcomeLabel(outcome: string): string {
  switch (outcome) {
    case 'accepted':
      return t("Esperando el pago…");
    case 'funding':
    case 'funded':
    case 'open':
      return t("Procesando el pago…");
    case 'claimed':
    case 'paid':
      return t("Pago recibido");
    case 'refunded':
      return t("Reembolsado al pagador");
    case 'lapsed':
      return t("Factura expirada");
    case 'failed':
      return t("La recepción falló");
    case 'needs_recovery':
      return t("Requiere recuperación manual");
    default:
      return outcome;
  }
}

export default function ReceiveScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    status,
    address,
    boardingAddress,
    error: walletError,
    syncError,
    createInvoice,
    createExactInvoice,
    watchOutcome,
    refresh,
    network
  } = useWallet();
  const { width } = useWindowDimensions();
  const { preferences } = usePreferences();
  const { formatFiatValue } = useFiatPrices();
  const lnurlConfig = getLnurlConfig();
  const params = useLocalSearchParams<{tab?: string;assetId?: string;}>();
  const initialTab: ReceiveTab =
  params.tab === 'lightning' || params.tab === 'onchain' ?
  params.tab :
  'arkade';
  const assetId =
  typeof params.assetId === 'string' && params.assetId ?
  bareAssetId(params.assetId) :
  '';
  const assetInfos = useAssetInfo(assetId ? [assetId] : []);
  const assetTicker = assetInfos[assetId]?.ticker ?? shortAssetId(assetId);

  const [tab, setTab] = useState<ReceiveTab>(initialTab);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoice, setInvoice] = useState<InvoiceState | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localErrorDetail, setLocalErrorDetail] = useState<string | null>(null);
  const [noteWarning, setNoteWarning] = useState<string | null>(null);
  const [lnurlAddress, setLnurlAddress] = useState<string | null>(null);
  const [onchainAmount, setOnchainAmount] = useState('');
  const [depositStatuses, setDepositStatuses] = useState<
    Record<string, OnchainAddressStatus>>(
    {});
  const [depositChecking, setDepositChecking] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [nfcSupported, setNfcSupported] = useState(false);
  const [nfcOpen, setNfcOpen] = useState(false);

  const invoiceUnsubscribeRef = useRef<null | (() => void)>(null);

  useEffect(() => {
    let active = true;
    void isNfcSupported().then((supported) => {
      if (active) setNfcSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const stored = await loadLightningAddress();
        if (!cancelled) setLnurlAddress(stored);
      } catch (error) {
        if (!cancelled) {
          setLocalError(t("No se pudo leer tu dirección Lightning guardada: {0}", [
          errorMessage(
            error
          )])
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      invoiceUnsubscribeRef.current?.();
      invoiceUnsubscribeRef.current = null;
    },
    []
  );

  useEffect(() => {
    if (status === 'unlocked') return;
    invoiceUnsubscribeRef.current?.();
    invoiceUnsubscribeRef.current = null;
  }, [status]);

  const executeRequestInvoice = useCallback(
    async (sats: number) => {
      setInvoiceBusy(true);
      invoiceUnsubscribeRef.current?.();
      invoiceUnsubscribeRef.current = null;
      try {
        const request = await createInvoice(sats);
        const savedNote = note.trim();
        setInvoice({ ...request, sats, outcome: 'accepted', note: savedNote });
        if (savedNote) {
          void saveTransactionNote({
            key: `invoice:${request.id}`,
            note: savedNote,
            direction: 'received',
            amount: sats,
            createdAt: Date.now()
          }).catch((error) => {
            setNoteWarning(t("La factura se creó, pero no se pudo guardar la nota: {0}", [
            errorMessage(
              error
            )])
            );
          });
        }
        invoiceUnsubscribeRef.current = watchOutcome(request.id, (outcome) => {
          setInvoice((previous) =>
          previous && previous.id === request.id ?
          { ...previous, outcome } :
          previous
          );
          if (outcome === 'claimed' || outcome === 'paid') {
            void refresh();
          }
          if (isTerminal(outcome)) {
            invoiceUnsubscribeRef.current?.();
            invoiceUnsubscribeRef.current = null;
          }
        });
      } catch (error) {
        setLocalError(errorMessage(error));
        setLocalErrorDetail(rawErrorMessage(error));
      } finally {
        setInvoiceBusy(false);
      }
    },
    [createInvoice, note, refresh, watchOutcome]
  );

  const requestInvoice = useCallback(() => {
    const parsedAmount = parseSatsInput(
      amount, t("Indica cuántos sats quieres recibir.")

    );
    setLocalError(null);
    setLocalErrorDetail(null);
    setNoteWarning(null);
    if (!parsedAmount.ok) {
      setLocalError(parsedAmount.message);
      return;
    }

    if (
    invoice &&
    !isTerminal(invoice.outcome) && (
    invoice.outcome === 'funded' || invoice.outcome === 'funding'))
    {
      Alert.alert(t("Factura en curso"), t("La factura actual ya tiene un pago en progreso. Si generas otra, esta pantalla dejará de mostrar su estado. ¿Quieres continuar?"),


      [
      { text: t("Cancelar"), style: 'cancel' },
      {
        text: t("Generar nueva"),
        onPress: () => void executeRequestInvoice(parsedAmount.sats)
      }]

      );
      return;
    }

    void executeRequestInvoice(parsedAmount.sats);
  }, [amount, executeRequestInvoice, invoice]);

  const handleNfcWithdraw = useCallback(
    async (payload: string): Promise<string | null> => {
      setLocalError(null);
      setLocalErrorDetail(null);
      setNoteWarning(null);
      try {
        const withdraw = await fetchLnurlWithdraw(payload);
        const typedSats = satsFromInput(amount);

        // Si ya hay una factura abierta y su importe entra en el rango de la
        // tarjeta, la reutilizamos directamente.
        if (
          invoice &&
          !isTerminal(invoice.outcome) &&
          invoice.sats >= withdraw.minSats &&
          invoice.sats <= withdraw.maxSats
        ) {
          await submitLnurlWithdraw(withdraw, invoice.invoice);
          setNfcOpen(false);
          return null;
        }

        let targetSats = typedSats;
        if (targetSats <= 0) {
          if (withdraw.minSats === withdraw.maxSats) {
            targetSats = withdraw.minSats;
            setAmount(String(targetSats));
          } else {
            setNfcOpen(false);
            setLocalError(
              t("Esta tarjeta LNURL-W permite cobrar entre {0} y {1} sats. Indica el importe y vuelve a acercar la tarjeta NFC.", [
                formatSats(withdraw.minSats),
                formatSats(withdraw.maxSats),
              ])
            );
            return null;
          }
        } else {
          assertLnurlWithdrawAmount(withdraw, targetSats);
        }

        invoiceUnsubscribeRef.current?.();
        invoiceUnsubscribeRef.current = null;

        const request = await createExactInvoice(targetSats);
        const savedNote = (note.trim() || withdraw.defaultDescription).trim();
        setInvoice({
          ...request,
          sats: targetSats,
          outcome: 'accepted',
          note: savedNote
        });
        if (savedNote) {
          void saveTransactionNote({
            key: `invoice:${request.id}`,
            note: savedNote,
            direction: 'received',
            amount: targetSats,
            createdAt: Date.now()
          }).catch((error) => {
            setNoteWarning(
              t("La factura se creó, pero no se pudo guardar la nota: {0}", [
                errorMessage(error)
              ])
            );
          });
        }
        invoiceUnsubscribeRef.current = watchOutcome(request.id, (outcome) => {
          setInvoice((previous) =>
            previous && previous.id === request.id
              ? { ...previous, outcome }
              : previous
          );
          if (outcome === 'claimed' || outcome === 'paid') {
            void refresh();
          }
          if (isTerminal(outcome)) {
            invoiceUnsubscribeRef.current?.();
            invoiceUnsubscribeRef.current = null;
          }
        });

        await submitLnurlWithdraw(withdraw, request.invoice);
        setNfcOpen(false);
        return null;
      } catch (error) {
        return errorMessage(error);
      }
    },
    [amount, createExactInvoice, invoice, note, refresh, watchOutcome]
  );

  const lightningValue = invoice?.invoice ?? lnurlAddress ?? '';

  // La app usa una única dirección de boarding; no se consultan ni muestran
  // direcciones históricas.
  const watchedOnchainAddresses = useMemo(
    () => boardingAddress ? [boardingAddress] : [],
    [boardingAddress]
  );

  const checkDeposits = useCallback(async () => {
    if (watchedOnchainAddresses.length === 0) return;
    setDepositChecking(true);
    setDepositError(null);
    try {
      const results = await Promise.all(
        watchedOnchainAddresses.map(async (target) => {
          try {
            return await inspectOnchainAddress(target, network);
          } catch (error) {
            return { address: target, error: errorMessage(error) };
          }
        })
      );
      const next: Record<string, OnchainAddressStatus> = {};
      const failures: string[] = [];
      for (const item of results) {
        if ('error' in item) {
          failures.push(`${shorten(item.address, 10, 8)}: ${item.error}`);
        } else {
          next[item.address] = item;
        }
      }
      setDepositStatuses(next);
      if (failures.length > 0) {
        setDepositError(t("No se pudo comprobar el depósito en la cadena para {0}", [
        failures.join(' · ')])
        );
      }
    } finally {
      setDepositChecking(false);
    }
  }, [network, watchedOnchainAddresses]);

  useEffect(() => {
    if (
    status !== 'unlocked' ||
    tab !== 'onchain' ||
    watchedOnchainAddresses.length === 0)
    {
      return;
    }
    void checkDeposits();
  }, [status, tab, watchedOnchainAddresses.length, checkDeposits]);

  const activeValue =
  tab === 'arkade' ?
  address ?? '' :
  tab === 'onchain' ?
  boardingAddress ?
  buildOnchainUri(
    boardingAddress,
    satsFromInput(onchainAmount)
  ) :
  '' :
  lightningValue;

  const qrSize = Math.min(280, Math.max(200, width - 96));

  const copy = async () => {
    if (!activeValue) return;
    await copyToClipboard(activeValue, {
      alertTitle: t("Copiado"),
      alertMessage:
      tab === 'lightning' && invoice ? t("La factura se copió al portapapeles.") : t("La dirección se copió al portapapeles.")


    });
  };

  const share = async () => {
    if (!activeValue) return;
    try {
      await Share.share({ message: activeValue });
    } catch (error) {
      Alert.alert(t("No se pudo compartir"), errorMessage(error));
    }
  };

  const syncFailure = walletError ?? syncError;
  const emptyLabel =
  tab === 'arkade' ?
  syncFailure ? t("No se pudo obtener la dirección Arkade: {0}", [
  syncFailure]) : t("Generando dirección Arkade…") :

  tab === 'onchain' ?
  syncFailure ? t("No se pudo obtener la dirección onchain: {0}", [
  syncFailure]) : t("Generando dirección onchain…") : t("Genera una factura para recibir por Lightning.");



  if (status === 'empty') return <Redirect href="/welcome" />;

  return (
    <Screen>
      <BackButton />
      <View style={styles.header}>
        <Title>{t("Recibir")}</Title>
        <Badge label={network.label} tone="primary" />
      </View>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
        { value: 'arkade', label: t("Arkade") },
        { value: 'lightning', label: t("Lightning") },
        { value: 'onchain', label: t("Onchain") }]
        }
      />

      <Card
        title={t("Recibir un vale")}
        help={t("Si te enviaron un vale al portador, pégalo y reclámalo en tu saldo Arkade.")}
      >
        <Button
          title={t("Reclamar vale")}
          variant="secondary"
          onPress={() =>
          router.push({
            pathname: '/settings/cash',
            params: { mode: 'claim' }
          })
          }
        />
      </Card>

      {nfcSupported && tab !== 'lightning' ?
      <Card
        title={t("Cobrar con NFC (LNURL-W)")}
        help={t("Acerca una tarjeta NFC con LNURL-W para cobrar al instante en tu saldo Arkade.")}
      >
          <Button
            title={t("Cobrar con tarjeta NFC")}
            variant="secondary"
            onPress={() => {
              setTab('lightning');
              setLocalError(null);
              setLocalErrorDetail(null);
              setNfcOpen(true);
            }}
          />
        </Card> :
      null}

      {localError ?
      <ErrorBanner
        message={localError}
        detail={localErrorDetail}
        onDismiss={() => {
          setLocalError(null);
          setLocalErrorDetail(null);
        }}
      /> :
      null}

      {tab === 'lightning' ?
      <Card help={`${t("Las facturas Lightning se liquidan con un Arkade Intent (developer preview): el solver paga la factura y tú recibes saldo dentro de Arkade.")} ${
          !invoice
            ? lnurlAddress
              ? t("Puedes generar una factura para un importe concreto o compartir tu Lightning Address. Las facturas requieren que CanoArk permanezca abierta; con tu dirección, los pagos pueden llegar a tu saldo Arkade incluso si la app está cerrada.")
              : lnurlConfig
                ? t("Indica cuánto quieres recibir, genera la factura y comparte el QR o el código. Mantén CanoArk abierta para completar la recepción. También puedes configurar una Lightning Address en Configuración.")
                : t("Indica cuánto quieres recibir, genera la factura y comparte el QR o el código. Mantén CanoArk abierta para completar la recepción; en esta compilación no hay Lightning Address configurada.")
            : ''
        }`}>
          {lnurlAddress ?
        <View style={styles.labelRow}>
              <Text style={styles.label}>{t("Lightning Address")}</Text>
              <Text style={styles.value} numberOfLines={1}>
                {lnurlAddress}
              </Text>
            </View> :
        null}
          <Field
          label={t("Importe (sats)")}
          value={amount}
          onChangeText={(value) => {
            setAmount(value);
            if (localError) setLocalError(null);
            if (localErrorDetail) setLocalErrorDetail(null);
            if (invoice) {
              invoiceUnsubscribeRef.current?.();
              invoiceUnsubscribeRef.current = null;
              setInvoice(null);
            }
          }}
          placeholder="0"
          keyboardType="number-pad"
        />
          {preferences.currency !== 'BTC' &&
        satsFromInput(amount) > 0 &&
        formatFiatValue(satsFromInput(amount)) ?
        <Text style={styles.fiatPreview}>
              ≈ {formatFiatValue(satsFromInput(amount))}
            </Text> :
        null}
          <Field
          label={t("Nota (opcional)")}
          value={note}
          onChangeText={setNote}
          placeholder={t("Ej.: factura de julio, regalo…")}
          multiline
          numberOfLines={2}
          hint={t("Se guarda en este dispositivo y aparece en el detalle del cobro.")}
        />
          <Button
          title={invoice ? t("Generar otra factura") : t("Generar factura")}
          variant={invoice ? 'secondary' : 'primary'}
          onPress={requestInvoice}
          loading={invoiceBusy}
        />
          {nfcSupported ?
        <Button
          title={t("Cobrar con tarjeta NFC")}
          variant="secondary"
          onPress={() => {
            setLocalError(null);
            setLocalErrorDetail(null);
            setNfcOpen(true);
          }}
        /> :
        null}
          {invoice && !isTerminal(invoice.outcome) ?
        <HelpTip text={t("Generar otra factura reemplaza la actual y deja de escuchar su pago en esta pantalla.")} /> :
        null}
          {invoice ?
        <Text style={styles.status}>
              {outcomeLabel(invoice.outcome)} · {formatSats(invoice.sats)} sats
            </Text> :
        null}
          {invoice?.note ?
        <Row label={t("Nota")} value={invoice.note} /> :
        null}
          {noteWarning ? <Notice tone="warning">{noteWarning}</Notice> : null}
          {invoice && (
        invoice.outcome === 'claimed' || invoice.outcome === 'paid') ?
        <Card title={t("Pago recibido")} tone="alt">
              <Paragraph>{t("El swap se completó y los sats ya forman parte de tu saldo Arkade. Puedes cerrar esta pantalla.")}


          </Paragraph>
            </Card> :
        null}
        </Card> :
      null}

      {tab === 'arkade' && assetId ?
      <Card
        title={t("Recibir {0}", [assetTicker])}
        help={`${t("El activo llega a tu dirección Arkade.")} ${t("Comparte tu dirección Arkade y el ID del activo. La dirección recibe dentro de Arkade; el ID le indica al remitente exactamente cuál activo enviarte.")}`}
      >
          <CopyField label={t("ID del activo")} value={assetId} />
        </Card> :
      null}

      <Card
        help={tab === 'arkade' && !assetId
          ? t("Comparte esta dirección con otra billetera Arkade de la misma red. El pago llega dentro de Arkade, sin esperar una confirmación de Bitcoin.")
          : undefined}
      >
        {tab === 'onchain' ?
        <>
            <Field
              label={t("Importe opcional (sats)")}
              value={onchainAmount}
              onChangeText={setOnchainAmount}
              placeholder="0"
              keyboardType="number-pad"
              hint={t("Si indicas un importe, el QR será un BIP21 con amount=. Puedes dejarlo vacío.")}
            />
            {preferences.currency !== 'BTC' &&
            satsFromInput(onchainAmount) > 0 &&
            formatFiatValue(satsFromInput(onchainAmount)) ?
            <Text style={styles.fiatPreview}>
                ≈ {formatFiatValue(satsFromInput(onchainAmount))}
              </Text> :
            null}
          </> :
        null}
        {activeValue ?
        <>
            <QrCode value={activeValue} size={qrSize} />
            <Text style={styles.address} selectable numberOfLines={3}>
              {activeValue}
            </Text>
            {tab === 'onchain' ?
          <>
                <Notice tone="warning">{t("Esta es una dirección para depositar bitcoin onchain en tu billetera. Usa solo")}{' '}

              {network.label}{t("; después de las confirmaciones y la liquidación, el importe aparecerá en tu saldo Arkade. No necesitas un solver.")}


            </Notice>
                {addressNetworkWarning(boardingAddress ?? '', network) ?
            <Notice tone="danger">
                    {addressNetworkWarning(boardingAddress ?? '', network)}
                  </Notice> :
            null}
              </> :
          null}
            {tab === 'lightning' && invoice && !isTerminal(invoice.outcome) ?
          <Notice tone="warning">{t("Mantén la app abierta hasta que el pago se complete.")}

          </Notice> :
          null}
          </> :

        <Text style={styles.empty}>{emptyLabel}</Text>
        }

        <View style={styles.buttons}>
          <View style={styles.button}>
            <Button
              title={t("Copiar")}
              variant="secondary"
              onPress={copy}
              disabled={!activeValue}
            />
          </View>
          <View style={styles.button}>
            <Button
              title={t("Compartir")}
              variant="secondary"
              onPress={share}
              disabled={!activeValue}
            />
          </View>
        </View>
      </Card>

      {tab === 'onchain' && boardingAddress ?
      <Card
        title={t("Comprobar depósito")}
        help={`${t("Consulta la cadena directamente. Ver una transacción aquí no significa que ya esté disponible en tu saldo Arkade.")} ${t("Esta dirección usa Taproot (")} ${network.isMainnet ? 'bc1p' : 'tb1p'}${t("…). Algunos monederos o exchanges no permiten enviar a direcciones Taproot de redes de prueba. Si el depósito ya aparece en el explorador pero no aquí, pulsa «Comprobar de nuevo».")}`}
      >
          <Row label={t("Red activa")} value={network.label} />
          <Row label={t("Esplora")} value={network.esploraUrl} mono />

          {depositError ? <ErrorBanner message={depositError} /> : null}

          {watchedOnchainAddresses.map((target) => {
          const status = depositStatuses[target];
          return (
            <View key={target} style={styles.depositRow}>
                <View style={styles.depositHeader}>
                  <Text style={styles.depositLabel} numberOfLines={1}>{t("Dirección actual")}

                </Text>
                  {status ?
                <Badge
                  label={
                  status.balance > 0 ?
                  `${formatSats(status.balance)} sats` : t("sin fondos")

                  }
                  tone={status.balance > 0 ? 'success' : 'neutral'}
                /> :

                <Badge label={t("sin comprobar")} tone="neutral" />
                }
                </View>
                <Text style={styles.depositAddress} selectable>
                  {target}
                </Text>
                {status ?
              <>
                    <Row
                  label={t("Recibido")}
                  value={`${formatSats(status.received)} sats`}
                />
                    <Row
                  label={t("Transacciones")}
                  value={t("{0} ({1} en mempool)", [status.txCount, status.mempoolTxCount])}
                />
                    {status.utxos.length > 0 ?
                status.utxos.map((utxo) =>
                <Row
                  key={`${utxo.txid}:${utxo.vout}`}
                  label={
                  utxo.confirmed ? t("Output onchain confirmado #{0}", [
                  utxo.vout]) : t("Output onchain pendiente #{0}", [
                  utxo.vout])
                  }
                  value={`${formatSats(
                    utxo.value
                  )} sats · ${shorten(utxo.txid, 8, 6)}`}
                  mono
                />
                ) :

                <Text style={styles.depositEmpty}>{t("No hay outputs onchain en esta dirección. Si acabas de enviar, puede tardar unos segundos en aparecer en el mempool.")}



                </Text>
                }
                  </> :
              null}
              </View>);

        })}

          <Row
          label={t("Altura de la cadena")}
          value={
          Object.values(depositStatuses)[0]?.tipHeight ?
          String(Object.values(depositStatuses)[0].tipHeight) :
          '—'
          }
        />

          <Button
          title={t("Comprobar de nuevo")}
          variant="secondary"
          onPress={() => void checkDeposits()}
          loading={depositChecking}
        />
          <Button
          title={t("Ver dirección en el explorador")}
          variant="secondary"
          onPress={() => {
            void openExternalUrl(
              onchainExplorerAddressUrl(boardingAddress, network)
            );
          }}
        />
          <Button
          title={t("Ver respuesta de Esplora")}
          variant="ghost"
          onPress={() => {
            void openExternalUrl(esploraAddressUrl(boardingAddress, network));
          }}
        />

        </Card> :
      null}

      {tab === 'arkade' && address ?
      <Text style={styles.hint}>{t("Tu dirección Arkade:")}
        {shorten(address, 14, 10)}
        </Text> :
      null}

      <NfcScanModal
        visible={nfcOpen}
        title={t("Cobrar con NFC (LNURL-W)")}
        hint={t("Acerca una tarjeta NFC con LNURL-W para cobrar al instante en tu saldo Arkade.")}
        onClose={() => setNfcOpen(false)}
        onRead={handleNfcWithdraw}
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
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase'
  },
  value: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1
  },
  status: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: 'center'
  },
  address: {
    color: colors.text,
    fontFamily: 'monospace',
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: spacing.sm
  },
  empty: {
    color: colors.textMuted,
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: spacing.lg
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.sm
  },
  button: {
    flex: 1
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center'
  },
  fiatPreview: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    marginTop: -spacing.xs
  },
  depositRow: {
    gap: 4,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  },
  depositHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  depositLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1
  },
  depositAddress: {
    color: colors.textMuted,
    fontFamily: 'monospace',
    fontSize: 11,
    lineHeight: 16
  },
  depositEmpty: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    paddingVertical: spacing.xs
  }
});
