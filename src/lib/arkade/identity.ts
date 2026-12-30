import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  bytesToHex,
  hexToBytes,
  utf8ToBytes } from
'@noble/hashes/utils.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { generateMnemonic, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { MnemonicIdentity, type Identity } from '@arkade-os/sdk';
import { ACTIVE_NETWORK } from '../../constants/network';

/**
 * La mnemónica NUNCA se guarda legible: se cifra con una clave derivada de la
 * contraseña del usuario. SecureStore solo actúa como caja fuerte del blob ya
 * cifrado, de modo que la contraseña protege la semilla incluso si alguien
 * consigue leer los datos de la app.
 */import { t } from "../i18n";
const VAULT_KEY = 'canoark.vault.v1';
/** Contraseña cifrada por el Keystore y protegida con biometría (opcional). */
const BIOMETRIC_KEY = 'canoark.passphraseBio.v1';
/** Bandera sin autenticación: indica que existe desbloqueo biométrico. */
const BIOMETRIC_FLAG_KEY = 'canoark.biometricEnabled.v1';
/**
 * Contraseña cifrada por el Keystore sin prompt biométrico. Solo se usa en
 * dispositivos sin biometría Class 3, cuando el usuario elige guardarla.
 */
const DEVICE_PASSPHRASE_KEY = 'canoark.passphraseDevice.v1';
const DEVICE_PASSPHRASE_FLAG_KEY = 'canoark.passphraseSaved.v1';
const MARKER_KEY = 'canoark.hasWallet.v1';
/**
 * Sesión temporal cifrada para respetar el tiempo de bloqueo en segundo plano
 * incluso cuando Android mata el proceso de la app por ahorro de memoria.
 * Se borra al bloquear manualmente, al vencer `expiresAt` o al borrar la wallet.
 */
const SESSION_LEASE_KEY = 'canoark.sessionLease.v1';

/** Claves del esquema anterior, solo para migrar y borrar. */
const LEGACY_MNEMONIC_KEY = 'canoark.mnemonic.v1';
const LEGACY_AUTH_KEY = 'canoark.mnemonicAuth.v1';

export const MIN_PASSPHRASE_LENGTH = 10;

const KDF_ITERATIONS = 210_000;
const SALT_BYTES = 16;
const NONCE_BYTES = 24;
const KEY_BYTES = 32;

const secureOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
};

const biometricOptions = (): SecureStore.SecureStoreOptions => ({
  ...secureOptions,
  requireAuthentication: true,
  authenticationPrompt: t('Desbloquea CanoArk')
});

interface VaultBlob {
  v: 1;
  kdf: 'pbkdf2-sha256';
  iter: number;
  salt: string;
  nonce: string;
  ciphertext: string;
}

/**
 * Comprueba si `expo-secure-store` puede usar biometría en este dispositivo.
 * Es la misma condición que aplica el módulo nativo: exige BIOMETRIC_STRONG
 * (Class 3). En Android 10 devuelve `false`, que es justo lo que evita el
 * error "Biometric authentication status is unknown".
 */
export function canUseBiometrics(): boolean {
  try {
    return SecureStore.canUseBiometricAuthentication();
  } catch {
    return false;
  }
}

export function generateWalletMnemonic(): string {
  return generateMnemonic(wordlist, 128);
}

export function isValidMnemonic(mnemonic: string): boolean {
  return validateMnemonic(mnemonic.trim().toLowerCase(), wordlist);
}

export function normalizeMnemonic(mnemonic: string): string {
  return mnemonic.trim().toLowerCase().split(/\s+/).join(' ');
}

export function validatePassphrase(passphrase: string): void {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(t("La contraseña debe tener al menos {0} caracteres.", [
    MIN_PASSPHRASE_LENGTH])
    );
  }
}

function deriveKey(
passphrase: string,
salt: Uint8Array,
iterations: number)
: Uint8Array {
  return pbkdf2(sha256, utf8ToBytes(passphrase.normalize('NFKC')), salt, {
    c: iterations,
    dkLen: KEY_BYTES
  });
}

/** La frase es ASCII (palabras BIP39 + espacios), así que no hace falta UTF-8. */
function decodePhrase(bytes: Uint8Array): string {
  return String.fromCharCode(...Array.from(bytes));
}

