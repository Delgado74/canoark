import { useCallback, useEffect, useRef, useState } from 'react';
import {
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
  type BarcodeScanningResult } from
'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import { Button, ErrorBanner } from './ui';
import { Icon } from './Icon';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { errorMessage } from '../lib/format';

/**
 * Escáner QR a pantalla completa. Solo admite códigos QR y entrega el
 * contenido a `onScanned`. Si `onScanned` devuelve un texto, se muestra como
 * error y la cámara sigue escaneando.
 */import { t } from "../lib/i18n";
export function QrScannerModal({
  visible,
  title = t("Escanear QR"),
  hint,
  onClose,
  onScanned






}: {visible: boolean;title?: string;hint?: string;onClose: () => void;onScanned: (data: string) => string | null | void;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [permission, requestPermission] = useCameraPermissions();
  const [scanError, setScanError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const lastScanRef = useRef<{data: string;at: number;} | null>(null);
  const requestedRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      requestedRef.current = false;
      setScanError(null);
      lastScanRef.current = null;
      return;
    }
    setScanError(null);
    lastScanRef.current = null;
  }, [visible]);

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
    visible &&
    permission &&
    !permission.granted &&
    permission.canAskAgain &&
    !requestedRef.current)
    {
      requestedRef.current = true;
      void askPermission();
    }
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
      const results = await scanFromURLAsync(picked.assets[0].uri, ['qr']);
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
              facing="back"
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
                  {permission.canAskAgain ?
              <Button
                title={t("Permitir cámara")}
                onPress={() => void askPermission()}
              /> :

              <Button
                title={t("Abrir ajustes")}
                variant="secondary"
                onPress={() => void openSystemSettings()}
              />
              }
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Elegir QR de galería")}
            disabled={picking}
            onPress={() => void pickFromGallery()}
            style={({ pressed }) => [
              styles.galleryButton,
              pressed && styles.pressed,
              picking && styles.disabled
            ]}
          >
            <Icon name="images-outline" size={18} color={colors.primary} />
            <Text style={styles.galleryButtonText}>
              {t("Elegir QR de galería")}
            </Text>
          </Pressable>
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
  galleryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.md
  },
  galleryButtonText: {
    color: colors.primary,
    fontSize: 14,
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
