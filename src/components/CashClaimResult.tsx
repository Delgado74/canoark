import { StyleSheet, View } from 'react-native';
import type {
  ArkadeCashClaimResult,
  ArkadeCashUnclaimedReason,
} from '@arkade-os/sdk';
import {
  Button,
  Card,
  Notice,
  Paragraph,
  Row,
  SectionLabel,
} from './ui';
import { spacing } from '../constants/theme';
import { formatSats, shorten } from '../lib/format';

const unclaimedLabel: Record<ArkadeCashUnclaimedReason, string> = {
  'already-spent': 'ya reclamado por otra persona',
  exited: 'salió onchain (requiere salida unilateral)',
  'has-assets': 'contiene assets; el barrido solo movería BTC',
  'sweep-failed': 'el operador rechazó el barrido',
  'recovery-failed': 'falló la importación para recuperación',
};

export function CashClaimResultCard({
  result,
  onClaimAnother,
  onViewVoucher,
}: {
  result: ArkadeCashClaimResult;
  onClaimAnother?: () => void;
  onViewVoucher?: () => void;
}) {
  const total =
    result.swept + result.recovering.amount + result.unclaimed.amount;

  return (
    <Card title="Resultado del reclamo">
      <Row label="Barrido al saldo" value={`${formatSats(result.swept)} sats`} />
      <Row
        label="En recuperación"
        value={`${formatSats(result.recovering.amount)} sats`}
      />
      <Row
        label="Sin reclamar"
        value={`${formatSats(result.unclaimed.amount)} sats`}
      />

      {result.recovering.vtxos.length > 0 ? (
        <Notice tone="info">
          El operador ya había barrido parte del vale o quedó por debajo del
          dust. Se importó como contrato recuperable y volverá a tu saldo tras
          la próxima liquidación. Puedes reintentar el reclamo mientras figure
          en recuperación.
        </Notice>
      ) : null}

      {result.unclaimed.vtxos.length > 0 ? (
        <>
          <SectionLabel>Salidas sin reclamar</SectionLabel>
          {result.unclaimed.vtxos.map(vtxo => (
            <Row
              key={`${vtxo.txid}:${vtxo.vout}`}
              label={unclaimedLabel[vtxo.reason]}
              value={`${formatSats(vtxo.value)} sats · ${shorten(
                vtxo.txid,
                8,
                6
              )}`}
              mono
            />
          ))}
        </>
      ) : null}

      {total === 0 ? (
        <Paragraph muted>
          El vale no tenía saldo pendiente. Puede que ya se haya reclamado o que
          la salida haya vencido.
        </Paragraph>
      ) : null}

      {onViewVoucher || onClaimAnother ? (
        <View style={styles.actions}>
          {onViewVoucher ? (
            <Button
              title="Ver vale"
              variant="secondary"
              onPress={onViewVoucher}
            />
          ) : null}
          {onClaimAnother ? (
            <Button
              title="Reclamar otro"
              variant="ghost"
              onPress={onClaimAnother}
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
