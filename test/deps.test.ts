import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * El peer de `nostr-tools` es exacto: un `^2.26.0` rompe la instalación con
 * ERESOLVE. Comprobar los manifest instalados detecta la rotura aunque el
 * lockfile se haya regenerado con `--legacy-peer-deps`.
 */
const root = resolve(__dirname, '..');

const manifest = (relative: string): Record<string, any> =>
  JSON.parse(readFileSync(resolve(root, relative), 'utf8'));

const app = manifest('package.json');
const sdk = manifest('node_modules/@arkade-os/sdk/package.json');
const swap = manifest('node_modules/@arkade-os/swap/package.json');
const lnurl = manifest('node_modules/@arkade-os/lnurl-client/package.json');
const nostr = manifest('node_modules/nostr-tools/package.json');

describe('manifiestos de dependencias Arkade', () => {
  it('fija versiones exactas en package.json', () => {
    for (const name of [
      '@arkade-os/sdk',
      '@arkade-os/swap',
      '@arkade-os/lnurl-client',
      'nostr-tools',
    ]) {
      expect(app.dependencies[name]).toBe(manifest(`node_modules/${name}/package.json`).version);
    }
  });

  it('fija en la app el nostr-tools exacto que declara @arkade-os/swap', () => {
    // 0.1.16 y anteriores lo exigían como peer exacto; 0.1.17 lo movió a
    // dependencies con la misma versión fija. En ambos casos debe coincidir.
    const declared =
      swap.peerDependencies?.['nostr-tools'] ??
      swap.dependencies?.['nostr-tools'];
    expect(declared).toBe(nostr.version);
    expect(app.dependencies['nostr-tools']).toBe(declared);
  });

  it('mantiene sdk y swap en la versión que el paquete swap declara', () => {
    expect(swap.dependencies['@arkade-os/sdk']).toBe(sdk.version);
  });

  it('mantiene lnurl-client compatible con la versión instalada del SDK', () => {
    // El peer es `>=0.5.0-rc.0`: basta con que siga en la serie 0.5.x.
    expect(lnurl.peerDependencies['@arkade-os/sdk']).toContain('0.5.0');
    expect(sdk.version).toMatch(/^0\.5\./);
  });
});
