import { useEffect } from 'react';
import { router } from 'expo-router';
import { useWallet } from '../hooks/useWallet';
import {
  consumePendingClaim,
  usePendingClaim,
} from '../lib/pendingClaim';

/**
 * Lleva al reclamo del vale cuando la billetera queda desbloqueada, sin
 * importar si venía de un enlace con la app bloqueada, sin billetera o ya
 * abierta.
 */
export function PendingClaimNavigator() {
  const { status } = useWallet();
  const pending = usePendingClaim();

  useEffect(() => {
    if (status !== 'unlocked' || !pending) return;
    const token = consumePendingClaim();
    if (!token) return;
    router.replace({
      pathname: '/settings/cash',
      params: { mode: 'claim', token },
    });
  }, [status, pending]);

  return null;
}
