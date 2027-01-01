import {
  orderSolverMarkets,
  solverDirectionKey,
  solverId,
  type Card,
  type DiscoveredMarket,
  type LocalCardInput,
  type Side,
  type SolverRoutingPreferences,
} from '@arkade-os/solver-discovery';
import {
  loadStoredSolverRouting,
  saveStoredSolverRoutingEntry,
} from '../storage/appData';

const DISABLED_CARDS_SCOPE = '__disabled_cards__';

const routingCache = new Map<string, Record<string, unknown>>();
const listeners = new Set<() => void>();
let routingVersion = 0;

function notifyRouting(): void {
  routingVersion += 1;
  listeners.forEach((fn) => fn());
}

const cleanIds = (value: unknown): string[] =>
  Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === 'string' && Boolean(id)))]
    : [];

const cleanPrefs = (value: unknown): SolverRoutingPreferences => {
  const prefs =
    value && typeof value === 'object'
      ? (value as SolverRoutingPreferences)
      : {};
  const disabled = cleanIds(prefs.disabled);
  return {
    mode: prefs.mode === 'cost' ? 'cost' : 'manual',
    priority: cleanIds(prefs.priority),
    ...(typeof prefs.preferFirst === 'string' && prefs.preferFirst
      ? { preferFirst: prefs.preferFirst }
      : {}),
    ...(disabled.length ? { disabled } : {}),
  };
};

function networkStore(network: string): Record<string, unknown> {
  let store = routingCache.get(network);
  if (!store) {
    store = {};
    routingCache.set(network, store);
  }
  return store;
}

/** Hidrata preferencias de prioridad y tarjetas pausadas desde SQLite. */
export async function hydrateSolverRouting(network: string): Promise<void> {
  try {
    const raw = await loadStoredSolverRouting(network);
    const parsed: Record<string, unknown> = {};
    for (const [scopeKey, json] of Object.entries(raw)) {
      try {
        parsed[scopeKey] = JSON.parse(json);
      } catch {
        // Ignorar entradas corruptas.
      }
    }
    routingCache.set(network, parsed);
    notifyRouting();
  } catch {
    // Mantener caché actual si SQLite no está disponible.
  }
}

export function readSolverRouting(
  network: string,
  direction: string
): SolverRoutingPreferences {
  return cleanPrefs(networkStore(network)[direction]);
}

export async function saveSolverRouting(
  network: string,
  direction: string,
  prefs: SolverRoutingPreferences
): Promise<void> {
  const normalized = cleanPrefs(prefs);
  networkStore(network)[direction] = normalized;
  notifyRouting();
  await saveStoredSolverRoutingEntry(
    network,
    direction,
    JSON.stringify(normalized)
  );
}

const cardPreferenceId = (
  network: string,
  card: Pick<Card, 'name' | 'discovery_pubkey'>,
  source: string
): string =>
  JSON.stringify([
    network,
    card.discovery_pubkey?.toLowerCase() ?? [source, card.name],
  ]);

const inputPreferenceId = (input: LocalCardInput): string => {
  const card = input.card as Card;
  return cardPreferenceId(
    input.network ?? 'bitcoin',
    card,
    input.label ?? `local:${card.name}`
  );
};

function readDisabledCards(network: string): string[] {
  const scope = networkStore(network)[DISABLED_CARDS_SCOPE];
  return cleanIds(
    scope && typeof scope === 'object'
      ? (scope as { disabledCards?: unknown }).disabledCards
      : []
  );
}

export function isSolverCardEnabled(input: LocalCardInput): boolean {
  const network = input.network ?? 'bitcoin';
  return !readDisabledCards(network).includes(inputPreferenceId(input));
}

async function saveCardEnabled(
  network: string,
  id: string,
  enabled: boolean
): Promise<void> {
  const disabledCards = readDisabledCards(network).filter(
    (value) => value !== id
  );
  if (!enabled) disabledCards.push(id);
  const payload = { disabledCards };
  networkStore(network)[DISABLED_CARDS_SCOPE] = payload;
  notifyRouting();
  await saveStoredSolverRoutingEntry(
    network,
    DISABLED_CARDS_SCOPE,
    JSON.stringify(payload)
  );
}

export async function saveSolverCardEnabled(
  input: LocalCardInput,
  enabled: boolean
): Promise<void> {
  await saveCardEnabled(
    input.network ?? 'bitcoin',
    inputPreferenceId(input),
    enabled
  );
}

const marketCardPreferenceId = (
  card: Pick<DiscoveredMarket, 'solver' | 'source' | 'sourceType' | 'discovery_pubkey'>,
  network: string
): string | undefined =>
  card.discovery_pubkey || card.sourceType === 'local'
    ? cardPreferenceId(
        network,
        { name: card.solver, discovery_pubkey: card.discovery_pubkey },
        card.source
      )
    : undefined;

export function isSolverGloballyEnabled(
  card: Pick<DiscoveredMarket, 'solver' | 'source' | 'sourceType' | 'discovery_pubkey'>,
  network: string
): boolean {
  const id = marketCardPreferenceId(card, network);
  return id === undefined || !readDisabledCards(network).includes(id);
}

export async function enableSolverGlobally(
  card: Pick<DiscoveredMarket, 'solver' | 'source' | 'sourceType' | 'discovery_pubkey'>,
  network: string
): Promise<void> {
  const id = marketCardPreferenceId(card, network);
  if (id !== undefined) {
    await saveCardEnabled(network, id, true);
  }
}

export function effectiveSolverRouting(
  network: string,
  direction: string,
  candidates: readonly { card: DiscoveredMarket }[]
): SolverRoutingPreferences {
  const preferences = readSolverRouting(network, direction);
  const disabledCards = new Set(readDisabledCards(network));
  const disabled = new Set(preferences.disabled);
  for (const { card } of candidates) {
    const id = marketCardPreferenceId(card, network);
    if (id !== undefined && disabledCards.has(id)) {
      disabled.add(solverId(card, network));
    }
  }
  return disabled.size ? { ...preferences, disabled: [...disabled] } : preferences;
}

export function isSolverEnabledForDirection(
  card: DiscoveredMarket,
  give: Side,
  network: string
): boolean {
  return (
    orderSolverMarkets([{ card, give }], {
      network,
      preferences: effectiveSolverRouting(
        network,
        solverDirectionKey(card, give, network),
        [{ card }]
      ),
    }).length > 0
  );
}

/** Limpia la caché en memoria (tests / borrado de wallet). */
export function resetSolverRoutingCache(): void {
  routingCache.clear();
  notifyRouting();
}

export function getSolverRoutingVersion(): number {
  return routingVersion;
}

export function subscribeSolverRouting(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
