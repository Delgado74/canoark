import {
  buildCashClaimLink,
  normalizeCashToken,
} from '../src/lib/arkade/cash';
import {
  consumePendingClaim,
  hasPendingClaim,
  setPendingClaim,
} from '../src/lib/pendingClaim';

describe('enlaces y tokens de vales', () => {
  it('normaliza tokens Arkade Cash y rechaza contenido ajeno', () => {
    expect(normalizeCashToken('  tarkadecash1qqqqtoken  ')).toBe(
      'tarkadecash1qqqqtoken'
    );
    expect(normalizeCashToken('arkadecash1abc123')).toBe('arkadecash1abc123');
    expect(normalizeCashToken('https://example.com')).toBeNull();
    expect(normalizeCashToken('tark1qxy')).toBeNull();
    expect(normalizeCashToken('')).toBeNull();
    expect(normalizeCashToken(null)).toBeNull();
  });

  it('construye el enlace entrante de reclamo', () => {
    expect(buildCashClaimLink('tarkadecash1abc')).toBe(
      'canoark://claim?token=tarkadecash1abc'
    );
  });

  it('conserva el vale pendiente hasta consumirlo una sola vez', () => {
    setPendingClaim(null);
    expect(hasPendingClaim()).toBe(false);
    expect(consumePendingClaim()).toBeNull();

    setPendingClaim('  tarkadecash1pendiente  ');
    expect(hasPendingClaim()).toBe(true);
    expect(consumePendingClaim()).toBe('tarkadecash1pendiente');
    expect(hasPendingClaim()).toBe(false);
    expect(consumePendingClaim()).toBeNull();
  });
});
