import { Ndef } from 'react-native-nfc-manager';
import { decodeNdefRecords } from '../src/lib/nfc';
import {
  assertLnurlWithdrawAmount,
  decodeBech32Lnurl,
  encodeBech32Lnurl,
  fetchLnurlWithdraw,
  lightningAddressToLnurl,
  parseLnurlWithdrawUrl,
  submitLnurlWithdraw,
} from '../src/lib/arkade/lnurl-withdraw';
import {
  isLnurlPayTarget,
  resolveLnurlPayUrl,
} from '../src/lib/arkade/lnurl-pay';
import { parseDestination } from '../src/lib/bip21';

describe('NFC NDEF decoding', () => {
  it('decodifica un registro NDEF URI con esquema lnurlw://', () => {
    const uri = 'lnurlw://card.example.com/bolt?p=abc&c=def';
    const record = {
      id: [],
      tnf: Ndef.TNF_WELL_KNOWN,
      type: Ndef.RTD_URI,
      payload: [0x00, ...Array.from(Buffer.from(uri, 'utf8'))],
    };
    expect(decodeNdefRecords([record])).toBe(uri);
  });

  it('decodifica un registro NDEF URI con prefijo https:// (0x04)', () => {
    const record = {
      id: [],
      tnf: Ndef.TNF_WELL_KNOWN,
      type: Ndef.RTD_URI,
      payload: [0x04, ...Array.from(Buffer.from('card.example.com/w', 'utf8'))],
    };
    expect(decodeNdefRecords([record])).toBe('https://card.example.com/w');
  });

  it('decodifica un registro NDEF Text con dirección Lightning o Arkade', () => {
    const text = 'alice@arkade.money';
    const lang = Array.from(Buffer.from('en', 'utf8'));
    const record = {
      id: [],
      tnf: Ndef.TNF_WELL_KNOWN,
      type: Ndef.RTD_TEXT,
      payload: [lang.length, ...lang, ...Array.from(Buffer.from(text, 'utf8'))],
    };
    expect(decodeNdefRecords([record])).toBe(text);
  });

  it('devuelve null ante mensajes vacíos o sin registros legibles', () => {
    expect(decodeNdefRecords(undefined)).toBeNull();
    expect(decodeNdefRecords([])).toBeNull();
  });
});

describe('LNURL-withdraw (LNURL-W) parsing y flujo HTTP', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('decodifica lnurlw://, lnurl1… bech32 y rechaza http:// inseguro', () => {
    expect(parseLnurlWithdrawUrl('lnurlw://bolt.example.com/lnurlw?p=1&c=2')).toBe(
      'https://bolt.example.com/lnurlw?p=1&c=2'
    );

    const encoded = encodeBech32Lnurl('https://bolt.example.com/withdraw/123');
    expect(decodeBech32Lnurl(encoded)).toBe('https://bolt.example.com/withdraw/123');
    expect(parseLnurlWithdrawUrl(`lightning:${encoded.toUpperCase()}`)).toBe(
      'https://bolt.example.com/withdraw/123'
    );

    // HTTP sin TLS se rechaza.
    const insecure = encodeBech32Lnurl('http://insecure.example.com/w');
    expect(decodeBech32Lnurl(insecure)).toBeNull();
    expect(parseLnurlWithdrawUrl('http://insecure.example.com/w')).toBeNull();
  });

  it('consulta withdrawRequest, valida límites y envía callback k1 + pr', async () => {
    const calls: string[] = [];
    globalThis.fetch = jest.fn(async (input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (calls.length === 1) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              tag: 'withdrawRequest',
              callback: 'https://bolt.example.com/cb',
              k1: 'secret-k1',
              defaultDescription: 'Bolt Card',
              minWithdrawable: 100_000,
              maxWithdrawable: 5_000_000,
            }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'OK' }),
      } as Response;
    }) as typeof fetch;

    const req = await fetchLnurlWithdraw('lnurlw://bolt.example.com/scan?p=aa&c=bb');
    expect(req).toEqual({
      callback: 'https://bolt.example.com/cb',
      k1: 'secret-k1',
      minSats: 100,
      maxSats: 5000,
      defaultDescription: 'Bolt Card',
    });

    expect(() => assertLnurlWithdrawAmount(req, 50)).toThrow(/100/);
    expect(() => assertLnurlWithdrawAmount(req, 6000)).toThrow(/5,000|5\.000/);
    expect(() => assertLnurlWithdrawAmount(req, 1000)).not.toThrow();

    await submitLnurlWithdraw(req, 'lnbc10u1testinvoice');
    expect(calls[1]).toBe(
      'https://bolt.example.com/cb?k1=secret-k1&pr=lnbc10u1testinvoice'
    );
  });

  it('rechaza respuestas que no son withdrawRequest', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ tag: 'payRequest', callback: 'https://a.com' }),
    })) as unknown as typeof fetch;

    await expect(
      fetchLnurlWithdraw('lnurlw://bolt.example.com/scan')
    ).rejects.toThrow(/LNURL-W/);
  });
});

describe('Destinos NFC para Pagar (LNURL-pay y esquema ark:)', () => {
  it('reconoce lnurlp:// y lnurl1… como destino lnurl', () => {
    const lnurlp = 'lnurlp://pay.example.com/.well-known/lnurlp/alice';
    expect(isLnurlPayTarget(lnurlp)).toBe(true);
    expect(resolveLnurlPayUrl(lnurlp)).toBe(
      'https://pay.example.com/.well-known/lnurlp/alice'
    );
    expect(parseDestination(lnurlp).kind).toBe('lnurl');

    const bech32 = encodeBech32Lnurl('https://pay.example.com/lnurlp/bob');
    expect(isLnurlPayTarget(bech32)).toBe(true);
    expect(parseDestination(bech32).kind).toBe('lnurl');
  });

  it('deriva el LNURL bech32 (lnurl1…) desde una Lightning Address y valida round-trip', () => {
    const lnurl = lightningAddressToLnurl('alice@arkade.money');
    expect(lnurl).toMatch(/^lnurl1/);
    expect(decodeBech32Lnurl(lnurl!)).toBe(
      'https://arkade.money/.well-known/lnurlp/alice'
    );

    // Si ya es un lnurl1… válido, lo devuelve normalizado.
    expect(lightningAddressToLnurl(lnurl!.toUpperCase())).toBe(lnurl);
    expect(lightningAddressToLnurl('not-an-address')).toBeNull();
  });
});
