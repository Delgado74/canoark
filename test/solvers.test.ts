import type { DiscoveredMarket, LocalCardInput } from '@arkade-os/solver-discovery';
import betaSolverCard from '../src/lib/arkade/solver-cards/beta-solver.card.json';
import {
  bundledSolverCards,
  cardIdentity,
  getCustomSolverCards,
  hydrateCustomSolverCards,
  localSolverCards,
  putCustomSolverCard,
  removeCustomSolverCard,
  resetCustomSolverCardsCache,
} from '../src/lib/arkade/solverCards';
import { getCardRendezvous } from '../src/lib/arkade/solverCardRemote';
import {
  effectiveSolverRouting,
  enableSolverGlobally,
  hydrateSolverRouting,
  isSolverCardEnabled,
  isSolverGloballyEnabled,
  readSolverRouting,
  resetSolverRoutingCache,
  saveSolverCardEnabled,
  saveSolverRouting,
} from '../src/lib/arkade/solverRouting';
import { wipeAppDatabase } from '../src/lib/storage/appData';
import { __initSqlite, __resetDatabases } from './mocks/expoSqlite';

beforeAll(async () => {
  await __initSqlite();
});

beforeEach(async () => {
  await wipeAppDatabase();
  __resetDatabases();
  resetCustomSolverCardsCache();
  resetSolverRoutingCache();
});

const SAMPLE_CARD = {
  ...betaSolverCard,
  name: 'custom-solver',
  discovery_pubkey: 'a'.repeat(64),
  transports: {
    nostr: {
      relays: ['wss://relay.example.com'],
    },
  },
};

describe('tarjetas propias de solver y persistencia SQLite', () => {
  it('valida, guarda, hidrata, edita y elimina una tarjeta propia', async () => {
    expect(getCustomSolverCards('mutinynet')).toHaveLength(0);

    const input: LocalCardInput = {
      network: 'mutinynet',
      label: SAMPLE_CARD.name,
      card: SAMPLE_CARD as unknown as LocalCardInput['card'],
    };

    await putCustomSolverCard(input);
    expect(getCustomSolverCards('mutinynet')).toHaveLength(1);
    expect(localSolverCards('mutinynet')).toHaveLength(1);

    // Simular reinicio de proceso: limpiar caché y rehidratar desde SQLite.
    resetCustomSolverCardsCache();
    expect(getCustomSolverCards('mutinynet')).toHaveLength(0);

    const hydrated = await hydrateCustomSolverCards('mutinynet');
    expect(hydrated).toHaveLength(1);
    expect(hydrated[0].label).toBe('custom-solver');

    // Editar renombrando no debe dejar duplicados.
    const renamed: LocalCardInput = {
      network: 'mutinynet',
      label: 'renamed-solver',
      card: {
        ...SAMPLE_CARD,
        name: 'renamed-solver',
      } as unknown as LocalCardInput['card'],
    };
    await putCustomSolverCard(renamed, hydrated[0]);
    expect(getCustomSolverCards('mutinynet')).toHaveLength(1);
    expect(getCustomSolverCards('mutinynet')[0].label).toBe('renamed-solver');

    // Eliminar tarjeta propia.
    await removeCustomSolverCard(renamed);
    expect(getCustomSolverCards('mutinynet')).toHaveLength(0);
  });

  it('rechaza tarjetas inválidas con error de validación', async () => {
    await expect(
      putCustomSolverCard({
        network: 'mutinynet',
        label: 'bad',
        card: { invalid: true } as unknown as LocalCardInput['card'],
      })
    ).rejects.toThrow();
  });

  it('extrae el rendezvous Nostr solo cuando la tarjeta anuncia pubkey y relays', () => {
    expect(getCardRendezvous(SAMPLE_CARD as never)).toEqual({
      pubkey: 'a'.repeat(64),
      relays: ['wss://relay.example.com'],
    });
    expect(getCardRendezvous({ name: 'no-relays' } as never)).toBeNull();
    expect(bundledSolverCards('bitcoin')).toHaveLength(1);
    expect(cardIdentity(bundledSolverCards('bitcoin')[0])).toContain('bitcoin');
  });
});

describe('prioridad y pausa de solvers', () => {
  it('persiste pausas globales de tarjetas y prioridad por dirección', async () => {
    const input: LocalCardInput = {
      network: 'mutinynet',
      label: SAMPLE_CARD.name,
      card: SAMPLE_CARD as unknown as LocalCardInput['card'],
    };

    expect(isSolverCardEnabled(input)).toBe(true);
    await saveSolverCardEnabled(input, false);
    expect(isSolverCardEnabled(input)).toBe(false);

    const market = {
      solver: SAMPLE_CARD.name,
      source: SAMPLE_CARD.name,
      sourceType: 'local',
      discovery_pubkey: SAMPLE_CARD.discovery_pubkey,
    } as DiscoveredMarket;

    expect(isSolverGloballyEnabled(market, 'mutinynet')).toBe(false);

    await saveSolverRouting('mutinynet', 'dir:btc-ln', {
      mode: 'cost',
      preferFirst: 'solver-a',
      priority: ['solver-a', 'solver-b'],
    });

    // Rehidratar desde SQLite.
    resetSolverRoutingCache();
    await hydrateSolverRouting('mutinynet');

    expect(isSolverCardEnabled(input)).toBe(false);
    expect(readSolverRouting('mutinynet', 'dir:btc-ln')).toEqual({
      mode: 'cost',
      preferFirst: 'solver-a',
      priority: ['solver-a', 'solver-b'],
    });

    const effective = effectiveSolverRouting('mutinynet', 'dir:btc-ln', [
      { card: market },
    ]);
    expect(effective.disabled?.length).toBe(1);

    await enableSolverGlobally(market, 'mutinynet');
    expect(isSolverGloballyEnabled(market, 'mutinynet')).toBe(true);
  });
});
