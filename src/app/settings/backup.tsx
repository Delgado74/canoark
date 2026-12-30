import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button, Notice, Paragraph } from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import { t } from '../../lib/i18n';

export default function BackupSettingsScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { revealMnemonic } = useWallet();
  const [revealed, setRevealed] = useState<string | null>(null);

  const reveal = () => {
    Alert.alert(t("Mostrar frase de recuperación"), t("Asegúrate de que nadie más pueda ver la pantalla. No la compartas."), [
      { text: t("Cancelar"), style: 'cancel' },
      {
        text: t("Mostrar"),
        onPress: () => {
          const phrase = revealMnemonic();
          if (!phrase) {
            Alert.alert(t("Error"), t("La billetera está bloqueada."));
            return;
          }
          setRevealed(phrase);
        }
      }
    ]);
  };

  return (
    <SettingsScreen title={t("Respaldo")}>
      <Paragraph muted>
        {t("Muestra las 12 palabras para respaldarlas. Se requiere confirmación y la billetera debe estar desbloqueada.")}
      </Paragraph>

      {revealed ? (
        <>
          <Notice tone="danger">
            {t("Quien tenga esta frase puede gastar tus fondos. Guárdala offline.")}
          </Notice>
          <View style={styles.words}>
            {revealed.split(' ').map((word, index) => (
              <View key={`${word}-${index}`} style={styles.word}>
                <Text style={styles.wordIndex}>{index + 1}</Text>
                <Text style={styles.wordText}>{word}</Text>
              </View>
            ))}
          </View>
          <Button
            title={t("Ocultar frase")}
            variant="secondary"
            onPress={() => setRevealed(null)}
          />
        </>
      ) : (
        <Button title={t("Mostrar frase")} onPress={reveal} />
      )}
    </SettingsScreen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    words: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm
    },
    word: {
      width: '47%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 8,
      paddingHorizontal: spacing.sm,
      paddingVertical: 8
    },
    wordIndex: {
      color: colors.textMuted,
      fontSize: 11,
      width: 16,
      textAlign: 'right'
    },
    wordText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600'
    }
  });
