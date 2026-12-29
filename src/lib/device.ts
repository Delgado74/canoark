import { Alert, Linking } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { errorMessage } from './errors';

/**
 * Copia texto al portapapeles capturando errores nativos.
 * Si se indica `alertTitle`, muestra confirmación cuando tiene éxito.
 */import { t } from "./i18n";
export async function copyToClipboard(
value: string,
options?: {alertTitle?: string;alertMessage?: string;})
: Promise<boolean> {
  try {
    await Clipboard.setStringAsync(value);
    if (options?.alertTitle) {
      Alert.alert(options.alertTitle, options.alertMessage);
    }
    return true;
  } catch (err) {
    Alert.alert(t("No se pudo copiar"), errorMessage(err));
    return false;
  }
}

/**
 * Abre una URL externa y avisa al usuario si el dispositivo no puede abrirla.
 */
export async function openExternalUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch (err) {
    Alert.alert(t("No se pudo abrir el enlace"), errorMessage(err));
    return false;
  }
}
