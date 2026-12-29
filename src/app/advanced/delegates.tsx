import { useEffect, useState } from 'react';
import { RestDelegateProvider } from '@arkade-os/sdk';
import {
  Button,
  ErrorBanner,
  Notice,
  Paragraph,
  Row,
  SectionLabel } from
'../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { useWallet } from '../../hooks/useWallet';
import { errorMessage } from '../../lib/format';import { t } from "../../lib/i18n";
import { usePreferences } from '../../hooks/usePreferences';

export default function DelegatesScreen() {
  usePreferences();
  const { network } = useWallet();
  const [info, setInfo] = useState<{
    pubkey: string;
    fee: string;
    delegateAddress: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const probe = async () => {
    if (!network.delegateUrl) return;
    setLoading(true);
    setError(null);
    try {
      const provider = new RestDelegateProvider(network.delegateUrl);
      setInfo(await provider.getDelegateInfo());
    } catch (err) {
      setError(errorMessage(err));
      setInfo(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!network.delegateUrl) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const provider = new RestDelegateProvider(network.delegateUrl as string);
        const next = await provider.getDelegateInfo();
        if (!cancelled) setInfo(next);
      } catch (err) {
        if (!cancelled) {
          setError(errorMessage(err));
          setInfo(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [network.delegateUrl]);

  return (
    <SettingsScreen title={t("Renovación delegada")}>
      <SectionLabel>{t("Delegador configurado")}</SectionLabel>
      <Row label={t("URL")} value={network.delegateUrl ?? t("Desactivado")} mono />
      <Row
        label={t("Renovación")}
        value={network.delegateUrl ? t("Automática") : t("Local (app abierta)")}
      />
      <Row
        label={t("Comisión")}
        value={
        !network.delegateUrl ? '—' : info ? info.fee : t("Consultando…")
        }
      />
      {info ?
      <>
          <Row label={t("Pubkey")} value={info.pubkey} mono />
          <Row label={t("Dirección")} value={info.delegateAddress} mono />
        </> :
      null}
      {error ? <ErrorBanner message={error} /> : null}
      <Button
        title={t("Comprobar delegador")}
        variant="secondary"
        onPress={probe}
        loading={loading}
        disabled={!network.delegateUrl}
      />
      <Notice tone="info">
        {network.delegateUrl ? t("La wallet delega la firma de las renovaciones para que las salidas virtuales se renueven aunque la app esté cerrada. El delegado no puede mover tus fondos.") : t("La delegación externa está desactivada en esta red. CanoArk renueva tus salidas virtuales de forma local mientras la app está abierta.")

        }
      </Notice>
      <Paragraph muted>{t("Abre la app periódicamente y déjala unos segundos conectada para que las salidas virtuales próximas a vencer se renueven a tiempo.")}


      </Paragraph>
    </SettingsScreen>);

}
