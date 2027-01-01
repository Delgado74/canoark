import type { ArkTransaction, WalletBalance } from '@arkade-os/sdk';
import {
  detectIncomingPayment,
  incomingTxEventKey,
  mergeReceivedAssets,
  type BalanceBaseline,
} from '../src/lib/arkade/incomingPayments';
import {
  loadSeenIncomingKeys,
  markSeenIncomingKeys,
  wipeAppDatabase,
} from '../src/lib/storage/appData';
import { __initSqlite, __resetDatabases } from './mocks/expoSqlite';

beforeAll(async () => {
  await __initSqlite();
});

const ASSET_USDT =
  'f121ac9b00000000000000000000000000000000000000000000000000000001';

function makeBalance(overrides: Partial<WalletBalance> = {}): WalletBalance {
  const boarding = overrides.boarding ?? {
    confirmed: 0,
    unconfirmed: 0,
    total: 0,
  };
  const settled = overrides.settled ?? 0;
  const preconfirmed = overrides.preconfirmed ?? 0;
  const recoverable = overrides.recoverable ?? 0;
  const total =
    overrides.total ?? boarding.total + settled + preconfirmed + recoverable;
  return {
    boarding,
    settled,
    preconfirmed,
    available: overrides.available ?? settled + preconfirmed,
    recoverable,
    total,
    assets: overrides.assets ?? [],
    availableAssets: overrides.availableAssets ?? overrides.assets ?? [],
    contractLocked: overrides.contractLocked ?? 0,
    pendingSettlement: overrides.pendingSettlement ?? 0,
    reserved: overrides.reserved ?? 0,
    deprecatedSignerLocked: overrides.deprecatedSignerLocked ?? 0,
    unrolled: overrides.unrolled ?? 0,
  } as WalletBalance;
}

function makeTx(
  overrides: Partial<ArkTransaction> & {
    arkTxid?: string;
    boardingTxid?: string;
    commitmentTxid?: string;
  } = {}
): ArkTransaction {
  return {
    type: overrides.type ?? 'RECEIVED',
    amount: overrides.amount ?? 330,
    settled: overrides.settled ?? false,
    createdAt: overrides.createdAt ?? 1_700_000_000_000,
    tag: overrides.tag ?? 'offchain',
    key: overrides.key ?? {
      arkTxid: overrides.arkTxid ?? 'ark-tx-1',
      boardingTxid: overrides.boardingTxid ?? '',
      commitmentTxid: overrides.commitmentTxid ?? '',
    },
    assets: overrides.assets,
  } as ArkTransaction;
}

