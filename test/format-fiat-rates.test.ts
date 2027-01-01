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
  formatFiatInputValue,
  fromFiatAmount,
  parseFiatInput,
  priceFor,
  toFiatAmount,
} from '../src/lib/fiat';
import { formatUnits, parseUnits, unitsToInput } from '../src/lib/arkade/assets';

describe('formateo de Bitcoin y fiat', () => {
  it('conserva el signo negativo en formatSats, formatBtc y BIP177', () => {
    expect(formatSats(-1_500)).toBe('-1,500');
    expect(formatSats(null)).toBe('—');
    expect(formatBtc(-50_000_000)).toBe('-0.50000000');
    expect(formatBtc(-150_000_000)).toBe('-1.50000000');
    expect(formatBtc(25_000)).toBe('0.00025000');

    expect(formatBitcoinParts(-1_000, 'BIP177')).toEqual({
      value: '-₿1,000',
      unit: '',
    });
    expect(formatBitcoinAmount(12_345, 'sats')).toBe('12,345 sats');
  });

  it('parsea entradas de satoshis ignorando separadores de miles y valores inválidos', () => {
    expect(satsFromInput('10,000')).toBe(10_000);
    expect(satsFromInput('10,000.90')).toBe(10_000);
    expect(satsFromInput('10.5')).toBe(10);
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
    expect(formatFiat(12.5, 'USD')).toBe('$12.50');
    expect(formatFiat(1234.5, 'USD')).toBe('$1,234.50');
    expect(formatFiat(350, 'CUP')).toContain('CUP');
  });

  it('convierte entradas fiat (punto o coma) a sats y viceversa', () => {
    const prices = { ...EMPTY_FIAT_PRICES, usd: 100_000, jpy: 15_000_000 };

    expect(parseFiatInput('12.50')).toBe(12.5);
    expect(parseFiatInput('12,50')).toBe(12.5);
    expect(parseFiatInput(' 0.25 ')).toBe(0.25);
    expect(parseFiatInput('')).toBeNull();
    expect(parseFiatInput('.')).toBeNull();
    expect(parseFiatInput('12.3.4')).toBeNull();
    expect(parseFiatInput('-5')).toBeNull();

    // $100 a $100,000/BTC = 0.001 BTC = 100,000 sats
    expect(fromFiatAmount(100, 'USD', prices)).toBe(100_000);
    expect(fromFiatAmount(12.5, 'USD', prices)).toBe(12_500);
    expect(fromFiatAmount(100, 'USD', EMPTY_FIAT_PRICES)).toBe(0);
    expect(fromFiatAmount(0, 'USD', prices)).toBe(0);

    expect(formatFiatInputValue(12_500, 'USD', prices)).toBe('12.5');
    expect(formatFiatInputValue(100_000, 'USD', prices)).toBe('100');
    expect(formatFiatInputValue(10_000, 'JPY', prices)).toBe('1500');
    expect(formatFiatInputValue(0, 'USD', prices)).toBe('');
  });
});

describe('unidades de activos con coma de miles y punto decimal', () => {
  it('parsea importes con coma de miles y punto de centavos', () => {
    expect(parseUnits('1,000.50', 2)).toBe(100050n);
    expect(parseUnits('45.25', 2)).toBe(4525n);
    expect(parseUnits('1000', 2)).toBe(100000n);
    expect(parseUnits('1,23', 2)).toBeNull();
    expect(parseUnits('1.234', 2)).toBeNull();
  });

  it('formatea importes con coma de miles y punto decimal', () => {
    expect(formatUnits(100050n, 2)).toBe('1,000.5');
    expect(formatUnits(4525n, 2)).toBe('45.25');
    expect(formatUnits(-100050n, 2)).toBe('-1,000.5');
    expect(unitsToInput(100050n, 2)).toBe('1000.5');
  });
});
