import * as SecureStore from 'expo-secure-store';
import { MnemonicIdentity } from '@arkade-os/sdk';
import {
  changeWalletPassphrase,
  compressedPublicKeyHex,
  createWalletSecrets,
  disableSavedPassphrase,
  generateWalletMnemonic,
  getSavedPassphraseMode,
  hasStoredWallet,
  identityFromMnemonic,
  isValidMnemonic,
  loadWalletMnemonicWithPassphrase,
  loadWalletMnemonicWithSavedPassphrase,
  readSavedPassphraseForUnlock,
  normalizeMnemonic,
  savePassphraseForUnlock,
  validatePassphrase,
} from '../src/lib/arkade/identity';
import { __resetSecureStore } from './mocks/expoSecureStore';

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

beforeEach(() => {
  __resetSecureStore();
});

describe('identidad Arkade', () => {
  it('deriva la ruta BIP86 de testnet en la red configurada por defecto', () => {
    const identity = identityFromMnemonic(MNEMONIC);
    expect(identity.descriptor).toContain("86'/1'/0'");
    expect(identity.descriptor).toContain('tpub');
  });

  it('deriva la ruta BIP86 de mainnet desde el SDK', async () => {
    const identity = MnemonicIdentity.fromMnemonic(MNEMONIC, {
      isMainnet: true,
    });
    expect(identity.descriptor).toContain("86'/0'/0'");
    expect(identity.descriptor).toContain('xpub');
  });

  it('publica una clave comprimida de 33 bytes', async () => {
    const identity = identityFromMnemonic(MNEMONIC);
    const publicKey = await compressedPublicKeyHex(identity);
    expect(publicKey).toMatch(/^(02|03)[0-9a-f]{64}$/);
  });

  it('la firma ECDSA del token LNURL es determinista; la Schnorr no', async () => {
    const identity = identityFromMnemonic(MNEMONIC);
    const message = new TextEncoder().encode('canoark:lnurl:session');

    const ecdsaA = await identity.signMessage(message, 'ecdsa');
    const ecdsaB = await identity.signMessage(message, 'ecdsa');
    expect(Buffer.from(ecdsaA).equals(Buffer.from(ecdsaB))).toBe(true);

    const schnorrA = await identity.signMessage(message, 'schnorr');
    const schnorrB = await identity.signMessage(message, 'schnorr');
    expect(Buffer.from(schnorrA).equals(Buffer.from(schnorrB))).toBe(false);
  });

  it('normaliza y valida frases BIP39 de 12 palabras', () => {
    const generated = generateWalletMnemonic();
    expect(generated.trim().split(/\s+/)).toHaveLength(12);
    expect(isValidMnemonic(normalizeMnemonic(`  ${generated.toUpperCase()}  `))).toBe(
      true
    );
    expect(isValidMnemonic('no es una frase')).toBe(false);
  });

  it('exige una contraseña de al menos 10 caracteres', () => {
    expect(() => validatePassphrase('123456789')).toThrow('al menos 10');
    expect(() => validatePassphrase('1234567890')).not.toThrow();
  });

  it('cifra la bóveda con contraseña y la restaura sin exponer la frase', async () => {
    const passphrase = 'passphrase-de-prueba';
    await createWalletSecrets({ mnemonic: MNEMONIC, passphrase });

    const restored = await loadWalletMnemonicWithPassphrase(passphrase);
    expect(restored).toBe(MNEMONIC);
    await expect(
      loadWalletMnemonicWithPassphrase('passphrase-equivocada')
    ).rejects.toThrow('Contraseña incorrecta');
  });

  it('distingue una bóveda dañada de la ausencia de billetera', async () => {
    await SecureStore.setItemAsync('canoark.vault.v1', '{json-roto');
    await expect(
      loadWalletMnemonicWithPassphrase('passphrase-de-prueba')
    ).rejects.toThrow('dañada');

    await SecureStore.setItemAsync(
      'canoark.vault.v1',
      JSON.stringify({
        v: 1,
        kdf: 'pbkdf2-sha256',
        iter: 1,
        salt: '00',
        nonce: '00',
        ciphertext: '00',
      })
    );
    await expect(
      loadWalletMnemonicWithPassphrase('passphrase-de-prueba')
    ).rejects.toThrow('formato no válido');
  });

  it('propaga errores del Keystore en hasStoredWallet en vez de devolver false', async () => {
    const spy = jest
      .spyOn(SecureStore, 'getItemAsync')
      .mockRejectedValueOnce(new Error('keystore unavailable'));
    try {
      await expect(hasStoredWallet()).rejects.toThrow('almacenamiento seguro');
    } finally {
      spy.mockRestore();
    }
  });

  it('guarda la contraseña cifrada en el Keystore y desbloquea sin escribirla', async () => {
    const passphrase = 'passphrase-de-prueba';
    await createWalletSecrets({ mnemonic: MNEMONIC, passphrase });
    expect(await getSavedPassphraseMode()).toBe('none');

    const saved = await savePassphraseForUnlock(passphrase, {
      useBiometrics: true,
    });
    expect(saved.savedPassphraseMode).toBe('device');
    expect(saved.biometricEnabled).toBe(false);
    expect(await getSavedPassphraseMode()).toBe('device');
    expect(await loadWalletMnemonicWithSavedPassphrase()).toBe(MNEMONIC);
    expect(await readSavedPassphraseForUnlock()).toBe(passphrase);

    await disableSavedPassphrase();
    expect(await getSavedPassphraseMode()).toBe('none');
    expect(await readSavedPassphraseForUnlock()).toBeNull();
    await expect(loadWalletMnemonicWithSavedPassphrase()).rejects.toThrow(
      'No hay una contraseña guardada'
    );
  });

  it('no guarda una contraseña incorrecta', async () => {
    await createWalletSecrets({
      mnemonic: MNEMONIC,
      passphrase: 'passphrase-de-prueba',
    });
    await expect(
      savePassphraseForUnlock('passphrase-equivocada')
    ).rejects.toThrow('Contraseña incorrecta');
    expect(await getSavedPassphraseMode()).toBe('none');
  });

  it('al cambiar la contraseña actualiza la copia guardada', async () => {
    await createWalletSecrets({
      mnemonic: MNEMONIC,
      passphrase: 'passphrase-de-prueba',
      useBiometrics: true,
    });
    expect(await getSavedPassphraseMode()).toBe('device');

    const changed = await changeWalletPassphrase(
      'passphrase-de-prueba',
      'passphrase-nueva',
      true
    );
    expect(changed.savedPassphraseMode).toBe('device');
    expect(await loadWalletMnemonicWithSavedPassphrase()).toBe(MNEMONIC);
    expect(
      await loadWalletMnemonicWithPassphrase('passphrase-nueva')
    ).toBe(MNEMONIC);
    await expect(
      loadWalletMnemonicWithPassphrase('passphrase-de-prueba')
    ).rejects.toThrow('Contraseña incorrecta');
  });

  it('deja de guardar la contraseña al desactivar la opción', async () => {
    await createWalletSecrets({
      mnemonic: MNEMONIC,
      passphrase: 'passphrase-de-prueba',
      useBiometrics: true,
    });
    expect(await getSavedPassphraseMode()).toBe('device');

    const changed = await changeWalletPassphrase(
      'passphrase-de-prueba',
      'passphrase-nueva',
      false
    );
    expect(changed.savedPassphraseMode).toBe('none');
    expect(await getSavedPassphraseMode()).toBe('none');
    await expect(loadWalletMnemonicWithSavedPassphrase()).rejects.toThrow(
      'No hay una contraseña guardada'
    );
  });


  it('usa el modo biométrico cuando el dispositivo lo permite', async () => {
    const spy = jest
      .spyOn(SecureStore, 'canUseBiometricAuthentication')
      .mockReturnValue(true);
    try {
      const passphrase = 'passphrase-de-prueba';
      const created = await createWalletSecrets({
        mnemonic: MNEMONIC,
        passphrase,
        useBiometrics: true,
      });
      expect(created.savedPassphraseMode).toBe('biometric');
      expect(created.biometricEnabled).toBe(true);
      expect(await getSavedPassphraseMode()).toBe('biometric');
      expect(await readSavedPassphraseForUnlock()).toBeNull();
      expect(await loadWalletMnemonicWithSavedPassphrase()).toBe(MNEMONIC);

      const changed = await changeWalletPassphrase(
        passphrase,
        'passphrase-nueva',
        true
      );
      expect(changed.savedPassphraseMode).toBe('biometric');
      expect(await loadWalletMnemonicWithSavedPassphrase()).toBe(MNEMONIC);
    } finally {
      spy.mockRestore();
    }
  });

});
