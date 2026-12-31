import { useEffect } from 'react';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useWallet, WalletProvider } from '../hooks/useWallet';
import { PreferencesProvider } from '../hooks/usePreferences';
import { ThemeProvider, useTheme } from '../hooks/useTheme';
import { ReceivedPayment } from '../components/ReceivedPayment';

const UNLOCK_EXEMPT_SEGMENTS = new Set([
  'unlock',
  'welcome',
  'create',
  'restore',
  'index',
]);

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const { status } = useWallet();
  const segments = useSegments();

  useEffect(() => {
    if (status !== 'locked') return;
    const first = segments[0];
    if (!first || UNLOCK_EXEMPT_SEGMENTS.has(first)) return;
    router.replace('/unlock');
  }, [status, segments]);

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
  useFonts({
    SpaceGrotesk: require('../../assets/fonts/SpaceGrotesk.ttf'),
    'IBMPlexMono-Regular': require('../../assets/fonts/IBMPlexMono-Regular.ttf'),
    'IBMPlexMono-Medium': require('../../assets/fonts/IBMPlexMono-Medium.ttf'),
  });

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
