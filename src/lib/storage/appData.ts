import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  bytesToHex,
  hexToBytes,
  utf8ToBytes } from
'@noble/hashes/utils.js';
import { ACTIVE_NETWORK } from '../../constants/network';

/**
 * Datos propios de la app que no pertenecen al SDK: notas de movimientos y
 * vales creados por el usuario.
 *
 * Vive en su propia base de datos y con un único executor durante todo el
 * proceso, igual que las demás bases: dos conexiones al mismo archivo pueden
 * intercalar escrituras.
 */import { t } from "../i18n";
export const APP_DB = 'canoark-app.db';

/**
 * Clave local que cifra los vales guardados. Vive en SecureStore, no en
 * la base de datos: los tokens son dinero al portador y no deben quedar
 * legibles aunque alguien copie el archivo SQLite.
 */
const CASH_KEY = 'canoark.cashStoreKey.v1';
const NONCE_BYTES = 24;
const KEY_BYTES = 32;

const secureOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
};

export type NoteDirection = 'sent' | 'received';

export type TransactionNote = {
  key: string;
  note: string;
  direction: NoteDirection;
  amount: number;
  createdAt: number;
  updatedAt: number;
};

const CASH_SCHEMA = `
  CREATE TABLE IF NOT EXISTS cash_tokens (
    token_hash TEXT PRIMARY KEY NOT NULL,
    network TEXT NOT NULL,
    amount INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'available',
    action TEXT NOT NULL DEFAULT 'issued',
    created_at INTEGER NOT NULL,
    claimed_at INTEGER,
    updated_at INTEGER NOT NULL DEFAULT 0,
    funding_txid TEXT,
    claim_txid TEXT,
    issues_json TEXT NOT NULL DEFAULT '[]',
    claims_json TEXT NOT NULL DEFAULT '[]',
    nonce TEXT NOT NULL,
    ciphertext TEXT NOT NULL
  );
`;

const EXIT_SCHEMA = `
  CREATE TABLE IF NOT EXISTS exit_packages (
    id TEXT PRIMARY KEY NOT NULL,
    network TEXT NOT NULL,
    package_json TEXT NOT NULL,
    sweep_address TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    valid_until INTEGER,
    tx_count INTEGER NOT NULL,
    total_fee_sats INTEGER NOT NULL,
    funding_required_sats INTEGER NOT NULL,
    recovered_sats INTEGER NOT NULL
  );
`;

const SEEN_INCOMING_SCHEMA = `
  CREATE TABLE IF NOT EXISTS seen_incoming_events (
    network TEXT NOT NULL,
    event_key TEXT NOT NULL,
    seen_at INTEGER NOT NULL,
    PRIMARY KEY (network, event_key)
  );
`;

const SOLVER_CARDS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS solver_cards (
    network TEXT NOT NULL,
    card_id TEXT NOT NULL,
    label TEXT NOT NULL,
    card_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (network, card_id)
  );
`;

const SOLVER_ROUTING_SCHEMA = `
  CREATE TABLE IF NOT EXISTS solver_routing (
    network TEXT NOT NULL,
    scope_key TEXT NOT NULL,
    prefs_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (network, scope_key)
  );
`;

const INIT_SQL = `
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS tx_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    network TEXT NOT NULL,
    ref_key TEXT NOT NULL,
    note TEXT NOT NULL,
    direction TEXT NOT NULL,
    amount INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(network, ref_key)
  );
  ${CASH_SCHEMA}
  ${EXIT_SCHEMA}
  ${SEEN_INCOMING_SCHEMA}
  ${SOLVER_CARDS_SCHEMA}
  ${SOLVER_ROUTING_SCHEMA}
