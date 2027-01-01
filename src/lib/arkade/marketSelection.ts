import type { SwapPolicy } from '@arkade-os/swap';
import {
  orderSolverMarkets,
  solverDirectionKey,
  type DiscoveredMarket,
  type Side,
} from '@arkade-os/solver-discovery';
import { ACTIVE_NETWORK } from '../../constants/network';
import {
  effectiveSolverRouting,
  isSolverGloballyEnabled,
} from './solverRouting';

/**
 * Elige qué tarjeta del registro cotiza un swap.
 *
 * Respeta las tarjetas pausadas y las preferencias de prioridad configuradas
 * en Configuración → Avanzado → Solvers. Si el usuario no configuró prioridad
 * explícita para la dirección, prefiere los mercados de feed sobre los RFQ
 * (en Mutinynet `ln-solver-mutinynet` responde `unsupported_pair` para USDT).
 */
type PreferredMarket = { key: string; solver: string };

let preferred: PreferredMarket | null = null;

/** Fija la tarjeta que debe cotizar, la que el usuario acaba de leer en pantalla. */
export function setPreferredSwapMarket(
  market: { key: string; solver: string } | null | undefined
): void {
  preferred = market ? { key: market.key, solver: market.solver } : null;
}

export function clearPreferredSwapMarket(): void {
  preferred = null;
}

const isSide = (value: unknown): value is Side =>
  value === 'base' || value === 'quote';

export const selectSwapMarket: NonNullable<SwapPolicy['selectMarket']> =
  candidates => {
    if (candidates.length === 0) return undefined;

    const network = ACTIVE_NETWORK.swapNetwork;
    const active = candidates.filter(candidate =>
      isSolverGloballyEnabled(
        candidate.card as DiscoveredMarket,
        network
      )
    );
    if (active.length === 0) return undefined;

    if (preferred) {
      // `key` identifica el par, no la tarjeta: dos solvers que publican el
      // mismo par comparten clave. El solver es lo que las distingue.
      const chosen = active.find(
        candidate =>
          candidate.key === preferred?.key &&
          candidate.card.solver === preferred?.solver
      );
      if (chosen) return chosen;
    }

    const first = active[0];
    const firstCard = first.card as Partial<DiscoveredMarket>;
    if (firstCard.base_asset && firstCard.quote_asset && isSide(first.give)) {
      const direction = solverDirectionKey(
        firstCard as DiscoveredMarket,
        first.give,
        network
      );
      const prefs = effectiveSolverRouting(
        network,
        direction,
        active.map(entry => ({ card: entry.card as DiscoveredMarket }))
      );
      const hasCustomRouting = Boolean(
        prefs.preferFirst ||
          prefs.mode === 'cost' ||
          (prefs.priority && prefs.priority.length > 0) ||
          (prefs.disabled && prefs.disabled.length > 0)
      );
      if (hasCustomRouting) {
        const ordered = orderSolverMarkets(
          active.map(entry => ({
            card: entry.card as DiscoveredMarket,
            give: entry.give as Side,
            entry,
          })),
          { network, preferences: prefs }
        );
        return ordered[0]?.entry;
      }
    }

    return (
      active.find(candidate => candidate.backend === 'feed') ?? active[0]
    );
  };