function encryptPhrase(
phrase: string,
passphrase: string)
: {blob: VaultBlob;passphrase: string;} {
  const salt = Crypto.getRandomBytes(SALT_BYTES);
  const nonce = Crypto.getRandomBytes(NONCE_BYTES);
  const key = deriveKey(passphrase, salt, KDF_ITERATIONS);
  const ciphertext = xchacha20poly1305(key, nonce).encrypt(
    utf8ToBytes(phrase)
  );

  return {
    blob: {
      v: 1,
      kdf: 'pbkdf2-sha256',
      iter: KDF_ITERATIONS,
      salt: bytesToHex(salt),
      nonce: bytesToHex(nonce),
      ciphertext: bytesToHex(ciphertext)
    },
    passphrase
  };
}

const MAX_KDF_ITERATIONS = 2_000_000;

async function readVault(): Promise<VaultBlob | null> {
  let raw: string | null;
  try {
    raw = await SecureStore.getItemAsync(VAULT_KEY, secureOptions);
  } catch {
    throw new Error(t("No se pudo leer el almacenamiento seguro del dispositivo. Vuelve a intentarlo.")

    );
  }
  if (!raw) return null;

  let parsed: VaultBlob;
  try {
    parsed = JSON.parse(raw) as VaultBlob;
  } catch {
    throw new Error(t("La bóveda guardada está dañada. Restaura tu billetera con la frase de recuperación.")

    );
  }

  const validIter =
  Number.isInteger(parsed?.iter) &&
  parsed.iter >= KDF_ITERATIONS &&
  parsed.iter <= MAX_KDF_ITERATIONS;
  if (
  parsed?.v !== 1 ||
  parsed.kdf !== 'pbkdf2-sha256' ||
  !validIter ||
  typeof parsed.salt !== 'string' ||
  typeof parsed.nonce !== 'string' ||
  typeof parsed.ciphertext !== 'string')
  {
    throw new Error(t("La bóveda guardada tiene un formato no válido. Restaura tu billetera con la frase de recuperación.")

    );
  }
  return parsed;
}

function decryptVault(blob: VaultBlob, passphrase: string): string {
  let phrase: string;
  let key: Uint8Array | null = null;
  let plaintext: Uint8Array | null = null;
  try {
    key = deriveKey(passphrase, hexToBytes(blob.salt), blob.iter);
    plaintext = xchacha20poly1305(key, hexToBytes(blob.nonce)).decrypt(
      hexToBytes(blob.ciphertext)
    );
    phrase = decodePhrase(plaintext);
  } catch {
    throw new Error(t("Contraseña incorrecta. Inténtalo de nuevo."));
  } finally {
    key?.fill(0);
    plaintext?.fill(0);
  }

  if (!isValidMnemonic(phrase)) {
    throw new Error(t("El contenido guardado no es una frase válida."));
  }
  return normalizeMnemonic(phrase);
}

async function writeVault(phrase: string, passphrase: string): Promise<void> {
  const { blob } = encryptPhrase(phrase, passphrase);
  await SecureStore.setItemAsync(VAULT_KEY, JSON.stringify(blob), secureOptions);
}

async function deleteLegacySecrets(): Promise<void> {
  await Promise.all(
    [LEGACY_MNEMONIC_KEY, LEGACY_AUTH_KEY].map((key) =>
    SecureStore.deleteItemAsync(key).catch(() => undefined)
    )
  );
}

/**
 * Lee una wallet del esquema antiguo (semilla guardada directamente en
 * SecureStore). Solo sirve para migrarla al esquema cifrado con contraseña.
 */
async function readLegacyMnemonic(): Promise<string | null> {
  const needsAuth =
  (await SecureStore.getItemAsync(LEGACY_AUTH_KEY).catch(() => null)) === '1';

  try {
    const raw = await SecureStore.getItemAsync(LEGACY_MNEMONIC_KEY, {
      ...secureOptions,
      ...(needsAuth ? biometricOptions() : {})
    });
    if (!raw) return null;
    const phrase = normalizeMnemonic(raw);
    return isValidMnemonic(phrase) ? phrase : null;
  } catch {
    return null;
  }
}

export async function hasStoredWallet(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(MARKER_KEY)) === '1';
  } catch {
    throw new Error(t("No se pudo acceder al almacenamiento seguro del dispositivo.")

    );
  }
}

export async function hasBiometricUnlock(): Promise<boolean> {
  return (await getSavedPassphraseMode()) === 'biometric';
}

export type SavedPassphraseMode = 'none' | 'biometric' | 'device';

