import type {
  CashTokenAction,
  CashTokenStatus,
} from '../storage/appData';

export const CASH_STATUS_LABEL: Record<CashTokenStatus, string> = {
  available: 'Disponible',
  claimed: 'Reclamado',
  recovering: 'En recuperación',
  expired: 'Vencido',
  exited: 'Salida unilateral',
  unissued: 'No emitido',
};

export const CASH_ACTION_LABEL: Record<CashTokenAction, string> = {
  issued: 'Emitido',
  claimed: 'Reclamado',
};

export type CashBadgeTone = 'success' | 'warning' | 'danger' | 'neutral';

export function cashStatusTone(status: CashTokenStatus): CashBadgeTone {
  switch (status) {
    case 'available':
      return 'success';
    case 'recovering':
    case 'expired':
      return 'warning';
    case 'unissued':
      return 'warning';
    case 'exited':
      return 'danger';
    default:
      return 'neutral';
  }
}

/** Estados en los que el secreto ya no puede servir para reclamar el vale. */
export function isTerminalCashStatus(status: CashTokenStatus): boolean {
  return status === 'claimed' || status === 'exited';
}

export function formatCashDate(timestamp: number): string {
  if (!timestamp) return 'Sin fecha';
  return new Date(timestamp).toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Prefijo de los enlaces que abren un vale en CanoArk. */
export const CASH_CLAIM_LINK_SCHEME = 'canoark';

const CASH_TOKEN_PATTERN = /^t?arkadecash1[0-9a-z]+$/i;
const CASH_TOKEN_IN_TEXT = /\bt?arkadecash1[0-9a-z]+\b/i;
const TOKEN_QUERY_PATTERN = /[?&]token=([^&#\s]+)/i;

/**
 * Normaliza el contenido de un QR o un campo que debe ser solo el token y
 * comprueba que tenga forma de token de vale. La validación completa
 * (bech32m y red) la hace `ArkadeCash.fromString`.
 */
export function normalizeCashToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  return CASH_TOKEN_PATTERN.test(value) ? value : null;
}

/**
 * Extrae un token de vale de un texto arbitrario: un enlace
 * `canoark://claim?token=…`, un mensaje de WhatsApp con el enlace o el token
 * suelto, o el contenido de un QR. Devuelve `null` si no hay ninguno.
 */
export function extractCashToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const direct = normalizeCashToken(trimmed);
  if (direct) return direct;

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    // Si el texto no es un URI válido, se busca sobre el original.
  }

  const queryMatch = TOKEN_QUERY_PATTERN.exec(decoded);
  if (queryMatch) {
    const fromQuery = normalizeCashToken(queryMatch[1]);
    if (fromQuery) return fromQuery;
  }

  const match = CASH_TOKEN_IN_TEXT.exec(decoded);
  return match ? match[0] : null;
}

/** Enlace entrante que abre CanoArk en el reclamo de un vale. */
export function buildCashClaimLink(token: string): string {
  return `${CASH_CLAIM_LINK_SCHEME}://claim?token=${encodeURIComponent(token)}`;
}

/**
 * Mensaje para compartir un vale. Incluye el enlace y el token suelto para
 * que, si WhatsApp u otra app no hace clicable el esquema `canoark://`, el
 * receptor pueda copiar el mensaje completo y pegarlo en CanoArk → Vales.
 */
export function buildCashShareMessage(token: string): string {
  return [
    'Te comparto un vale de CanoArk.',
    buildCashClaimLink(token),
    `Token: ${token}`,
    'Si el enlace no se abre, copia este mensaje y pégalo en CanoArk → Configuración → Vales → Reclamar.',
  ].join('\n\n');
}
