import { router } from 'expo-router';
import { MenuRow, Notice, SectionLabel } from '../components/ui';
import { SettingsGroup, SettingsScreen } from '../components/SettingsScreen';
import { useWallet } from '../hooks/useWallet';import { t } from "../lib/i18n";
import { usePreferences } from '../hooks/usePreferences';

export default function AdvancedSettingsScreen() {
  usePreferences();
  const { network, coins } = useWallet();

  return (
    <SettingsScreen
      title={t("Avanzado")}
      badge={network.isMainnet ? t("Mainnet") : t("Mutinynet")}
    >
      <SectionLabel>{t("Avanzado")}</SectionLabel>
      <SettingsGroup>
        <MenuRow
          icon="diamond-outline"
          label={t("Arkade Assets")}
          value={t("Activos")}
          onPress={() => router.push('/advanced/mint')}
        />
        <MenuRow
          icon="key-outline"
          label={t("Cambiar contraseña")}
          onPress={() => router.push('/settings/password')}
        />
        <MenuRow
          icon="layers-outline"
          label={t("Salidas virtuales")}
          value={`${coins.length} salidas`}
          onPress={() => router.push('/advanced/vtxos')}
        />
        <MenuRow
          icon="sync-outline"
          label={t("Renovación delegada")}
          value={network.delegateUrl ? t("Configurado") : t("Desactivado")}
          onPress={() => router.push('/advanced/delegates')}
        />
        <MenuRow
          icon="exit-outline"
          label={t("Salida unilateral")}
          value={t("Plan de emergencia")}
          onPress={() => router.push('/advanced/exit')}
        />
        <MenuRow
          icon="server-outline"
          label={t("Operador")}
          value={network.label}
          onPress={() => router.push('/advanced/server')}
        />
        <MenuRow
          icon="swap-horizontal-outline"
          label={t("Solvers")}
          value={t("Mercados de cambio")}
          onPress={() => router.push('/advanced/solvers')}
        />
        <MenuRow
          icon="flash-outline"
          label={t("Dirección Lightning")}
          value={network.lnurlDomain}
          onPress={() => router.push('/advanced/lnurl')}
        />
      </SettingsGroup>

      <Notice tone="warning">{t("Estas opciones afectan a cómo la wallet habla con el operador y los servicios de Arkade. No cambies endpoints sin saber lo que haces.")}


      </Notice>
    </SettingsScreen>);

}
