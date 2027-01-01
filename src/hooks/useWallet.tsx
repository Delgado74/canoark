import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode } from
'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { PayResult } from '@arkade-os/swap';
import {
  ArkAddress,
  ArkNote,
  Estimator,
  readArkadeCash,
  VtxoScript,
  hasBoardingTxExpired,
  type ArkadeCashClaimResult,
  type ArkadeCashStatusReport,
  type ArkTransaction,
  type ExecutorEvent,
  type ExitQuote,
  type ExtendedCoin,
  type NormalizedExtendedVirtualCoin,
  type RelativeTimelock,
  type WalletBalance } from
'@arkade-os/sdk';
import { ACTIVE_NETWORK, type NetworkConfig } from '../constants/network';
import type { BalanceView, CoinView } from '../types/wallet';
import { usePreferences } from './usePreferences';
import {
  closeArkadeSession,
  getArkadeSession,
  openArkadeSession,
  type ArkadeSession } from
'../lib/arkade/client';
import {
  canUseBiometrics,
  changeWalletPassphrase,
  clearSessionLease,
  createWalletSecrets,
  deleteWalletSecrets,
  disableSavedPassphrase,
  getSavedPassphraseMode,
  hasStoredWallet,
  isValidMnemonic,
  loadWalletMnemonicWithBiometrics,
  loadWalletMnemonicWithPassphrase,
  loadWalletMnemonicWithSavedPassphrase,
  normalizeMnemonic,
  resumeSessionLease,
  savePassphraseForUnlock,
  saveSessionLease,
  type ChangePassphraseResult,
  type CreateWalletResult,
  type SavedPassphraseMode } from
'../lib/arkade/identity';
import {
  forgetLnurlSecrets,
  hasPendingSwaps,
  isArkadeAddress,
  isOnchainAddress,
  payThroughSolver,
  receiveExactForLnurl,
  receiveLightning,
  watchSwap } from
'../lib/arkade/lightning';
import {
  consolidateVtxos as consolidateWalletVtxos,
  planVtxoConsolidation,
  quoteCollaborativeExit,
  sendCollaborativeExit,
  type CollaborativeExitPlan,
  type ConsolidationPlan } from
'../lib/arkade/offboard';
import {
  estimateExit,
  executeExitPackage as runExitPackage,
  prepareExit } from
'../lib/arkade/exit';
import {
  closeAppDatabase,
  deleteExitPackage as deleteStoredExitPackage,
  listExitPackages as listStoredExitPackages,
  saveExitPackage,
  type StoredExitPackage } from
'../lib/storage/appData';
import { bareAssetId } from '../lib/arkade/assetInfo';
import { wipeStorageDatabases } from '../lib/storage/sqlite';
import {
  clearWalletMode,
  loadWalletMode,
  saveWalletMode,
  type WalletMode } from
'../lib/arkade/walletMode';
import { errorMessage, formatSats } from '../lib/format';import { t } from "../lib/i18n";

export type WalletStatus = 'loading' | 'empty' | 'locked' | 'unlocked';

export type SendOutcome =
{kind: 'arkade';txid: string;} |
{
  kind: 'onchain';
  txid: string;
  feeSats: number;
  changeSats: number;
} |
PayResult;

/** Activo que llegó con un pago recibido. */
export type ReceivedAssetLine = {assetId: string;amount: bigint;};

/**
 * Aviso de fondos entrantes. Se calcula comparando el saldo anterior con el
 * nuevo, así que sirve igual para Arkade, Lightning y depósitos onchain.
 */
export type ReceivedPayment = {
  /** Sats netos que entraron (BTC); 0 si el pago fue sólo de activos. */
  sats: number;
  /** Parte de `sats` que llegó por debajo del dust o barrida (recuperable). */
  recoverableSats: number;
  assets: ReceivedAssetLine[];
  /** Momento de la detección, en ms. */
  at: number;
};

