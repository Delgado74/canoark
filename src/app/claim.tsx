import { useEffect, useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArkadeCash } from '@arkade-os/sdk';
import {
  Button,
  Card,
  Paragraph,
  Screen,
} from '../components/ui';
import { colors, spacing } from '../constants/theme';
import { useWallet } from '../hooks/useWallet';
import { normalizeCashToken } from '../lib/arkade/cash';
import { setPendingClaim } from '../lib/pendingClaim';

/**
 * Destino de enlaces `canoark://claim?token=…`. Guarda el vale en memoria y
 * deja que `PendingClaimNavigator` lo abra cuando la billetera esté lista.
 */
export default function ClaimLinkScreen() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const raw = Array.isArray(params.token) ? params.token[0] : params.token;
  const { status } = useWallet();

  const token = useMemo(() => {
    const candidate = normalizeCashToken(raw);
    if (!candidate) return null;
    try {
      ArkadeCash.fromString(candidate);
      return candidate;
    } catch {
      return null;
    }
  }, [raw]);

  useEffect(() => {
    if (token) setPendingClaim(token);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    if (status === 'empty') router.replace('/welcome');
    else if (status === 'locked') router.replace('/unlock');
  }, [token, status]);

  if (!token) {
    return (
      <Screen>
        <Card
          title="Enlace de vale no válido"
          subtitle="El enlace no contiene un token de vale reconocible."
        >
          <Paragraph muted>
            Pide de nuevo el enlace o el token a quien te lo compartió. También
            puedes pegar el token o escanear su QR desde Vales → Reclamar.
          </Paragraph>
          <Button
            title="Ir a Vales"
            variant="secondary"
            onPress={() => {
              if (status === 'locked') router.replace('/unlock');
              else if (status === 'empty') router.replace('/welcome');
              else router.replace('/settings/cash');
            }}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Card title="Abriendo vale" subtitle="Preparando el reclamo…">
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.text}>
          {status === 'locked'
            ? 'Desbloquea la billetera para continuar con el reclamo.'
            : status === 'empty'
              ? 'Crea o restaura una billetera para reclamar el vale.'
              : 'Llevándote al reclamo del vale…'}
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
});
