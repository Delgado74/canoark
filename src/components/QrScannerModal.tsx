import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View } from
'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CameraView,
  scanFromURLAsync,
  useCameraPermissions,
  type BarcodeScanningResult,
  type CameraType } from
'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import { Button, ErrorBanner } from './ui';
import { Icon } from './Icon';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { errorMessage } from '../lib/format';
import { t } from '../lib/i18n';

const IMAGE_SCAN_TIMEOUT_MS = 8_000;

function scanQrFromUri(uri: string): Promise<BarcodeScanningResult[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          t("No se pudo analizar la imagen a tiempo. Prueba con otra imagen.")
        )
      );
    }, IMAGE_SCAN_TIMEOUT_MS);

    scanFromURLAsync(uri, ['qr'])
      .then((results) => {
        clearTimeout(timer);
        resolve(results);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Escáner QR a pantalla completa. Solo admite códigos QR y entrega el
 * contenido a `onScanned`. Si `onScanned` devuelve un texto, se muestra como
 * error y la cámara sigue escaneando.
 */
export function QrScannerModal({
  visible,
  title = t("Escanear QR"),
  hint,
  onClose,
  onScanned






}: {visible: boolean;title?: string;hint?: string;onClose: () => void;onScanned: (data: string) => string | null | void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [scanError, setScanError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [facing, setFacing] = useState<CameraType>('back');
  const [torch, setTorch] = useState(false);
  const lastScanRef = useRef<{data: string;at: number;} | null>(null);
  const requestedRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      requestedRef.current = false;
      setScanError(null);
      setPicking(false);
      setTorch(false);
      setFacing('back');
      lastScanRef.current = null;
      return;
    }
    setScanError(null);
    lastScanRef.current = null;
    void getPermission();
  }, [visible, getPermission]);

  // Al volver desde los ajustes del sistema, revalida el permiso de cámara.
  useEffect(() => {
    if (!visible) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void getPermission();
    });
    return () => sub.remove();
  }, [visible, getPermission]);

  const askPermission = useCallback(async () => {
    setScanError(null);
    try {
      await requestPermission();
    } catch (err) {
      setScanError(t("No se pudo solicitar el permiso de cámara: {0}", [
      errorMessage(err)])
      );
    }
  }, [requestPermission]);

  const openSystemSettings = useCallback(async () => {
    setScanError(null);
    try {
      await Linking.openSettings();
    } catch (err) {
      setScanError(t("No se pudieron abrir los ajustes del sistema: {0}", [
      errorMessage(err)])
      );
    }
  }, []);

  useEffect(() => {
    if (
    !visible ||
    !permission ||
    permission.granted ||
    !permission.canAskAgain ||
    requestedRef.current)
    {
      return;
    }
    requestedRef.current = true;
    // Pequeña espera para que el Modal termine de montarse en Android antes
    // de lanzar el diálogo nativo de permiso de cámara.
    const timer = setTimeout(() => {
      void askPermission();
    }, 250);
    return () => clearTimeout(timer);
  }, [visible, permission, askPermission]);

  const handleScanned = useCallback(
    (result: BarcodeScanningResult) => {
      const data = result.data?.trim();
      if (!data) return;
      const now = Date.now();
      const last = lastScanRef.current;
      // Evita repetir el mismo código mientras la cámara lo sigue enfocando.
      if (last && last.data === data && now - last.at < 1500) return;
      lastScanRef.current = { data, at: now };
      const error = onScanned(data);
      setScanError(typeof error === 'string' && error ? error : null);
    },
    [onScanned]
  );

  const pickFromGallery = useCallback(async () => {
    setScanError(null);
    setPicking(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'image/*',
        copyToCacheDirectory: true,
        multiple: false
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      const results = await scanQrFromUri(picked.assets[0].uri);
      const data = results.find((item) => item.data?.trim())?.data?.trim();
      if (!data) {
        setScanError(
          t("No se encontró ningún código QR en la imagen seleccionada.")
        );
        return;
      }
      const error = onScanned(data);
      setScanError(typeof error === 'string' && error ? error : null);
    } catch (err) {
      setScanError(
        t("No se pudo leer el QR de la imagen: {0}", [errorMessage(err)])
      );
    } finally {
      setPicking(false);
    }
  }, [onScanned]);

  const toggleFacing = useCallback(() => {
    setFacing((prev) => {
      const next: CameraType = prev === 'back' ? 'front' : 'back';
      if (next === 'front') setTorch(false);
      return next;
    });
  }, []);

  const toggleTorch = useCallback(() => {
    if (facing === 'front') return;
    setTorch((prev) => !prev);
  }, [facing]);

  const granted = permission?.granted ?? false;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaView
        style={styles.safe}
        edges={['top', 'bottom']}
        accessibilityViewIsModal
      >
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Cerrar escáner")}
            onPress={onClose}
            hitSlop={12}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Text style={styles.close}>{t("Cerrar")}</Text>
          </Pressable>
        </View>

        <View style={styles.viewport}>
          {visible && granted ?
          <>
              <CameraView
              style={StyleSheet.absoluteFill}
              facing={facing}
              enableTorch={torch && facing === 'back'}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleScanned}
            />
              <View pointerEvents="none" style={styles.overlay}>
                <View style={styles.frame} />
              </View>
            </> :

          <View style={styles.permission}>
              {permission ?
            <>
                  <Text style={styles.permissionTitle}>
                    {permission.canAskAgain ? t("Permiso para usar la cámara") : t("Cámara bloqueada")

                }
                  </Text>
                  <Text style={styles.permissionText}>
                    {permission.canAskAgain ? t("CanoArk necesita la cámara solo para leer códigos QR. No se guarda ninguna imagen.") : t("Activa el permiso de cámara en los ajustes del sistema para escanear códigos QR.")

                }
                  </Text>
                  <Button
                    title={t("Permitir cámara")}
                    onPress={() => void askPermission()}
                  />
                  {!permission.canAskAgain ?
                  <Button
                    title={t("Abrir ajustes")}
                    variant="secondary"
                    onPress={() => void openSystemSettings()}
                  /> :
                  null}
                </> :

            <Text style={styles.permissionText}>{t("Comprobando permiso de cámara…")}

            </Text>
            }
            </View>
          }
        </View>

        <View style={styles.footer}>
          {scanError ?
          <ErrorBanner
            message={scanError}
            onDismiss={() => setScanError(null)}
          /> :
          null}
          <View style={styles.controlsRow}>
            {granted ?
            <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    torch ? t("Desactivar flash") : t("Activar flash")
                  }
                  accessibilityState={{ selected: torch, disabled: facing === 'front' }}
                  disabled={facing === 'front'}
                  onPress={toggleTorch}
                  style={({ pressed }) => [
                    styles.controlButton,
                    torch && styles.controlButtonActive,
                    pressed && styles.pressed,
                    facing === 'front' && styles.disabled
                  ]}
                >
                  <Icon
                    name={torch ? 'flash' : 'flash-outline'}
                    size={18}
                    color={colors.primary}
                  />
                  <Text style={styles.controlButtonText} numberOfLines={1}>
                    {t("Flash")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("Cambiar de cámara")}
                  onPress={toggleFacing}
                  style={({ pressed }) => [
                    styles.controlButton,
                    pressed && styles.pressed
                  ]}
                >
                  <Icon
                    name="camera-reverse-outline"
                    size={18}
                    color={colors.primary}
                  />
                  <Text style={styles.controlButtonText} numberOfLines={1}>
                    {t("Girar")}
                  </Text>
                </Pressable>
              </> :
            null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Elegir QR de galería")}
              disabled={picking}
              onPress={() => void pickFromGallery()}
              style={({ pressed }) => [
                styles.controlButton,
                pressed && styles.pressed,
                picking && styles.disabled
              ]}
            >
              {picking ?
              <ActivityIndicator size="small" color={colors.primary} /> :
              <Icon name="images-outline" size={18} color={colors.primary} />
              }
              <Text style={styles.controlButtonText} numberOfLines={1}>
                {granted ? t("Galería") : t("Elegir QR de galería")}
              </Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>
            {hint ?? t("Apunta la cámara al código QR. Solo se leen códigos QR.")}
          </Text>
        </View>
      </SafeAreaView>
    </Modal>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800'
  },
  close: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '700'
  },
  pressed: {
    opacity: 0.7
  },
  viewport: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#000'
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  frame: {
    width: 250,
    height: 250,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: colors.primary,
    backgroundColor: 'transparent'
  },
  permission: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md
  },
  permissionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center'
  },
  permissionText: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center'
  },
  footer: {
    padding: spacing.md,
    gap: spacing.sm
  },
  controlsRow: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  controlButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.sm
  },
  controlButtonActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary
  },
  controlButtonText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700'
  },
  disabled: {
    opacity: 0.5
  },
  hint: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center'
  }
});
