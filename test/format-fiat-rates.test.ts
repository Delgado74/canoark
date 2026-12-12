import {
  formatBitcoinAmount,
  formatBitcoinParts,
  formatBtc,
  formatSats,
  satsFromInput,
} from '../src/lib/format';
import {
  EMPTY_FIAT_PRICES,
  formatFiat,
  priceFor,
  toFiatAmount,
} from '../src/lib/fiat';

describe('formateo de Bitcoin y fiat', () => {
  it('conserva el signo negativo en formatSats, formatBtc y BIP177', () => {
    expect(formatSats(-1_500)).toBe('-1.500');
    expect(formatSats(null)).toBe('—');
    expect(formatBtc(-50_000_000)).toBe('-0,50000000');
    expect(formatBtc(-150_000_000)).toBe('-1,50000000');
    expect(formatBtc(25_000)).toBe('0,00025000');

    expect(formatBitcoinParts(-1_000, 'BIP177')).toEqual({
      value: '-₿1.000',
      unit: '',
    });
    expect(formatBitcoinAmount(12_345, 'sats')).toBe('12.345 sats');
  });

  it('parsea entradas de satoshis ignorando separadores de miles y valores inválidos', () => {
    expect(satsFromInput('10.000')).toBe(10_000);
    expect(satsFromInput(' 2 500 ')).toBe(2_500);
    expect(satsFromInput('0')).toBe(0);
    expect(satsFromInput('-500')).toBe(0);
    expect(satsFromInput('abc')).toBe(0);
  });

  it('calcula y formatea importes fiat correctamente', () => {
    const prices = { ...EMPTY_FIAT_PRICES, usd: 100_000, cup: 35_000_000 };
    expect(priceFor(prices, 'USD')).toBe(100_000);
    expect(priceFor(EMPTY_FIAT_PRICES, 'USD')).toBe(0);
    expect(toFiatAmount(100_000, 'USD', prices)).toBeCloseTo(100, 6);
    expect(formatFiat(12.5, 'USD')).toBe('$12,50');
    expect(formatFiat(350, 'CUP')).toContain('CUP');
  });
});
