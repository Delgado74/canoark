import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import qrcode from 'qrcode-generator';
import { colors, radius } from '../constants/theme';

const QUIET_ZONE = 4;

type Run = { x: number; len: number };

/**
 * QR generado en JS puro (sin dependencias nativas). Dibuja únicamente los
 * tramos horizontales oscuros sobre fondo blanco para reducir drásticamente el
 * número de vistas nativas en facturas BOLT11 o tokens largos.
 */
export function QrCode({
  value,
  size = 240,
}: {
  value: string;
  size?: number;
}) {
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
    const rows: Run[][] = [];
    for (let y = 0; y < count; y++) {
      const runs: Run[] = [];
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
        runs.push({ x: start, len: x - start });
      }
      rows.push(runs);
    }
    return { error: false as const, rows, count };
  }, [value]);

  if (!encoded) return null;

  if (encoded.error) {
    return (
      <View style={styles.fallback} accessibilityRole="alert">
        <Text style={styles.fallbackText}>
          El contenido es demasiado largo para representarlo en un código QR.
          Usa Copiar o Compartir.
        </Text>
      </View>
    );
  }

  const totalModules = encoded.count + QUIET_ZONE * 2;
  const cell = Math.max(1, Math.floor(size / totalModules));
  const innerSize = cell * encoded.count;
  const quietPx = cell * QUIET_ZONE;

  return (
    <View
      style={styles.frame}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Código QR"
    >
      <View
        style={{
          padding: quietPx,
          backgroundColor: '#FFFFFF',
        }}
      >
        <View style={{ width: innerSize, height: innerSize }}>
          {encoded.rows.map((runs, y) =>
            runs.map(run => (
              <View
                key={`${y}:${run.x}`}
                style={{
                  position: 'absolute',
                  top: y * cell,
                  left: run.x * cell,
                  width: run.len * cell,
                  height: cell,
                  backgroundColor: '#000000',
                }}
              />
            ))
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  fallback: {
    alignSelf: 'center',
    padding: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  fallbackText: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: 'center',
  },
});
