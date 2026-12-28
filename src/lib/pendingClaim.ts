import { useSyncExternalStore } from 'react';

/**
 * Vale pendiente de reclamar cuando la app se abrió desde un enlace y la
 * billetera aún está bloqueada o sin crear. Se guarda solo en memoria: no
 * sobrevive a un cierre forzado de la app.
 */
let pending: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): string | null {
  return pending;
}

export function setPendingClaim(token: string | null): void {
  const next = token?.trim() || null;
  if (next === pending) return;
  pending = next;
  emit();
}

export function hasPendingClaim(): boolean {
  return pending !== null;
}

/** Devuelve el vale pendiente y lo consume; solo la primera llamada lo recibe. */
export function consumePendingClaim(): string | null {
  if (!pending) return null;
  const token = pending;
  pending = null;
  emit();
  return token;
}

export function usePendingClaim(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
