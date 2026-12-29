import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import qrcode from 'qrcode-generator';
import { radius, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';import { t } from "../lib/i18n";

const QUIET_ZONE = 4;

/**
 * QR generado en JS y dibujado con un único SVG: un rectángulo blanco y un
 * único path con todos los módulos oscuros. Sustituye decenas de `View`
 * nativas en facturas BOLT11 o tokens largos sin depender de código nativo
 * propio.
 */
export function QrCode({
  value,
  size = 240



}: {value: string;size?: number;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const encoded = useMemo(() => {
    if (!value) return null;
    const makeQr = (level: 'M' | 'L') => {
      const qr = qrcode(0, level);
      qr.addData(value);
      qr.make();
      return qr;
    };

    let qr: ReturnType<typeof qrcode>;
    try {
      qr = makeQr('M');
    } catch {
      try {
        qr = makeQr('L');
      } catch {
        return { error: true as const };
      }
    }

    const count = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < count; y++) {
      let x = 0;
      while (x < count) {
        if (!qr.isDark(y, x)) {
          x += 1;
          continue;
        }
        const start = x;
        while (x < count && qr.isDark(y, x)) {
          x += 1;
        }
        const len = x - start;
        path += `M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${len}v1h-${len}z`;
      }
    }
    return { error: false as const, count, path };
  }, [value]);

  if (!encoded) return null;

  if (encoded.error) {
    return (
      <View style={styles.fallback} accessibilityRole="alert">
        <Text style={styles.fallbackText}>{t("El contenido es demasiado largo para representarlo en un código QR. Usa Copiar o Compartir.")}


        </Text>
      </View>);

  }

  const totalModules = encoded.count + QUIET_ZONE * 2;

  return (
    <View
      style={styles.frame}
      accessible
      accessibilityRole="image"
      accessibilityLabel={t("Código QR")}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${totalModules} ${totalModules}`}>
        <Rect
          x={0}
          y={0}
          width={totalModules}
          height={totalModules}
          fill="#FFFFFF"
        />
        <Path d={encoded.path} fill="#000000" />
      </Svg>
    </View>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  frame: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.border
  },
  fallback: {
    alignSelf: 'center',
    padding: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt
  },
  fallbackText: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: 'center'
  }
});