describe('detectIncomingPayment', () => {
  it('siembra el historial y la línea base en la primera sincronización sin avisar', () => {
    const seen = new Set<string>();
    const tx = makeTx({
      arkTxid: 'tx-old-asset',
      amount: 330,
      assets: [{ assetId: ASSET_USDT, amount: 500n }],
    });
    const balance = makeBalance({
      settled: 1000,
      available: 670,
      assets: [{ assetId: ASSET_USDT, amount: 500n }],
    });

    const result = detectIncomingPayment({
      rawBalance: balance,
      transactions: [tx],
      previous: null,
      seenKeys: seen,
    });

    expect(result.payment).toBeNull();
    expect(result.newlySeenKeys).toEqual(['ark:tx-old-asset']);
    expect(result.nextBaseline.assets.get(ASSET_USDT)).toBe(500n);
  });

  it('NO repite el aviso cuando availableAssets baja a 0 y vuelve a subir por reserva/liquidación', () => {
    const tx = makeTx({
      arkTxid: 'tx-asset-1',
      amount: 330,
      assets: [{ assetId: ASSET_USDT, amount: 1000n }],
    });
    const seen = new Set<string>([incomingTxEventKey(tx)]);

    // Poll 1: activo gastable normalmente.
    const poll1 = detectIncomingPayment({
      rawBalance: makeBalance({
        settled: 1000,
        available: 670,
        assets: [{ assetId: ASSET_USDT, amount: 1000n }],
        availableAssets: [{ assetId: ASSET_USDT, amount: 1000n }],
      }),
      transactions: [tx],
      previous: null,
      seenKeys: seen,
    });

    // Poll 2: VTXO reservado / en intent -> availableAssets = [], pero raw.assets sigue en 1000n.
    const poll2 = detectIncomingPayment({
      rawBalance: makeBalance({
        settled: 1000,
        available: 0,
        reserved: 1000,
        assets: [{ assetId: ASSET_USDT, amount: 1000n }],
        availableAssets: [],
      }),
      transactions: [tx],
      previous: poll1.nextBaseline,
      seenKeys: seen,
    });
    expect(poll2.payment).toBeNull();

    // Poll 3: VTXO vuelve a estar libre -> availableAssets = [1000n] otra vez.
    const poll3 = detectIncomingPayment({
      rawBalance: makeBalance({
        settled: 1000,
        available: 670,
        assets: [{ assetId: ASSET_USDT, amount: 1000n }],
        availableAssets: [{ assetId: ASSET_USDT, amount: 1000n }],
      }),
      transactions: [tx],
      previous: poll2.nextBaseline,
      seenKeys: seen,
    });
    expect(poll3.payment).toBeNull();
  });

  it('NO repite el aviso aunque raw.assets baje temporalmente a 0 (_pendingSpendOutpoints) y vuelva sin tx nueva', () => {
    const tx = makeTx({
      arkTxid: 'tx-asset-1',
      amount: 330,
      assets: [{ assetId: ASSET_USDT, amount: 1000n }],
    });
    const seen = new Set<string>([incomingTxEventKey(tx)]);
    const initial: BalanceBaseline = {
      total: 1000,
      recoverable: 0,
      boarding: 0,
      assets: new Map([[ASSET_USDT, 1000n]]),
    };

    // Poll durante un settle/renovación en vuelo: el SDK filtra _pendingSpendOutpoints.
    const duringFlight = detectIncomingPayment({
      rawBalance: makeBalance({ total: 0, assets: [], availableAssets: [] }),
      transactions: [tx],
      previous: initial,
      seenKeys: seen,
    });
    expect(duringFlight.payment).toBeNull();

    // Siguiente poll 30 s después: vuelve el mismo activo con la misma tx ya vista.
    const afterFlight = detectIncomingPayment({
      rawBalance: makeBalance({
        total: 1000,
        settled: 1000,
        assets: [{ assetId: ASSET_USDT, amount: 1000n }],
      }),
      transactions: [tx],
      previous: duringFlight.nextBaseline,
      seenKeys: seen,
    });
    expect(afterFlight.payment).toBeNull();
  });

  it('avisa exactamente una vez cuando llega una nueva tx RECEIVED con activo', () => {
    const seen = new Set<string>();
    const initial = detectIncomingPayment({
      rawBalance: makeBalance({ settled: 1000 }),
      transactions: [],
      previous: null,
      seenKeys: seen,
    });

    const newTx = makeTx({
      arkTxid: 'tx-new-asset',
      amount: 330,
      assets: [{ assetId: ASSET_USDT, amount: 250n }],
    });

    const arrived = detectIncomingPayment({
      rawBalance: makeBalance({
        settled: 1330,
        assets: [{ assetId: ASSET_USDT, amount: 250n }],
      }),
      transactions: [newTx],
      previous: initial.nextBaseline,
      seenKeys: seen,
    });

    expect(arrived.payment).toEqual({
      sats: 330,
      recoverableSats: 0,
      assets: [{ assetId: ASSET_USDT, amount: 250n }],
    });
    expect(arrived.newlySeenKeys).toEqual(['ark:tx-new-asset']);

    // Marcar como vista y repetir el poll: no vuelve a avisar.
    for (const k of arrived.newlySeenKeys) seen.add(k);
    const repeat = detectIncomingPayment({
      rawBalance: makeBalance({
        settled: 1330,
        assets: [{ assetId: ASSET_USDT, amount: 250n }],
      }),
      transactions: [newTx],
      previous: arrived.nextBaseline,
      seenKeys: seen,
    });
    expect(repeat.payment).toBeNull();
  });

  it('detecta un depósito onchain (boarding) nuevo sin duplicarlo al aparecer después en historial', () => {
    const seen = new Set<string>();
    const initial = detectIncomingPayment({
      rawBalance: makeBalance({ settled: 1000 }),
      transactions: [],
      previous: null,
      seenKeys: seen,
    });

    // Poll 1: UTXO visto en mempool antes de que aparezca en historial.
    const mempool = detectIncomingPayment({
      rawBalance: makeBalance({
        settled: 1000,
        boarding: { confirmed: 0, unconfirmed: 50000, total: 50000 },
      }),
      transactions: [],
      previous: initial.nextBaseline,
      seenKeys: seen,
    });
    expect(mempool.payment).toEqual({
      sats: 50000,
      recoverableSats: 0,
      assets: [],
    });

    // Poll 2: ahora el historial trae la tx boarding, pero el total no cambió.
    const boardingTx = makeTx({
      arkTxid: '',
      boardingTxid: 'btc-tx-1',
      tag: 'boarding',
      amount: 50000,
    });
    const indexed = detectIncomingPayment({
      rawBalance: makeBalance({
        settled: 1000,
        boarding: { confirmed: 50000, unconfirmed: 0, total: 50000 },
      }),
      transactions: [boardingTx],
      previous: mempool.nextBaseline,
      seenKeys: seen,
    });
    expect(indexed.payment).toBeNull();
    expect(indexed.newlySeenKeys).toEqual(['boarding:btc-tx-1']);
  });

  it('cuando falla el historial (transactions = null) no baja el baseline ante caídas transitorias', () => {
    const seen = new Set<string>();
    const initial: BalanceBaseline = {
      total: 1000,
      recoverable: 0,
      boarding: 0,
      assets: new Map([[ASSET_USDT, 500n]]),
    };

    const glitch = detectIncomingPayment({
      rawBalance: makeBalance({ total: 0, assets: [] }),
      transactions: null,
      previous: initial,
      seenKeys: seen,
    });
    expect(glitch.payment).toBeNull();
    expect(glitch.nextBaseline.assets.get(ASSET_USDT)).toBe(500n);

    const recovered = detectIncomingPayment({
      rawBalance: makeBalance({
        total: 1000,
        assets: [{ assetId: ASSET_USDT, amount: 500n }],
      }),
      transactions: null,
      previous: glitch.nextBaseline,
      seenKeys: seen,
    });
    expect(recovered.payment).toBeNull();
  });

  it('combina activos acumulados con mergeReceivedAssets', () => {
    const merged = mergeReceivedAssets(
      [{ assetId: ASSET_USDT, amount: 100n }],
      [{ assetId: ASSET_USDT, amount: 250n }]
    );
    expect(merged).toEqual([{ assetId: ASSET_USDT, amount: 350n }]);
  });
});

describe('seen_incoming_events persistence in appData', () => {
  beforeEach(async () => {
    await wipeAppDatabase();
    __resetDatabases();
  });

  it('persiste y recupera claves vistas y las borra con wipeAppDatabase', async () => {
    expect((await loadSeenIncomingKeys()).size).toBe(0);

    await markSeenIncomingKeys(['ark:tx-1', 'ark:tx-2', 'ark:tx-1']);
    const loaded = await loadSeenIncomingKeys();
    expect(Array.from(loaded).sort()).toEqual(['ark:tx-1', 'ark:tx-2']);

    await wipeAppDatabase();
    expect((await loadSeenIncomingKeys()).size).toBe(0);
  });
});