type WalletContextValue = {
  status: WalletStatus;
  busy: boolean;
  refreshing: boolean;
  error: string | null;
  /** Aviso no destructivo si la sincronización automática falla repetidamente. */
  syncError: string | null;
  /** El saldo se actualizó, pero falló historial o el detalle de salidas. */
  syncWarning: string | null;
  balance: BalanceView | null;
  address: string | null;
  boardingAddress: string | null;
  /** Todas las direcciones de boarding vigiladas (actual + históricas). */
  boardingAddresses: string[];
  history: ArkTransaction[];
  /** Virtual outputs y UTXOs de boarding, con vencimiento y estado. */
  coins: CoinView[];
  coinsLoaded: boolean;
  network: NetworkConfig;
  /** Estrategia de direcciones de recepción (estática o HD). */
  walletMode: WalletMode;
  /**
   * Guarda el modo para la próxima apertura de sesión. Cambiarlo no mueve
   * fondos: las direcciones anteriores siguen siendo gastables.
   */
  setWalletMode: (mode: WalletMode) => Promise<void>;
  /** true si este dispositivo puede usar biometría con SecureStore (Class 3). */
  biometricAvailable: boolean;
  /** true si la wallet guardada tiene desbloqueo biométrico configurado. */
  biometricEnabled: boolean;
  /** Cómo está guardada la contraseña para desbloqueo rápido. */
  savedPassphraseMode: SavedPassphraseMode;
  clearError: () => void;
  createWallet: (input: {
    mnemonic: string;
    passphrase: string;
    useBiometrics?: boolean;
    walletMode?: WalletMode;
  }) => Promise<CreateWalletResult>;
  unlock: (options?: {
    passphrase?: string;
    useBiometrics?: boolean;
    /** Usa la contraseña guardada en el dispositivo (modo `device`). */
    useSavedPassphrase?: boolean;
    /** Tras verificar la contraseña escrita, guárdala para desbloquear sin escribirla. */
    savePassphrase?: boolean;
  }) => Promise<void>;
  /** Guarda la contraseña (verificada) para desbloquear sin escribirla. */
  savePassphrase: (
  passphrase: string,
  options?: {useBiometrics?: boolean;})
  => Promise<SavedPassphraseMode>;
  /** Olvida la contraseña guardada. */
  forgetSavedPassphrase: () => Promise<void>;
  lock: () => Promise<void>;
  wipe: () => Promise<void>;
  refresh: () => Promise<void>;
  sendPayment: (
  destination: string,
  amountSats: number,
  maxFeeSats: number)
  => Promise<SendOutcome>;
  /**
   * Envía unidades de un activo Arkade a otra dirección Arkade. El activo
   * viaja en una salida virtual que lleva además los sats de portador (dust)
   * que exige el operador; los elige el SDK.
   */
  sendAsset: (params: {
    assetId: string;
    amount: bigint;
    address: string;
  }) => Promise<{txid: string;}>;
  createInvoice: (amountSats: number) => Promise<{
    id: string;
    invoice: string;
  }>;
  /**
   * Crea una factura BOLT11 por el importe exacto (usando `quote` con
   * `amountOn: 'give'` + `accept`), necesaria para cobros LNURL-withdraw.
   */
  createExactInvoice: (
    amountSats: number,
    maxFeeSats?: number
  ) => Promise<{
    id: string;
    invoice: string;
  }>;
  watchOutcome: (
  swapId: string,
  onOutcome: (outcome: string) => void)
  => () => void;
  /** Solo disponible con la billetera desbloqueada. */
  revealMnemonic: () => string | null;
  /** Recarga los coins (salidas virtuales + outputs onchain de boarding) bajo demanda. */
  loadCoins: () => Promise<CoinView[]>;
  /** Canjea una o varias notas Ark separadas por espacios. */
  redeemNotes: (note: string) => Promise<void>;
  /** Dust del operador: por debajo las salidas no son gastables sueltas. */
  cashDustSats: number;
  /**
   * Crea un vale por `amountSats` y devuelve el token bearer
   * (`arkadecash1…` / `tarkadecash1…`). Quien lo tenga puede reclamarlo.
   */
  createCash: (amountSats: number) => Promise<string>;
  /**
   * Lee el estado real de un vale en el operador/indexer activos
   * (`available`, `claimed`, `recovering`, `expired`, `exited`, `unissued`).
   */
  readCashStatus: (cashString: string) => Promise<ArkadeCashStatusReport>;
  /**
   * Reclama un vale: barre lo gastable al saldo y devuelve lo que quedó
   * en recuperación o sin reclamar.
   */
  claimCash: (cashString: string) => Promise<ArkadeCashClaimResult>;
  /** Actualiza el modo de direcciones y fuerza una sesión nueva. */
  applyWalletMode: (mode: WalletMode) => Promise<void>;
  /**
   * Convierte los depósitos onchain confirmados en saldo Arkade sin esperar
   * al ciclo automático del SDK. Devuelve los sats liquidados.
   */
  settleBoarding: () => Promise<number>;
  /**
   * Cambia la contraseña que cifra la semilla en este dispositivo. Si
   * `savePassphrase` es true, actualiza también la contraseña guardada.
   */
  changePassphrase: (
  currentPassphrase: string,
  nextPassphrase: string,
  savePassphrase: boolean)
  => Promise<ChangePassphraseResult>;
  /** Cotiza una salida onchain sin aplicar el techo de comisión. */
  quoteOnchainSend: (
  destination: string,
  amountSats: number)
  => Promise<CollaborativeExitPlan>;
  /** Dirección P2TR de la misma semilla que paga los fees de una salida unilateral. */
  getExitWallet: () => Promise<{address: string;balanceSats: number;}>;
  /** Cotiza el unroll + sweep de todas las salidas virtuales gastables. */
  estimateUnilateralExit: (sweepAddress?: string) => Promise<ExitQuote>;
  /** Prefirma el paquete de salida y lo guarda en este dispositivo. */
  prepareUnilateralExit: (sweepAddress?: string) => Promise<StoredExitPackage>;
  listExitPackages: () => Promise<StoredExitPackage[]>;
  deleteExitPackage: (id: string) => Promise<void>;
  /** Ejecuta un paquete con el executor sin claves; se puede reanudar. */
  executeExitPackage: (
  stored: StoredExitPackage,
  onEvent?: (event: ExecutorEvent) => void,
  signal?: AbortSignal)
  => Promise<void>;
  quoteVtxoConsolidation: () => Promise<ConsolidationPlan>;
  consolidateVtxos: () => Promise<{
    txid: string;
    feeSats: number;
    outputSats: number;
    inputCount: number;
  }>;
  recoverVtxos: () => Promise<{
    txid: string;
    recoverableSats: bigint;
    subdustSats: bigint;
    vtxoCount: number;
  }>;
  /**
   * Lo que devolvería hoy un batch de recuperación, ya descontadas las
   * comisiones del operador. `0` con saldo recuperable significa que el polvo
   * todavía no cubre el intercambio.
   */
  quoteVtxoRecovery: () => Promise<{
    recoverable: bigint;
    subdust: bigint;
    vtxoCount: number;
    includesSubdust: boolean;
  }>;
  /** Último pago entrante detectado, o `null` si no hay aviso pendiente. */
  receivedPayment: ReceivedPayment | null;
  /** Cierra el aviso de pago recibido. */
  dismissReceivedPayment: () => void;
};

const WalletContext = createContext<WalletContextValue | null>(null);

/** Hex de un script, sin depender de utilidades externas al SDK. */
const toHex = (bytes: Uint8Array): string =>
Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * El timelock de salida más corto del boarding UTXO, que es el que decide si
 * ya venció y por tanto si se puede liquidar o hay que barrerlo. Réplica de
 * `isExpiredUtxo` de Arkade Wallet.
 */
function earliestBoardingTimelock(
utxo: ExtendedCoin)
: RelativeTimelock | undefined {
  let earliest: RelativeTimelock | undefined;
  for (const path of VtxoScript.decode(utxo.tapTree).exitPaths()) {
    earliest = !earliest || path.params.timelock.value < earliest.value ?
    path.params.timelock :
    earliest;
  }
  return earliest;
}

function isBoardingUtxoExpired(utxo: ExtendedCoin): boolean {
  const timelock = earliestBoardingTimelock(utxo);
  return timelock ? hasBoardingTxExpired(utxo, timelock) : false;
}

const OUTPUT_FEE_ROUNDS = 8;

/**
 * Importe de salida que cumple `out + fee(out) = amount`. El operador cobra
 * sobre el importe que recibe, así que restar la comisión del total una sola
 * vez se queda corto. Misma lógica que `outputAfterItsFee` de Arkade Wallet.
 */
function outputAfterItsFee(
estimator: Estimator,
address: string,
amount: number)
: number {
  const script = toHex(ArkAddress.decode(address).pkScript);
  let out = amount;
  for (let round = 0; round < OUTPUT_FEE_ROUNDS; round++) {
    const next =
    amount -
    estimator.evalOffchainOutput({
      amount: BigInt(Math.max(out, 0)),
      script
    }).satoshis;
    if (next === out) return Math.max(out, 0);
    out = next;
  }
  throw new Error(t("La comisión de salida no cuadra para {0} sats.", [amount]));
}

