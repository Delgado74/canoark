import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { WalletProvider } from '../hooks/useWallet';
import { PreferencesProvider } from '../hooks/usePreferences';
import { ThemeProvider, useTheme } from '../hooks/useTheme';
import { ReceivedPayment } from '../components/ReceivedPayment';

function RootNavigator() {
  const { colors, isDark } = useTheme();

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="welcome" />
        <Stack.Screen name="create" />
        <Stack.Screen name="restore" />
        <Stack.Screen name="send" />
        <Stack.Screen name="swap" />
        <Stack.Screen name="receive" />
        <Stack.Screen name="transaction" />
        <Stack.Screen name="asset" />
        <Stack.Screen name="cash/[id]" />
        <Stack.Screen name="advanced" />
        <Stack.Screen name="unlock" />
        <Stack.Screen name="(tabs)" />
      </Stack>
      <ReceivedPayment />
    </>
  );
}

export default function RootLayout() {
  return (
    <PreferencesProvider>
      <ThemeProvider>
        <WalletProvider>
          <RootNavigator />
        </WalletProvider>
      </ThemeProvider>
    </PreferencesProvider>
  );
}
