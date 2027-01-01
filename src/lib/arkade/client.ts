import {
  EsploraProvider,
  OnchainWallet,
  RestDelegateProvider,
  Wallet,
  type IVtxoManager,
  type NetworkName } from
'@arkade-os/sdk';
import {
  ExpoIndexerProvider,
  ExpoOperatorProvider } from
'@arkade-os/sdk/adapters/expo';
import { createSwapClient, type SwapClient } from '@arkade-os/swap';
import { corridorRecordStore } from '@arkade-os/swap/advanced';
import { ACTIVE_NETWORK, type NetworkConfig } from '../../constants/network';
import { openStorage, type AppStorage } from '../storage/sqlite';
import { identityFromMnemonic } from './identity';
import { selectSwapMarket } from './marketSelection';
import { hydrateCustomSolverCards } from './solverCards';
import { solverDiscoveryOptions } from './solverDiscovery';
import { hydrateSolverRouting } from './solverRouting';
import type { WalletMode } from './walletMode';import { t } from "../i18n";

export type ArkadeSession = {
  wallet: Wallet;
  swaps: SwapClient;
  storage: AppStorage;
  /**
   * Wallet onchain derivada de la misma semilla. No es la dirección de
   * boarding: su P2TR es la que paga las comisiones de una salida unilateral.
   */
  onchainWallet: OnchainWallet;
  /**
   * Manager de liquidación. Su construcción arranca el poll que convierte los
   * depósitos onchain (boarding) en saldo Arkade y renueva las salidas virtuales.
   */
  vtxoManager: IVtxoManager;
};

let session: ArkadeSession | null = null;
let sessionGeneration = 0;
let openingSession: Promise<ArkadeSession> | null = null;

/**
 * TXID del claim L1 de un swap onchain, cuando el drive ya lo difundió.
 *
 * El swap recién aceptado no tiene TXID: el solver financia el HTLC y nuestra
 * transacción de claim es la que paga al destinatario. La pantalla de éxito lo
 * lee del registro para poder enlazar al explorador.
 */
export async function onchainSwapClaimTxid(
rfqId: string)
: Promise<string | undefined> {
  if (!session) return undefined;
  try {
    const records = corridorRecordStore(session.storage.swapRepository);
    const record = await records.getRfqSwap(rfqId);
    const profile = record?.profile as Record<string, unknown> | undefined;
    return typeof profile?.claimTxid === 'string' ?
    profile.claimTxid :
    undefined;
  } catch {
    return undefined;
  }
}

/**
 * Fronteras de red sustituibles solo por los tests de integración. La app
 * siempre usa `ACTIVE_NETWORK` (inlineado al compilar); el regtest de CI necesita
 * apuntar los mismos providers a localhost sin reconstruir el bundle.
 */
export type ArkadeSessionOverrides = Partial<
  Pick<
    NetworkConfig,
    'operatorUrl' | 'indexerUrl' | 'esploraUrl' | 'delegateUrl' | 'solverRegistryUrl'>> &

{swapNetwork?: NetworkName;};

/**
 * Abre la wallet de Arkade y el swap client. Una sola instancia por proceso:
 * el swap client reclama y reembolsa swaps solo mientras sigue vivo.
 */
