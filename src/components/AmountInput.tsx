import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { HelpTip } from './HelpTip';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { useFiatPrices, usePreferences } from '../hooks/usePreferences';
import {
  fiatDecimals,
  formatFiatInputValue,
  fromFiatAmount,
  parseFiatInput,
  priceFor,
} from '../lib/fiat';
import { satsFromInput } from '../lib/format';
import { t } from '../lib/i18n';

export type AmountInputMode = 'btc' | 'fiat';

/**
 * Campo de importe en Bitcoin (sats) con selector opcional a la moneda fiat
 * configurada (USD, EUR, CUP, etc.).
 *
 * El estado canónico que consume cada pantalla sigue siendo `satsValue`
 * (cadena de sats), de modo que validaciones, botones rápidos y facturas
 * fijas funcionan sin cambios. Al escribir en fiat, convierte en vivo a sats
 * y muestra la equivalencia exacta debajo.
 */
export function AmountInput({
  satsValue,
  onChangeSats,
  hint,
  editable = true,
  optional = false,
}: {
  satsValue: string;
  onChangeSats: (nextSats: string) => void;
  hint?: string;
  editable?: boolean;
  optional?: boolean;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const { preferences, formatBitcoin } = usePreferences();
  const { prices, formatFiatValue } = useFiatPrices();

  const currency = preferences.currency;
  const fiatRate = currency !== 'BTC' ? priceFor(prices, currency) : 0;
  const canUseFiat = editable && currency !== 'BTC' && fiatRate > 0;

  const [mode, setMode] = useState<AmountInputMode>('btc');
  const [fiatText, setFiatText] = useState('');
  const lastEmittedSatsRef = useRef<string>(satsValue);

  // Si se desactiva la edición (p. ej. factura BOLT11 con importe fijo) o no
  // hay moneda fiat/tasa disponible, volvemos limpiamente a sats.
  useEffect(() => {
    if (!canUseFiat && mode === 'fiat') {
      setMode('btc');
    }
  }, [canUseFiat, mode]);

  // Si el padre modifica `satsValue` desde fuera (botones 25%/50%/Máx, reset,
  // factura detectada), sincronizar el texto fiat mostrado.
  useEffect(() => {
    if (satsValue === lastEmittedSatsRef.current) return;
    lastEmittedSatsRef.current = satsValue;
    if (mode === 'fiat' && canUseFiat) {
      const sats = satsFromInput(satsValue);
      setFiatText(formatFiatInputValue(sats, currency, prices));
    }
  }, [satsValue, mode, canUseFiat, currency, prices]);

  const switchMode = (next: AmountInputMode) => {
    if (next === mode) return;
    if (next === 'fiat') {
      if (!canUseFiat) return;
      const sats = satsFromInput(satsValue);
      setFiatText(formatFiatInputValue(sats, currency, prices));
      setMode('fiat');
      return;
    }
    setMode('btc');
  };

  const handleChangeText = (text: string) => {
    if (mode === 'btc') {
      lastEmittedSatsRef.current = text;
      onChangeSats(text);
      return;
    }

    // Normaliza coma a punto y evita caracteres no numéricos.
    const cleaned = text.replace(/[^\d.,]/g, '');
    setFiatText(cleaned);

    const parsed = parseFiatInput(cleaned);
    if (parsed === null || parsed <= 0) {
      lastEmittedSatsRef.current = '';
      onChangeSats('');
      return;
    }

    const sats = fromFiatAmount(parsed, currency, prices);
    const nextSats = sats > 0 ? String(sats) : '';
    lastEmittedSatsRef.current = nextSats;
    onChangeSats(nextSats);
  };

  const unitLabel = mode === 'fiat' ? currency : 'sats';
  const label = optional
    ? t("Importe opcional ({0})", [unitLabel])
    : t("Importe ({0})", [unitLabel]);

  const sats = satsFromInput(satsValue);
  const conversionPreview =
    sats > 0
      ? mode === 'fiat'
        ? formatBitcoin(sats)
        : canUseFiat
          ? formatFiatValue(sats)
          : ''
      : '';

  const placeholder =
    mode === 'fiat' && fiatDecimals(currency) > 0 ? '0.00' : '0';

  return (
    <View style={styles.field}>
      <View style={styles.headerRow}>
        <View style={styles.labelGroup}>
          <Text style={styles.label}>{label}</Text>
          {hint ? <HelpTip text={hint} title={label} /> : null}
        </View>

        {canUseFiat ? (
          <View
            style={styles.toggle}
            accessibilityRole="radiogroup"
            accessibilityLabel={t("Unidad del importe")}
          >
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: mode === 'btc' }}
              accessibilityLabel={t("Introducir importe en sats")}
              onPress={() => switchMode('btc')}
              style={[
                styles.toggleOption,
                mode === 'btc' && styles.toggleOptionActive,
              ]}
            >
              <Text
                style={[
                  styles.toggleText,
                  mode === 'btc' && styles.toggleTextActive,
                ]}
              >
                sats
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: mode === 'fiat' }}
              accessibilityLabel={t("Introducir importe en {0}", [currency])}
              onPress={() => switchMode('fiat')}
              style={[
                styles.toggleOption,
                mode === 'fiat' && styles.toggleOptionActive,
              ]}
            >
              <Text
                style={[
                  styles.toggleText,
                  mode === 'fiat' && styles.toggleTextActive,
                ]}
              >
                {currency}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.primary}
        value={mode === 'fiat' ? fiatText : satsValue}
        onChangeText={handleChangeText}
        placeholder={placeholder}
        keyboardType={mode === 'fiat' ? 'decimal-pad' : 'number-pad'}
        editable={editable}
        style={[styles.input, !editable && styles.inputDisabled]}
      />

      {conversionPreview ? (
        <Text style={styles.preview}>≈ {conversionPreview}</Text>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    field: {
      gap: 6,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    labelGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 1,
    },
    label: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    toggle: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: 2,
      gap: 2,
    },
    toggleOption: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.sm - 2,
    },
    toggleOptionActive: {
      backgroundColor: colors.primary,
    },
    toggleText: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.3,
    },
    toggleTextActive: {
      color: colors.background,
    },
    input: {
      backgroundColor: colors.surfaceAlt,
      color: colors.text,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      fontSize: 15,
    },
    inputDisabled: {
      opacity: 0.65,
    },
    preview: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '600',
    },
  });
