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

/**
 * Normaliza el contenido de un QR, un enlace o un campo pegado y comprueba
 * que tenga forma de token de vale. La validación completa (bech32m y red) la
 * hace `ArkadeCash.fromString`.
 */
export function normalizeCashToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  return CASH_TOKEN_PATTERN.test(value) ? value : null;
}

/** Enlace entrante que abre CanoArk en el reclamo de un vale. */
export function buildCashClaimLink(token: string): string {
  return `${CASH_CLAIM_LINK_SCHEME}://claim?token=${encodeURIComponent(token)}`;
}