export async function openArkadeSession(
mnemonic: string,
walletMode: WalletMode = 'static',
overrides: ArkadeSessionOverrides = {})
: Promise<ArkadeSession> {
  const previousOpening = openingSession;
  const gen = ++sessionGeneration;
  if (previousOpening) {
    await previousOpening.catch(() => undefined);
  }
  await closeCurrentSession();
  if (gen !== sessionGeneration) {
    throw new Error(t("La billetera está bloqueada."));
  }

  const opening = (async (): Promise<ArkadeSession> => {
    const network = { ...ACTIVE_NETWORK, ...overrides };
    const storage = openStorage();
    let wallet: Wallet | null = null;
    let swaps: SwapClient | null = null;

    const cleanup = async () => {
      await swaps?.[Symbol.asyncDispose]().catch(() => undefined);
      await wallet?.dispose().catch(() => undefined);
      await storage.close().catch(() => undefined);
    };

    try {
      await Promise.all([
        hydrateCustomSolverCards(network.swapNetwork),
        hydrateSolverRouting(network.swapNetwork),
      ]);
      const onchainProvider = new EsploraProvider(network.esploraUrl);

      wallet = await Wallet.create({
        identity: identityFromMnemonic(mnemonic),
        // En Expo no hay EventSource: estos providers usan expo/fetch para SSE.
        operatorProvider: new ExpoOperatorProvider(network.operatorUrl),
        indexerProvider: new ExpoIndexerProvider(network.indexerUrl),
        // Sin un onchain provider explícito, los depósitos al boarding dependen
        // del Esplora por defecto del SDK. Lo fijamos al de la red activa para
        // que getBoardingUtxos() consulte siempre el explorador correcto.
        onchainProvider,
        storage: storage.walletStorage,
        // El modo se elige al crear/restaurar. `hd` rota la dirección de
        // recepción (BIP86) y vigila la ventana anterior; `static` mantiene una
        // única dirección, como las instalaciones antiguas.
        walletMode,
        ...(network.delegateUrl ?
        { delegateProvider: new RestDelegateProvider(network.delegateUrl) } :
        {}),
        // Renueva virtual outputs que expiran dentro de 3 días y barre los
        // depósitos onchain confirmados para convertirlos en saldo Arkade.
        settlementConfig: {
          vtxoThreshold: ACTIVE_NETWORK.vtxoThresholdSeconds,
          boardingUtxoSweep: true,
          pollIntervalMs: 60_000
        }
      });
      if (gen !== sessionGeneration) {
        await cleanup();
        throw new Error(t("La billetera está bloqueada."));
      }

      const createdWallet = wallet;
      // Misma identidad, red Bitcoin real. Esta P2TR es independiente de la
      // dirección de boarding y solo se usa para financiar salidas unilaterales.
      const onchainWallet = await OnchainWallet.create(
        createdWallet.identity,
        network.swapNetwork as NetworkName,
        onchainProvider
      );
      if (gen !== sessionGeneration) {
        await cleanup();
        throw new Error(t("La billetera está bloqueada."));
      }

      swaps = createSwapClient({
        wallet: createdWallet,
        repository: storage.swapRepository,
        // Registro de solvers, tarjetas publicadas por Nostr y tarjetas locales.
        // En mainnet el registro está vacío y Lightning lo aporta la tarjeta del build.
        discovery: solverDiscoveryOptions(
          network as Pick<NetworkConfig, 'swapNetwork' | 'solverRegistryUrl'>
        ),
        // El registro puede publicar varias tarjetas para el mismo par; sin esta
        // política el cliente se queda con la primera y una tarjeta RFQ obsoleta
        // responde `unsupported_pair` aunque el mercado de precio sí cotice.
        policy: { selectMarket: selectSwapMarket },
        corridors: {
          onchain: {
            // Sin esta fuente de cadena el drive no puede ver el HTLC ni
            // reclamarlo. Con `claimFeeRateSatVb` (suelo de relé; el cliente lo
            // sube con la estimación en vivo) el drive construye el claim por
            // defecto del covenant, que cosecha con el operador
            // (`wallet.cosignOnchainTx`) y paga la dirección de destino.
            chain: { provider: onchainProvider },
            claimFeeRateSatVb: 1
          }
        }
      });
      await swaps.ready;
      if (gen !== sessionGeneration) {
        await cleanup();
        throw new Error(t("La billetera está bloqueada."));
      }

      // Igual que Arkade Wallet: obtener el VtxoManager es lo que arranca el
      // ciclo de liquidación. Sin esta llamada `settlementConfig` solo queda
      // guardado y los depósitos onchain nunca se barajan a saldo Arkade.
      const vtxoManager = await wallet.getVtxoManager();
      if (gen !== sessionGeneration) {
        await cleanup();
        throw new Error(t("La billetera está bloqueada."));
      }

      session = { wallet, swaps, storage, onchainWallet, vtxoManager };
      return session;
    } catch (err) {
      await cleanup();
      throw err;
    }
  })();

  openingSession = opening;
  try {
    return await opening;
  } finally {
    if (openingSession === opening) {
      openingSession = null;
    }
  }
}

export function getArkadeSession(): ArkadeSession {
  if (!session) {
    throw new Error(t("La billetera está bloqueada."));
  }
  return session;
}

async function closeCurrentSession(): Promise<void> {
  const current = session;
  session = null;
  if (!current) return;

  await current.swaps[Symbol.asyncDispose]().catch(() => undefined);
  await current.wallet.dispose().catch(() => undefined);
  await current.storage.close().catch(() => undefined);
}

export async function closeArkadeSession(): Promise<void> {
  sessionGeneration += 1;
  const inFlight = openingSession;
  if (inFlight) {
    await inFlight.catch(() => undefined);
  }
  await closeCurrentSession();
}
