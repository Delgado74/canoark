import { formatSats } from '../format';
import { t } from '../i18n';

const LNURL_TIMEOUT_MS = 20_000;
const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32_GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

export type LnurlWithdrawRequest = {
  callback: string;
  k1: string;
  /** Mínimo retirable en sats (redondeado hacia arriba desde msats). */
  minSats: number;
  /** Máximo retirable en sats (redondeado hacia abajo desde msats). */
  maxSats: number;
  defaultDescription: string;
};

type RawWithdrawResponse = {
  tag?: string;
  callback?: string;
  k1?: string;
  defaultDescription?: string;
  minWithdrawable?: number;
  maxWithdrawable?: number;
  status?: string;
  reason?: string;
};

type RawCallbackResponse = {
  status?: string;
  reason?: string;
};

function bech32Polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const b = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) {
      if ((b >>> i) & 1) chk ^= BECH32_GENERATOR[i];
    }
  }
  return chk;
}

function bech32HrpExpand(hrp: string): number[] {
  const ret: number[] = [];
  for (let i = 0; i < hrp.length; i++) ret.push(hrp.charCodeAt(i) >>> 5);
  ret.push(0);
  for (let i = 0; i < hrp.length; i++) ret.push(hrp.charCodeAt(i) & 31);
  return ret;
}

/**
 * Decodifica una cadena LNURL en bech32 (`lnurl1…` o `lightning:lnurl1…`) a su
 * URL HTTPS subyacente (LUD-01). Devuelve `null` si no es un LNURL válido.
 */
export function decodeBech32Lnurl(input: string): string | null {
  const cleaned = input.trim().replace(/^lightning:/i, '').trim();
  if (!cleaned || /\s/.test(cleaned)) return null;
  if (cleaned !== cleaned.toLowerCase() && cleaned !== cleaned.toUpperCase()) {
    return null;
  }
  const lower = cleaned.toLowerCase();
  if (!lower.startsWith('lnurl1')) return null;

  const sep = lower.lastIndexOf('1');
  const hrp = lower.slice(0, sep);
  const dataPart = lower.slice(sep + 1);
  if (hrp !== 'lnurl' || dataPart.length < 7) return null;

  const data: number[] = [];
  for (let i = 0; i < dataPart.length; i++) {
    const idx = BECH32_CHARSET.indexOf(dataPart[i]);
    if (idx === -1) return null;
    data.push(idx);
  }
  if (bech32Polymod([...bech32HrpExpand(hrp), ...data]) !== 1) return null;

  const words = data.slice(0, -6);
  let acc = 0;
  let bits = 0;
  const bytes: number[] = [];
  for (const word of words) {
    acc = (acc << 5) | word;
    bits += 5;
    while (bits >= 8) {
      bits -= 8;
      bytes.push((acc >>> bits) & 0xff);
    }
  }
  if (bits >= 5 || ((acc << (8 - bits)) & 0xff) !== 0) return null;

  try {
    const url = new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(bytes)
    );
    return /^https:\/\//i.test(url) ? url : null;
  } catch {
    return null;
  }
}

/**
 * Codifica una URL HTTPS como cadena LNURL bech32 (`lnurl1…`, LUD-01).
 */
export function encodeBech32Lnurl(url: string): string {
  const bytes = Array.from(new TextEncoder().encode(url));
  const words: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const byte of bytes) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      words.push((acc >>> bits) & 31);
    }
  }
  if (bits > 0) words.push((acc << (5 - bits)) & 31);

  const hrp = 'lnurl';
  const mod =
    bech32Polymod([...bech32HrpExpand(hrp), ...words, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum = Array.from(
    { length: 6 },
    (_, i) => (mod >>> (5 * (5 - i))) & 31
  );
  return `${hrp}1${[...words, ...checksum]
    .map((word) => BECH32_CHARSET[word])
    .join('')}`;
}

/**
 * Convierte una Lightning Address (`usuario@dominio`) en su LNURL-pay bech32
 * (`lnurl1…`, LUD-16 / LUD-01). Si el valor ya es un `lnurl1…` válido, lo
 * devuelve normalizado en minúsculas.
 */
export function lightningAddressToLnurl(value: string): string | null {
  const cleaned = value.trim().replace(/^lightning:/i, '').trim();
  if (!cleaned || /\s/.test(cleaned)) return null;

  if (decodeBech32Lnurl(cleaned)) {
    return cleaned.toLowerCase();
  }

  const at = cleaned.lastIndexOf('@');
  if (at <= 0 || at === cleaned.length - 1) return null;
  const name = cleaned.slice(0, at);
  const domain = cleaned.slice(at + 1).toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;

  const url = `https://${domain}/.well-known/lnurlp/${encodeURIComponent(name)}`;
  return encodeBech32Lnurl(url);
}

/**
 * Extrae una URL HTTPS de cobro LNURL-withdraw desde un payload NFC:
 * - `lnurlw://host/path?p=...&c=...` (LUD-17 / Bolt Card)
 * - `lightning:lnurl1…` o `lnurl1…` (LUD-01 bech32)
 * - `https://…` directo (algunas tarjetas NFC graban la URL HTTPS sin prefijo)
 */
export function parseLnurlWithdrawUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  if (/^lnurlw:\/\//i.test(value)) {
    return `https://${value.slice('lnurlw://'.length)}`;
  }

  const bech32 = decodeBech32Lnurl(value);
  if (bech32) return bech32;

  if (/^https:\/\//i.test(value)) {
    return value;
  }

  return null;
}

