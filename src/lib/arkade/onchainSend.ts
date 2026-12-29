import type { Quote, Swap, SwapClient } from '@arkade-os/swap';
import { ONCHAIN_DUST_SATS } from '@arkade-os/swap/protocol';

/**
 * Envío onchain a través del solver (Arkade Intent, corredor
 * `arkade:BTC -> onchain:BTC`).
 *
 * No es la salida colaborativa: el solver bloquea BTC en un HTLC de L1 y esta
 * wallet lo reclama con la preimagen, pagando la dirección de destino. El
 * cliente del swap (`createSwapClient` en `client.ts`) ya trae el corredor
 * cableado con su `chain` y su tarifa de claim; aquí sólo se cotiza y se acepta.
 *
 * Desde `@arkade-os/swap@0.1.27` el propio cliente suma el presupuesto del
 * claim L1 antes de pedir la RFQ y devuelve `quote.take.amount` ya neto para el
 * destinatario, `quote.fee.amount` con la comisión total (spread del solver +
 * claim) y `quote.give.amount` como total que sale del saldo. Por eso aquí NO
 * se hace gross-up manual: se pide exactamente el importe del destinatario y se
 * valida que la cotización cuadre.
 */import { t } from "../i18n";

export type OnchainSwapQuote = {
  address: string;
  /** Sats que recibe el destinatario, exactos. */
  amountSats: number;
  /** Comisión total: spread del solver + comisión del claim L1. */
  feeSats: number;
  /** Sats que salen del saldo Arkade (`quote.give`). */
  totalSats: number;
  /** La cotización que hay que aceptar; caduca. */
  quote: Quote;
};

/** Errores de enrutado: no hay solver que sirva el corredor, no es un fallo del envío. */
const NO_ROUTE_ERRORS = new Set([
'UnsupportedRoute',
'AmbiguousDestination',
'SolverRoutesUnavailable',
'SolverUnavailable',
'DiscoverySnapshotUnavailable']
);

const errorName = (error: unknown): string =>
error instanceof Error ? error.name : '';

export const isNoRouteError = (error: unknown): boolean =>
NO_ROUTE_ERRORS.has(errorName(error));

export const isQuoteExpired = (error: unknown): boolean =>
errorName(error) === 'QuoteExpired';

const withTimeout = async <T,>(
work: Promise<T>,
timeoutMs: number)
: Promise<T | undefined> => {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), timeoutMs);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
};

type QuoteClient = Pick<SwapClient, 'quote'>;
type AcceptClient = Pick<SwapClient, 'accept'>;

export type QuoteOnchainSwapParams = {
  swaps: QuoteClient;
  address: string;
  amountSats: number;
  /** Presupuesto para la ronda RFQ; por defecto 8 s, como la pantalla de envío. */
  timeoutMs?: number;
};

/**
 * Cotiza un envío onchain por solver. Devuelve `undefined` cuando no hay
 * mercado para el corredor (o la RFQ no contestó a tiempo): el llamador debe
 * caer a la salida colaborativa.
 */
export async function quoteOnchainSwap({
  swaps,
  address,
  amountSats,
  timeoutMs = 8_000
}: QuoteOnchainSwapParams): Promise<OnchainSwapQuote | undefined> {
  const target = address.trim();
  if (!target) throw new Error(t("Indica una dirección onchain."));
  if (!Number.isSafeInteger(amountSats) || amountSats <= 0) {
    throw new Error(t("Indica cuántos sats quieres enviar."));
  }
  if (amountSats < ONCHAIN_DUST_SATS) {
    throw new Error(t("El importe para el destinatario ({0} sats) está por debajo del mínimo de {1} sats.", [
    amountSats, ONCHAIN_DUST_SATS])
    );
  }

  let quote: Quote;
  try {
    const pending = swaps.quote({
      to: target,
      amount: BigInt(amountSats),
      amountOn: 'take'
    });
    const result = await withTimeout(pending, timeoutMs);
    if (!result) return undefined;
    quote = result;
  } catch (error) {
    if (isNoRouteError(error)) return undefined;
    throw error;
  }

  const payout = Number(quote.take.amount);
  const fee = Number(quote.fee.amount);
  const total = Number(quote.give.amount);
  if (payout !== amountSats || payout < ONCHAIN_DUST_SATS) {
    throw new Error(t("La cotización del solver no cuadra: el destinatario recibiría {0} sats en vez de {1}.", [
    payout, amountSats])
    );
  }
  if (total !== payout + fee) {
    throw new Error(t("La cotización del solver no cuadra: el importe que sale del saldo no es el destinatario más la comisión total.")

    );
  }

  return {
    address: target,
    amountSats: payout,
    feeSats: fee,
    totalSats: total,
    quote
  };
}

/** Acepta la cotización: a partir de aquí el swap es durable y lo mueve el drive. */
export async function sendOnchainSwap(
swaps: AcceptClient,
quote: OnchainSwapQuote)
: Promise<Swap> {
  return swaps.accept(quote.quote);
}

/** Valida el techo de comisión antes de aceptar nada. */
export function assertOnchainSwapFee(
quote: OnchainSwapQuote,
maxFeeSats: number)
: void {
  if (quote.feeSats > maxFeeSats) {
    throw new Error(t("El swap onchain cuesta {0} sats de comisión (solver y claim) y el máximo es {1}.", [
    quote.feeSats, maxFeeSats])
    );
  }
}
