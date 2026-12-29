import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useWallet } from './useWallet';
import { errorMessage } from '../lib/format';
import {
  isTerminalCashStatus,
} from '../lib/arkade/cash';
import {
  listCashTokens,
  updateCashTokenStatus,
  type CashTokenTx,
  type SavedCashToken,
} from '../lib/storage/appData';

function sameTxList(a: CashTokenTx[], b: CashTokenTx[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].txid !== b[i].txid || a[i].amount !== b[i].amount) return false;
  }
  return true;
}

function sameCashTokens(a: SavedCashToken[], b: SavedCashToken[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.token !== y.token ||
      x.amount !== y.amount ||
      x.note !== y.note ||
      x.action !== y.action ||
      x.status !== y.status ||
      x.fundingTxid !== y.fundingTxid ||
      x.claimTxid !== y.claimTxid ||
      x.createdAt !== y.createdAt ||
      x.claimedAt !== y.claimedAt ||
      x.updatedAt !== y.updatedAt ||
      !sameTxList(x.issues, y.issues) ||
      !sameTxList(x.claims, y.claims)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Lista local de vales y refresco de su estado real con `readArkadeCash`.
 * Se refresca al abrir/enfocar y al volver del segundo plano; si `pollMs`
 * está presente, también mientras la pantalla permanece visible.
 */
export function useCashTokens(options?: { pollMs?: number }) {
  const { readCashStatus } = useWallet();
  const [tokens, setTokens] = useState<SavedCashToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    try {
      const next = await listCashTokens();
      if (mountedRef.current) {
        setTokens(previous => (sameCashTokens(previous, next) ? previous : next));
        setError(null);
      }
      return next;
    } catch (err) {
      if (mountedRef.current) setError(errorMessage(err));
      return [];
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  const refreshStatuses = useCallback(async (options?: { silent?: boolean }) => {
    if (inFlightRef.current) return;
    const silent = options?.silent ?? false;
    inFlightRef.current = true;
    if (!silent) setBusy(true);
    try {
      const local = await listCashTokens();
      if (mountedRef.current) {
        setTokens(previous => (sameCashTokens(previous, local) ? previous : local));
      }
      let failedStatuses = 0;
      let firstFailure: string | null = null;
      for (const entry of local) {
        if (!entry.token || isTerminalCashStatus(entry.status)) continue;
        try {
          const report = await readCashStatus(entry.token);
          await updateCashTokenStatus(
            { id: entry.id },
            {
              status: report.status,
              issues: report.issues,
              claims: report.claims,
            }
          );
        } catch (err) {
          // Un fallo de red o un operador distinto no invalida el registro
          // local: el siguiente refresco lo vuelve a intentar, pero avisamos
          // de que el estado mostrado puede estar desactualizado.
          failedStatuses += 1;
          if (!firstFailure) firstFailure = errorMessage(err);
        }
      }
      const next = await listCashTokens();
      if (mountedRef.current) {
        setTokens(previous => (sameCashTokens(previous, next) ? previous : next));
        setError(
          failedStatuses > 0
            ? `No se pudo actualizar el estado de ${failedStatuses} ${
                failedStatuses === 1 ? 'vale' : 'vales'
              }: ${firstFailure}`
            : null
        );
      }
    } catch (err) {
      if (mountedRef.current) setError(errorMessage(err));
      await reload();
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current && !silent) setBusy(false);
    }
  }, [readCashStatus, reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useFocusEffect(
    useCallback(() => {
      void refreshStatuses({ silent: true });
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') void refreshStatuses({ silent: true });
      });
      const timer = options?.pollMs
        ? setInterval(() => {
            if (AppState.currentState === 'active') {
              void refreshStatuses({ silent: true });
            }
          }, options.pollMs)
        : null;
      return () => {
        subscription.remove();
        if (timer) clearInterval(timer);
      };
    }, [refreshStatuses, options?.pollMs])
  );

  return { tokens, loading, busy, error, reload, refreshStatuses };
}