export interface SavedPassphraseResult {
  savedPassphraseMode: SavedPassphraseMode;
  biometricEnabled: boolean;
}

async function clearSavedPassphraseSecrets(): Promise<void> {
  await Promise.all(
    [
    BIOMETRIC_KEY,
    BIOMETRIC_FLAG_KEY,
    DEVICE_PASSPHRASE_KEY,
    DEVICE_PASSPHRASE_FLAG_KEY].
    map((key) => SecureStore.deleteItemAsync(key).catch(() => undefined))
  );
}

/**
 * Modo de desbloqueo guardado. `biometric` exige biometría Class 3; `device`
 * usa solo el Keystore del dispositivo (cifrado en reposo, sin prompt).
 */
export async function getSavedPassphraseMode(): Promise<SavedPassphraseMode> {
  try {
    const [biometricFlag, deviceFlag] = await Promise.all([
    SecureStore.getItemAsync(BIOMETRIC_FLAG_KEY),
    SecureStore.getItemAsync(DEVICE_PASSPHRASE_FLAG_KEY)]
    );
    if (biometricFlag === '1' && canUseBiometrics()) return 'biometric';
    if (deviceFlag === '1') return 'device';
    return 'none';
  } catch {
    return 'none';
  }
}

/**
 * Devuelve la contraseña guardada en modo `device` para autorrellenar el campo
 * al desbloquear. En modo biométrico devuelve null: leerla exige autenticación
 * y el botón Desbloquear la solicita directamente.
 */
export async function readSavedPassphraseForUnlock(): Promise<string | null> {
  const mode = await getSavedPassphraseMode();
  if (mode !== 'device') return null;
  try {
    return await SecureStore.getItemAsync(DEVICE_PASSPHRASE_KEY, secureOptions);
  } catch {
    return null;
  }
}

export interface CreateWalletOptions {
  mnemonic: string;
  passphrase: string;
  /**
   * Guarda la contraseña para desbloquear sin escribirla. Con biometría
   * Class 3 se protege con `requireAuthentication`; sin ella, queda cifrada
   * por el Keystore del dispositivo.
   */
  useBiometrics?: boolean;
}

export interface CreateWalletResult extends SavedPassphraseResult {}

async function writeSavedPassphrase(
passphrase: string,
preferBiometrics: boolean)
: Promise<SavedPassphraseMode> {
  const useBiometrics = preferBiometrics && canUseBiometrics();
  if (useBiometrics) {
    await SecureStore.setItemAsync(BIOMETRIC_KEY, passphrase, biometricOptions());
    await SecureStore.deleteItemAsync(DEVICE_PASSPHRASE_KEY).catch(
      () => undefined
    );
    await SecureStore.deleteItemAsync(DEVICE_PASSPHRASE_FLAG_KEY).catch(
      () => undefined
    );
    await SecureStore.setItemAsync(BIOMETRIC_FLAG_KEY, '1', secureOptions);
    return 'biometric';
  }

  await SecureStore.setItemAsync(
    DEVICE_PASSPHRASE_KEY,
    passphrase,
    secureOptions
  );
  await SecureStore.deleteItemAsync(BIOMETRIC_KEY).catch(() => undefined);
  await SecureStore.deleteItemAsync(BIOMETRIC_FLAG_KEY).catch(() => undefined);
  await SecureStore.setItemAsync(
    DEVICE_PASSPHRASE_FLAG_KEY,
    '1',
    secureOptions
  );
  return 'device';
}

function modeResult(mode: SavedPassphraseMode): SavedPassphraseResult {
  return { savedPassphraseMode: mode, biometricEnabled: mode === 'biometric' };
}

/** Guarda la contraseña (previa verificación) para desbloqueo sin escribirla. */
export async function savePassphraseForUnlock(
passphrase: string,
options: {useBiometrics?: boolean;} = {})
: Promise<SavedPassphraseResult> {
  // Verifica que la contraseña descifra la bóveda antes de guardarla. No se
  // revalida la longitud aquí: una wallet antigua con una contraseña más corta
  // debe poder activar «Recordar contraseña» sin cambiarla.
  await loadWalletMnemonicWithPassphrase(passphrase);

  if (!(await SecureStore.isAvailableAsync())) {
    throw new Error(t("El almacenamiento seguro no está disponible en este dispositivo.")

    );
  }

  let mode: SavedPassphraseMode;
  try {
    mode = await writeSavedPassphrase(
      passphrase,
      options.useBiometrics ?? true
    );
  } catch {
    await clearSavedPassphraseSecrets();
    throw new Error(t("No se pudo guardar la contraseña en el almacenamiento seguro.")

    );
  }
  return modeResult(mode);
}

