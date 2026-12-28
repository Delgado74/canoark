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
  type SavedCashToken,
} from '../lib/storage/appData';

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
        setTokens(next);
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

  const refreshStatuses = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    try {
      const local = await listCashTokens();
      if (mountedRef.current) setTokens(local);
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
        setTokens(next);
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
      if (mountedRef.current) setBusy(false);
    }
  }, [readCashStatus, reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useFocusEffect(
    useCallback(() => {
      void refreshStatuses();
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') void refreshStatuses();
      });
      const timer = options?.pollMs
        ? setInterval(() => {
            if (AppState.currentState === 'active') void refreshStatuses();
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
