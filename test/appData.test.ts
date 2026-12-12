import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import {
  APP_DB,
  closeAppDatabase,
  deleteCashToken,
  deleteTransactionNote,
  findTransactionNote,
  listCashTokens,
  markCashClaimed,
  saveCashToken,
  saveTransactionNote,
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

describe('appData (notas y Arkade Cash cifrado en reposo)', () => {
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

  it('cifra tokens Arkade Cash en reposo y permite listar, marcar reclamado y borrar', async () => {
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
    }>('SELECT nonce, ciphertext, token_hash FROM cash_tokens');
    await rawDb.closeAsync();
    expect(rows).toHaveLength(1);
    expect(rows[0].ciphertext).not.toContain(secretToken);
    expect(rows[0].nonce.length).toBe(48); // 24 bytes en hex

    const listed = await listCashTokens();
    expect(listed).toHaveLength(1);
    expect(listed[0].token).toBe(secretToken);
    expect(listed[0].status).toBe('active');
    expect(listed[0].note).toBe('Regalo');

    await markCashClaimed(secretToken);
    const afterClaim = await listCashTokens();
    expect(afterClaim[0].status).toBe('claimed');

    await deleteCashToken(secretToken);
    expect(await listCashTokens()).toHaveLength(0);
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