const toBalanceView = (raw: WalletBalance): BalanceView => ({
  available: raw.available,
  settled: raw.settled,
  preconfirmed: raw.preconfirmed,
  recoverable: raw.recoverable,
  boarding: raw.boarding.total,
  boardingConfirmed: raw.boarding.confirmed,
  boardingUnconfirmed: raw.boarding.unconfirmed,
  assets: raw.availableAssets.
  filter((asset) => asset.amount > 0n).
  map((asset) => ({ assetId: asset.assetId, amount: asset.amount }))
});

const vtxoStatus = (vtxo: NormalizedExtendedVirtualCoin): CoinView['status'] => {
  if (vtxo.isSpent) return 'spent';
  if (vtxo.isSwept) return 'swept';
  if (vtxo.isPreconfirmed) return 'preconfirmed';
  if (vtxo.expiresAt && vtxo.expiresAt.getTime() <= Date.now()) {
    return 'recoverable';
  }
  return 'settled';
};

function toCoinViews(
vtxos: NormalizedExtendedVirtualCoin[],
boarding: ExtendedCoin[],
boardingExitDelay: number)
: CoinView[] {
  const virtual = vtxos.map<CoinView>((vtxo) => ({
    id: `vtxo:${vtxo.txid}:${vtxo.vout}`,
    kind: 'vtxo',
    value: vtxo.value,
    txid: vtxo.txid,
    vout: vtxo.vout,
    expiresAt: vtxo.expiresAt ? vtxo.expiresAt.getTime() : null,
    createdAt: vtxo.createdAt ? vtxo.createdAt.getTime() : null,
    status: vtxoStatus(vtxo),
    isSpent: Boolean(vtxo.isSpent),
    isSwept: Boolean(vtxo.isSwept)
  }));

  const onchain = boarding.map<CoinView>((utxo) => ({
    id: `boarding:${utxo.txid}:${utxo.vout}`,
    kind: 'boarding',
    value: utxo.value,
    txid: utxo.txid,
    vout: utxo.vout,
    expiresAt: utxo.status.block_time ?
    (utxo.status.block_time + boardingExitDelay) * 1000 :
    null,
    createdAt: utxo.status.block_time ?
    utxo.status.block_time * 1000 :
    null,
    status: utxo.status.confirmed ? 'settled' : 'unconfirmed',
    isSpent: false,
    isSwept: false
  }));

  return [...virtual, ...onchain].sort((a, b) => b.value - a.value);
}

/**
 * Comparaciones estructurales para el polling: si el operador devuelve los
 * mismos datos, conservar la referencia anterior evita re-renders globales
 * cada 30 s (el contexto de billetera envuelve toda la app).
 */
function sameBalance(a: BalanceView, b: BalanceView): boolean {
  if (
  a.available !== b.available ||
  a.settled !== b.settled ||
  a.preconfirmed !== b.preconfirmed ||
  a.recoverable !== b.recoverable ||
  a.boarding !== b.boarding ||
  a.boardingConfirmed !== b.boardingConfirmed ||
  a.boardingUnconfirmed !== b.boardingUnconfirmed ||
  a.assets.length !== b.assets.length)
  {
    return false;
  }
  for (let i = 0; i < a.assets.length; i++) {
    if (
    a.assets[i].assetId !== b.assets[i].assetId ||
    a.assets[i].amount !== b.assets[i].amount)
    {
      return false;
    }
  }
  return true;
}

function sameCoins(a: CoinView[], b: CoinView[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
    x.id !== y.id ||
    x.kind !== y.kind ||
    x.value !== y.value ||
    x.txid !== y.txid ||
    x.vout !== y.vout ||
    x.expiresAt !== y.expiresAt ||
    x.createdAt !== y.createdAt ||
    x.status !== y.status ||
    x.isSpent !== y.isSpent ||
    x.isSwept !== y.isSwept)
    {
      return false;
    }
  }
  return true;
}

function sameHistory(a: ArkTransaction[], b: ArkTransaction[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
    x.type !== y.type ||
    x.amount !== y.amount ||
    x.settled !== y.settled ||
    x.createdAt !== y.createdAt ||
    x.tag !== y.tag ||
    x.key.arkTxid !== y.key.arkTxid ||
    x.key.boardingTxid !== y.key.boardingTxid ||
    x.key.commitmentTxid !== y.key.commitmentTxid)
    {
      return false;
    }
    const xa = x.assets ?? [];
    const ya = y.assets ?? [];
    if (xa.length !== ya.length) return false;
    for (let j = 0; j < xa.length; j++) {
      if (
      xa[j].assetId !== ya[j].assetId ||
      xa[j].amount !== ya[j].amount)
      {
        return false;
      }
    }
  }
  return true;
}