/** Deja de guardar la contraseña para desbloqueo rápido. */
export async function disableSavedPassphrase(): Promise<void> {
  await clearSavedPassphraseSecrets();
}

/**
 * Crea la bóveda cifrada. La contraseña es siempre obligatoria; guardarla es
 * opcional (biometría Class 3 si está disponible; si no, Keystore del equipo).
 */
export async function createWalletSecrets({
  mnemonic,
  passphrase,
  useBiometrics = false
}: CreateWalletOptions): Promise<CreateWalletResult> {
  const phrase = normalizeMnemonic(mnemonic);
  if (!isValidMnemonic(phrase)) {
    throw new Error(t("La frase de recuperación no es válida."));
  }
  validatePassphrase(passphrase);

  if (!(await SecureStore.isAvailableAsync())) {
    throw new Error(t("El almacenamiento seguro no está disponible en este dispositivo.")

    );
  }

  // Limpia restos de intentos anteriores antes de escribir la nueva bóveda.
  await clearSavedPassphraseSecrets();
  await writeVault(phrase, passphrase);

  let mode: SavedPassphraseMode = 'none';
  if (useBiometrics) {
    try {
      mode = await writeSavedPassphrase(passphrase, true);
    } catch {
      // Si guardar falla, la wallet sigue siendo usable con contraseña.
      await clearSavedPassphraseSecrets();
      mode = 'none';
    }
  }

  await SecureStore.setItemAsync(MARKER_KEY, '1', secureOptions);
  await deleteLegacySecrets();

  return modeResult(mode);
}

export async function loadWalletMnemonicWithPassphrase(
passphrase: string)
: Promise<string> {
  const vault = await readVault();

  if (vault) {
    return decryptVault(vault, passphrase);
  }

  // Sin bóveda nueva: intenta migrar desde el esquema antiguo.
  const legacy = await readLegacyMnemonic();
  if (!legacy) {
    throw new Error(t("No se encontró una billetera guardada. Vuelve a importar tu frase.")

    );
  }

  validatePassphrase(passphrase);
  await writeVault(legacy, passphrase);
  await SecureStore.setItemAsync(MARKER_KEY, '1', secureOptions);
  await deleteLegacySecrets();
  return legacy;
}

export async function loadWalletMnemonicWithBiometrics(): Promise<string> {
  if (!(await hasBiometricUnlock())) {
    throw new Error(t("El desbloqueo con biometría no está configurado."));
  }

  let passphrase: string | null = null;
  try {
    passphrase = await SecureStore.getItemAsync(
      BIOMETRIC_KEY,
      biometricOptions()
    );
  } catch {
    // Huellas cambiadas o clave invalidada por el Keystore.
    throw new Error(t("No se pudo usar la biometría. Introduce tu contraseña para desbloquear.")

    );
  }

  if (!passphrase) {
    throw new Error(t("No se pudo recuperar la contraseña biométrica. Introduce tu contraseña.")

    );
  }

  return loadWalletMnemonicWithPassphrase(passphrase);
}

/**
 * Desbloquea con la contraseña guardada en el dispositivo. Si el modo es
 * biométrico, se pide autenticación; si es `device`, se lee del Keystore.
 */
export async function loadWalletMnemonicWithSavedPassphrase(): Promise<string> {
  const mode = await getSavedPassphraseMode();
  if (mode === 'biometric') {
    return loadWalletMnemonicWithBiometrics();
  }
  if (mode !== 'device') {
    throw new Error(t("No hay una contraseña guardada en este dispositivo."));
  }

  let passphrase: string | null = null;
  try {
    passphrase = await SecureStore.getItemAsync(
      DEVICE_PASSPHRASE_KEY,
      secureOptions
    );
  } catch {
    throw new Error(t("No se pudo leer la contraseña guardada. Introduce tu contraseña.")

    );
  }
  if (!passphrase) {
    throw new Error(t("No se pudo recuperar la contraseña guardada. Introduce tu contraseña.")

    );
  }
  return loadWalletMnemonicWithPassphrase(passphrase);
}

export interface ChangePassphraseResult extends SavedPassphraseResult {}

