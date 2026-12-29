import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useWallet } from '../hooks/useWallet';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';import { t } from "../lib/i18n";

export default function IndexScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { status } = useWallet();

  if (status === 'loading') {
    return (
      <View style={styles.container}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.text}>{t("Abriendo CanoArk…")}</Text>
      </View>);

  }

  if (status === 'empty') return <Redirect href="/welcome" />;
  if (status === 'locked') return <Redirect href="/unlock" />;
  return <Redirect href="/(tabs)" />;
}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    gap: spacing.md
  },
  text: {
    color: colors.textMuted,
    fontSize: 14
  }
});
