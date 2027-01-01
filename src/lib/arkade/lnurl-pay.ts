import { decode as decodeBolt11 } from 'light-bolt11-decoder';
import { formatSats } from '../format';
import { decodeBech32Lnurl } from './lnurl-withdraw';

/**
 * Pago a una Lightning Address (LUD-16) resolviendo la factura BOLT11 con
 * LNURL-pay (LUD-06).
 *
 * El solver de `@arkade-os/swap` solo acepta facturas BOLT11, así que el
 * camino es: `usuario@dominio` -> `/.well-known/lnurlp/usuario` -> callback
 * con el importe -> factura -> pagar la factura por el solver.
 *
 * Solo se usa `fetch` + JSON; no se guarda nada en disco.
 */

/** Tiempo máximo por petición HTTP al servidor LNURL. */import { t } from "../i18n";
const LNURL_TIMEOUT_MS = 20_000;

type PayRequest = {
  tag?: string;
  callback?: string;
  /** Milisatoshis. */
  minSendable?: number;
  /** Milisatoshis. */
  maxSendable?: number;
  status?: string;
  reason?: string;
};

type InvoiceResponse = {
  pr?: string;
  status?: string;
  reason?: string;
};

const splitAddress = (
value: string)
: {name: string;domain: string;} | null => {
  const trimmed = value.
  trim().
  replace(/^lightning:/i, '').
  trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return null;
  const name = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1).toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;
  return { name, domain };
};

export function isLightningAddress(value: string): boolean {
  return splitAddress(value) !== null;
}

/**
 * Resuelve la URL HTTPS de un destino LNURL-pay:
 * - Lightning Address (`usuario@dominio` o `lightning:usuario@dominio`)
 * - LUD-17 `lnurlp://…`
 * - LUD-01 bech32 `lnurl1…` / `lightning:lnurl1…`
 */
export function resolveLnurlPayUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const parts = splitAddress(trimmed);
  if (parts) {
    return `https://${parts.domain}/.well-known/lnurlp/${encodeURIComponent(
      parts.name
    )}`;
  }

  if (/^lnurlp:\/\//i.test(trimmed)) {
    return `https://${trimmed.slice('lnurlp://'.length)}`;
  }

  return decodeBech32Lnurl(trimmed);
}

export function isLnurlPayTarget(value: string): boolean {
  return resolveLnurlPayUrl(value) !== null;
}

const knownReasons: Record<string, string> = {
  'unknown ln address': 'Esa dirección Lightning no existe en ese dominio.',
  'unknown lnurl': 'Esa dirección Lightning no existe en ese dominio.',
  'this ln address is not available':
    'Esa dirección Lightning no está disponible ahora mismo.'
};

const serverError = (reason: unknown, fallback: string): Error => {
  const raw = typeof reason === 'string' ? reason.trim() : '';
  if (!raw) return new Error(fallback);
  const known = knownReasons[raw.toLowerCase()];
  return new Error(known ? t(known) : raw);
};

async function getJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LNURL_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(t("El servidor LNURL respondió {0}.", [response.status]));
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new Error(t("El servidor LNURL devolvió una respuesta no válida."));
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(t("La dirección Lightning tardó demasiado en responder."));
    }
    if (
    error instanceof Error &&
    /network request failed|failed to fetch/i.test(error.message))
    {
      throw new Error(t("No se pudo contactar con el servidor de la dirección Lightning."));
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Devuelve una factura BOLT11 por el importe indicado, lista para pagar con
 * `payThroughSolver`.
 */
export async function resolveLightningAddress(
address: string,
amountSats: number)
: Promise<string> {
  const payUrl = resolveLnurlPayUrl(address);
  if (!payUrl) {
    throw new Error(t("La dirección Lightning no es válida. Debe tener el formato usuario@dominio.")

    );
  }

  const sats = Math.floor(amountSats);
  if (!Number.isFinite(sats) || sats <= 0) {
    throw new Error(t("Indica cuántos sats quieres enviar a la dirección Lightning.")

    );
  }

  const payRequest = await getJson<PayRequest>(payUrl);

  if (payRequest.status === 'ERROR') {
    throw serverError(
      payRequest.reason, t("El servidor LNURL rechazó la solicitud.")

    );
  }
  if (payRequest.tag !== 'payRequest' || !payRequest.callback) {
    throw new Error(t("Ese dominio no parece un servidor LNURL-pay válido para esa dirección.")

    );
  }

  const msat = sats * 1000;
  const minMsat =
  typeof payRequest.minSendable === 'number' ? payRequest.minSendable : 0;
  const maxMsat =
  typeof payRequest.maxSendable === 'number' ?
  payRequest.maxSendable :
  Number.MAX_SAFE_INTEGER;

  if (msat < minMsat) {
    throw new Error(t("Esa dirección pide al menos {0} sats.", [
    formatSats(
      Math.ceil(minMsat / 1000)
    )])
    );
  }
  if (msat > maxMsat) {
    throw new Error(t("Esa dirección acepta como máximo {0} sats.", [
    formatSats(
      Math.floor(maxMsat / 1000)
    )])
    );
  }

  // Se construye la URL a mano: el polyfill de `URL` de React Native no
  // siempre refleja `searchParams` en `toString()`. Solo aceptamos HTTPS.
  if (!/^https:\/\//i.test(payRequest.callback)) {
    throw new Error(t("El servidor LNURL devolvió un callback no seguro o no válido."));
  }
  const separator = payRequest.callback.includes('?') ? '&' : '?';
  const callbackUrl = `${payRequest.callback}${separator}amount=${msat}`;

  const invoiceResponse = await getJson<InvoiceResponse>(callbackUrl);

  if (invoiceResponse.status === 'ERROR') {
    throw serverError(
      invoiceResponse.reason, t("El servidor LNURL no pudo emitir la factura.")

    );
  }
  const pr = typeof invoiceResponse.pr === 'string' ? invoiceResponse.pr.trim() : '';
  if (!pr) {
    throw new Error(t("El servidor LNURL no devolvió una factura BOLT11."));
  }

  // LUD-06: verificar que la factura devuelta cobra exactamente los milisats pedidos.
  let invoiceMsat: string | undefined;
  try {
    const decoded = decodeBolt11(pr.replace(/^lightning:/i, ''));
    const amountSection = decoded.sections.find(
      (section) => section.name === 'amount'
    );
    if (typeof amountSection?.value === 'string') {
      invoiceMsat = amountSection.value;
    }
  } catch {
    throw new Error(t("El servidor LNURL devolvió una factura BOLT11 no válida."));
  }
  if (!invoiceMsat || !/^\d+$/.test(invoiceMsat) || BigInt(invoiceMsat) !== BigInt(msat)) {
    throw new Error(t("El servidor LNURL devolvió una factura por un importe distinto al solicitado.")

    );
  }

  return pr;
}
