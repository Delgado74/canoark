import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { t } from '../lib/i18n';
import { Icon } from './Icon';

/**
 * Icono de ayuda «?» dentro de un círculo. Al tocarlo abre la explicación
 * correspondiente para no ocupar espacio permanentemente en la pantalla.
 */
export function HelpTip({
  text,
  title
}: {
  text: string;
  title?: string;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [visible, setVisible] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("Mostrar ayuda")}
        accessibilityHint={text}
        hitSlop={10}
        onPress={(event) => {
          event.stopPropagation();
          setVisible(true);
        }}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.mark} accessible={false}>
          ?
        </Text>
      </Pressable>
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setVisible(false)}
      >
        <Pressable
          style={styles.backdrop}
          accessibilityLabel={t("Cerrar ayuda")}
          onPress={() => setVisible(false)}
        >
          <Pressable
            style={styles.sheet}
            accessibilityViewIsModal
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.header}>
              <Text style={styles.title} accessibilityRole="header">
                {title ?? t("Ayuda")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Cerrar ayuda")}
                hitSlop={10}
                onPress={() => setVisible(false)}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Icon name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
            <Text style={styles.text} selectable>
              {text}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Entendido")}
              onPress={() => setVisible(false)}
              style={({ pressed }) => [styles.okButton, pressed && styles.pressed]}
            >
              <Text style={styles.okText}>{t("Entendido")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    button: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent'
    },
    mark: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '800',
      lineHeight: 15
    },
    pressed: {
      opacity: 0.6
    },
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg
    },
    sheet: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.md
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md
    },
    title: {
      flex: 1,
      color: colors.text,
      fontSize: 17,
      fontWeight: '800'
    },
    text: {
      color: colors.text,
      fontSize: 14,
      lineHeight: 21
    },
    okButton: {
      alignSelf: 'flex-end',
      backgroundColor: colors.primary,
      borderRadius: radius.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: 10
    },
    okText: {
      color: colors.primaryText,
      fontSize: 14,
      fontWeight: '700'
    }
  });
