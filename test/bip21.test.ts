import { ArkAddress } from '@arkade-os/sdk';
import { parseDestination } from '../src/lib/bip21';

const TARK = new ArkAddress(
  new Uint8Array(32).fill(3),
  new Uint8Array(32).fill(4),
  'tark'
).encode();

const TESTNET_ONCHAIN = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';

describe('parseDestination y BIP21', () => {
  it('prefiere el parámetro ark= en BIP21 cuando coincide con la red activa', () => {
    const parsed = parseDestination(
      `bitcoin:${TESTNET_ONCHAIN}?amount=0.0002&ark=${TARK}`
    );
    expect(parsed.kind).toBe('arkade');
    expect(parsed.raw).toBe(TARK);
    expect(parsed.amountSats).toBe(20_000);
  });

  it('acepta lightning= con Lightning Address dentro de BIP21', () => {
    const parsed = parseDestination(
      `bitcoin:${TESTNET_ONCHAIN}?amount=0.00005&lightning=alice@arkade.money`
    );
    expect(parsed.kind).toBe('lnurl');
    expect(parsed.raw).toBe('alice@arkade.money');
    expect(parsed.amountSats).toBe(5_000);
  });

  it('ignora amount=0 o negativos en BIP21', () => {
    expect(
      parseDestination(`bitcoin:${TESTNET_ONCHAIN}?amount=0`).amountSats
    ).toBeUndefined();
    expect(
      parseDestination(`bitcoin:${TESTNET_ONCHAIN}?amount=-0.01`).amountSats
    ).toBeUndefined();
  });

  it('reconoce direcciones sueltas y quita prefijo lightning:', () => {
    expect(parseDestination(TARK)).toEqual({ raw: TARK, kind: 'arkade' });
    expect(parseDestination('alice@arkade.money')).toEqual({
      raw: 'alice@arkade.money',
      kind: 'lnurl',
    });
    expect(parseDestination('lightning:lntbs10u1p5xyz').kind).toBe('lightning');
    expect(parseDestination('   ').kind).toBe('unknown');
  });
});
