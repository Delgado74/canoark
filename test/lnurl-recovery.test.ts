import { deriveSessionId, type AddressListEntry } from '@arkade-os/lnurl-client';
import * as clientModule from '../src/lib/arkade/client';
import { identityFromMnemonic } from '../src/lib/arkade/identity';
import {
  deriveLnurlTokenForIdentity,
  forgetLnurlSecrets,
  getOrCreateLnurlToken,
  loadLightningAddress,
  recoverLightningAddress,
  registerLightningAddress,
  selectRecoveredAddress,
} from '../src/lib/arkade/lightning';
import { __resetSecureStore } from './mocks/expoSecureStore';

const SEED_A =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const SEED_B =
  'legal winner thank year wave sausage worth useful legal winner thank yellow';
const DOMAIN = 'mutinynet.arkade.money';
const SERVER = 'https://mutinynet-lnurl.arkade.sh';

describe('recuperación determinista de Lightning Address desde la seed', () => {
  const originalFetch = globalThis.fetch;
  const originalBase = process.env.EXPO_PUBLIC_LNURL_BASE_URL;
  const originalDomain = process.env.EXPO_PUBLIC_LNURL_DOMAIN;

  beforeEach(() => {
    __resetSecureStore();
    process.env.EXPO_PUBLIC_LNURL_BASE_URL = SERVER;
    process.env.EXPO_PUBLIC_LNURL_DOMAIN = DOMAIN;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.EXPO_PUBLIC_LNURL_BASE_URL = originalBase;
    process.env.EXPO_PUBLIC_LNURL_DOMAIN = originalDomain;
    jest.restoreAllMocks();
  });

  it('deriva exactamente el mismo token y sessionId (ECDSA) al reconstruir la identidad desde la misma seed', async () => {
    const id1 = identityFromMnemonic(SEED_A);
    const id2 = identityFromMnemonic(SEED_A);
    const idOther = identityFromMnemonic(SEED_B);

    const token1 = await deriveLnurlTokenForIdentity(id1, DOMAIN);
    const token2 = await deriveLnurlTokenForIdentity(id2, DOMAIN);
    const tokenOther = await deriveLnurlTokenForIdentity(idOther, DOMAIN);

    expect(token1).toBe(token2);
    expect(deriveSessionId(token1)).toBe(deriveSessionId(token2));
    expect(token1).not.toBe(tokenOther);
    expect(deriveSessionId(token1)).not.toBe(deriveSessionId(tokenOther));
  });

  it('rechaza un firmante no determinista (Schnorr aleatorio) para evitar huérfanos silenciosos', async () => {
    let counter = 0;
    const randomSigner = {
      signMessage: async () => {
        counter += 1;
        return new Uint8Array(64).fill(counter);
      },
    };

    await expect(
      deriveLnurlTokenForIdentity(randomSigner as never, DOMAIN)
    ).rejects.toThrow();
  });

  it('flujo completo: registrar → borrar almacenamiento local → restaurar con la misma seed → recuperar la misma dirección', async () => {
    const restoredIdBeforeWipe = identityFromMnemonic(SEED_A);
    let activeIdentity = restoredIdBeforeWipe;

    jest.spyOn(clientModule, 'getArkadeSession').mockImplementation(
      () =>
        ({
          wallet: { identity: activeIdentity },
        }) as unknown as clientModule.ArkadeSession
    );

    // Mini lnurl-server en memoria indexado por sessionId = sha256(token)
    const serverStore = new Map<string, AddressListEntry[]>();
    const authTokensSeen: string[] = [];

    globalThis.fetch = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const auth = headers.get('authorization') ?? '';
      const bearer = auth.replace(/^Bearer\s+/i, '').trim();

      if (url.endsWith('/lnurl/address') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const token = bearer || body.token;
        authTokensSeen.push(token);
        const owner = deriveSessionId(token);
        const entry: AddressListEntry = {
          username: body.username ?? 'alice',
          domain: body.domain ?? DOMAIN,
          status: 'active',
          createdAt: Date.now(),
          lightningAddress: `${body.username ?? 'alice'}@${body.domain ?? DOMAIN}`,
          lnurl: 'lnurl1testaddress',
          handle: body.username ?? 'alice',
          nameless: false,
          sessionLnurl: null,
          arkadeAddress: null,
        };
        serverStore.set(owner, [entry]);
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () => JSON.stringify(entry),
          json: async () => entry,
        } as Response;
      }

      if (url.includes('/lnurl/address/') && url.endsWith('/arkade') && (method === 'POST' || method === 'PUT')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () => JSON.stringify({ status: 'OK' }),
          json: async () => ({ status: 'OK' }),
        } as Response;
      }

      if (url.endsWith('/lnurl/address') && method === 'GET') {
        authTokensSeen.push(bearer);
        const owner = deriveSessionId(bearer);
        const addresses = serverStore.get(owner) ?? [];
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () => JSON.stringify(addresses),
          json: async () => addresses,
        } as Response;
      }

      return {
        ok: false,
        status: 404,
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () => JSON.stringify({ error: 'not_found' }),
        json: async () => ({ error: 'not_found' }),
      } as Response;
    }) as typeof fetch;

    // 1. Registrar dirección Lightning con la seed original.
    const { token: registeredToken, registered } = await registerLightningAddress({
      arkadeAddress: 'tark1example',
      username: 'alice',
    });
    expect(registered.lightningAddress).toBe(`alice@${DOMAIN}`);
    expect(await loadLightningAddress({ recover: false })).toBe(`alice@${DOMAIN}`);

    // 2. Simular borrado completo de la App / pérdida del teléfono.
    await forgetLnurlSecrets();
    __resetSecureStore();
    expect(await loadLightningAddress({ recover: false })).toBeNull();

    // 3. Restaurar la billetera únicamente con la seed de 12 palabras.
    activeIdentity = identityFromMnemonic(SEED_A);
    const restoredToken = await getOrCreateLnurlToken(DOMAIN);
    expect(restoredToken).toBe(registeredToken);

    // 4. `loadLightningAddress()` recupera la dirección desde lnurl-server sin registrarla de nuevo.
    const recovered = await loadLightningAddress({
      arkadeAddress: 'tark1example',
    });
    expect(recovered).toBe(`alice@${DOMAIN}`);

    // 5. Queda cacheada en SecureStore tras la recuperación.
    expect(await loadLightningAddress({ recover: false })).toBe(`alice@${DOMAIN}`);

    // 6. Una seed distinta deriva otro token y NO recupera la dirección de SEED_A.
    __resetSecureStore();
    activeIdentity = identityFromMnemonic(SEED_B);
    expect(await recoverLightningAddress()).toBeNull();
  });

  it('selectRecoveredAddress ignora revocadas y prioriza direcciones activas con nombre', () => {
    const entries: AddressListEntry[] = [
      {
        username: 'old',
        domain: DOMAIN,
        status: 'revoked',
        createdAt: 300,
        lightningAddress: `old@${DOMAIN}`,
        lnurl: 'lnurl1old',
        handle: 'old',
        nameless: false,
        sessionLnurl: null,
      },
      {
        username: null,
        domain: DOMAIN,
        status: 'active',
        createdAt: 200,
        lightningAddress: null,
        lnurl: 'lnurl1session',
        handle: 'sess',
        nameless: true,
        sessionLnurl: 'lnurl1session',
      },
      {
        username: 'alice',
        domain: DOMAIN,
        status: 'active',
        createdAt: 100,
        lightningAddress: `alice@${DOMAIN}`,
        lnurl: 'lnurl1alice',
        handle: 'alice',
        nameless: false,
        sessionLnurl: null,
      },
    ];

    expect(selectRecoveredAddress(entries, DOMAIN)?.lightningAddress).toBe(
      `alice@${DOMAIN}`
    );
  });
});
