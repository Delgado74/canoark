import type { ColorValue } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../../components/Icon';
import { spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';import { t } from "../../lib/i18n";

const icon = (name: IconName) =>
function TabIcon({ color, size }: {color: ColorValue;size: number;}) {
  const { colors } = useTheme();
  return <Icon name={name} size={size} color={color ?? colors.textMuted} />;
};

export default function TabsLayout() {
  const { status } = useWallet();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, spacing.sm);

  if (status === 'loading') return null;
  if (status === 'locked') return <Redirect href="/unlock" />;
  if (status === 'empty') return <Redirect href="/welcome" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 54 + bottomPadding,
          paddingTop: spacing.xs,
          paddingBottom: bottomPadding
        },
        tabBarItemStyle: {
          paddingVertical: 2
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700'
        },
        sceneStyle: { backgroundColor: colors.background },
        tabBarHideOnKeyboard: true
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t("Billetera"), tabBarIcon: icon('wallet-outline') }}
      />
      <Tabs.Screen
        name="history"
        options={{ title: t("Historial"), tabBarIcon: icon('time-outline') }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("Configuración"),
          tabBarIcon: icon('settings-outline')
        }}
      />
    </Tabs>);

}
