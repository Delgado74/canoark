import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import {
  APP_DB,
  closeAppDatabase,
  deleteCashToken,
  deleteCashTokenById,
  deleteTransactionNote,
  findCashTokenById,
  findTransactionNote,
  listCashTokens,
  listTransactionNotes,
  markCashClaimed,
  saveCashToken,
  saveTransactionNote,
  updateCashTokenStatus,
  wipeAppDatabase,
} from '../src/lib/storage/appData';
import { __resetSecureStore } from './mocks/expoSecureStore';
import { __initSqlite, __resetDatabases } from './mocks/expoSqlite';

beforeAll(async () => {
  await __initSqlite();
});

beforeEach(async () => {
  await wipeAppDatabase();
  __resetSecureStore();
  __resetDatabases();
});

afterAll(() => {
  closeAppDatabase();
});

describe('appData (notas y vales cifrados en reposo)', () => {
  it('guarda, busca por TXID y borra notas de movimientos', async () => {
    const now = Date.now();
    await saveTransactionNote({
      key: 'tx-abc',
      note: 'Cena con amigos',
      direction: 'sent',
      amount: 12_000,
      createdAt: now,
    });

    const found = await findTransactionNote({
      keys: ['tx-abc'],
      direction: 'sent',
      amount: 12_000,
      createdAt: now,
    });
    expect(found?.note).toBe('Cena con amigos');

    const allNotes = await listTransactionNotes();
    expect(allNotes).toHaveLength(1);
    expect(allNotes[0]?.key).toBe('tx-abc');
    expect(allNotes[0]?.note).toBe('Cena con amigos');

    await deleteTransactionNote('tx-abc');
    const after = await findTransactionNote({
      keys: ['tx-abc'],
      direction: 'sent',
      amount: 12_000,
      createdAt: now,
    });
    expect(after).toBeNull();
  });

  it('asocia una nota de factura Lightning por sentido, importe y ventana temporal', async () => {
    const now = Date.now();
    await saveTransactionNote({
      key: 'invoice:swap-1',
      note: 'Cobro café',
      direction: 'received',
      amount: 5_000,
      createdAt: now,
    });

    const matched = await findTransactionNote({
      keys: ['ark-tx-real-999'],
      direction: 'received',
      amount: 5_000,
      createdAt: now + 10_000,
    });
    expect(matched?.note).toBe('Cobro café');
  });

  it('cifra tokens de vales en reposo y permite listar, marcar reclamado y borrar', async () => {
    const secretToken = 'tarkadecash1qqqqsupersecrettokenvalue1234567890';
    await saveCashToken({
      token: secretToken,
      amount: 2_500,
      note: 'Regalo',
    });

    // Cerrar para volcar al snapshot y comprobar que el token en claro no está en SQLite.
    closeAppDatabase();
    const rawDb = SQLite.openDatabaseSync(APP_DB);
    const rows = await rawDb.getAllAsync<{
      nonce: string;
      ciphertext: string;
      token_hash: string;
      status: string;
      action: string;
    }>('SELECT nonce, ciphertext, token_hash, status, action FROM cash_tokens');
    await rawDb.closeAsync();
    expect(rows).toHaveLength(1);
    expect(rows[0].ciphertext).not.toContain(secretToken);
    expect(rows[0].nonce.length).toBe(48); // 24 bytes en hex
    expect(rows[0].status).toBe('available');
    expect(rows[0].action).toBe('issued');

    const listed = await listCashTokens();
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(rows[0].token_hash);
    expect(listed[0].token).toBe(secretToken);
    expect(listed[0].status).toBe('available');
    expect(listed[0].note).toBe('Regalo');

    await markCashClaimed(secretToken, {
      claims: [{ txid: 'claim-tx-1', amount: 2_500 }],
    });
    const afterClaim = await listCashTokens();
    expect(afterClaim[0].status).toBe('claimed');
    expect(afterClaim[0].token).toBeNull();
    expect(afterClaim[0].claimedAt).not.toBeNull();
    expect(afterClaim[0].claimTxid).toBe('claim-tx-1');
    expect(afterClaim[0].claims).toEqual([
      { txid: 'claim-tx-1', amount: 2_500 },
    ]);

    // El historial se conserva sin el secreto.
    await deleteCashToken(secretToken);
    expect(await listCashTokens()).toHaveLength(0);
  });

  it('actualiza estado real, TXIDs e issues/claims y borra el secreto solo en terminales', async () => {
    const token = 'tarkadecash1qqqqstatecheck';
    await saveCashToken({ token, amount: 4_000, action: 'claimed' });

    let [entry] = await listCashTokens();
    expect(entry.action).toBe('claimed');
    expect(entry.status).toBe('available');
    expect(entry.token).toBe(token);

    await updateCashTokenStatus(
      { id: entry.id },
      {
        status: 'recovering',
        issues: [{ txid: 'issue-1', amount: 4_000 }],
        claims: [{ txid: 'claim-1', amount: 4_000 }],
      }
    );
    entry = (await findCashTokenById(entry.id))!;
    expect(entry.status).toBe('recovering');
    expect(entry.token).toBe(token);
    expect(entry.fundingTxid).toBe('issue-1');
    expect(entry.claimTxid).toBe('claim-1');
    expect(entry.issues).toEqual([{ txid: 'issue-1', amount: 4_000 }]);
    expect(entry.claims).toEqual([{ txid: 'claim-1', amount: 4_000 }]);

    await updateCashTokenStatus({ id: entry.id }, { status: 'exited' });
    entry = (await findCashTokenById(entry.id))!;
    expect(entry.status).toBe('exited');
    expect(entry.token).toBeNull();
    expect(entry.issues).toEqual([{ txid: 'issue-1', amount: 4_000 }]);

    // Reabrir la base y comprobar que tampoco quedan nonce/ciphertext.
    closeAppDatabase();
    const rawDb = SQLite.openDatabaseSync(APP_DB);
    const row = await rawDb.getFirstAsync<{ nonce: string; ciphertext: string }>(
      'SELECT nonce, ciphertext FROM cash_tokens WHERE token_hash = ?',
      [entry.id]
    );
    await rawDb.closeAsync();
    expect(row?.nonce).toBe('');
    expect(row?.ciphertext).toBe('');

    await deleteCashTokenById(entry.id);
    expect(await listCashTokens()).toHaveLength(0);
  });

  it('conserva la acción emitida si se vuelve a guardar el mismo token', async () => {
    const token = 'tarkadecash1qqqqissuedwins';
    await saveCashToken({ token, amount: 1_000, action: 'issued' });
    await saveCashToken({ token, amount: 1_000, action: 'claimed' });
    const [entry] = await listCashTokens();
    expect(entry.action).toBe('issued');
  });

  it('migra la tabla cifrada anterior añadiendo columnas y mapeando active a available', async () => {
    const token = 'tarkadecash1qqqqoldencrypted';
    await saveCashToken({ token, amount: 1_500, note: 'Antiguo' });
    closeAppDatabase();

    // Reconstruye el esquema cifrado previo a la opción A (sin columnas nuevas).
    const rawDb = SQLite.openDatabaseSync(APP_DB);
    const previous = await rawDb.getFirstAsync<{
      token_hash: string;
      network: string;
      amount: number;
      note: string;
      created_at: number;
      claimed_at: number | null;
      nonce: string;
      ciphertext: string;
    }>('SELECT * FROM cash_tokens');
    rawDb.execSync('DROP TABLE cash_tokens');
    rawDb.execSync(`
      CREATE TABLE cash_tokens (
        token_hash TEXT PRIMARY KEY NOT NULL,
        network TEXT NOT NULL,
        amount INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        created_at INTEGER NOT NULL,
        claimed_at INTEGER,
        nonce TEXT NOT NULL,
        ciphertext TEXT NOT NULL
      )
    `);
    await rawDb.runAsync(
      `INSERT INTO cash_tokens
         (token_hash, network, amount, note, status, created_at, claimed_at, nonce, ciphertext)
       VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)`,
      [
        previous!.token_hash,
        previous!.network,
        previous!.amount,
        previous!.note,
        previous!.created_at,
        previous!.claimed_at,
        previous!.nonce,
        previous!.ciphertext,
      ]
    );
    await rawDb.closeAsync();

    const listed = await listCashTokens();
    expect(listed).toHaveLength(1);
    expect(listed[0].token).toBe(token);
    expect(listed[0].status).toBe('available');
    expect(listed[0].action).toBe('issued');
    expect(listed[0].fundingTxid).toBeNull();
    expect(listed[0].issues).toEqual([]);
    expect(listed[0].updatedAt).toBe(listed[0].createdAt);
  });

  it('migra la tabla antigua en claro, cifra los activos y borra el secreto de los reclamados', async () => {
    const now = Date.now();
    const rawDb = SQLite.openDatabaseSync(APP_DB);
    rawDb.execSync(`
      CREATE TABLE cash_tokens (
        token TEXT PRIMARY KEY NOT NULL,
        network TEXT NOT NULL,
        amount INTEGER NOT NULL,
        note TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        claimed_at INTEGER
      )
    `);
    await rawDb.runAsync(
      `INSERT INTO cash_tokens
         (token, network, amount, note, status, created_at, claimed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        'tarkadecash1qqqqlegacyactive',
        'mutinynet',
        900,
        'Viejo activo',
        'active',
        now,
        null,
      ]
    );
    await rawDb.runAsync(
      `INSERT INTO cash_tokens
         (token, network, amount, note, status, created_at, claimed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        'tarkadecash1qqqqllegacyclaimed',
        'mutinynet',
        700,
        'Viejo reclamado',
        'claimed',
        now - 1000,
        now,
      ]
    );
    await rawDb.closeAsync();

    const listed = await listCashTokens();
    expect(listed).toHaveLength(2);
    const claimed = listed.find(entry => entry.note === 'Viejo reclamado');
    const active = listed.find(entry => entry.note === 'Viejo activo');
    expect(claimed?.status).toBe('claimed');
    expect(claimed?.token).toBeNull();
    expect(active?.status).toBe('available');
    expect(active?.token).toBe('tarkadecash1qqqqlegacyactive');

    // El token activo quedó cifrado en disco.
    closeAppDatabase();
    const check = SQLite.openDatabaseSync(APP_DB);
    const rows = await check.getAllAsync<{ ciphertext: string; token_hash: string }>(
      'SELECT ciphertext, token_hash FROM cash_tokens'
    );
    await check.closeAsync();
    expect(rows.every(row => !row.ciphertext.includes('legacy'))).toBe(true);
    expect(rows.every(row => row.token_hash.length > 0)).toBe(true);
  });

  it('wipeAppDatabase borra la clave de cifrado de SecureStore y los datos', async () => {
    await saveCashToken({
      token: 'tarkadecash1qqqqwipecheck',
      amount: 1_000,
    });
    expect(await SecureStore.getItemAsync('canoark.cashStoreKey.v1')).not.toBeNull();

    await wipeAppDatabase();
    expect(await SecureStore.getItemAsync('canoark.cashStoreKey.v1')).toBeNull();
    expect(await listCashTokens()).toHaveLength(0);
  });
});