`;

let database: SQLite.SQLiteDatabase | null = null;
/** Las bases creadas antes del cifrado guardan el token legible y hay que migrarlas. */
let needsCashMigration = false;

function db(): SQLite.SQLiteDatabase {
  if (!database) {
    const opened = SQLite.openDatabaseSync(APP_DB);
    opened.execSync(INIT_SQL);
    const columns = opened.getAllSync<{name: string;}>(
      'PRAGMA table_info(cash_tokens)'
    );
    needsCashMigration =
    columns.length > 0 &&
    !columns.some((column) => column.name === 'token_hash');
    if (!needsCashMigration) {
      // Bases cifradas anteriores a la opción A: añade las columnas nuevas sin
      // perder los tokens guardados.
      const existing = new Set(columns.map((column) => column.name));
      const additions: [string, string][] = [
      ['action', "TEXT NOT NULL DEFAULT 'issued'"],
      ['updated_at', 'INTEGER NOT NULL DEFAULT 0'],
      ['funding_txid', 'TEXT'],
      ['claim_txid', 'TEXT'],
      ['issues_json', "TEXT NOT NULL DEFAULT '[]'"],
      ['claims_json', "TEXT NOT NULL DEFAULT '[]'"]];

      for (const [name, ddl] of additions) {
        if (!existing.has(name)) {
          opened.execSync(`ALTER TABLE cash_tokens ADD COLUMN ${name} ${ddl}`);
        }
      }
      opened.execSync(
        "UPDATE cash_tokens SET status = 'available' WHERE status = 'active'"
      );
      opened.execSync(
        'UPDATE cash_tokens SET updated_at = created_at WHERE updated_at = 0'
      );
      // Los vales ya terminales no deben conservar el secreto tras migrar.
      opened.execSync(
        "UPDATE cash_tokens SET nonce = '', ciphertext = '' WHERE status IN ('claimed', 'exited')"
      );
    }
    database = opened;
  }
  return database;
}

type NoteRow = {
  ref_key: string;
  note: string;
  direction: string;
  amount: number;
  created_at: number;
  updated_at: number;
};

const toNote = (row: NoteRow): TransactionNote => ({
  key: row.ref_key,
  note: row.note,
  direction: row.direction === 'received' ? 'received' : 'sent',
  amount: row.amount,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

export async function listTransactionNotes(): Promise<TransactionNote[]> {
  const network = ACTIVE_NETWORK.name;
  const rows = await db().getAllAsync<NoteRow>(
    `SELECT ref_key, note, direction, amount, created_at, updated_at
       FROM tx_notes
      WHERE network = ?
      ORDER BY updated_at DESC`,
    [network]
  );
  return rows.map(toNote);
}

/**
 * Busca la nota de un movimiento. Primero por sus identificadores (arkTxid,
 * boardingTxid, commitmentTxid). Si no hay, acepta una nota creada al generar
 * una factura o un swap con el mismo sentido e importe, para que la nota
 * aparezca también en el historial cuando el SDK todavía no conoce el txid.
 */
export async function findTransactionNote(params: {
  keys: string[];
  direction: NoteDirection;
  amount: number;
  /** Momento del movimiento, en ms. */
  createdAt: number;
}): Promise<TransactionNote | null> {
  const network = ACTIVE_NETWORK.name;
  const keys = Array.from(new Set(params.keys.filter(Boolean)));

  if (keys.length > 0) {
    const placeholders = keys.map(() => '?').join(', ');
    const row = await db().getFirstAsync<NoteRow>(
      `SELECT ref_key, note, direction, amount, created_at, updated_at
         FROM tx_notes
        WHERE network = ? AND ref_key IN (${placeholders})
        ORDER BY updated_at DESC
        LIMIT 1`,
      [network, ...keys]
    );
    if (row) return toNote(row);
  }

  const amount = Math.abs(Math.round(params.amount));
  const distance = 24 * 60 * 60 * 1000;
  const row = await db().getFirstAsync<NoteRow>(
    `SELECT ref_key, note, direction, amount, created_at, updated_at
       FROM tx_notes
      WHERE network = ?
        AND direction = ?
        AND amount = ?
        AND (ref_key LIKE 'invoice:%' OR ref_key LIKE 'swap:%')
        AND ABS(created_at - ?) <= ?
      ORDER BY ABS(created_at - ?) ASC
      LIMIT 1`,
    [network, params.direction, amount, params.createdAt, distance, params.createdAt]
  );
  return row ? toNote(row) : null;
}

/** Crea o actualiza la nota de un movimiento. Una nota vacía la borra. */
export async function saveTransactionNote(params: {
  key: string;
  note: string;
  direction: NoteDirection;
  amount: number;
  /** Fecha del movimiento (no la de la nota). */
  createdAt: number;
}): Promise<void> {
  const key = params.key.trim();
  const note = params.note.trim();
  if (!key) throw new Error(t("La transacción no tiene identificador."));
  if (!note) {
    await deleteTransactionNote(key);
    return;
  }

  const now = Date.now();
  await db().runAsync(
    `INSERT INTO tx_notes
       (network, ref_key, note, direction, amount, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(network, ref_key) DO UPDATE SET
       note = excluded.note,
       direction = excluded.direction,
       amount = excluded.amount,
       updated_at = excluded.updated_at`,
    [
    ACTIVE_NETWORK.name,
    key,
    note,
    params.direction,
    Math.abs(Math.round(params.amount)),
    params.createdAt || now,
    now]

  );
}

export async function deleteTransactionNote(key: string): Promise<void> {
  await db().runAsync(
    'DELETE FROM tx_notes WHERE network = ? AND ref_key = ?',
    [ACTIVE_NETWORK.name, key.trim()]
  );
}

/* ------------------------------------------------------------------ */
/* Vales                                                               */
/* ------------------------------------------------------------------ */

export type CashTokenStatus =
'available' |
'claimed' |
'recovering' |
'expired' |
'exited' |
'unissued';

export type CashTokenAction = 'issued' | 'claimed';

/** Importe de la parte del vale que movió una transacción concreta. */
export type CashTokenTx = {txid: string;amount: number;};

export type SavedCashToken = {
  /** Hash del token: identifica el registro aunque el secreto se haya borrado. */
  id: string;
  /** `null` cuando el vale ya es terminal y su secreto se eliminó. */
  token: string | null;
  amount: number;
  note: string;
  action: CashTokenAction;
  status: CashTokenStatus;
  fundingTxid: string | null;
  claimTxid: string | null;
  issues: CashTokenTx[];
  claims: CashTokenTx[];
  createdAt: number;
  claimedAt: number | null;
  updatedAt: number;
};

export type CashStatusUpdate = {
  status: CashTokenStatus;
  issues?: CashTokenTx[];
  claims?: CashTokenTx[];
};

type CashRow = {
  token_hash: string;
  amount: number;
  note: string;
  status: string;
  action: string;
  created_at: number;
  claimed_at: number | null;
  updated_at: number;
  funding_txid: string | null;
  claim_txid: string | null;
  issues_json: string;
  claims_json: string;
  nonce: string;
  ciphertext: string;
};

type LegacyCashRow = {
  token: string;
  network: string;
  amount: number;
  note: string;
  status: string;
  created_at: number;
  claimed_at: number | null;
};

let cashKeyPromise: Promise<Uint8Array> | null = null;
let cashReadyPromise: Promise<Uint8Array> | null = null;

const CASH_STATUSES: CashTokenStatus[] = [
'available',
'claimed',
'recovering',
'expired',
'exited',
'unissued'];


function normalizeCashStatus(value: string): CashTokenStatus {
  if (value === 'active') return 'available';
  return CASH_STATUSES.includes(value as CashTokenStatus) ?
  value as CashTokenStatus :
  'available';
}

function parseCashTxs(raw: string): CashTokenTx[] {
  try {
    const parsed: unknown = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.
    map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const { txid, amount } = entry as {txid?: unknown;amount?: unknown;};
      if (typeof txid !== 'string' || !txid) return null;
      return {
        txid,
        amount:
        typeof amount === 'number' && Number.isFinite(amount) ?
        Math.round(amount) :
        0
      };
    }).
    filter((entry): entry is CashTokenTx => entry !== null);
  } catch {
    return [];
  }
}

/** Clave XChaCha20 del dispositivo. Se crea una sola vez y queda en SecureStore. */
function getCashKey(): Promise<Uint8Array> {
  if (cashKeyPromise) return cashKeyPromise;

  cashKeyPromise = (async () => {
    const stored = await SecureStore.getItemAsync(CASH_KEY, secureOptions);
    if (stored) {
      const key = hexToBytes(stored);
      if (key.length !== KEY_BYTES) {
        throw new Error(t("La clave local de los vales no es válida."));
      }
      return key;
    }

    const key = Crypto.getRandomBytes(KEY_BYTES);
    await SecureStore.setItemAsync(CASH_KEY, bytesToHex(key), secureOptions);
    return key;
  })().catch((error) => {
    cashKeyPromise = null;
    throw error;
  });

  return cashKeyPromise;
}

const tokenHash = (token: string): string =>
bytesToHex(sha256(utf8ToBytes(token)));

function encryptToken(
token: string,
key: Uint8Array)
: {nonce: string;ciphertext: string;} {
  const nonce = Crypto.getRandomBytes(NONCE_BYTES);
  return {
    nonce: bytesToHex(nonce),
    ciphertext: bytesToHex(
      xchacha20poly1305(key, nonce).encrypt(utf8ToBytes(token))
    )
  };
}

function decryptToken(row: CashRow, key: Uint8Array): string | null {
  if (!row.ciphertext || !row.nonce) return null;
  const plaintext = xchacha20poly1305(key, hexToBytes(row.nonce)).decrypt(
    hexToBytes(row.ciphertext)
  );
  return Array.from(plaintext, (byte) => String.fromCharCode(byte)).join('');
}

const toCash = (row: CashRow, key: Uint8Array): SavedCashToken => ({
  id: row.token_hash,
  token: decryptToken(row, key),
  amount: row.amount,
  note: row.note,
  action: row.action === 'claimed' ? 'claimed' : 'issued',
  status: normalizeCashStatus(row.status),
  fundingTxid: row.funding_txid || null,
  claimTxid: row.claim_txid || null,
  issues: parseCashTxs(row.issues_json),
  claims: parseCashTxs(row.claims_json),
  createdAt: row.created_at,
  claimedAt: row.claimed_at,
  updatedAt: row.updated_at || row.created_at
});

/**
 * Reescribe la tabla antigua (token legible) con el esquema cifrado. Se hace en
 * una transacción: si la app se cierra a medias, la tabla original sigue ahí y
 * la migración se reintenta en el siguiente arranque.
 */
async function migrateCashTokens(key: Uint8Array): Promise<void> {
  const database = db();
  const legacy = await database.getAllAsync<LegacyCashRow>(
    `SELECT token, network, amount, note, status, created_at, claimed_at
       FROM cash_tokens`
  );

  const encrypted = legacy.map((row) => {
    const status = normalizeCashStatus(row.status);
    const secret =
    status === 'claimed' || status === 'exited' ?
    { nonce: '', ciphertext: '' } :
    encryptToken(row.token, key);
    return {
      hash: tokenHash(row.token),
      network: row.network,
      amount: row.amount,
      note: row.note,
      status,
      createdAt: row.created_at,
      claimedAt: row.claimed_at,
      ...secret
    };
  });

  await database.withTransactionAsync(async () => {
    database.execSync(
      'ALTER TABLE cash_tokens RENAME TO cash_tokens_legacy'
    );
    database.execSync(CASH_SCHEMA);
    for (const row of encrypted) {
      await database.runAsync(
        `INSERT OR REPLACE INTO cash_tokens
           (token_hash, network, amount, note, status, action, created_at,
            claimed_at, updated_at, funding_txid, claim_txid, issues_json,
            claims_json, nonce, ciphertext)
         VALUES (?, ?, ?, ?, ?, 'issued', ?, ?, ?, NULL, NULL, '[]', '[]', ?, ?)`,
        [
        row.hash,
        row.network,
        row.amount,
        row.note,
        row.status,
        row.createdAt,
        row.claimedAt,
        row.createdAt,
        row.nonce,
        row.ciphertext]

      );
    }
    database.execSync('DROP TABLE cash_tokens_legacy');
  });

  needsCashMigration = false;
}

/** Clave lista y, si hacía falta, migración antigua completada. */
function ensureCashReady(): Promise<Uint8Array> {
  if (!cashReadyPromise) {
    cashReadyPromise = (async () => {
      // Abre la base aquí para detectar si aún tiene el esquema antiguo.
      db();
      const key = await getCashKey();
      if (needsCashMigration) await migrateCashTokens(key);
      return key;
    })().catch((error) => {
      cashReadyPromise = null;
      throw error;
    });
  }
  return cashReadyPromise;
}

/** Guarda un token recién creado para poder compartirlo más tarde, incluso sin conexión. */
export async function saveCashToken(params: {
  token: string;
  amount: number;
  note?: string;
  action?: CashTokenAction;
}): Promise<void> {
  const token = params.token.trim();
  if (!token) return;

  const key = await ensureCashReady();
  const { nonce, ciphertext } = encryptToken(token, key);
  const now = Date.now();
  await db().runAsync(
    `INSERT INTO cash_tokens
       (token_hash, network, amount, note, status, action, created_at,
        claimed_at, updated_at, funding_txid, claim_txid, issues_json,
        claims_json, nonce, ciphertext)
     VALUES (?, ?, ?, ?, 'available', ?, ?, NULL, ?, NULL, NULL, '[]', '[]', ?, ?)
     ON CONFLICT(token_hash) DO UPDATE SET
       amount = excluded.amount,
       note = CASE WHEN excluded.note <> '' THEN excluded.note ELSE cash_tokens.note END,
       updated_at = excluded.updated_at,
       nonce = CASE WHEN cash_tokens.ciphertext = '' THEN excluded.nonce ELSE cash_tokens.nonce END,
       ciphertext = CASE WHEN cash_tokens.ciphertext = '' THEN excluded.ciphertext ELSE cash_tokens.ciphertext END`,
    [
    tokenHash(token),
    ACTIVE_NETWORK.name,
    Math.round(params.amount),
    params.note?.trim() ?? '',
    params.action === 'claimed' ? 'claimed' : 'issued',
    now,
    now,
    nonce,
    ciphertext]

  );
}

export async function listCashTokens(): Promise<SavedCashToken[]> {
  const key = await ensureCashReady();
  const rows = await db().getAllAsync<CashRow>(
    `SELECT token_hash, amount, note, status, action, created_at, claimed_at,
            updated_at, funding_txid, claim_txid, issues_json, claims_json,
            nonce, ciphertext
       FROM cash_tokens
      WHERE network = ?
      ORDER BY created_at DESC`,
    [ACTIVE_NETWORK.name]
  );
  return rows.map((row) => toCash(row, key));
}

export async function findCashTokenById(
id: string)
: Promise<SavedCashToken | null> {
  const key = await ensureCashReady();
  const row = await db().getFirstAsync<CashRow>(
    `SELECT token_hash, amount, note, status, action, created_at, claimed_at,
            updated_at, funding_txid, claim_txid, issues_json, claims_json,
            nonce, ciphertext
       FROM cash_tokens
      WHERE network = ? AND token_hash = ?
      LIMIT 1`,
    [ACTIVE_NETWORK.name, id]
  );
  return row ? toCash(row, key) : null;
}

/**
 * Actualiza el estado real del vale con lo que devuelve `readArkadeCash`.
 * En estados terminales (`claimed`/`exited`) borra el nonce y el ciphertext:
 * el historial se conserva, pero el secreto deja de estar en el dispositivo.
 */
export async function updateCashTokenStatus(
target: {id?: string;token?: string;},
update: CashStatusUpdate)
: Promise<void> {
  await ensureCashReady();
  const id = target.id ?? (target.token ? tokenHash(target.token.trim()) : '');
  if (!id) return;

  const now = Date.now();
  const terminal = update.status === 'claimed' || update.status === 'exited';
  const issuesJson =
  update.issues && update.issues.length > 0 ?
  JSON.stringify(update.issues) :
  null;
  const claimsJson =
  update.claims && update.claims.length > 0 ?
  JSON.stringify(update.claims) :
  null;
  const fundingTxid = update.issues?.[0]?.txid ?? null;
  const claimTxid = update.claims?.[0]?.txid ?? null;

  await db().runAsync(
    `UPDATE cash_tokens
        SET status = ?,
            updated_at = ?,
            claimed_at = CASE
              WHEN ? = 'claimed' AND claimed_at IS NULL THEN ?
              ELSE claimed_at
            END,
            funding_txid = CASE
              WHEN ? IS NOT NULL THEN ?
              ELSE funding_txid
            END,
            claim_txid = CASE
              WHEN ? IS NOT NULL THEN ?
              ELSE claim_txid
            END,
            issues_json = CASE
              WHEN ? IS NOT NULL THEN ?
              ELSE issues_json
            END,
            claims_json = CASE
              WHEN ? IS NOT NULL THEN ?
              ELSE claims_json
            END,
            nonce = CASE WHEN ? THEN '' ELSE nonce END,
            ciphertext = CASE WHEN ? THEN '' ELSE ciphertext END
      WHERE network = ? AND token_hash = ?`,
    [
    update.status,
    now,
    update.status,
    now,
    fundingTxid,
    fundingTxid,
    claimTxid,
    claimTxid,
    issuesJson,
    issuesJson,
    claimsJson,
    claimsJson,
    terminal ? 1 : 0,
    terminal ? 1 : 0,
    ACTIVE_NETWORK.name,
    id]

  );
}

export async function markCashClaimed(
token: string,
params?: {claims?: CashTokenTx[];})
: Promise<void> {
  await updateCashTokenStatus(
    { token },
    { status: 'claimed', claims: params?.claims }
  );
}

export async function deleteCashToken(token: string): Promise<void> {
  await ensureCashReady();
  await db().runAsync(
    'DELETE FROM cash_tokens WHERE network = ? AND token_hash = ?',
    [ACTIVE_NETWORK.name, tokenHash(token.trim())]
  );
}

export async function deleteCashTokenById(id: string): Promise<void> {
  await ensureCashReady();
  await db().runAsync(
    'DELETE FROM cash_tokens WHERE network = ? AND token_hash = ?',
    [ACTIVE_NETWORK.name, id]
  );
}

/* ------------------------------------------------------------------ */
/* Planes de salida unilateral                                         */
/* ------------------------------------------------------------------ */

/**
 * Paquete prefirmado para salir de Arkade sin el operador. No contiene la
 * semilla: solo transacciones que pagan a `sweepAddress`. Aun así es sensible,
 * porque cualquiera que lo tenga puede difundirlo (no redirigir los fondos).
 */
export type StoredExitPackage = {
  id: string;
  envelope: string;
  sweepAddress: string;
  createdAt: number;
  /** Vencimiento del batch, en segundos unix. `null` si el SDK no lo conoce. */
  validUntil: number | null;
  txCount: number;
  totalFeeSats: number;
  fundingRequiredSats: number;
  recoveredSats: number;
};

type ExitRow = {
  id: string;
  package_json: string;
  sweep_address: string;
  created_at: number;
  valid_until: number | null;
  tx_count: number;
  total_fee_sats: number;
  funding_required_sats: number;
  recovered_sats: number;
};

const toExitPackage = (row: ExitRow): StoredExitPackage => ({
  id: row.id,
  envelope: row.package_json,
  sweepAddress: row.sweep_address,
  createdAt: row.created_at,
  validUntil: row.valid_until,
  txCount: row.tx_count,
  totalFeeSats: row.total_fee_sats,
  fundingRequiredSats: row.funding_required_sats,
  recoveredSats: row.recovered_sats
});

export async function saveExitPackage(params: {
  envelope: string;
  sweepAddress: string;
  validUntil: number | null;
  txCount: number;
  totalFeeSats: number;
  fundingRequiredSats: number;
  recoveredSats: number;
}): Promise<StoredExitPackage> {
  const envelope = params.envelope.trim();
  if (!envelope) throw new Error(t("El paquete de salida está vacío."));

  const row: StoredExitPackage = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    envelope,
    sweepAddress: params.sweepAddress,
    createdAt: Date.now(),
    validUntil: params.validUntil,
    txCount: params.txCount,
    totalFeeSats: params.totalFeeSats,
    fundingRequiredSats: params.fundingRequiredSats,
    recoveredSats: params.recoveredSats
  };

  await db().runAsync(
    `INSERT INTO exit_packages
       (id, network, package_json, sweep_address, created_at, valid_until,
        tx_count, total_fee_sats, funding_required_sats, recovered_sats)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
    row.id,
    ACTIVE_NETWORK.name,
    row.envelope,
    row.sweepAddress,
    row.createdAt,
    row.validUntil,
    row.txCount,
    row.totalFeeSats,
    row.fundingRequiredSats,
    row.recoveredSats]

  );

  return row;
}

