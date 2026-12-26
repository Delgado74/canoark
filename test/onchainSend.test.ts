import type { Quote } from '@arkade-os/swap';
import {
  assertOnchainSwapFee,
  isNoRouteError,
  isQuoteExpired,
  quoteOnchainSwap,
  sendOnchainSwap,
} from '../src/lib/arkade/onchainSend';

const ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';

/** Cotización del corredor onchain: `take` neto y `fee` total (solver + claim L1). */
const fakeQuote = (opts: {
  take: number;
  fee: number;
  id?: string;
}): Quote =>
  ({
    id: opts.id ?? 'rfq-1',
    route: { from: 'arkade', to: 'onchain' },
    give: { amount: BigInt(opts.take + opts.fee) },
    take: { amount: BigInt(opts.take) },
    fee: { amount: BigInt(opts.fee) },
    market: { key: 'btc-onchain', source: 'feed' },
    expiresAt: Math.floor(Date.now() / 1000) + 60,
  }) as unknown as Quote;

class FakeSwapError extends Error {
  constructor(name: string) {
    super(name);
    this.name = name;
  }
}

describe('cotización del swap onchain', () => {
  it('pide solo el importe del destinatario y lee el neto y la comisión total', async () => {
    const recipient = 50_000;
    const totalFee = 4_720; // solver + claim L1, ya sumado por el cliente
    const swaps = {
      quote: jest.fn(async () =>
        fakeQuote({ take: recipient, fee: totalFee })
      ),
    };

    const quote = await quoteOnchainSwap({
      swaps,
      address: ADDRESS,
      amountSats: recipient,
    });

    // El cliente hace el gross-up del claim L1: la app no suma nada.
    expect(swaps.quote).toHaveBeenCalledWith({
      to: ADDRESS,
      amount: BigInt(recipient),
      amountOn: 'take',
    });
    expect(quote).toMatchObject({
      address: ADDRESS,
      amountSats: recipient,
      feeSats: totalFee,
      totalSats: recipient + totalFee,
    });
  });

  it('aplica el techo de comisión antes de aceptar', async () => {
    const quote = await quoteOnchainSwap({
      swaps: {
        quote: jest.fn(async () => fakeQuote({ take: 50_000, fee: 4_720 })),
      },
      address: ADDRESS,
      amountSats: 50_000,
    });

    expect(quote).toBeDefined();
    expect(() => assertOnchainSwapFee(quote!, 4_000)).toThrow(/máximo es 4000/);
    expect(() => assertOnchainSwapFee(quote!, 4_720)).not.toThrow();
  });

  it('sin mercado devuelve undefined para caer a la salida del operador', async () => {
    const swaps = {
      quote: jest.fn(async () => {
        throw new FakeSwapError('UnsupportedRoute');
      }),
    };

    await expect(
      quoteOnchainSwap({
        swaps,
        address: ADDRESS,
        amountSats: 50_000,
      })
    ).resolves.toBeUndefined();
    expect(isNoRouteError(new FakeSwapError('UnsupportedRoute'))).toBe(true);
    expect(isNoRouteError(new FakeSwapError('AmountMismatch'))).toBe(false);
  });

  it('una RFQ que no contesta a tiempo no bloquea el envío', async () => {
    const swaps = { quote: jest.fn(() => new Promise<Quote>(() => {})) };

    await expect(
      quoteOnchainSwap({
        swaps,
        address: ADDRESS,
        amountSats: 50_000,
        timeoutMs: 20,
      })
    ).resolves.toBeUndefined();
  });

  it('rechaza una cotización cuyo neto no coincide con el destinatario', async () => {
    const swaps = {
      quote: jest.fn(async () => fakeQuote({ take: 49_000, fee: 4_720 })),
    };

    await expect(
      quoteOnchainSwap({
        swaps,
        address: ADDRESS,
        amountSats: 50_000,
      })
    ).rejects.toThrow(/no cuadra/);
  });

  it('rechaza una cotización que no cuadra entre total, destinatario y comisión', async () => {
    const broken = fakeQuote({ take: 50_000, fee: 4_720 });
    (broken as { give: { amount: bigint } }).give = { amount: 1n };
    const swaps = { quote: jest.fn(async () => broken) };

    await expect(
      quoteOnchainSwap({
        swaps,
        address: ADDRESS,
        amountSats: 50_000,
      })
    ).rejects.toThrow(/no cuadra/);
  });

  it('rechaza un importe por debajo del dust antes de cotizar', async () => {
    const swaps = { quote: jest.fn(async () => fakeQuote({ take: 1, fee: 0 })) };

    await expect(
      quoteOnchainSwap({
        swaps,
        address: ADDRESS,
        amountSats: 100,
      })
    ).rejects.toThrow(/mínimo/);
    expect(swaps.quote).not.toHaveBeenCalled();
  });

  it('acepta y devuelve el id del swap', async () => {
    const swaps = {
      accept: jest.fn(async (quote: Quote) => ({
        id: 'swap-9',
        outcome: 'accepted',
        quote,
      })),
    };

    await expect(
      sendOnchainSwap(swaps as never, {
        address: ADDRESS,
        amountSats: 50_000,
        feeSats: 4_720,
        totalSats: 54_720,
        quote: fakeQuote({ take: 50_000, fee: 4_720 }),
      })
    ).resolves.toMatchObject({ id: 'swap-9', outcome: 'accepted' });
  });
});

describe('taxonomía de errores del corredor', () => {
  it('distingue cotización caducada', () => {
    expect(isQuoteExpired(new FakeSwapError('QuoteExpired'))).toBe(true);
    expect(isQuoteExpired(new FakeSwapError('UnsupportedRoute'))).toBe(false);
  });
});
