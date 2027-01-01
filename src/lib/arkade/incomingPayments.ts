import type { ArkTransaction, WalletBalance } from '@arkade-os/sdk';
import { bareAssetId } from './assetInfo';

/** Activo que llegó con un pago recibido. */
export type ReceivedAssetLine = {
  assetId: string;
  amount: bigint;
};

/**
 * Aviso de fondos entrantes. Se calcula a partir de los saldos poseídos y las
 * transacciones `RECEIVED` no vistas, así que sirve para Arkade (BTC y
 * activos), Lightning y depósitos onchain sin repetirse ante oscilaciones de
 * `availableAssets` ni renovaciones.
 */
export type IncomingPaymentDelta = {
  /** Sats netos que entraron (BTC); 0 si el pago fue sólo de activos. */
  sats: number;
  /** Parte de `sats` que llegó por debajo del dust o barrida (recuperable). */
  recoverableSats: number;
  assets: ReceivedAssetLine[];
};

export type BalanceBaseline = {
  total: number;
  recoverable: number;
  boarding: number;
  assets: Map<string, bigint>;
};

export type DetectIncomingResult = {
  nextBaseline: BalanceBaseline;
  /** Claves de transacciones `RECEIVED` nuevas que deben marcarse como vistas. */
  newlySeenKeys: string[];
  /** Pago entrante a notificar, o `null` si no hubo fondos nuevos. */
  payment: IncomingPaymentDelta | null;
};

/**
 * Clave estable para deduplicar una transacción entrante en `canoark-app.db`.
 * Prioriza los txids reales del SDK; si faltan, construye una huella estable.
 */
export function incomingTxEventKey(tx: ArkTransaction): string {
  if (tx.key.arkTxid) return `ark:${tx.key.arkTxid}`;
  if (tx.key.boardingTxid) return `boarding:${tx.key.boardingTxid}`;
  if (tx.key.commitmentTxid) return `commit:${tx.key.commitmentTxid}`;
  const assetsSig = (tx.assets ?? [])
    .map((asset) => `${bareAssetId(asset.assetId)}:${asset.amount.toString()}`)
    .sort()
    .join(',');
  return `tx:${tx.createdAt}:${tx.amount}:${assetsSig}`;
}

function ownedAssetsMap(balance: WalletBalance): Map<string, bigint> {
  const map = new Map<string, bigint>();
  for (const asset of balance.assets ?? []) {
    if (asset.amount <= 0n) continue;
    const id = bareAssetId(asset.assetId);
    map.set(id, (map.get(id) ?? 0n) + asset.amount);
  }
  return map;
}

/**
 * Crea la línea base a partir de los totales **poseídos** (`raw.total` y
 * `raw.assets`), no de los gastables (`available` / `availableAssets`).
 * Así, una salida virtual que entra temporalmente en reserva, intent o
 * recuperación no hace bajar la línea base.
 */
export function snapshotBaseline(balance: WalletBalance): BalanceBaseline {
  return {
    total: balance.total,
    recoverable: balance.recoverable,
    boarding: balance.boarding.total,
    assets: ownedAssetsMap(balance),
  };
}

/** Une los activos de dos avisos consecutivos. */
export function mergeReceivedAssets(
  a: ReceivedAssetLine[],
  b: ReceivedAssetLine[]
): ReceivedAssetLine[] {
  const merged = new Map(a.map((line) => [line.assetId, line.amount] as const));
  for (const line of b) {
    merged.set(line.assetId, (merged.get(line.assetId) ?? 0n) + line.amount);
  }
  return Array.from(merged, ([assetId, amount]) => ({ assetId, amount }));
}

/**
 * Evalúa si llegaron fondos nuevos comparando `rawBalance` y `transactions`
 * contra la línea base anterior y el conjunto de transacciones ya vistas.
 *
 * Reglas clave:
 * - En la primera sincronización (`previous === null`), fija la línea base y
 *   marca silenciosamente todas las transacciones `RECEIVED` ya existentes.
 * - Cuando `transactions` está disponible, los activos entrantes solo se
 *   notifican si corresponden a una transacción `RECEIVED` aún no vista. Esto
 *   impide que una caída temporal por `_pendingSpendOutpoints`, `isReserved`,
 *   `pendingSettlement` o un fallo parcial de sync vuelva a disparar el modal
 *   por una transacción antigua.
 * - Si `transactions === null` (falló la carga de historial), no baja la línea
 *   base ante caídas transitorias para evitar falsos positivos al recuperarse.
 */
