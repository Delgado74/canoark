import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { Quote, Swap } from '@arkade-os/swap';
import { ASSET_CARRIER_SATS } from '@arkade-os/swap/protocol';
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
  SectionLabel,
  Segmented,
  Title,
} from '../components/ui';
import { ChoiceRow } from '../components/SettingsScreen';
import { Icon } from '../components/Icon';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { usePreferences } from '../hooks/usePreferences';
import { useWallet } from '../hooks/useWallet';
import {
  acceptBtcUsd,
  btcPriceInUsd,
  findBtcUsdMarkets,
  formatUnits,
  isSuccessfulSwapOutcome,
  isTerminalSwapOutcome,
  parseUnits,
  quoteBtcUsd,
  quoteInfo,
  swapsAvailable,
  unitsToInput,
  type BtcUsdMarket,
  type SwapDirection,
} from '../lib/arkade/assets';
import { getArkadeSession, onchainSwapClaimTxid } from '../lib/arkade/client';
import {
  quoteOnchainSwap,
  sendOnchainSwap,
  type OnchainSwapQuote,
} from '../lib/arkade/onchainSend';
import { onchainExplorerTxUrl } from '../lib/arkade/explorer';
import { openExternalUrl } from '../lib/device';
import { parseDestination } from '../lib/bip21';
import { errorMessage, formatSats, shorten } from '../lib/format';
import { fetchBtcRates, type BtcRates } from '../lib/rates';

type Stage = 'form' | 'confirm' | 'sending' | 'result';

/**
 * Dirección de la operación. Las dos primeras intercambian BTC por un activo
 * USD en Mutinynet; `arkade-to-onchain` usa el corredor del solver para pagar
 * una dirección Bitcoin y funciona en ambas redes.
 */
type SwapMode = SwapDirection | 'arkade-to-onchain';

function outcomeLabel(outcome: string): string {
  switch (outcome) {
    case 'accepted':
      return 'Aceptado';
    case 'funding':
      return 'Fondeando';
    case 'funded':
      return 'Financiado';
    case 'open':
      return 'Esperando al solver';
    case 'filled':
      return 'Completado';
    case 'claimed':
      return 'Reclamado';
    case 'paid':
      return 'Pagado';
    case 'cancelling':
      return 'Cancelando';
    case 'cancelled':
      return 'Cancelado';
    case 'refunding':
      return 'Reembolsando';
    case 'refunded':
      return 'Reembolsado';
    case 'lapsed':
      return 'Expirado';
    case 'needs_recovery':
      return 'Necesita recuperación';
    case 'failed':
      return 'Fallido';
    default:
      return outcome;
  }
}

const fixed = (value: number, decimals = 2): string =>
  value.toFixed(decimals);

const signedPercent = (value: number): string =>
  `${value >= 0 ? '+' : ''}${fixed(value)} %`;

