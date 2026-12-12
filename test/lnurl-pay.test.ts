import { resolveLightningAddress } from '../src/lib/arkade/lnurl-pay';

// Factura BOLT11 válida de ejemplo (2500u = 250_000 sats) de la especificación BOLT11.
const BOLT11_250K_SATS =
  'lnbc2500u1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpuaztrnwngzn3kdzw5hydlzf03qdgm2hdq27cqv3agm2awhz5se903vruatfhq77w3ls4evs3ch9zw97j25emudupq63nyw24cg27h2rspfj9srp';

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

const jsonResponse = (body: unknown): Response =>
  ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
    json: async () => body,
  }) as Response;

describe('LNURL-pay (resolveLightningAddress)', () => {
  it('rechaza callbacks sin HTTPS', async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({
        tag: 'payRequest',
        callback: 'http://example.com/lnurl/cb',
        minSendable: 1_000,
        maxSendable: 500_000_000,
      })
    );

    await expect(
      resolveLightningAddress('alice@example.com', 1_000)
    ).rejects.toThrow('callback no seguro');
  });

  it('rechaza una factura cuyo importe no coincide con el solicitado (LUD-06)', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          tag: 'payRequest',
          callback: 'https://example.com/lnurl/cb',
          minSendable: 1_000,
          maxSendable: 500_000_000,
        })
      )
      .mockResolvedValueOnce(jsonResponse({ pr: BOLT11_250K_SATS }));

    await expect(
      resolveLightningAddress('alice@example.com', 1_000)
    ).rejects.toThrow('importe distinto al solicitado');
  });

  it('devuelve la factura cuando el callback es HTTPS y el importe coincide', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          tag: 'payRequest',
          callback: 'https://example.com/lnurl/cb',
          minSendable: 1_000,
          maxSendable: 500_000_000,
        })
      )
      .mockResolvedValueOnce(jsonResponse({ pr: BOLT11_250K_SATS }));

    await expect(
      resolveLightningAddress('alice@example.com', 250_000)
    ).resolves.toBe(BOLT11_250K_SATS);
  });
});