async function getJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LNURL_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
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
      throw new Error(t("La tarjeta LNURL-W tardó demasiado en responder."));
    }
    if (
      error instanceof Error &&
      /network request failed|failed to fetch/i.test(error.message)
    ) {
      throw new Error(
        t("No se pudo contactar con el servidor de la tarjeta LNURL-W.")
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Consulta el endpoint LNURL-withdraw (LUD-03) de una tarjeta NFC y valida
 * que devuelva un `withdrawRequest` utilizable.
 */
export async function fetchLnurlWithdraw(
  rawInput: string
): Promise<LnurlWithdrawRequest> {
  const url = parseLnurlWithdrawUrl(rawInput);
  if (!url) {
    throw new Error(
      t("Esa tarjeta NFC no contiene un enlace LNURL-W válido.")
    );
  }

  const data = await getJson<RawWithdrawResponse>(url);

  if (data.status === 'ERROR') {
    const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
    throw new Error(
      reason || t("La tarjeta LNURL-W rechazó la solicitud de cobro.")
    );
  }

  if (data.tag !== 'withdrawRequest') {
    throw new Error(
      t("Esa tarjeta NFC no corresponde a un cobro LNURL-W.")
    );
  }

  const callback = typeof data.callback === 'string' ? data.callback.trim() : '';
  if (!/^https:\/\//i.test(callback)) {
    throw new Error(
      t("El servidor LNURL devolvió un callback no seguro o no válido.")
    );
  }

  const k1 = typeof data.k1 === 'string' ? data.k1.trim() : '';
  if (!k1) {
    throw new Error(
      t("El servidor LNURL-W no devolvió el identificador k1.")
    );
  }

  const minMsat =
    typeof data.minWithdrawable === 'number' && Number.isFinite(data.minWithdrawable)
      ? Math.max(0, data.minWithdrawable)
      : 0;
  const maxMsat =
    typeof data.maxWithdrawable === 'number' && Number.isFinite(data.maxWithdrawable)
      ? Math.max(0, data.maxWithdrawable)
      : 0;

  const minSats = Math.max(1, Math.ceil(minMsat / 1000));
  const maxSats = Math.floor(maxMsat / 1000);
  if (maxSats < 1 || maxSats < minSats) {
    throw new Error(
      t("La tarjeta LNURL-W no tiene saldo suficiente para cobrar.")
    );
  }

  return {
    callback,
    k1,
    minSats,
    maxSats,
    defaultDescription:
      typeof data.defaultDescription === 'string'
        ? data.defaultDescription.trim()
        : '',
  };
}

/** Valida que un importe en sats entre en el rango de la tarjeta LNURL-W. */
export function assertLnurlWithdrawAmount(
  request: LnurlWithdrawRequest,
  amountSats: number
): void {
  const sats = Math.floor(amountSats);
  if (!Number.isFinite(sats) || sats <= 0) {
    throw new Error(t("Indica cuántos sats quieres cobrar con la tarjeta NFC."));
  }
  if (sats < request.minSats) {
    throw new Error(
      t("Esta tarjeta LNURL-W exige cobrar al menos {0} sats.", [
        formatSats(request.minSats),
      ])
    );
  }
  if (sats > request.maxSats) {
    throw new Error(
      t("Esta tarjeta LNURL-W permite cobrar como máximo {0} sats.", [
        formatSats(request.maxSats),
      ])
    );
  }
}

/** Envía la factura BOLT11 al callback LNURL-withdraw para que la tarjeta pague. */
export async function submitLnurlWithdraw(
  request: LnurlWithdrawRequest,
  bolt11: string
): Promise<void> {
  const separator = request.callback.includes('?') ? '&' : '?';
  const callbackUrl = `${request.callback}${separator}k1=${encodeURIComponent(
    request.k1
  )}&pr=${encodeURIComponent(bolt11.trim())}`;

  const response = await getJson<RawCallbackResponse>(callbackUrl);
  if (response.status === 'ERROR') {
    const reason =
      typeof response.reason === 'string' ? response.reason.trim() : '';
    throw new Error(
      reason || t("La tarjeta LNURL-W no pudo pagar la factura.")
    );
  }
}
