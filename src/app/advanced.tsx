import { router } from 'expo-router';
import { MenuRow, Notice, SectionLabel } from '../components/ui';
import { SettingsGroup, SettingsScreen } from '../components/SettingsScreen';
import { useWallet } from '../hooks/useWallet';

export default function AdvancedSettingsScreen() {
  const { network, coins } = useWallet();

  return (
    <SettingsScreen
      title="Avanzado"
      badge={network.isMainnet ? 'Mainnet' : 'Mutinynet'}
    >
      <SectionLabel>Avanzado</SectionLabel>
      <SettingsGroup>
        <MenuRow
          icon="diamond-outline"
          label="Arkade Assets"
          value="Activos"
          onPress={() => router.push('/advanced/mint')}
        />
        <MenuRow
          icon="key-outline"
          label="Cambiar contraseña"
          onPress={() => router.push('/settings/password')}
        />
        <MenuRow
          icon="layers-outline"
          label="Salidas virtuales"
          value={`${coins.length} salidas`}
          onPress={() => router.push('/advanced/vtxos')}
        />
        <MenuRow
          icon="sync-outline"
          label="Renovación delegada"
          value={network.delegateUrl ? 'Configurado' : 'Desactivado'}
          onPress={() => router.push('/advanced/delegates')}
        />
        <MenuRow
          icon="exit-outline"
          label="Salida unilateral"
          value="Plan de emergencia"
          onPress={() => router.push('/advanced/exit')}
        />
        <MenuRow
          icon="server-outline"
          label="Operador"
          value={network.label}
          onPress={() => router.push('/advanced/server')}
        />
        <MenuRow
          icon="swap-horizontal-outline"
          label="Solvers"
          value="Mercados de swap"
          onPress={() => router.push('/advanced/solvers')}
        />
        <MenuRow
          icon="flash-outline"
          label="Dirección Lightning"
          value={network.lnurlDomain}
          onPress={() => router.push('/advanced/lnurl')}
        />
      </SettingsGroup>

      <Notice tone="warning">
        Estas opciones afectan a cómo la wallet habla con el operador y los
        servicios de Arkade. No cambies endpoints sin saber lo que haces.
      </Notice>
    </SettingsScreen>
  );
}
