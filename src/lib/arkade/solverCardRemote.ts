import type { Card, Network } from '@arkade-os/solver-discovery';
import { sharedTransportCards } from './solverDiscovery';

export type CardRendezvous = {
  pubkey: string;
  relays: string[];
};

export type RemoteSolverCard = {
  card: Card;
  createdAt: number;
};

/** Rendezvous Nostr (pubkey + relays) que anuncia una tarjeta, si lo tiene. */
export function getCardRendezvous(card: Card): CardRendezvous | null {
  const pubkey = card.discovery_pubkey;
  const relays = card.transports?.nostr?.relays;
  if (!pubkey || !Array.isArray(relays) || relays.length === 0) return null;
  return { pubkey, relays: [...relays] };
}

const inflight = new Map<string, Promise<RemoteSolverCard | null>>();

/**
 * Consulta la última tarjeta Nostr `kind 38859` publicada por este solver en
 * sus relays, o `null` si no existe. Comparte lecturas concurrentes por solver.
 */
export async function fetchRemoteSolverCard(
  card: Card,
  network: Network
): Promise<RemoteSolverCard | null> {
  const rendezvous = getCardRendezvous(card);
  if (!rendezvous) return null;
  const key = `${network}:${rendezvous.pubkey}`;
  const pending = inflight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<RemoteSolverCard | null> => {
    try {
      const cards = await sharedTransportCards().fetch(
        [
          {
            name: card.name,
            discovery_pubkey: rendezvous.pubkey,
            transports: card.transports,
          },
        ] as never,
        network
      );
      if (!cards || cards.length === 0) return null;
      const match =
        cards.find((entry) => entry.pubkey === rendezvous.pubkey) ?? cards[0];
      if (!match || !match.card || typeof match.card !== 'object') return null;
      return {
        card: match.card as Card,
        createdAt: match.createdAt,
      };
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, task);
  return task;
}