export function detectIncomingPayment(params: {
  rawBalance: WalletBalance;
  transactions: ArkTransaction[] | null;
  previous: BalanceBaseline | null;
  seenKeys: ReadonlySet<string>;
}): DetectIncomingResult {
  const { rawBalance, transactions, previous, seenKeys } = params;
  const current = snapshotBaseline(rawBalance);

  const newlySeenKeys: string[] = [];
  const unseenReceived: ArkTransaction[] = [];

  if (transactions !== null) {
    for (const tx of transactions) {
      if (tx.type !== 'RECEIVED') continue;
      const key = incomingTxEventKey(tx);
      if (!seenKeys.has(key)) {
        newlySeenKeys.push(key);
        unseenReceived.push(tx);
      }
    }
  }

  // Primera sincronización tras abrir la app o crear/restaurar wallet:
  // fija la línea base y siembra el historial sin mostrar aviso.
  if (!previous) {
    return {
      nextBaseline: current,
      newlySeenKeys,
      payment: null,
    };
  }

  const deltaTotal = current.total - previous.total;
  const deltaBoarding = current.boarding - previous.boarding;
  const deltaRecoverable = Math.max(0, current.recoverable - previous.recoverable);

  // Camino principal: tenemos historial de transacciones del SDK.
  if (transactions !== null) {
    const incomingAssetMap = new Map<string, bigint>();
    let hasUnseenNonBoarding = false;
    let unseenNonBoardingSats = 0;

    for (const tx of unseenReceived) {
      const txAssets = tx.assets ?? [];
      if (txAssets.length > 0) {
        for (const asset of txAssets) {
          if (asset.amount <= 0n) continue;
          const id = bareAssetId(asset.assetId);
          // En un intercambio por lotes (renovación propia) el total poseído
          // del activo no sube; exigir aumento real evita avisar renovaciones.
          if (tx.tag === 'batch') {
            const before = previous.assets.get(id) ?? 0n;
            const now = current.assets.get(id) ?? 0n;
            if (now <= before) continue;
          }
          incomingAssetMap.set(id, (incomingAssetMap.get(id) ?? 0n) + asset.amount);
        }
      }

      if (tx.tag !== 'boarding') {
        hasUnseenNonBoarding = true;
        if (tx.amount > 0) unseenNonBoardingSats += tx.amount;
      }
    }

    const incomingAssets = Array.from(incomingAssetMap, ([assetId, amount]) => ({
      assetId,
      amount,
    }));

    // Sats entrantes:
    // - Si llegó un depósito onchain nuevo (deltaBoarding > 0), usar deltaTotal.
    // - Si hay transacciones RECEIVED offchain nuevas, usar deltaTotal si subió
    //   (cubre sats de portador y subdust), o la suma de las txs nuevas si hubo
    //   un gasto concurrente en el mismo ciclo.
    // - Si NO hay txs nuevas ni aumento de boarding, ignorar rebotes de saldo
    //   (p. ej. un VTXO que salió de `_pendingSpendOutpoints`).
    let sats = 0;
    if (deltaBoarding > 0 && deltaTotal > 0) {
      sats = deltaTotal;
    } else if (hasUnseenNonBoarding) {
      sats = deltaTotal > 0 ? deltaTotal : unseenNonBoardingSats;
    } else if (unseenReceived.length > 0 && deltaTotal > 0) {
      // Depósito boarding que llegó ya reflejado en historial en el mismo poll.
      sats = deltaTotal;
    }

    const recoverableSats =
      sats > 0 ? Math.min(deltaRecoverable, sats) : 0;

    if (sats <= 0 && incomingAssets.length === 0) {
      return {
        nextBaseline: current,
        newlySeenKeys,
        payment: null,
      };
    }

    return {
      nextBaseline: current,
      newlySeenKeys,
      payment: {
        sats,
        recoverableSats,
        assets: incomingAssets,
      },
    };
  }

  // Fallback defensivo cuando `getTransactionHistory()` falló en este ciclo:
  // no bajar la línea base ante caídas transitorias para no rebotar después, y
  // solo notificar aumentos reales sobre el máximo conocido.
  const mergedAssets = new Map(previous.assets);
  const incomingAssets: ReceivedAssetLine[] = [];
  for (const [assetId, amount] of current.assets) {
    const before = previous.assets.get(assetId) ?? 0n;
    if (amount > before) {
      incomingAssets.push({ assetId, amount: amount - before });
      mergedAssets.set(assetId, amount);
    }
  }

  const sats = deltaTotal > 0 ? deltaTotal : 0;
  const recoverableSats = sats > 0 ? Math.min(deltaRecoverable, sats) : 0;
  const nextBaseline: BalanceBaseline = {
    total: Math.max(previous.total, current.total),
    recoverable: Math.max(previous.recoverable, current.recoverable),
    boarding: Math.max(previous.boarding, current.boarding),
    assets: mergedAssets,
  };

  if (sats <= 0 && incomingAssets.length === 0) {
    return { nextBaseline, newlySeenKeys, payment: null };
  }

  return {
    nextBaseline,
    newlySeenKeys,
    payment: { sats, recoverableSats, assets: incomingAssets },
  };
}