/**
 * Re-cifra la MISMA semilla con una contraseña nueva. No cambia el esquema de
 * custodia: sigue siendo PBKDF2 + XChaCha20-Poly1305 en SecureStore.
 */
export async function changeWalletPassphrase(
currentPassphrase: string,
nextPassphrase: string,
savePassphrase: boolean)
: Promise<ChangePassphraseResult> {
  const phrase = await loadWalletMnemonicWithPassphrase(currentPassphrase);
  validatePassphrase(nextPassphrase);
  await writeVault(phrase, nextPassphrase);

  let mode: SavedPassphraseMode = 'none';
  if (savePassphrase) {
    try {
      mode = await writeSavedPassphrase(nextPassphrase, true);
    } catch {
      await clearSavedPassphraseSecrets();
      mode = 'none';
    }
  } else {
    await clearSavedPassphraseSecrets();
  }

  await SecureStore.setItemAsync(MARKER_KEY, '1', secureOptions);
  return modeResult(mode);
}

interface SessionLeaseBlob {
  v: 1;
  expiresAt: number;
  key: string;
  nonce: string;
  ciphertext: string;
}

export async function saveSessionLease(
  mnemonic: string,
  durationMs: number,
  now: number = Date.now()
): Promise<void> {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    await clearSessionLease();
    return;
  }
  const normalized = normalizeMnemonic(mnemonic);
  if (!isValidMnemonic(normalized)) return;

  const key = Crypto.getRandomBytes(KEY_BYTES);
  const nonce = Crypto.getRandomBytes(NONCE_BYTES);
  const ciphertext = xchacha20poly1305(key, nonce).encrypt(
    utf8ToBytes(normalized)
  );
  const blob: SessionLeaseBlob = {
    v: 1,
    expiresAt: now + durationMs,
    key: bytesToHex(key),
    nonce: bytesToHex(nonce),
    ciphertext: bytesToHex(ciphertext),
  };
  try {
    await SecureStore.setItemAsync(
      SESSION_LEASE_KEY,
      JSON.stringify(blob),
      secureOptions
    );
  } catch {
    // Si SecureStore falla, no rompemos la sesión activa; simplemente pedirá desbloqueo al reabrir.
  }
}

export async function clearSessionLease(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_LEASE_KEY).catch(() => undefined);
}

export async function resumeSessionLease(
  now: number = Date.now()
): Promise<string | null> {
  let raw: string | null = null;
  try {
    raw = await SecureStore.getItemAsync(SESSION_LEASE_KEY, secureOptions);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<SessionLeaseBlob>;
    if (
      parsed.v !== 1 ||
      typeof parsed.expiresAt !== 'number' ||
      !Number.isFinite(parsed.expiresAt) ||
      typeof parsed.key !== 'string' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.ciphertext !== 'string'
    ) {
      await clearSessionLease();
      return null;
    }

    if (now > parsed.expiresAt) {
      await clearSessionLease();
      return null;
    }

    const plain = xchacha20poly1305(
      hexToBytes(parsed.key),
      hexToBytes(parsed.nonce)
    ).decrypt(hexToBytes(parsed.ciphertext));
    const phrase = decodePhrase(plain);
    if (!isValidMnemonic(phrase)) {
      await clearSessionLease();
      return null;
    }
    return phrase;
  } catch {
    await clearSessionLease();
    return null;
  }
}

export async function deleteWalletSecrets(): Promise<void> {
  await Promise.all(
    [
    VAULT_KEY,
    BIOMETRIC_KEY,
    BIOMETRIC_FLAG_KEY,
    DEVICE_PASSPHRASE_KEY,
    DEVICE_PASSPHRASE_FLAG_KEY,
    MARKER_KEY,
    SESSION_LEASE_KEY,
    LEGACY_MNEMONIC_KEY,
    LEGACY_AUTH_KEY].
    map((key) => SecureStore.deleteItemAsync(key).catch(() => undefined))
  );
}

export function identityFromMnemonic(mnemonic: string): MnemonicIdentity {
  return MnemonicIdentity.fromMnemonic(normalizeMnemonic(mnemonic), {
    isMainnet: ACTIVE_NETWORK.isMainnet
  });
}

/** Public key comprimida (33 bytes) en hex, la que espera lnurl-server. */
export async function compressedPublicKeyHex(
identity: Identity)
: Promise<string> {
  const bytes = await identity.compressedPublicKey();
  return Array.from(bytes).
  map((b) => b.toString(16).padStart(2, '0')).
  join('');
}
