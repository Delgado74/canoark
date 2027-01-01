import NfcManager, {
  Ndef,
  NfcTech,
  type NdefRecord,
} from 'react-native-nfc-manager';
import { t } from './i18n';

let started = false;

/**
 * Decodifica el primer registro NDEF legible (URI o texto) de una etiqueta NFC.
 * Pura y sin dependencias nativas para poder probarla directamente en Jest.
 */
export function decodeNdefRecords(records: NdefRecord[] | undefined): string | null {
  if (!records || records.length === 0) return null;

  for (const record of records) {
    const payload = Array.isArray(record.payload)
      ? Uint8Array.from(record.payload)
      : undefined;
    if (!payload || payload.length === 0) continue;

    if (Ndef.isType(record, Ndef.TNF_WELL_KNOWN, Ndef.RTD_URI)) {
      const uri = Ndef.uri.decodePayload(payload).trim();
      if (uri) return uri;
    }

    if (Ndef.isType(record, Ndef.TNF_WELL_KNOWN, Ndef.RTD_TEXT)) {
      const text = Ndef.text.decodePayload(payload).trim();
      if (text) return text;
    }

    if (record.tnf === Ndef.TNF_ABSOLUTE_URI && Array.isArray(record.payload)) {
      const uri = Ndef.util.bytesToString(record.payload).trim();
      if (uri) return uri;
    }
  }

  return null;
}

/** Comprueba si el dispositivo tiene hardware NFC disponible. */
export async function isNfcSupported(): Promise<boolean> {
  try {
    return await NfcManager.isSupported();
  } catch {
    return false;
  }
}

/** Comprueba si el NFC está activado en los ajustes del dispositivo. */
export async function isNfcEnabled(): Promise<boolean> {
  try {
    return await NfcManager.isEnabled();
  } catch {
    return false;
  }
}

/** Abre la pantalla de ajustes NFC del sistema (Android). */
export async function openNfcSettings(): Promise<void> {
  try {
    await NfcManager.goToNfcSetting();
  } catch {
    // Algunos dispositivos no exponen el intent directo de ajustes NFC.
  }
}

/** Cancela cualquier sesión NFC activa. */
export async function cancelNfcScan(): Promise<void> {
  try {
    await NfcManager.cancelTechnologyRequest();
  } catch {
    // No había una sesión activa o ya se había cerrado.
  }
}

/**
 * Espera a que el usuario acerque una tarjeta/tag NFC con un registro NDEF
 * legible y devuelve su contenido (URI o texto).
 */
export async function readNdefPayload(): Promise<string> {
  if (!started) {
    await NfcManager.start();
    started = true;
  }

  try {
    await NfcManager.requestTechnology(NfcTech.Ndef);
    const tag = await NfcManager.getTag();
    const decoded = decodeNdefRecords(tag?.ndefMessage);
    if (!decoded) {
      throw new Error(
        t("La tarjeta NFC no contiene una dirección ni enlace legible.")
      );
    }
    return decoded;
  } finally {
    await cancelNfcScan();
  }
}
