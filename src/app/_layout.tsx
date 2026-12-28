import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { WalletProvider } from '../hooks/useWallet';
import { PreferencesProvider } from '../hooks/usePreferences';
import { ReceivedPayment } from '../components/ReceivedPayment';
import { PendingClaimNavigator } from '../components/PendingClaimNavigator';
import { colors } from '../constants/theme';

export default function RootLayout() {
  return (
    <PreferencesProvider>
      <WalletProvider>
        <StatusBar style="light" />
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
          <Stack.Screen name="claim" />
          <Stack.Screen name="advanced" />
          <Stack.Screen name="unlock" />
          <Stack.Screen name="(tabs)" />
        </Stack>
        <PendingClaimNavigator />
        <ReceivedPayment />
      </WalletProvider>
    </PreferencesProvider>
  );
}