export async function listExitPackages(): Promise<StoredExitPackage[]> {
  const rows = await db().getAllAsync<ExitRow>(
    `SELECT id, package_json, sweep_address, created_at, valid_until,
            tx_count, total_fee_sats, funding_required_sats, recovered_sats
       FROM exit_packages
      WHERE network = ?
      ORDER BY created_at DESC`,
    [ACTIVE_NETWORK.name]
  );
  return rows.map(toExitPackage);
}

export async function deleteExitPackage(id: string): Promise<void> {
  await db().runAsync(
    'DELETE FROM exit_packages WHERE network = ? AND id = ?',
    [ACTIVE_NETWORK.name, id]
  );
}

/** Claves de transacciones entrantes ya notificadas en la red activa. */
export async function loadSeenIncomingKeys(): Promise<Set<string>> {
  const rows = await db().getAllAsync<{ event_key: string }>(
    'SELECT event_key FROM seen_incoming_events WHERE network = ?',
    [ACTIVE_NETWORK.name]
  );
  return new Set(rows.map((row) => row.event_key));
}

/** Marca un lote de claves de transacciones entrantes como vistas. */
export async function markSeenIncomingKeys(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const now = Date.now();
  const opened = db();
  await opened.withTransactionAsync(async () => {
    for (const key of keys) {
      await opened.runAsync(
        `INSERT OR IGNORE INTO seen_incoming_events (network, event_key, seen_at)
         VALUES (?, ?, ?)`,
        [ACTIVE_NETWORK.name, key, now]
      );
    }
  });
}