function sameStrings(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** Cada cuánto se refresca el saldo mientras la app está en primer plano. */
const BALANCE_POLL_MS = 30 * 1000;

/** Espera tras un aviso de fondos para dejar que el indexer actualice su caché. */
const INCOMING_DEBOUNCE_MS = 1200;

/** Une los activos de dos avisos consecutivos. */
function mergeReceivedAssets(
a: ReceivedAssetLine[],
b: ReceivedAssetLine[])
: ReceivedAssetLine[] {
  const merged = new Map(a.map((line) => [line.assetId, line.amount] as const));
  for (const line of b) {
    merged.set(line.assetId, (merged.get(line.assetId) ?? 0n) + line.amount);
  }
  return Array.from(merged, ([assetId, amount]) => ({ assetId, amount }));
}

export function WalletProvider({ children }: {children: ReactNode;}) {
  const { preferences, loaded: preferencesLoaded } = usePreferences();
  const relockAfterMs = preferences.autoLockMinutes * 60 * 1000;
  const relockAfterMsRef = useRef(relockAfterMs);
  relockAfterMsRef.current = relockAfterMs;
  const [status, setStatus] = useState<WalletStatus>('loading');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [balance, setBalance] = useState<BalanceView | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [boardingAddress, setBoardingAddress] = useState<string | null>(null);
  const [boardingAddresses, setBoardingAddresses] = useState<string[]>([]);
  const [history, setHistory] = useState<ArkTransaction[]>([]);
  const [coins, setCoins] = useState<CoinView[]>([]);
  const [coinsLoaded, setCoinsLoaded] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [savedPassphraseMode, setSavedPassphraseMode] =
  useState<SavedPassphraseMode>('none');
  const biometricEnabled = savedPassphraseMode === 'biometric';
  const [biometricAvailable] = useState(() => canUseBiometrics());
  const [walletMode, setWalletModeState] = useState<WalletMode>('static');
  const [cashDustSats, setCashDustSats] = useState(330);
  const [receivedPayment, setReceivedPayment] =
  useState<ReceivedPayment | null>(null);

  const mnemonicRef = useRef<string | null>(null);
  const needsResumeConnectRef = useRef(false);
  const walletModeRef = useRef<WalletMode>('static');
  const statusRef = useRef<WalletStatus>('loading');
  const backgroundAtRef = useRef<number | null>(null);
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState ?? 'active') as AppStateStatus
  );
  const stopIncomingRef = useRef<(() => void) | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncFailuresRef = useRef(0);
  const sessionPromiseRef = useRef<Promise<ArkadeSession> | null>(null);
  /**
   * Nº de la sincronización en curso. Sólo la más reciente puede mover la línea
   * base del saldo: si dos `connect()` se solapan, la respuesta más vieja no
   * debe contar el mismo pago dos veces.
   */
  const connectSeqRef = useRef(0);
  /**
   * Saldo de la última sincronización. Comparar contra él dice si entró dinero
   * sin depender del historial (que puede llegar con retraso) ni del tipo de
   * pago (Arkade, Lightning o depósito onchain).
   */
  const baselineRef = useRef<{
    total: number;
    recoverable: number;
    assets: Map<string, bigint>;
  } | null>(null);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [exists, savedMode, mode] = await Promise.all([
        hasStoredWallet(),
        getSavedPassphraseMode(),
        loadWalletMode()]
        );
        if (cancelled) return;
        walletModeRef.current = mode;
        setWalletModeState(mode);
        setSavedPassphraseMode(savedMode);
        if (!exists) {
          await clearSessionLease();
          setStatus('empty');
          return;
        }
        const resumed = await resumeSessionLease();
        if (cancelled) return;
        if (resumed) {
          mnemonicRef.current = resumed;
          needsResumeConnectRef.current = true;
          statusRef.current = 'unlocked';
          setStatus('unlocked');
          return;
        }
        setStatus('locked');
      } catch (err) {
        if (cancelled) return;
        // Ante un fallo del Keystore, nunca degradar a `empty` para evitar
        // que el usuario cree otra billetera encima de una bóveda existente.
        setError(errorMessage(err));
        setStatus('locked');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const resetState = useCallback(() => {
    setBalance(null);
    setAddress(null);
    setBoardingAddress(null);
    setBoardingAddresses([]);
    setHistory([]);
    setCoins([]);
    setCoinsLoaded(false);
    setSessionReady(false);
    setCashDustSats(330);
    setError(null);
    setSyncError(null);
    setSyncWarning(null);
    syncFailuresRef.current = 0;
    setReceivedPayment(null);
  }, []);

  const ensureSession = useCallback(async () => {
    try {
      return getArkadeSession();
    } catch {
      if (sessionPromiseRef.current) {
        return sessionPromiseRef.current;
      }
      const mnemonic = mnemonicRef.current;
      if (!mnemonic) {
        throw new Error(t("La billetera está bloqueada."));
      }
      const pending = openArkadeSession(mnemonic, walletModeRef.current);
      sessionPromiseRef.current = pending;
      try {
        return await pending;
      } finally {
        if (sessionPromiseRef.current === pending) {
          sessionPromiseRef.current = null;
        }
      }
    }
  }, []);

  const loadCoins = useCallback(async () => {
    const seq = connectSeqRef.current;
    const session = await ensureSession();
    const [vtxos, boarding, info] = await Promise.all([
    session.wallet.getVtxos({ withRecoverable: true }),
    session.wallet.getBoardingUtxos(),
    session.wallet.getOperatorInfo().catch(() => null)]
    );
    const exitDelay = info ? Number(info.boardingExitDelay) : 0;
    const next = toCoinViews(vtxos, boarding, exitDelay);
    if (statusRef.current !== 'unlocked' || seq !== connectSeqRef.current) {
      return next;
    }
    setCoins((previous) => sameCoins(previous, next) ? previous : next);
    setCoinsLoaded(true);
    return next;
  }, [ensureSession]);

  /**
   * Compara el saldo recién leído con el anterior. Un aumento es dinero que
   * acaba de entrar: Arkade, Lightning reclamado o depósito onchain. El primer
   * saldo tras desbloquear sólo fija la línea base, para no avisar de fondos
   * que ya estaban.
   */
  const observeBalance = useCallback((next: BalanceView) => {
    // `boarding` se suma porque un depósito onchain entra ahí antes de
    // liquidarse como saldo Arkade; si sólo mirásemos `available` no avisaría.
    // `recoverable` cubre las salidas virtuales por debajo del dust o barridas:
    // no son gastables y no suman a `available`, pero son dinero recibido.
    const total = next.available + next.boarding + next.recoverable;
    const assets = new Map(
      next.assets.map((asset) => [asset.assetId, asset.amount] as const)
    );
    const previous = baselineRef.current;
    baselineRef.current = { total, recoverable: next.recoverable, assets };
    if (!previous) return;

    const deltaSats = total - previous.total;
    const deltaRecoverable = Math.max(
      0,
      next.recoverable - previous.recoverable
    );
    // Solo atribuir aumento en `recoverable` a un pago recibido si el saldo
    // total también subió (una salida virtual que expira o un cambio subdust
    // sube `recoverable` sin que haya entrado dinero nuevo).
    const incomingRecoverable =
    deltaSats > 0 ? Math.min(deltaRecoverable, deltaSats) : 0;
    const incomingAssets: ReceivedAssetLine[] = [];
    for (const [assetId, amount] of assets) {
      const before = previous.assets.get(assetId) ?? 0n;
      if (amount > before) incomingAssets.push({ assetId, amount: amount - before });
    }

    if (deltaSats <= 0 && incomingAssets.length === 0) return;

    setReceivedPayment((current) => ({
      sats: (current?.sats ?? 0) + Math.max(0, deltaSats),
      recoverableSats: (current?.recoverableSats ?? 0) + incomingRecoverable,
      assets: current ?
      mergeReceivedAssets(current.assets, incomingAssets) :
      incomingAssets,
      at: Date.now()
    }));
  }, []);

  const connect = useCallback(async () => {
    const seq = ++connectSeqRef.current;
    const isStale = () =>
    seq !== connectSeqRef.current || statusRef.current !== 'unlocked';

    const session = await ensureSession();
    if (isStale()) return;

    const [nextAddress, nextBoardingAddress, rawBalance] = await Promise.all([
    session.wallet.getAddress(),
    session.wallet.getBoardingAddress(),
    session.wallet.getBalance()]
    );
    if (isStale()) return;

    const nextBalance = toBalanceView(rawBalance);
    setAddress((previous) => previous === nextAddress ? previous : nextAddress);
    setBoardingAddress((previous) =>
    previous === nextBoardingAddress ? previous : nextBoardingAddress
    );
    setBalance((previous) =>
    previous && sameBalance(previous, nextBalance) ? previous : nextBalance
    );
    setCashDustSats(Number(session.wallet.dustAmount));
    observeBalance(nextBalance);

    // El SDK vigila la dirección actual y las históricas. Mostrarlas permite
    // comprobar depósitos enviados a una dirección anterior (p. ej. tras
    // activar HD o restaurar en otro dispositivo).
    try {
      const watched = await session.wallet.getBoardingAddresses();
      if (isStale()) return;
      const nextAddresses = Array.from(
        new Set([nextBoardingAddress, ...watched])
      );
      setBoardingAddresses((previous) =>
      sameStrings(previous, nextAddresses) ? previous : nextAddresses
      );
    } catch {
      if (isStale()) return;
      setBoardingAddresses((previous) =>
      sameStrings(previous, [nextBoardingAddress]) ?
      previous :
      [nextBoardingAddress]
      );
    }

    let historyFailed = false;
    try {
      const transactions = await session.wallet.getTransactionHistory();
      if (isStale()) return;
      const sorted = [...transactions].sort((a, b) => b.createdAt - a.createdAt);
      setHistory((previous) =>
      sameHistory(previous, sorted) ? previous : sorted
      );
    } catch {
      // El historial es secundario: no debe tumbar la sincronización, pero sí
      // avisar de que puede estar desactualizado.
      historyFailed = true;
    }

    let coinsFailed = false;
    try {
      await loadCoins();
    } catch {
      // El listado de coins es secundario; el saldo ya está actualizado.
      coinsFailed = true;
    }

    if (isStale()) return;
    if (historyFailed && coinsFailed) {
      setSyncWarning(t("El saldo se actualizó, pero no se pudieron cargar el historial ni el detalle de salidas virtuales.")

      );
    } else if (historyFailed) {
      setSyncWarning(t("El saldo se actualizó, pero no se pudo cargar el historial.")

      );
    } else if (coinsFailed) {
      setSyncWarning(t("El saldo se actualizó, pero no se pudo cargar el detalle de salidas virtuales.")

      );
    } else {
      setSyncWarning(null);
    }
    setSessionReady(true);
  }, [ensureSession, loadCoins, observeBalance]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await connect();
      setError(null);
      setSyncError(null);
      syncFailuresRef.current = 0;
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, [connect]);

  /**
   * Sincroniza saldo e historial sin mostrar el spinner de pull-to-refresh.
   * La usan el polling y los avisos del SDK.
   */
  const syncBalance = useCallback(async () => {
    try {
      await connect();
      syncFailuresRef.current = 0;
      setSyncError(null);
    } catch (err) {
      // Un fallo transitorio no debe borrar el saldo ya mostrado; si se repite,
      // avisamos para que el usuario no confíe en un saldo desactualizado.
      syncFailuresRef.current += 1;
      if (syncFailuresRef.current >= 2) {
        setSyncError(errorMessage(err));
      }
    }
  }, [connect]);

  /** Agrupa ráfagas de eventos (p. ej. utxo + vtxo del mismo depósito). */
  const scheduleSync = useCallback(() => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      void syncBalance();
    }, INCOMING_DEBOUNCE_MS);
  }, [syncBalance]);

  const stopIncomingWatcher = useCallback(() => {
    const stop = stopIncomingRef.current;
    stopIncomingRef.current = null;
    stop?.();
  }, []);

  const createWallet = useCallback(
    async ({
      mnemonic,
      passphrase,
      useBiometrics = false,
      walletMode: requestedMode = 'hd'





    }: {mnemonic: string;passphrase: string;useBiometrics?: boolean;walletMode?: WalletMode;}) => {
      const phrase = normalizeMnemonic(mnemonic);
      if (!isValidMnemonic(phrase)) {
        throw new Error(t("La frase de recuperación no es válida."));
      }

      setBusy(true);
      setError(null);
      try {
        // Crear o restaurar es una wallet nueva: el estado persistido (contratos,
        // descriptores HD y swaps) pertenece a otra semilla y no se puede
        // reutilizar. Si no se borra, el SDK hereda descriptores ajenos y falla
        // al firmar preimágenes de swap.
        connectSeqRef.current += 1;
        sessionPromiseRef.current = null;
        stopIncomingWatcher();
        if (syncTimerRef.current) {
          clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        await closeArkadeSession();
        resetState();
        // Semilla distinta: el saldo anterior no sirve de referencia.
        baselineRef.current = null;
        await forgetLnurlSecrets();
        await wipeStorageDatabases();

        // El modo se guarda antes de abrir la sesión porque `Wallet.create`
        // resuelve la estrategia de direcciones al arrancar.
        await saveWalletMode(requestedMode);
        walletModeRef.current = requestedMode;
        setWalletModeState(requestedMode);

        const result = await createWalletSecrets({
          mnemonic: phrase,
          passphrase,
          useBiometrics
        });
        setSavedPassphraseMode(result.savedPassphraseMode);
        mnemonicRef.current = phrase;
        void saveSessionLease(phrase, relockAfterMsRef.current);
        setStatus('unlocked');
        statusRef.current = 'unlocked';

        try {
          await connect();
        } catch (err) {
          // La wallet existe y está desbloqueada; el error es de red.
          setError(t("La billetera se creó, pero no se pudo sincronizar con el operador: {0}", [
          errorMessage(
            err
          )])
          );
        }
        return result;
      } finally {
        setBusy(false);
      }
    },
    [biometricAvailable, connect, resetState, stopIncomingWatcher]
  );

  const unlock = useCallback(
    async ({
      passphrase,
      useBiometrics = false,
      useSavedPassphrase = false,
      savePassphrase: rememberPassphrase = false





    }: {passphrase?: string;useBiometrics?: boolean;useSavedPassphrase?: boolean;savePassphrase?: boolean;} = {}) => {
      setBusy(true);
      setError(null);
      try {
        const mnemonic = useBiometrics ?
        await loadWalletMnemonicWithBiometrics() :
        useSavedPassphrase ?
        await loadWalletMnemonicWithSavedPassphrase() :
        await loadWalletMnemonicWithPassphrase(passphrase ?? '');
        mnemonicRef.current = mnemonic;
        void saveSessionLease(mnemonic, relockAfterMsRef.current);
        setStatus('unlocked');
        statusRef.current = 'unlocked';

        if (rememberPassphrase && !useBiometrics && !useSavedPassphrase) {
          try {
            const mode = await savePassphraseForUnlock(passphrase ?? '', {
              useBiometrics: true
            });
            setSavedPassphraseMode(mode.savedPassphraseMode);
          } catch (err) {
            setError(t("La billetera se desbloqueó, pero no se pudo guardar la contraseña en este dispositivo: {0}", [
            errorMessage(
              err
            )])
            );
          }
        }

        try {
          await connect();
        } catch (err) {
          setError(errorMessage(err));
        }
      } catch (err) {
        setError(errorMessage(err));
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [connect]
  );

  const savePassphrase = useCallback(
    async (
    passphrase: string,
    options?: {useBiometrics?: boolean;})
    : Promise<SavedPassphraseMode> => {
      const result = await savePassphraseForUnlock(passphrase, options);
      setSavedPassphraseMode(result.savedPassphraseMode);
      return result.savedPassphraseMode;
    },
    []
  );

  const forgetSavedPassphrase = useCallback(async () => {
    await disableSavedPassphrase();
    setSavedPassphraseMode('none');
  }, []);

  const lock = useCallback(async () => {
    connectSeqRef.current += 1;
    mnemonicRef.current = null;
    needsResumeConnectRef.current = false;
    statusRef.current = 'locked';
    sessionPromiseRef.current = null;
    stopIncomingWatcher();
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    await clearSessionLease();
    await closeArkadeSession();
    closeAppDatabase();
    resetState();
    setStatus('locked');
  }, [resetState, stopIncomingWatcher]);

  const wipe = useCallback(async () => {
    setBusy(true);
    try {
      connectSeqRef.current += 1;
      mnemonicRef.current = null;
      statusRef.current = 'empty';
      sessionPromiseRef.current = null;
      stopIncomingWatcher();
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      await closeArkadeSession();
      await deleteWalletSecrets();
      await clearWalletMode();
      await forgetLnurlSecrets();
      await wipeStorageDatabases();
      walletModeRef.current = 'static';
      setWalletModeState('static');
      resetState();
      baselineRef.current = null;
      setStatus('empty');
      setSavedPassphraseMode('none');
    } finally {
      setBusy(false);
    }
  }, [resetState, stopIncomingWatcher]);

  const sendPayment = useCallback(
    async (destination: string, amountSats: number, maxFeeSats: number) => {
      const session = await ensureSession();
      const target = destination.trim();
      if (!target) throw new Error(t("Indica un destino."));

      if (isArkadeAddress(target)) {
        if (amountSats <= 0) {
          throw new Error(t("Indica cuántos sats quieres enviar."));
        }
        const txid = await session.wallet.send({
          recipients: [
          { address: target, amount: Math.floor(amountSats) }]

        });
        await refresh();
        return { kind: 'arkade' as const, txid };
      }

      if (isOnchainAddress(target)) {
        // Enviar siempre usa la salida colaborativa del operador: el swap del
        // solver es una operación explícita de la pantalla Swap
        // (BTC → onchain), no una ruta de pago.
        const { txid, feeSats, changeSats } = await sendCollaborativeExit(
          session.wallet,
          target,
          Math.floor(amountSats),
          maxFeeSats
        );
        await refresh();
        return { kind: 'onchain' as const, txid, feeSats, changeSats };
      }

      const result = await payThroughSolver(target, amountSats, maxFeeSats);
      await refresh();
      return result;
    },
    [ensureSession, refresh]
  );

  /**
   * Los activos Arkade se transfieren con `wallet.send` adjuntándolos a un
   * output del destinatario. No hay swap ni solver: es la misma transferencia
   * instantánea que un pago Arkade, con una lista de activos por destinatario.
   */
  const sendAsset = useCallback(
    async (params: {assetId: string;amount: bigint;address: string;}) => {
      const session = await ensureSession();
      const address = params.address.trim();
      const assetId = bareAssetId(params.assetId);

      if (!isArkadeAddress(address)) {
        throw new Error(t("Los activos sólo se pueden enviar a una dirección Arkade (ark1… / tark1…).")

        );
      }
      if (!assetId) throw new Error(t("Indica qué activo quieres enviar."));
      if (params.amount <= 0n) {
        throw new Error(t("Indica una cantidad mayor que cero."));
      }

      const txid = await session.wallet.send({
        recipients: [{ address, assets: [{ assetId, amount: params.amount }] }]
      });
      await refresh();
      return { txid };
    },
    [ensureSession, refresh]
  );

  const createInvoice = useCallback(
    async (amountSats: number) => {
      await ensureSession();
      if (amountSats <= 0) {
        throw new Error(t("Indica cuántos sats quieres recibir."));
      }
      return receiveLightning(amountSats);
    },
    [ensureSession]
  );

  const createExactInvoice = useCallback(
    async (amountSats: number, maxFeeSats = 500) => {
      await ensureSession();
      if (amountSats <= 0) {
        throw new Error(t("Indica cuántos sats quieres recibir."));
      }
      return receiveExactForLnurl(amountSats, maxFeeSats);
    },
    [ensureSession]
  );

  const watchOutcome = useCallback(
    (swapId: string, onOutcome: (outcome: string) => void) =>
    watchSwap(swapId, onOutcome),
    []
  );

  const redeemNotes = useCallback(
    async (note: string) => {
      const session = await ensureSession();
      const raw = note.trim();
      if (!raw) throw new Error(t("Introduce una nota Ark."));
      const inputs = raw.
      split(/\s+/).
      filter(Boolean).
      map((value) => ArkNote.fromString(value));
      if (inputs.length === 0) throw new Error(t("La nota no es válida."));
      const amount = inputs.reduce(
        (total, input) => total + BigInt(input.value),
        0n
      );
      const address = await session.wallet.getAddress();
      await session.wallet.settle({
        inputs,
        outputs: [{ address, amount }]
      });
      await refresh();
    },
    [ensureSession, refresh]
  );

  const createCash = useCallback(
    async (amountSats: number) => {
      const session = await ensureSession();
      if (!Number.isSafeInteger(amountSats) || amountSats <= 0) {
        throw new Error(t("El importe debe ser un número entero positivo de sats."));
      }
      try {
        const cash = await session.wallet.createCash(amountSats);
        await refresh();
        return cash;
      } catch (error) {
        // Si el envío falló después de enviarse, `ArkadeCashCreateError` lleva
        // el token con el que se recuperan los fondos. La pantalla lo muestra.
        await refresh().catch(() => undefined);
        throw error;
      }
    },
    [ensureSession, refresh]
  );

  const readCashStatus = useCallback(
    async (cashString: string) => {
      const session = await ensureSession();
      const raw = cashString.trim();
      if (!raw) throw new Error(t("Introduce un vale."));
      return readArkadeCash(
        raw,
        session.wallet.indexerProvider,
        await session.wallet.getOperatorInfo(),
        session.wallet.onchainProvider
      );
    },
    [ensureSession]
  );

  const claimCash = useCallback(
    async (cashString: string) => {
      const session = await ensureSession();
      const raw = cashString.trim();
      if (!raw) throw new Error(t("Introduce un vale."));
      const result = await session.wallet.claimCash(raw);
      await refresh();
      return result;
    },
    [ensureSession, refresh]
  );

  const applyWalletMode = useCallback(
    async (mode: WalletMode) => {
      connectSeqRef.current += 1;
      sessionPromiseRef.current = null;
      stopIncomingWatcher();
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      await saveWalletMode(mode);
      walletModeRef.current = mode;
      setWalletModeState(mode);
      // Reabre la sesión para que el SDK aplique el nuevo modo de direcciones.
      await closeArkadeSession();
      setSessionReady(false);
      if (statusRef.current === 'unlocked') {
        await connect();
      }
    },
    [connect, stopIncomingWatcher]
  );

  const settleBoarding = useCallback(async () => {
    const session = await ensureSession();
    const [utxos, info] = await Promise.all([
    session.wallet.getBoardingUtxos(),
    session.wallet.getOperatorInfo()]
    );

    // Mismo criterio que Arkade Wallet: solo UTXOs confirmados, no expirados
    // y cuyo fee de entrada no se coma el importe.
    const estimator = new Estimator(info.fees.intentFee ?? {});
    const priced = utxos.
    filter((utxo) => utxo.status.confirmed && !isBoardingUtxoExpired(utxo)).
    map((input) => {
      const fee = estimator.evalOnchainInput({
        amount: BigInt(input.value)
      }).satoshis;
      return { input, fee };
    }).
    filter(({ input, fee }) => fee < input.value);

    if (priced.length === 0) {
      throw new Error(t("No hay depósitos onchain confirmados y liquidables (o están por debajo de la comisión).")

      );
    }

    const address = await session.wallet.getAddress();
    const net = priced.reduce(
      (sum, { input, fee }) => sum + input.value - fee,
      0
    );
    const amount = outputAfterItsFee(estimator, address, net);
    const dust = Number(info.dust);
    if (amount < dust) {
      throw new Error(t("El importe liquidable ({0} sats) está por debajo del mínimo ({1} sats).", [
      amount, dust])
      );
    }

    await session.wallet.settle({
      inputs: priced.map(({ input }) => input),
      outputs: [{ address, amount: BigInt(amount) }]
    });
    await refresh();
    return amount;
  }, [ensureSession, refresh]);

  const quoteOnchainSend = useCallback(
    async (destination: string, amountSats: number) => {
      const session = await ensureSession();
      const target = destination.trim();
      if (!target) throw new Error(t("Indica una dirección onchain."));
      return quoteCollaborativeExit(
        session.wallet,
        target,
        Math.floor(amountSats)
      );
    },
    [ensureSession]
  );

  const getExitWallet = useCallback(async () => {
    const session = await ensureSession();
    const balanceSats = await session.onchainWallet.getBalance();
    return { address: session.onchainWallet.address, balanceSats };
  }, [ensureSession]);

  const estimateUnilateralExit = useCallback(
    async (sweepAddress?: string) => {
      const session = await ensureSession();
      const target = sweepAddress?.trim() || session.onchainWallet.address;
      return estimateExit({
        wallet: session.wallet,
        onchainWallet: session.onchainWallet,
        sweepAddress: target
      });
    },
    [ensureSession]
  );

  const prepareUnilateralExit = useCallback(
    async (sweepAddress?: string) => {
      const session = await ensureSession();
      const target = sweepAddress?.trim() || session.onchainWallet.address;
      const { package: pkg, envelope } = await prepareExit({
        wallet: session.wallet,
        onchainWallet: session.onchainWallet,
        sweepAddress: target
      });
      return saveExitPackage({
        envelope,
        sweepAddress: target,
        validUntil: pkg.validUntil ?? null,
        txCount: pkg.totals.txCount,
        totalFeeSats: pkg.totals.totalFeeSats,
        fundingRequiredSats: pkg.totals.fundingRequiredSats,
        recoveredSats: pkg.totals.recoveredSats
      });
    },
    [ensureSession]
  );

  const listExitPackages = useCallback(() => listStoredExitPackages(), []);

  const deleteExitPackage = useCallback(
    (id: string) => deleteStoredExitPackage(id),
    []
  );

  const executeExitPackage = useCallback(
    async (
    stored: StoredExitPackage,
    onEvent?: (event: ExecutorEvent) => void,
    signal?: AbortSignal) =>
    {
      const session = await ensureSession();
      await runExitPackage({
        envelope: stored.envelope,
        provider: session.onchainWallet.provider,
        feeWallet: session.onchainWallet,
        onEvent,
        signal
      });
      await refresh();
    },
    [ensureSession, refresh]
  );

  const quoteVtxoConsolidation = useCallback(async () => {
    const session = await ensureSession();
    return planVtxoConsolidation(session.wallet);
  }, [ensureSession]);

  const consolidateVtxos = useCallback(async () => {
    const session = await ensureSession();
    const result = await consolidateWalletVtxos(session.wallet);
    await refresh();
    return result;
  }, [ensureSession, refresh]);

  const quoteVtxoRecovery = useCallback(async () => {
    const session = await ensureSession();
    return session.vtxoManager.getRecoverableBalance();
  }, [ensureSession]);

  const recoverVtxos = useCallback(async () => {
    const session = await ensureSession();
    const before = await session.vtxoManager.getRecoverableBalance();
    if (before.recoverable <= 0n && before.subdust <= 0n) {
      const raw = await session.wallet.getBalance();
      if (raw.recoverable > 0) {
        const dust = Number(session.wallet.dustAmount);
        throw new Error(
          raw.recoverable < dust ? t("Tienes {0} sats en polvo, por debajo del mínimo del operador ({1} sats). El polvo solo entra en un intercambio por lotes cuando el total recuperable alcanza ese mínimo: faltan {2} sats.", [
          formatSats(
            raw.recoverable
          ), formatSats(
            dust
          ), formatSats(
            dust - raw.recoverable
          )]) : t("Tienes {0} sats recuperables, pero las comisiones del intercambio por lotes se los comen: el neto que devolvería hoy es 0.", [
          formatSats(
            raw.recoverable
          )])
        );
      }
      throw new Error(t("No hay salidas virtuales recuperables ni polvo que liquidar."));
    }
    const txid = await session.vtxoManager.recoverVtxos();
    await refresh();
    return {
      txid,
      recoverableSats: before.recoverable,
      subdustSats: before.subdust,
      vtxoCount: before.vtxoCount
    };
  }, [ensureSession, refresh]);

  const changePassphrase = useCallback(
    async (
    currentPassphrase: string,
    nextPassphrase: string,
    useBiometrics: boolean) =>
    {
      const result = await changeWalletPassphrase(
        currentPassphrase,
        nextPassphrase,
        useBiometrics
      );
      setSavedPassphraseMode(result.savedPassphraseMode);
      return result;
    },
    []
  );

  const revealMnemonic = useCallback(() => mnemonicRef.current, []);

  /**
   * Persiste la estrategia de direcciones. La sesión abierta conserva la suya
   * hasta el siguiente desbloqueo; así se evita reconstruir la wallet a mitad
   * de una operación.
   */
  const setWalletMode = useCallback(async (mode: WalletMode) => {
    await saveWalletMode(mode);
    walletModeRef.current = mode;
    setWalletModeState(mode);
  }, []);

  /**
   * El SDK emite avisos de fondos nuevos (boarding y virtual outputs) mientras
   * la wallet está viva. Refrescamos para que el saldo no dependa de que el
   * usuario haga pull-to-refresh.
   */
  useEffect(() => {
    if (status !== 'unlocked' || !sessionReady) {
      stopIncomingWatcher();
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const session = await ensureSession();
        const stop = await session.wallet.notifyIncomingFunds(() => {
          scheduleSync();
        });
        if (cancelled) {
          stop();
          return;
        }
        stopIncomingRef.current = stop;
      } catch {

        // Si el SSE no está disponible, el polling sigue cubriendo el saldo.
      }})();

    return () => {
      cancelled = true;
      stopIncomingWatcher();
    };
  }, [status, sessionReady, ensureSession, scheduleSync, stopIncomingWatcher]);

  /** Red de seguridad: el SSE puede caerse al cambiar de red o de pantalla. */
  useEffect(() => {
    if (status !== 'unlocked' || !needsResumeConnectRef.current) return;
    needsResumeConnectRef.current = false;
    void connect().catch((err) => {
      if (statusRef.current === 'unlocked') {
        setError(errorMessage(err));
      }
    });
  }, [status, connect]);

  /** Mantiene el lease de sesión alineado con el plazo configurado. */
  useEffect(() => {
    if (!preferencesLoaded || status !== 'unlocked' || !mnemonicRef.current) {
      return;
    }
    void saveSessionLease(mnemonicRef.current, relockAfterMs);
  }, [preferencesLoaded, status, relockAfterMs]);

  useEffect(() => {
    if (status !== 'unlocked' || !sessionReady) return;
    const timer = setInterval(() => {
      if (appStateRef.current === 'active') void syncBalance();
    }, BALANCE_POLL_MS);
    return () => clearInterval(timer);
  }, [status, sessionReady, syncBalance]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        appStateRef.current = nextState;
        if (nextState === 'background' || nextState === 'inactive') {
          if (backgroundAtRef.current === null) {
            backgroundAtRef.current = Date.now();
          }
          if (statusRef.current === 'unlocked' && mnemonicRef.current) {
            void saveSessionLease(mnemonicRef.current, relockAfterMs);
          }
          return;
        }

        if (nextState === 'active') {
          const since = backgroundAtRef.current;
          backgroundAtRef.current = null;
          if (
          since !== null &&
          Date.now() - since > relockAfterMs &&
          statusRef.current === 'unlocked')
          {
            void (async () => {
              // Cerrar la sesión detiene el drive de swaps. Un envío onchain
              // necesita reclamar su HTLC y una recepción Lightning su lockup:
              // mientras quede algún swap pendiente no se bloquea la wallet.
              if (await hasPendingSwaps()) {
                if (mnemonicRef.current) {
                  void saveSessionLease(mnemonicRef.current, relockAfterMs);
                }
                if (appStateRef.current === 'active') void syncBalance();
                return;
              }
              await lock();
            })();
            return;
          }
          if (statusRef.current === 'unlocked') {
            if (mnemonicRef.current) {
              void saveSessionLease(mnemonicRef.current, relockAfterMs);
            }
            void syncBalance();
          }
        }
      }
    );

    return () => subscription.remove();
  }, [lock, syncBalance, relockAfterMs]);

  const clearError = useCallback(() => setError(null), []);
  const dismissReceivedPayment = useCallback(() => setReceivedPayment(null), []);

  const value = useMemo<WalletContextValue>(
    () => ({
      status,
      busy,
      refreshing,
      error,
      syncError,
      syncWarning,
      balance,
      address,
      boardingAddress,
      boardingAddresses,
      history,
      coins,
      coinsLoaded,
      network: ACTIVE_NETWORK,
      walletMode,
      setWalletMode,
      biometricAvailable,
      biometricEnabled,
      savedPassphraseMode,
      clearError,
      createWallet,
      unlock,
      savePassphrase,
      forgetSavedPassphrase,
      lock,
      wipe,
      refresh,
      sendPayment,
      sendAsset,
      createInvoice,
      createExactInvoice,
      watchOutcome,
      revealMnemonic,
      loadCoins,
      redeemNotes,
      cashDustSats,
      createCash,
      readCashStatus,
      claimCash,
      applyWalletMode,
      settleBoarding,
      quoteOnchainSend,
      getExitWallet,
      estimateUnilateralExit,
      prepareUnilateralExit,
      listExitPackages,
      deleteExitPackage,
      executeExitPackage,
      quoteVtxoConsolidation,
      consolidateVtxos,
      recoverVtxos,
      quoteVtxoRecovery,
      changePassphrase,
      receivedPayment,
      dismissReceivedPayment
    }),
    [
      status,
      busy,
      refreshing,
      error,
      syncError,
      syncWarning,
      balance,
      address,
      boardingAddress,
      boardingAddresses,
      history,
      coins,
      coinsLoaded,
      walletMode,
      setWalletMode,
      biometricAvailable,
      biometricEnabled,
      savedPassphraseMode,
      clearError,
      createWallet,
      unlock,
      savePassphrase,
      forgetSavedPassphrase,
      lock,
      wipe,
      refresh,
      sendPayment,
      sendAsset,
      createInvoice,
      createExactInvoice,
      watchOutcome,
      revealMnemonic,
      loadCoins,
      redeemNotes,
      cashDustSats,
      createCash,
      readCashStatus,
      claimCash,
      applyWalletMode,
      settleBoarding,
      quoteOnchainSend,
      getExitWallet,
      estimateUnilateralExit,
      prepareUnilateralExit,
      listExitPackages,
      deleteExitPackage,
      executeExitPackage,
      quoteVtxoConsolidation,
      consolidateVtxos,
      recoverVtxos,
      quoteVtxoRecovery,
      changePassphrase,
      receivedPayment,
      dismissReceivedPayment
    ]
  );

  return (
    <WalletContext.Provider value={value}>{children}</WalletContext.Provider>);

}

export function useWallet(): WalletContextValue {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error('useWallet debe usarse dentro de WalletProvider.');
  }
  return context;
}