const clockOf = (timestamp: number): string => {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

export default function SwapScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    status,
    balance,
    refresh,
    cashDustSats,
    watchOutcome,
    network,
  } = useWallet();
  const { formatBitcoin } = usePreferences();
  const params = useLocalSearchParams<{ direction?: string }>();

  const [markets, setMarkets] = useState<BtcUsdMarket[]>([]);
  const [marketIndex, setMarketIndex] = useState(0);
  const [loadingMarkets, setLoadingMarkets] = useState(() => swapsAvailable());
  const [marketsError, setMarketsError] = useState<string | null>(null);

  const [mode, setMode] = useState<SwapMode>(() => {
    const requested = params.direction;
    if (requested === 'arkade-to-onchain') return requested;
    if (requested === 'usd-to-btc' || requested === 'btc-to-usd') {
      // Sin mercado BTC/USD en esta red, el corredor onchain es la única vía.
      return swapsAvailable() ? requested : 'arkade-to-onchain';
    }
    return swapsAvailable() ? 'btc-to-usd' : 'arkade-to-onchain';
  });
  const onchainMode = mode === 'arkade-to-onchain';
  const direction: SwapDirection = mode === 'usd-to-btc' ? 'usd-to-btc' : 'btc-to-usd';

  const [amountText, setAmountText] = useState('');
  const [usdBalance, setUsdBalance] = useState<bigint>(0n);
  const [usdBalanceError, setUsdBalanceError] = useState<string | null>(null);

  const [onchainAddress, setOnchainAddress] = useState('');
  const [onchainQuote, setOnchainQuote] = useState<OnchainSwapQuote | null>(
    null
  );
  const [onchainLoading, setOnchainLoading] = useState(false);
  const [onchainError, setOnchainError] = useState<string | null>(null);
  const [onchainNonce, setOnchainNonce] = useState(0);
  const [claimTxid, setClaimTxid] = useState<string | null>(null);

  const [rates, setRates] = useState<BtcRates | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteNonce, setQuoteNonce] = useState(0);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const [stage, setStage] = useState<Stage>('form');
  const [actionError, setActionError] = useState<string | null>(null);
  const [watchError, setWatchError] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [swap, setSwap] = useState<Swap | null>(null);
  const [outcome, setOutcome] = useState('accepted');
  const [result, setResult] = useState<{
    pair: string;
    give: string;
    take: string;
  } | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  const available = swapsAvailable();
  const market = markets[marketIndex] ?? null;

  const loadMarkets = useCallback(async () => {
    if (!swapsAvailable()) {
      setLoadingMarkets(false);
      return;
    }
    setLoadingMarkets(true);
    setMarketsError(null);
    try {
      const found = await findBtcUsdMarkets();
      setMarkets(found);
      setMarketIndex(0);
      if (found.length === 0) {
        setMarketsError(
          'El registro de solvers no publica ningún mercado BTC/USD en esta red.'
        );
      }
    } catch (error) {
      setMarketsError(errorMessage(error));
    } finally {
      setLoadingMarkets(false);
    }
  }, []);

  const loadUsdBalance = useCallback(async () => {
    if (!market) {
      setUsdBalance(0n);
      setUsdBalanceError(null);
      return;
    }
    const usdLeg = market.market.legs[market.usdIndex];
    if (!usdLeg.asset) {
      setUsdBalance(0n);
      setUsdBalanceError(null);
      return;
    }
    try {
      const { wallet } = getArkadeSession();
      const raw = await wallet.getBalance();
      const entry = raw.availableAssets.find(asset =>
        usdLeg.asset?.endsWith(asset.assetId)
      );
      setUsdBalance(entry?.amount ?? 0n);
      setUsdBalanceError(null);
    } catch (err) {
      // Conservar el último saldo conocido evita mostrar 0 y sugerir que no
      // hay fondos cuando en realidad falló la lectura.
      setUsdBalanceError(
        `No se pudo leer el saldo de ${market.usdTicker}: ${errorMessage(err)}`
      );
    }
  }, [market]);

  useEffect(() => {
    if (status !== 'unlocked') return;
    void loadMarkets();
  }, [status, loadMarkets]);

  useEffect(() => {
    void loadUsdBalance();
  }, [loadUsdBalance]);

  useEffect(() => {
    let cancelled = false;
    void fetchBtcRates().then(next => {
      if (!cancelled) setRates(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /*
   * El contador solo debe latir mientras hay una cotización viva. Antes el
   * intervalo de 1 s re-renderizaba toda la pantalla incluso en el formulario
   * vacío o cuando ya no había nada que contar.
   */
  const activeExpiry = useMemo(() => {
    const expiries = [quote?.expiresAt, onchainQuote?.quote.expiresAt].filter(
      (value): value is number => typeof value === 'number'
    );
    return expiries.length > 0 ? Math.max(...expiries) : null;
  }, [quote, onchainQuote]);

  useEffect(() => {
    if (activeExpiry === null) return;
    const initial = Math.floor(Date.now() / 1000);
    setNow(initial);
    if (initial >= activeExpiry) return;
    const timer = setInterval(() => {
      const current = Math.floor(Date.now() / 1000);
      setNow(prev => (prev === current ? prev : current));
      if (current >= activeExpiry) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [activeExpiry]);

  useEffect(
    () => () => {
      unsubscribeRef.current?.();
    },
    []
  );

  /*
   * En la dirección BTC→USD el usuario escribe sats (unidades atómicas de BTC),
   * no BTC: se parsea como entero y se envía tal cual al solver. En la otra
   * dirección el importe va en unidades atómicas del token, con sus decimales.
   */
  const amountAtomic = useMemo(() => {
    if (mode !== 'usd-to-btc') {
      const raw = amountText.trim();
      if (!/^(\d{1,3}(,\d{3})+|\d+)$/.test(raw)) return null;
      try {
        return BigInt(raw.replace(/,/g, ''));
      } catch {
        return null;
      }
    }
    return parseUnits(amountText, market?.usdDecimals ?? 2);
  }, [amountText, mode, market]);

  const giveBalance =
    mode === 'usd-to-btc'
      ? usdBalance
      : BigInt(Math.max(0, Math.floor(balance?.available ?? 0)));

  const exceedsBalance =
    amountAtomic !== null && amountAtomic > giveBalance;
  const onchainExceedsBalance =
    onchainMode &&
    onchainQuote !== null &&
    BigInt(onchainQuote.totalSats) > giveBalance;
  const amountUnparsable =
    amountText.trim() !== '' && amountAtomic === null;

  /*
   * El cambio parcial de un token deja una salida virtual de cambio y necesita
   * otra salida virtual que pague el dust. Sin él, `accept` falla con un
   * "Insufficient funds" seco.
   */
  const lacksAssetChangeCarrier =
    direction === 'usd-to-btc' &&
    amountAtomic !== null &&
    amountAtomic > 0n &&
    amountAtomic < usdBalance &&
    (balance?.available ?? 0) < cashDustSats * 2;

  useEffect(() => {
    if (
      onchainMode ||
      !market ||
      amountAtomic === null ||
      amountAtomic <= 0n ||
      exceedsBalance
    ) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError(null);
      return;
    }

    let cancelled = false;
    setQuote(null);
    setQuoteLoading(true);
    setQuoteError(null);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const next = await quoteBtcUsd(market, direction, amountAtomic);
          if (cancelled) return;
          setQuote(next);
          setQuoteError(null);
        } catch (error) {
          if (cancelled) return;
          setQuote(null);
          setQuoteError(errorMessage(error));
        } finally {
          if (!cancelled) setQuoteLoading(false);
        }
      })();
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [market, direction, amountAtomic, exceedsBalance, quoteNonce, onchainMode]);

  const onchainParsed = useMemo(
    () => parseDestination(onchainAddress),
    [onchainAddress]
  );
  const onchainTarget =
    onchainParsed.kind === 'onchain' ? onchainParsed.raw : '';

  /*
   * El corredor onchain paga una dirección Bitcoin: el cliente suma el
   * presupuesto del claim L1 al cotizar y devuelve el importe neto del
   * destinatario y la comisión total (ver `onchainSend.ts`).
   */
  useEffect(() => {
    if (
      !onchainMode ||
      !onchainTarget ||
      amountAtomic === null ||
      amountAtomic <= 0n ||
      exceedsBalance
    ) {
      setOnchainQuote(null);
      setOnchainLoading(false);
      setOnchainError(null);
      return;
    }

    let cancelled = false;
    setOnchainQuote(null);
    setOnchainLoading(true);
    setOnchainError(null);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { swaps } = getArkadeSession();
          const next = await quoteOnchainSwap({
            swaps,
            address: onchainTarget,
            amountSats: Number(amountAtomic),
          });
          if (cancelled) return;
          if (!next) {
            setOnchainQuote(null);
            setOnchainError(
              'El solver no publica el corredor onchain ahora mismo. Vuelve a intentarlo más tarde o usa Enviar (salida del operador).'
            );
          } else {
            setOnchainQuote(next);
            setOnchainError(null);
          }
        } catch (error) {
          if (cancelled) return;
          setOnchainQuote(null);
          setOnchainError(errorMessage(error));
        } finally {
          if (!cancelled) setOnchainLoading(false);
        }
      })();
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [onchainMode, onchainTarget, amountAtomic, exceedsBalance, onchainNonce]);

  const info = quote && market ? quoteInfo(quote, market, direction) : null;
  const expiresIn = quote ? Math.max(0, quote.expiresAt - now) : 0;
  const quoteExpired = quote !== null && expiresIn <= 0;

  const onchainExpiresIn = onchainQuote
    ? Math.max(0, onchainQuote.quote.expiresAt - now)
    : 0;
  const onchainQuoteExpired =
    onchainQuote !== null && onchainExpiresIn <= 0;

  const solverBtcPrice = info ? btcPriceInUsd(info, direction) : 0;
  const referenceRate = rates?.usd ?? 0;
  const spreadPct =
    solverBtcPrice > 0 && referenceRate > 0
      ? ((solverBtcPrice - referenceRate) / referenceRate) * 100
      : null;

  const giveBalanceText =
    market && direction === 'usd-to-btc'
      ? `${formatUnits(giveBalance, market.usdDecimals)} ${market.usdTicker}`
      : `${formatSats(Number(giveBalance))} sats`;

  const quotedCard = quote?.market.kind === 'card' ? quote.market : null;
  const quoteTexts =
    quote && market && info
      ? {
          pair: quotedCard?.pair ?? market.market.pair,
          give:
            direction === 'btc-to-usd'
              ? formatBitcoin(Number(quote.give.amount))
              : `${formatUnits(quote.give.amount, market.usdDecimals)} ${
                  market.usdTicker
                }`,
          take:
            direction === 'btc-to-usd'
              ? `${formatUnits(quote.take.amount, market.usdDecimals)} ${
                  market.usdTicker
                }`
              : formatBitcoin(Number(quote.take.amount)),
          rate: `${formatUnits(
            BigInt(Math.max(0, Math.round(solverBtcPrice * 100))),
            2
          )} ${market.usdTicker}/BTC`,
          fee: `${formatUnits(quote.fee.amount, info.feeDecimals)} ${
            info.feeTicker
          }`,
        }
      : null;

  const changeMode = (next: SwapMode) => {
    if (next === mode) return;
    setMode(next);
    setAmountText('');
    setQuote(null);
    setQuoteError(null);
    setOnchainQuote(null);
    setOnchainError(null);
    setActionError(null);
    setQuoteNonce(value => value + 1);
    setOnchainNonce(value => value + 1);
  };

  const changeMarket = (indexText: string) => {
    const next = Number(indexText);
    if (!Number.isInteger(next) || next === marketIndex) return;
    setMarketIndex(next);
    setAmountText('');
    setQuote(null);
    setQuoteError(null);
    setActionError(null);
    setQuoteNonce(value => value + 1);
  };

  const useMax = () => {
    setActionError(null);
    setQuote(null);
    setQuoteError(null);
    setOnchainQuote(null);
    setOnchainError(null);
    if (mode !== 'usd-to-btc') {
      const sats = Math.max(0, Math.floor(balance?.available ?? 0));
      setAmountText(sats > 0 ? String(sats) : '');
      return;
    }
    if (!market) return;
    setAmountText(
      usdBalance > 0n ? unitsToInput(usdBalance, market.usdDecimals) : ''
    );
  };

  const confirmInFlightRef = useRef(false);

  const isSwapSuccess = useCallback(
    (value: string) =>
      onchainMode ? value === 'claimed' : isSuccessfulSwapOutcome(value),
    [onchainMode]
  );

  const isSwapDone = useCallback(
    (value: string) =>
      onchainMode
        ? isTerminalSwapOutcome(value) && value !== 'filled'
        : isTerminalSwapOutcome(value),
    [onchainMode]
  );

  /*
   * El swap ya está aceptado y persistido: un fallo al suscribirse a las
   * actualizaciones no puede presentarse como un fallo del swap.
   */
  const follow = useCallback(
    (accepted: Swap) => {
      setSwap(accepted);
      setOutcome(accepted.outcome);
      setStage('result');
      setWatchError(null);
      setClaimError(null);

      const readClaimTxid = () => {
        if (!onchainMode) return;
        void onchainSwapClaimTxid(accepted.id)
          .then(txid => {
            if (txid) {
              setClaimTxid(txid);
              setClaimError(null);
            }
          })
          .catch(err => {
            setClaimError(
              `No se pudo leer el TXID del claim: ${errorMessage(err)}`
            );
          });
      };

      try {
        unsubscribeRef.current?.();
        unsubscribeRef.current = watchOutcome(accepted.id, next => {
          setOutcome(next);
          if (isSwapDone(next)) {
            unsubscribeRef.current?.();
            unsubscribeRef.current = null;
            void refresh();
            void loadUsdBalance();
            readClaimTxid();
          }
        });
      } catch {
        // El drive sigue trabajando aunque la UI no reciba el stream; avisamos
        // para que el usuario no interprete un estado congelado como definitivo.
        setWatchError(
          'No se pueden recibir actualizaciones en vivo del swap. El cliente sigue trabajando; mantén la app abierta y vuelve a abrir la pantalla para ver el estado.'
        );
      }

      readClaimTxid();
    },
    [onchainMode, isSwapDone, refresh, loadUsdBalance, watchOutcome]
  );

  const confirm = async () => {
    if (confirmInFlightRef.current) return;
    if (onchainMode) {
      if (!onchainQuote || onchainQuoteExpired || onchainExceedsBalance) return;
      confirmInFlightRef.current = true;
      setStage('sending');
      setActionError(null);
      setClaimTxid(null);
      setResult({
        pair: 'BTC → onchain',
        give: `${formatSats(onchainQuote.totalSats)} sats`,
        take: `${formatSats(onchainQuote.amountSats)} sats`,
      });

      let accepted: Swap;
      try {
        const { swaps } = getArkadeSession();
        accepted = await sendOnchainSwap(swaps, onchainQuote);
      } catch (error) {
        setActionError(errorMessage(error));
        setStage('confirm');
        return;
      } finally {
        confirmInFlightRef.current = false;
      }

      follow(accepted);
      void refresh();
      return;
    }

    if (!quote || !market || !quoteTexts || quoteExpired) return;
    confirmInFlightRef.current = true;
    setStage('sending');
    setActionError(null);
    setResult({
      pair: quoteTexts.pair,
      give: quoteTexts.give,
      take: quoteTexts.take,
    });

    let accepted: Swap;
    try {
      accepted = await acceptBtcUsd(quote);
    } catch (error) {
      setActionError(errorMessage(error));
      setStage('confirm');
      return;
    } finally {
      confirmInFlightRef.current = false;
    }

    follow(accepted);
    void refresh();
    void loadUsdBalance();
  };

  const reset = () => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    setSwap(null);
    setOutcome('accepted');
    setQuote(null);
    setQuoteError(null);
    setOnchainQuote(null);
    setOnchainError(null);
    setOnchainAddress('');
    setClaimTxid(null);
    setActionError(null);
    setWatchError(null);
    setClaimError(null);
    setResult(null);
    setAmountText('');
    setStage('form');
    setQuoteNonce(value => value + 1);
    setOnchainNonce(value => value + 1);
    void refresh();
    void loadUsdBalance();
  };

  /* ---------------------------------------------------------------- */
  /* Estados de la operación                                           */
  /* ---------------------------------------------------------------- */

  if (stage === 'sending') {
    return (
      <Screen>
        <Title>Fondeando el swap</Title>
        <Card>
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>
              El solver está aceptando la cotización. No cierres la app.
            </Text>
          </View>
        </Card>
      </Screen>
    );
  }

  if (stage === 'result' && swap) {
    const success = isSwapSuccess(outcome);
    const failed =
      outcome === 'failed' ||
      outcome === 'refunded' ||
      outcome === 'cancelled' ||
      outcome === 'lapsed';
    const needsRecovery = outcome === 'needs_recovery';
    const done = isSwapDone(outcome);

    return (
      <Screen>
        <BackButton onPress={() => router.replace('/(tabs)')} />
        <Title>
          {success
            ? 'Swap completado'
            : needsRecovery
              ? 'Swap necesita recuperación'
              : failed
                ? 'El swap no se completó'
                : 'Swap en curso'}
        </Title>

        <Card>
          <View style={styles.resultHead}>
            <View
              style={[
                styles.resultIcon,
                success && styles.resultIconSuccess,
                (failed || needsRecovery) && styles.resultIconFailed,
              ]}
            >
              <Icon
                name={
                  success
                    ? 'checkmark'
                    : needsRecovery || failed
                      ? 'alert-circle-outline'
                      : 'time-outline'
                }
                size={22}
                color={
                  success
                    ? colors.success
                    : needsRecovery || failed
                      ? colors.danger
                      : colors.warning
                }
              />
            </View>
            <Badge
              label={outcomeLabel(outcome)}
              tone={
                success
                  ? 'success'
                  : failed || needsRecovery
                    ? 'danger'
                    : 'warning'
              }
            />
          </View>

          {result ? (
            <>
              <Row label="Mercado" value={result.pair} />
              <Row label="Entregado" value={result.give} />
              <Row label="Recibido" value={result.take} />
              {success && !onchainMode && direction === 'btc-to-usd' ? (
                <Row
                  label="Portador BTC"
                  value={`${formatSats(Number(ASSET_CARRIER_SATS))} sats`}
                />
              ) : null}
            </>
          ) : null}
        </Card>

        <CopyField label="ID del swap" value={swap.id} />

        {watchError ? (
          <ErrorBanner
            message={watchError}
            onDismiss={() => setWatchError(null)}
          />
        ) : null}
        {claimError ? (
          <ErrorBanner
            message={claimError}
            onDismiss={() => setClaimError(null)}
          />
        ) : null}

        {onchainMode ? (
          claimTxid ? (
            <>
              <CopyField label="TXID del claim" value={claimTxid} />
              <Button
                title="Ver el claim en el explorador onchain"
                variant="secondary"
                onPress={() => {
                  void openExternalUrl(onchainExplorerTxUrl(claimTxid, network));
                }}
              />
            </>
          ) : success ? (
            <Notice tone="info">
              El destinatario recibe el pago en la transacción que difunde el
              solver. El TXID del claim aparecerá aquí en cuanto el cliente lo
              lea del registro del swap.
            </Notice>
          ) : null
        ) : null}

        {success && !onchainMode && direction === 'btc-to-usd' ? (
          <Notice tone="info">
            El {market?.usdTicker ?? 'activo'} recibido viaja en una salida
            virtual con {formatSats(Number(ASSET_CARRIER_SATS))} sats de
            portador. Por eso el historial muestra también un movimiento de esos
            sats: no es un cobro aparte, siguen en tu saldo BTC.
          </Notice>
        ) : null}

        {!done ? (
          <Notice tone="info">
            {onchainMode
              ? 'Mantén la app abierta hasta que el HTLC se reclame: la preimagen se revela al reclamar y financia la dirección de destino.'
              : 'El swap sigue en curso. Mantén la app abierta hasta que llegue a un estado final; el cliente reclama o reembolsa solo.'}
          </Notice>
        ) : null}
        {needsRecovery ? (
          <Notice tone="danger">
            El swap necesita recuperación manual. Revísalo en Ajustes →
            Avanzado → Solvers.
          </Notice>
        ) : null}
        {failed ? (
          <Notice tone="warning">
            El swap terminó en «{outcomeLabel(outcome)}». El reembolso, si
            corresponde, lo gestiona el cliente de swaps con tus salidas
            virtuales.
          </Notice>
        ) : null}

        <Button title="Hacer otro swap" variant="secondary" onPress={reset} />
      </Screen>
    );
  }

  if (stage === 'confirm') {
    return (
      <Screen>
        <BackButton
          onPress={() => {
            setStage('form');
            setActionError(null);
          }}
        />

        <View style={styles.header}>
          <Title>Confirmar swap</Title>
          {onchainMode ? (
            <Badge label="Onchain" tone="primary" />
          ) : market ? (
            <Badge label={market.usdTicker} tone="primary" />
          ) : null}
        </View>

        {actionError ? <ErrorBanner message={actionError} /> : null}

        {onchainMode && onchainQuote ? (
          <>
            <Card title="Resumen">
              <Row label="Mercado" value="BTC → onchain" />
              <Row
                label="Dirección de destino"
                value={`${onchainQuote.address.slice(0, 10)}…${onchainQuote.address.slice(-6)}`}
              />
              <Row
                label="Recibe el destinatario"
                value={`${formatSats(onchainQuote.amountSats)} sats`}
              />
              <Row
                label="Comisión (solver + claim L1)"
                value={`${formatSats(onchainQuote.feeSats)} sats`}
              />
              <Row
                label="Total que sale del saldo"
                value={`${formatSats(onchainQuote.totalSats)} sats`}
              />
              <Row
                label="Expira en"
                value={
                  onchainQuoteExpired ? 'Expirada' : `${onchainExpiresIn} s`
                }
              />
            </Card>

            <Notice tone="warning">
              El solver bloquea BTC en un HTLC onchain y este dispositivo lo
              reclama con la preimagen, pagando la dirección de destino. Mantén
              la app abierta hasta que el claim termine; si se cierra, se
              reanuda al desbloquear.
            </Notice>

            <Button
              title="Confirmar swap"
              onPress={() => void confirm()}
              disabled={onchainQuoteExpired || onchainExceedsBalance}
            />
            {onchainQuoteExpired ? (
              <>
                <Notice tone="danger">
                  La cotización expiró. Actualízala antes de confirmar.
                </Notice>
                <Button
                  title="Actualizar cotización"
                  variant="secondary"
                  onPress={() => {
                    setOnchainNonce(value => value + 1);
                    setStage('form');
                  }}
                />
              </>
            ) : null}
          </>
        ) : null}

        {!onchainMode && quoteTexts ? (
          <>
            <Card title="Resumen">
              <Row label="Mercado" value={quoteTexts.pair} />
              <Row
                label={direction === 'btc-to-usd' ? 'Entregas BTC' : 'Entregas'}
                value={quoteTexts.give}
              />
              <Row
                label={direction === 'btc-to-usd' ? 'Recibes' : 'Recibes BTC'}
                value={quoteTexts.take}
              />
              <Row label="Tasa del solver" value={quoteTexts.rate} />
              <Row label="Comisión del solver" value={quoteTexts.fee} />
              <Row label="Expira en" value={`${expiresIn} s`} />
              {quotedCard || market ? (
                <Row
                  label="Solver"
                  value={quotedCard?.solver ?? market?.market.solver ?? '—'}
                />
              ) : null}
            </Card>

            <Notice tone="warning">
              El swap se fondea con tus salidas virtuales dentro de Arkade.
              Mantén la app abierta hasta que termine: el cliente reclama el
              activo recibido o reembolsa el entregado.
            </Notice>

            <Button
              title="Confirmar swap"
              onPress={() => void confirm()}
              disabled={quoteExpired}
            />
            {quoteExpired ? (
              <Notice tone="danger">
                La cotización expiró. Vuelve atrás y actualízala antes de
                confirmar.
              </Notice>
            ) : null}
          </>
        ) : null}

        <Button
          title="Cancelar"
          variant="secondary"
          onPress={() => setStage('form')}
        />
      </Screen>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Formulario                                                        */
  /* ---------------------------------------------------------------- */

  const shownError =
    actionError ??
    (onchainMode
      ? (amountUnparsable ? 'Escribe un número entero de sats.' : onchainError)
      : (quoteError ??
        (amountUnparsable
          ? direction === 'btc-to-usd'
            ? 'Escribe un número entero de sats.'
            : `Escribe un importe válido en ${market?.usdTicker ?? 'USD'} (máximo ${market?.usdDecimals ?? 2} decimales).`
          : null))) ??
    (exceedsBalance ? 'Saldo insuficiente para esa cantidad.' : null);

  const networkLabel = network.name === 'mutinynet' ? 'Mutinynet' : 'Mainnet';

  return (
    <Screen>
      <BackButton />

      <View style={styles.header}>
        <Title>Swap</Title>
        <View style={styles.badges}>
          <Badge label="Arkade Intents · preview" tone="neutral" />
          <Badge label={networkLabel} tone="primary" />
        </View>
      </View>

      {!onchainMode && usdBalanceError ? (
        <ErrorBanner message={usdBalanceError} />
      ) : null}

      {available ? (
        <Paragraph muted>
          Elige qué quieres entregar y recibir. CanoArk pedirá una cotización al
          solver; antes de confirmar, revisa el importe, la tasa y la comisión.
          La cotización vence en segundos.
        </Paragraph>
      ) : null}

      {status !== 'unlocked' ? (
        <Notice tone="warning">
          {status === 'empty'
            ? 'Crea o restaura una billetera para cotizar y ejecutar swaps.'
            : 'Desbloquea la billetera para cotizar y ejecutar swaps.'}
        </Notice>
      ) : null}

      {status === 'unlocked' ? (
        <>
          <SectionLabel>Operación</SectionLabel>
          <Card>
            {available ? (
              <>
                <ChoiceRow
                  label={`BTC → ${market?.usdTicker ?? 'USD'}`}
                  hint="Cambia sats por el activo USD del mercado."
                  selected={mode === 'btc-to-usd'}
                  onPress={() => changeMode('btc-to-usd')}
                />
                <ChoiceRow
                  label={`${market?.usdTicker ?? 'USD'} → BTC`}
                  hint="Cambia el activo USD de vuelta a sats."
                  selected={mode === 'usd-to-btc'}
                  onPress={() => changeMode('usd-to-btc')}
                />
              </>
            ) : (
              <Paragraph muted>
                Los mercados BTC/USD sólo se publican en Mutinynet. En esta red
                puedes pagar una dirección Bitcoin con el corredor del solver.
              </Paragraph>
            )}
            <ChoiceRow
              label="BTC → onchain"
              hint="Paga una dirección Bitcoin con el corredor del solver."
              selected={onchainMode}
              onPress={() => changeMode('arkade-to-onchain')}
            />
          </Card>

          {onchainMode ? (
            <>
              <Field
                label="Dirección Bitcoin de destino"
                value={onchainAddress}
                onChangeText={value => {
                  setOnchainAddress(value);
                  setOnchainQuote(null);
                  setOnchainError(null);
                  setActionError(null);
                }}
                placeholder={
                  network.isMainnet ? 'bc1… / bc1p…' : 'tb1… / tb1p…'
                }
                autoCapitalize="none"
                autoCorrect={false}
              />

              {onchainAddress.trim() !== '' && onchainTarget === '' ? (
                <Notice tone="warning">
                  Pega una dirección Bitcoin válida (o un BIP21 con dirección).
                  Las direcciones Arkade y las facturas Lightning no sirven aquí.
                </Notice>
              ) : null}

              <Field
                label="Cantidad a enviar (sats)"
                value={amountText}
                onChangeText={value => {
                  setAmountText(value);
                  setOnchainQuote(null);
                  setOnchainError(null);
                  setActionError(null);
                }}
                placeholder="0"
                keyboardType="number-pad"
                hint={`Disponible: ${formatSats(Number(giveBalance))} sats`}
              />

              <View style={styles.maxRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={useMax}
                  style={({ pressed }) => [
                    styles.maxButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.maxText}>Usar todo</Text>
                </Pressable>
              </View>

              {shownError ? <ErrorBanner message={shownError} /> : null}

              {onchainLoading ? (
                <Card>
                  <View style={styles.quoteLoading}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.muted}>Cotizando con el solver…</Text>
                  </View>
                </Card>
              ) : null}

              {onchainQuote ? (
                <>
                  <Card title="Cotización del solver">
                    <Row
                      label="Recibe el destinatario"
                      value={`${formatSats(onchainQuote.amountSats)} sats`}
                    />
                    <Row
                      label="Comisión (solver + claim L1)"
                      value={`${formatSats(onchainQuote.feeSats)} sats`}
                    />
                    <Row
                      label="Total que sale del saldo"
                      value={`${formatSats(onchainQuote.totalSats)} sats`}
                    />
                    <Row
                      label="Expira en"
                      value={
                        onchainQuoteExpired
                          ? 'Expirada'
                          : `${onchainExpiresIn} s`
                      }
                    />
                  </Card>

                  <Notice tone="info">
                    El importe que recibe el destinatario es exacto: la comisión
                    del claim L1 va incluida en la comisión total y la paga el
                    claim, no el destinatario.
                  </Notice>

                  {onchainExceedsBalance ? (
                    <Notice tone="danger">
                      Saldo insuficiente con comisiones: necesitas{' '}
                      {formatSats(onchainQuote.totalSats)} sats y tienes{' '}
                      {formatSats(Number(giveBalance))} sats disponibles.
                    </Notice>
                  ) : null}

                  {onchainQuoteExpired ? (
                    <Button
                      title="Actualizar cotización"
                      variant="secondary"
                      onPress={() => setOnchainNonce(value => value + 1)}
                    />
                  ) : (
                    <Button
                      title="Continuar"
                      disabled={onchainExceedsBalance}
                      onPress={() => {
                        setActionError(null);
                        setStage('confirm');
                      }}
                    />
                  )}
                </>
              ) : null}

              {!onchainQuote &&
              !onchainLoading &&
              !shownError &&
              amountText === '' ? (
                <Paragraph muted>
                  Indica la dirección de destino y cuántos sats quieres enviar.
                  La app pide la cotización al solver; la comisión del claim L1
                  va incluida en el total.
                </Paragraph>
              ) : null}
            </>
          ) : (
            <>
              {loadingMarkets ? (
                <Card>
                  <View style={styles.center}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={styles.muted}>
                      Buscando mercados BTC/USD en el registro de solvers…
                    </Text>
                  </View>
                </Card>
              ) : null}

              {marketsError ? (
                <>
                  <ErrorBanner message={marketsError} />
                  <Button
                    title="Reintentar"
                    variant="secondary"
                    onPress={() => void loadMarkets()}
                  />
                </>
              ) : null}

              {market ? (
                <>
                  {markets.length > 1 ? (
                    <>
                      <SectionLabel>Mercado</SectionLabel>
                      <Segmented
                        options={markets.map((item, index) => ({
                          value: String(index),
                          label: item.usdTicker,
                        }))}
                        value={String(marketIndex)}
                        onChange={changeMarket}
                      />
                    </>
                  ) : (
                    <Card title="Mercado">
                      <Row label="Par" value={market.market.pair} />
                      <Row label="Solver" value={market.market.solver} />
                      <Row
                        label="Tipo"
                        value={
                          market.market.backend === 'feed'
                            ? 'Precio de mercado'
                            : 'RFQ con el solver'
                        }
                      />
                    </Card>
                  )}

                  <Field
                    label={
                      direction === 'btc-to-usd'
                        ? 'Cantidad a entregar (sats)'
                        : `Cantidad a entregar (${market.usdTicker})`
                    }
                    value={amountText}
                    onChangeText={value => {
                      setAmountText(value);
                      setQuote(null);
                      setQuoteError(null);
                      setActionError(null);
                    }}
                    placeholder="0"
                    keyboardType={
                      direction === 'btc-to-usd' ? 'number-pad' : 'decimal-pad'
                    }
                    hint={`Disponible: ${giveBalanceText}`}
                  />

                  <View style={styles.maxRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={useMax}
                      style={({ pressed }) => [
                        styles.maxButton,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.maxText}>Usar todo</Text>
                    </Pressable>
                  </View>

                  {shownError ? <ErrorBanner message={shownError} /> : null}
                  {lacksAssetChangeCarrier ? (
                    <Notice tone="warning">
                      Un cambio parcial de {market.usdTicker} necesita una salida
                      virtual de BTC adicional para llevar el cambio del token.
                      Deja al menos {formatSats(cashDustSats * 2)} sats libres o
                      entrega el saldo completo de {market.usdTicker}.
                    </Notice>
                  ) : null}

                  {quoteLoading ? (
                    <Card>
                      <View style={styles.quoteLoading}>
                        <ActivityIndicator
                          size="small"
                          color={colors.primary}
                        />
                        <Text style={styles.muted}>
                          Cotizando con el solver…
                        </Text>
                      </View>
                    </Card>
                  ) : null}

                  {quoteTexts && quote ? (
                    <>
                      <Card title="Cotización del solver">
                        <Row
                          label={
                            direction === 'btc-to-usd'
                              ? 'Entregas BTC'
                              : `Entregas ${market.usdTicker}`
                          }
                          value={quoteTexts.give}
                        />
                        <Row
                          label={
                            direction === 'btc-to-usd'
                              ? `Recibes ${market.usdTicker}`
                              : 'Recibes BTC'
                          }
                          value={quoteTexts.take}
                        />
                        <Row label="Tasa del solver" value={quoteTexts.rate} />
                        <Row
                          label="Comisión del solver"
                          value={quoteTexts.fee}
                        />
                        <Row
                          label="Expira en"
                          value={quoteExpired ? 'Expirada' : `${expiresIn} s`}
                        />
                      </Card>

                      <Card title="Referencia de mercado">
                        <Row
                          label="BTC en USD (referencia)"
                          value={
                            referenceRate > 0
                              ? `${formatUnits(
                                  BigInt(Math.round(referenceRate * 100)),
                                  2
                                )} USD/BTC`
                              : 'Sin datos'
                          }
                        />
                        <Row
                          label="Diferencia del solver"
                          value={
                            spreadPct === null ? '—' : signedPercent(spreadPct)
                          }
                        />
                        {rates ? (
                          <Text style={styles.source}>
                            Referencia de{' '}
                            {rates.source === 'yadio'
                              ? 'YADIO'
                              : rates.source === 'blockchain.info'
                                ? 'blockchain.info'
                                : 'caché local'}{' '}
                            · {clockOf(rates.fetchedAt)}
                          </Text>
                        ) : null}
                      </Card>

                      <Notice tone="info">
                        La tasa que se ejecuta es la que fija el solver en esta
                        cotización. La referencia de mercado es sólo informativa:
                        no se usa para fondear ni para calcular el swap.
                      </Notice>

                      {quoteExpired ? (
                        <Button
                          title="Actualizar cotización"
                          variant="secondary"
                          onPress={() => setQuoteNonce(value => value + 1)}
                        />
                      ) : (
                        <Button
                          title="Continuar"
                          onPress={() => {
                            setActionError(null);
                            setStage('confirm');
                          }}
                        />
                      )}
                    </>
                  ) : null}

                  {!quote &&
                  !quoteLoading &&
                  !shownError &&
                  amountText === '' ? (
                    <Paragraph muted>
                      Indica cuánto quieres cambiar. La cotización se pide al
                      solver y caduca en segundos; confírmala sólo si el importe
                      y la tasa te cuadran.
                    </Paragraph>
                  ) : null}
                </>
              ) : null}

              {!loadingMarkets && !marketsError && !market ? (
                <Notice tone="warning">
                  No hay un mercado BTC/USD disponible ahora mismo.
                </Notice>
              ) : null}
            </>
          )}
        </>
      ) : null}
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
    gap: spacing.sm,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.xs,
    flexShrink: 1,
  },
  center: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  muted: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  maxRow: {
    alignItems: 'flex-end',
  },
  maxButton: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  maxText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
  quoteLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  source: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  resultHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  resultIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  resultIconSuccess: {
    borderColor: colors.success,
  },
  resultIconFailed: {
    borderColor: colors.danger,
  },
});
