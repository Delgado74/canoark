import {
  buildCashClaimLink,
  buildCashShareMessage,
  extractCashToken,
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

  it('extrae el token de un enlace, un mensaje o un texto con token', () => {
    expect(extractCashToken('canoark://claim?token=tarkadecash1abc')).toBe(
      'tarkadecash1abc'
    );
    expect(
      extractCashToken(
        'Te comparto un vale: canoark://claim?token=tarkadecash1mensaje fuera'
      )
    ).toBe('tarkadecash1mensaje');
    expect(
      extractCashToken(
        'Mira esto https://example.com/x?token=arkadecash1query&otra=1'
      )
    ).toBe('arkadecash1query');
    expect(extractCashToken('  arkadecash1suelto  ')).toBe('arkadecash1suelto');
    expect(extractCashToken('hola sin vale')).toBeNull();
    expect(extractCashToken('')).toBeNull();
  });

  it('construye el enlace entrante de reclamo', () => {
    expect(buildCashClaimLink('tarkadecash1abc')).toBe(
      'canoark://claim?token=tarkadecash1abc'
    );
  });

  it('incluye enlace y token en el mensaje para compartir', () => {
    const message = buildCashShareMessage('tarkadecash1abc');
    expect(message).toContain('canoark://claim?token=tarkadecash1abc');
    expect(message).toContain('Token: tarkadecash1abc');
    expect(extractCashToken(message)).toBe('tarkadecash1abc');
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
