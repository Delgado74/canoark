import type {
  CashTokenAction,
  CashTokenStatus } from
'../storage/appData';
import { getLocale, t } from '../i18n';
export const CASH_STATUS_LABEL: Record<CashTokenStatus, string> = {
  available: 'Disponible',
  claimed: 'Reclamado',
  recovering: 'En recuperación',
  expired: 'Vencido',
  exited: 'Salida unilateral',
  unissued: 'No emitido'
};

export const CASH_ACTION_LABEL: Record<CashTokenAction, string> = {
  issued: 'Emitido',
  claimed: 'Reclamado'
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
  if (!timestamp) return t("Sin fecha");
  return new Date(timestamp).toLocaleString(getLocale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}
