import { Notice, Paragraph, Row, SectionLabel } from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { useWallet } from '../../hooks/useWallet';import { t } from "../../lib/i18n";
import { usePreferences } from '../../hooks/usePreferences';

export default function ServerScreen() {
  usePreferences();
  const { network } = useWallet();

  return (
    <SettingsScreen title={t("Operador")}>
      <SectionLabel>{t("Arkade")}</SectionLabel>
      <Row label={t("Red")} value={network.label} />
      <Row label={t("Operador")} value={network.operatorUrl} mono />
      <Row label={t("Indexer")} value={network.indexerUrl} mono />
      <Row label={t("Esplora")} value={network.esploraUrl} mono />
      <SectionLabel>{t("Servicios")}</SectionLabel>
      <Row label={t("Delegador")} value={network.delegateUrl ?? t("Desactivado")} mono />
      <Row label={t("Solvers")} value={network.solverRegistryUrl} mono />
      <Row label="LNURL" value={network.lnurlServer} mono />
      <Row label={t("Dominio Lightning")} value={network.lnurlDomain} mono />
      <Notice tone="warning">{t("Los endpoints se fijan al compilar. Cambiar de red requiere una nueva compilación con EXPO_PUBLIC_ARKADE_NETWORK.")}


      </Notice>
      <Paragraph muted>{t("Los valores por defecto replican la configuración de Arkade Wallet: delegador, registro de solvers y servidor LNURL de la red activa. El operador es la única entidad que cofirma tus transacciones dentro de Arkade.")}




      </Paragraph>
    </SettingsScreen>);

}