export type StoredSolverCardRow = {
  cardId: string;
  label: string;
  cardJson: string;
  updatedAt: number;
};

/** Lee todas las tarjetas de solver propias guardadas para la red de swaps dada. */
export async function loadStoredSolverCards(
  swapNetwork: string
): Promise<StoredSolverCardRow[]> {
  const rows = await db().getAllAsync<{
    card_id: string;
    label: string;
    card_json: string;
    updated_at: number;
  }>(
    `SELECT card_id, label, card_json, updated_at
       FROM solver_cards
      WHERE network = ?
      ORDER BY updated_at ASC`,
    [swapNetwork]
  );
  return rows.map((row) => ({
    cardId: row.card_id,
    label: row.label,
    cardJson: row.card_json,
    updatedAt: row.updated_at,
  }));
}

/** Reemplaza la lista de tarjetas de solver propias para la red de swaps dada. */
export async function replaceStoredSolverCards(
  swapNetwork: string,
  cards: { cardId: string; label: string; cardJson: string }[]
): Promise<void> {
  const now = Date.now();
  const opened = db();
  await opened.withTransactionAsync(async () => {
    await opened.runAsync('DELETE FROM solver_cards WHERE network = ?', [
      swapNetwork,
    ]);
    for (const card of cards) {
      await opened.runAsync(
        `INSERT INTO solver_cards (network, card_id, label, card_json, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [swapNetwork, card.cardId, card.label, card.cardJson, now]
      );
    }
  });
}

/** Lee las preferencias de prioridad/pausa de solvers guardadas para una red. */
export async function loadStoredSolverRouting(
  swapNetwork: string
): Promise<Record<string, string>> {
  const rows = await db().getAllAsync<{
    scope_key: string;
    prefs_json: string;
  }>(
    `SELECT scope_key, prefs_json
       FROM solver_routing
      WHERE network = ?`,
    [swapNetwork]
  );
  const out: Record<string, string> = {};
  for (const row of rows) {
    out[row.scope_key] = row.prefs_json;
  }
  return out;
}

/** Guarda una entrada de configuración de enrutamiento o tarjetas pausadas. */
export async function saveStoredSolverRoutingEntry(
  swapNetwork: string,
  scopeKey: string,
  prefsJson: string
): Promise<void> {
  await db().runAsync(
    `INSERT OR REPLACE INTO solver_routing (network, scope_key, prefs_json, updated_at)
     VALUES (?, ?, ?, ?)`,
    [swapNetwork, scopeKey, prefsJson, Date.now()]
  );
}

export function closeAppDatabase(): void {
  const current = database;
  database = null;
  needsCashMigration = false;
  cashReadyPromise = null;
  const pendingKey = cashKeyPromise;
  cashKeyPromise = null;
  if (pendingKey) {
    void pendingKey.
    then((key) => {
      key.fill(0);
    }).
    catch(() => undefined);
  }
  try {
    current?.closeSync();
  } catch {

    // Si había una consulta en curso, no impedir el cierre/borrado posterior.
  }}

/** Borra notas y vales guardados. Tras crear/restaurar o eliminar la wallet. */
export async function wipeAppDatabase(): Promise<void> {
  closeAppDatabase();
  await SecureStore.deleteItemAsync(CASH_KEY).catch(() => undefined);
  await SQLite.deleteDatabaseAsync(APP_DB).catch(() => undefined);
}
