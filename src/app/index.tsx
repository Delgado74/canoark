import { Redirect } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { BrandMark, BrandWordmark } from '../components/BrandMark';
import { useWallet } from '../hooks/useWallet';
import { fonts, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';import { t } from "../lib/i18n";

export default function IndexScreen() {
  const { styles } = useThemedStyles(createStyles);
  const { status } = useWallet();

  if (status === 'loading') {
    return (
      <View style={styles.container}>
        <BrandMark size={84} rocking />
        <BrandWordmark size={26} />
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
    fontFamily: fonts.sans,
    fontSize: 14
  }
});
