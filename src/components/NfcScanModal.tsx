import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, ErrorBanner } from './ui';
import { Icon } from './Icon';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { errorMessage } from '../lib/format';
import { t } from '../lib/i18n';
import {
  cancelNfcScan,
  isNfcEnabled,
  openNfcSettings,
  readNdefPayload,
} from '../lib/nfc';

type ScanState = 'checking' | 'disabled' | 'scanning' | 'processing';

/**
 * Modal de lectura NFC reutilizable (Home, Enviar y Recibir LNURL-W).
 * Si `onRead` devuelve un texto (o una promesa que resuelve en texto), se
 * muestra como error y permite volver a acercar otra tarjeta.
 */
export function NfcScanModal({
  visible,
  title = t("Leer tarjeta NFC"),
  hint,
  onClose,
  onRead,
}: {
  visible: boolean;
  title?: string;
  hint: string;
  onClose: () => void;
  onRead: (
    payload: string
  ) => string | null | void | Promise<string | null | void>;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [state, setState] = useState<ScanState>('checking');
  const [scanError, setScanError] = useState<string | null>(null);
  const activeRef = useRef(false);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  const startScan = useCallback(async () => {
    setScanError(null);
    setState('checking');
    const enabled = await isNfcEnabled();
    if (!activeRef.current) return;
    if (!enabled) {
      setState('disabled');
      return;
    }

    setState('scanning');
    try {
      const payload = await readNdefPayload();
      if (!activeRef.current) return;
      setState('processing');
      const feedback = await onReadRef.current(payload);
      if (!activeRef.current) return;
      if (typeof feedback === 'string' && feedback) {
        setScanError(feedback);
        setState('scanning');
      }
    } catch (error) {
      if (!activeRef.current) return;
      const msg = errorMessage(error);
      // Cancelar desde el botón Cerrar/Atrás no es un error que mostrar.
      if (!/cancel/i.test(msg)) {
        setScanError(msg);
      }
      setState('scanning');
    }
  }, []);

  useEffect(() => {
    if (!visible) {
      activeRef.current = false;
      void cancelNfcScan();
      setScanError(null);
      return;
    }
    activeRef.current = true;
    void startScan();
    return () => {
      activeRef.current = false;
      void cancelNfcScan();
    };
  }, [visible, startScan]);

  const handleClose = () => {
    activeRef.current = false;
    void cancelNfcScan();
    onClose();
  };

  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={t("Cerrar lector NFC")}
          onPress={handleClose}
        />

        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.icon}>
            <Icon name="wifi-outline" size={28} color={colors.primary} />
          </View>

          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>

          {state === 'disabled' ? (
            <>
              <Text style={styles.text}>
                {t("El NFC está desactivado en tu teléfono. Actívalo en los ajustes del dispositivo y vuelve a intentarlo.")}
              </Text>
              <View style={styles.actions}>
                <Button
                  title={t("Abrir ajustes NFC")}
                  onPress={() => {
                    void openNfcSettings();
                  }}
                />
                <Button
                  title={t("Comprobar de nuevo")}
                  variant="secondary"
                  onPress={() => void startScan()}
                />
                <Button
                  title={t("Cancelar")}
                  variant="ghost"
                  onPress={handleClose}
                />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.text}>{hint}</Text>

              <View style={styles.statusRow}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.statusText}>
                  {state === 'processing'
                    ? t("Procesando tarjeta NFC…")
                    : t("Esperando tarjeta NFC…")}
                </Text>
              </View>

              {scanError ? (
                <ErrorBanner
                  message={scanError}
                  onDismiss={() => setScanError(null)}
                />
              ) : null}

              <View style={styles.actions}>
                {scanError ? (
                  <Button
                    title={t("Intentar de nuevo")}
                    onPress={() => void startScan()}
                  />
                ) : null}
                <Button
                  title={t("Cancelar")}
                  variant="secondary"
                  onPress={handleClose}
                />
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    card: {
      width: '100%',
      maxWidth: 420,
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.lg,
    },
    icon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.primary,
    },
    title: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '800',
      textAlign: 'center',
    },
    text: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 19,
      textAlign: 'center',
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.xs,
    },
    statusText: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '600',
    },
    actions: {
      alignSelf: 'stretch',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
  });
