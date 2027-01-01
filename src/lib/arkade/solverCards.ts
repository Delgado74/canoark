import {
  validateCard,
  type Card,
  type LocalCardInput,
  type Network,
} from '@arkade-os/solver-discovery';
import {
  loadStoredSolverCards,
  replaceStoredSolverCards,
} from '../storage/appData';
import betaSolverCard from './solver-cards/beta-solver.card.json';

/**
 * Tarjetas de solver incluidas en el build.
 *
 * El registro público de mainnet (`solver-registry/bitcoin.json`) se publica con
 * `markets: []` y `solvers: []`: no hay solver Lightning anunciado todavía. El
 * solver que sí atiende mainnet es el de Ark Labs, y su tarjeta viaja dentro de
 * la app (misma que bundlea Arkade Wallet) porque la tarjeta ya trae su propio
 * rendezvous (pubkey + relays Nostr), no una URL que consultar.
 */
export const LOCAL_SOLVER_CARDS: LocalCardInput[] = [
  {
    card: betaSolverCard as unknown as LocalCardInput['card'],
    network: 'bitcoin',
    label: 'beta-solver',
  },
];

/** Clave estable de una tarjeta (misma identidad que Arkade Wallet). */
export function cardIdentity(input: LocalCardInput): string {
  const card = input.card as Card;
  return JSON.stringify([
    input.network ?? 'bitcoin',
    card.discovery_pubkey ?? [input.label ?? `local:${card.name}`, card.name],
  ]);
}

const customCardsByNetwork = new Map<string, LocalCardInput[]>();
const listeners = new Set<() => void>();
let cardsVersion = 0;

function notifyCards(): void {
  cardsVersion += 1;
  listeners.forEach((fn) => fn());
}

/** Tarjetas integradas en el build que aplican a la red de swaps activa. */
export function bundledSolverCards(network: Network): LocalCardInput[] {
  return LOCAL_SOLVER_CARDS.filter((entry) => entry.network === network);
}

/** Tarjetas propias en caché de memoria para la red de swaps activa. */
export function getCustomSolverCards(network: Network): LocalCardInput[] {
  return customCardsByNetwork.get(network) ?? [];
}

/** Todas las tarjetas locales (integradas + propias) para `discovery`. */
export function localSolverCards(network: Network): LocalCardInput[] {
  return [...bundledSolverCards(network), ...getCustomSolverCards(network)];
}

/** Hidrata las tarjetas propias desde `canoark-app.db` (SQLite). */
export async function hydrateCustomSolverCards(
  network: string
): Promise<LocalCardInput[]> {
  const targetNetwork = network as Network;
  try {
    const rows = await loadStoredSolverCards(targetNetwork);
    const valid: LocalCardInput[] = [];
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.cardJson) as Card;
        if (validateCard(parsed).ok) {
          valid.push({
            network: targetNetwork,
            label: row.label || parsed.name,
            card: parsed as LocalCardInput['card'],
          });
        }
      } catch {
        // Ignorar filas dañadas sin bloquear la carga del resto.
      }
    }
    customCardsByNetwork.set(targetNetwork, valid);
    notifyCards();
    return valid;
  } catch {
    return getCustomSolverCards(targetNetwork);
  }
}

async function persistCustomCards(
  network: Network,
  cards: LocalCardInput[]
): Promise<void> {
  customCardsByNetwork.set(network, cards);
  notifyCards();
  await replaceStoredSolverCards(
    network,
    cards.map((entry) => {
      const card = entry.card as Card;
      return {
        cardId: cardIdentity(entry),
        label: entry.label ?? card.name,
        cardJson: JSON.stringify(card),
      };
    })
  );
}

/** Guarda o reemplaza una tarjeta propia de solver tras validarla. */
export async function putCustomSolverCard(
  input: LocalCardInput,
  replacing?: LocalCardInput
): Promise<LocalCardInput[]> {
  const card = input.card as Card;
  const validation = validateCard(card);
  if (!validation.ok) {
    throw new Error(validation.errors.join('; '));
  }
  const network = (input.network ?? 'bitcoin') as Network;
  const normalized: LocalCardInput = {
    network,
    label: input.label ?? card.name,
    card,
  };
  const current = getCustomSolverCards(network);
  const others = current.filter(
    (item) =>
      cardIdentity(item) !== cardIdentity(normalized) &&
      (!replacing || cardIdentity(item) !== cardIdentity(replacing))
  );
  const next = [...others, normalized];
  await persistCustomCards(network, next);
  return next;
}

/** Elimina una tarjeta propia de solver. */
export async function removeCustomSolverCard(
  input: LocalCardInput
): Promise<LocalCardInput[]> {
  const network = (input.network ?? 'bitcoin') as Network;
  const targetId = cardIdentity(input);
  const next = getCustomSolverCards(network).filter(
    (item) => cardIdentity(item) !== targetId
  );
  await persistCustomCards(network, next);
  return next;
}

/** Limpia la caché en memoria (al borrar wallet o en tests). */
export function resetCustomSolverCardsCache(): void {
  customCardsByNetwork.clear();
  notifyCards();
}

export function getSolverCardsVersion(): number {
  return cardsVersion;
}

export function subscribeSolverCards(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
