import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  Button,
  CopyField,
  ErrorBanner,
  Field,
  Notice,
  Paragraph,
  Row,
  SectionLabel } from
'../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { HelpTip } from '../../components/HelpTip';
import { type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import type { LnurlSession } from '@arkade-os/lnurl-client';
import {
  getLnurlCapabilities,
  getLnurlConfig,
  lnurlErrorMessage,
  loadLightningAddress,
  openLightningAddressSession,
  registerLightningAddress,
  type LnurlCapabilities } from
'../../lib/arkade/lightning';
import { lightningAddressToLnurl } from '../../lib/arkade/lnurl-withdraw';
import { errorMessage, formatSats, satsFromInput } from '../../lib/format';import { t } from "../../lib/i18n";

function outcomeLabel(outcome: string): string {
  switch (outcome) {
    case 'accepted':
      return t("esperando pago");
    case 'funding':
    case 'funded':
    case 'open':
      return t("procesando pago");
    case 'claimed':
    case 'paid':
      return t("pago recibido");
    case 'refunded':
      return t("reembolsado al pagador");
    case 'lapsed':
      return 'expirado';
    case 'failed':
      return t("falló");
    case 'needs_recovery':
      return t("requiere recuperación manual");
    default:
      return outcome;
  }
}

export default function LightningAddressScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { address, boardingAddress, status, refresh } = useWallet();
  const lnurl = getLnurlConfig();

  const [lnurlAddress, setLnurlAddress] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [claimOpen, setClaimOpen] = useState(false);
  const [capabilities, setCapabilities] = useState<LnurlCapabilities | null>(
    null
  );
  const [capabilitiesLoaded, setCapabilitiesLoaded] = useState(false);
  const [capabilitiesError, setCapabilitiesError] = useState<string | null>(
    null
  );
  const [registerBusy, setRegisterBusy] = useState(false);
  const [lnurlError, setLnurlError] = useState<string | null>(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [lastEvent, setLastEvent] = useState<string | null>(null);
  const [maxFee, setMaxFee] = useState('500');
  const sessionRef = useRef<LnurlSession | null>(null);
  const sessionGenRef = useRef(0);
  const mountedRef = useRef(true);

  const loadCapabilities = async () => {
    setCapabilitiesError(null);
    try {
      const caps = await getLnurlCapabilities();
      setCapabilities(caps);
    } catch (err) {
      setCapabilitiesError(errorMessage(err));
    } finally {
      setCapabilitiesLoaded(true);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const stored = await loadLightningAddress({
          recover: status === 'unlocked',
          arkadeAddress: address ?? undefined,
          boardingAddress: boardingAddress ?? undefined
        });
        if (!cancelled) setLnurlAddress(stored);
      } catch (err) {
        if (!cancelled) {
          setLnurlError(t("No se pudo leer la dirección guardada: {0}", [
          errorMessage(err)])
          );
        }
      }
      if (cancelled) return;
      try {
        const caps = await getLnurlCapabilities();
        if (!cancelled) setCapabilities(caps);
      } catch (err) {
        if (!cancelled) setCapabilitiesError(errorMessage(err));
      } finally {
        if (!cancelled) setCapabilitiesLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, address, boardingAddress]);

  useEffect(
    () => () => {
      mountedRef.current = false;
      sessionGenRef.current += 1;
      sessionRef.current?.close();
      sessionRef.current = null;
    },
    []
  );

  useEffect(() => {
    if (status === 'unlocked') return;
    sessionGenRef.current += 1;
    sessionRef.current?.close();
    sessionRef.current = null;
    setSessionActive(false);
    setLastEvent(null);
  }, [status]);

  const register = async (options: {
    username?: string;
    claimCode?: string;
    random?: boolean;
  }) => {
    setLnurlError(null);
    if (!address) {
      setLnurlError(t("La dirección Arkade todavía no está lista."));
      return;
    }
    const chosenUsername = options.username?.trim() ?? '';
    const chosenClaimCode = options.claimCode?.trim() ?? '';
    if (!options.random && !chosenUsername && !chosenClaimCode) {
      setLnurlError(t("Elige un nombre de usuario o pega un código de reclamo."));
      return;
    }
    setRegisterBusy(true);
    try {
      const { registered } = await registerLightningAddress({
        arkadeAddress: address,
        boardingAddress: boardingAddress ?? undefined,
        ...(chosenUsername ? { username: chosenUsername } : {}),
        ...(chosenClaimCode ? { claimCode: chosenClaimCode } : {})
      });
      setLnurlAddress(registered.lightningAddress ?? registered.sessionLnurl);
      setUsername('');
      setClaimCode('');
      setClaimOpen(false);
    } catch (err) {
      setLnurlError(lnurlErrorMessage(err));
    } finally {
      setRegisterBusy(false);
    }
  };

  const toggleSession = async () => {
    setLnurlError(null);
    if (sessionRef.current) {
      sessionGenRef.current += 1;
      sessionRef.current.close();
      sessionRef.current = null;
      setSessionActive(false);
      setLastEvent(null);
      return;
    }

    const feeSats = satsFromInput(maxFee);
    if (feeSats <= 0) {
      setLnurlError(t("Indica una comisión máxima válida en sats."));
      return;
    }

    const generation = ++sessionGenRef.current;
    const isCurrent = () =>
    mountedRef.current && sessionGenRef.current === generation;

    setSessionBusy(true);
    try {
      const session = await openLightningAddressSession(
        {
          onInvoice: ({ sats }) => {
            if (!isCurrent()) return;
            setLastEvent(t("Factura de {0} sats enviada.", [formatSats(sats)]));
          },
          onOutcome: (_swapId, outcome) => {
            if (!isCurrent()) return;
            setLastEvent(t("Recepción: {0}", [outcomeLabel(outcome)]));
            if (outcome === 'claimed' || outcome === 'paid') {
              void refresh();
            }
          },
          onError: (err) => {
            if (!isCurrent()) return;
            setLnurlError(errorMessage(err));
          }
        },
        { maxFeeSats: feeSats }
      );
      if (!isCurrent()) {
        session.close();
        return;
      }
      sessionRef.current = session;
      setSessionActive(true);
      setLastEvent(t("Escuchando pagos…"));
    } catch (err) {
      if (isCurrent()) setLnurlError(errorMessage(err));
    } finally {
      if (mountedRef.current) setSessionBusy(false);
    }
  };

  const modes = capabilities?.allocationModes ?? [];
  const selfAllowed =
  capabilitiesLoaded && (!capabilities || modes.includes('self'));
  const randomAllowed = modes.includes('random');
  const claimAllowed = capabilitiesLoaded && !selfAllowed;
  const domainLabel = lnurl?.domain ?? 'dominio';
  const lnurlBech32 = lnurlAddress ? lightningAddressToLnurl(lnurlAddress) : null;

  return (
    <SettingsScreen
      title={t("Dirección Lightning")}
      help={t("Con la sesión activa la app responde facturas al instante. Deténla cuando no la necesites para ahorrar batería.")}
    >
      <SectionLabel>{t("Servidor LNURL")}</SectionLabel>
      <Row label={t("Servidor")} value={lnurl?.baseUrl ?? t("No configurado")} mono />
      <Row label={t("Dominio")} value={lnurl?.domain ?? '—'} />
      {lnurlAddress ?
      <>
          <CopyField label={t("Tu dirección")} value={lnurlAddress} />
          {lnurlBech32 && lnurlBech32 !== lnurlAddress.toLowerCase() ?
        <CopyField label={t("LNURL")} value={lnurlBech32} /> :
        null}
          <Field
          label={t("Comisión máxima por factura (sats)")}
          value={maxFee}
          onChangeText={setMaxFee}
          hint={t("Techo de la comisión del solver al crear cada factura.")}
          keyboardType="number-pad"
        />
          <Button
          title={
          sessionActive ? t("Detener recepción") : t("Escuchar pagos (primer plano)")


          }
          variant={sessionActive ? 'secondary' : 'primary'}
          onPress={toggleSession}
          loading={sessionBusy}
        />
          {lastEvent ?
        <Text style={styles.sessionEvent}>{lastEvent}</Text> :
        null}
        </> :
      !capabilitiesLoaded ?
      <Paragraph muted>{t("Cargando opciones del servidor…")}</Paragraph> :
      capabilitiesError ?
      <>
          <ErrorBanner
          message={t("No se pudieron cargar las opciones del servidor LNURL: {0}", [capabilitiesError])}
        />
          <Button
          title={t("Reintentar")}
          variant="secondary"
          onPress={() => void loadCapabilities()}
        />
        </> :

      <>
          {selfAllowed ?
        <>
              <Field
            label={t("Nombre de usuario")}
            value={username}
            onChangeText={setUsername}
            placeholder="tu-nombre"
            autoCapitalize="none"
            autoCorrect={false}
          />
              <Button
            title={t("Registrar dirección")}
            onPress={() => register({ username })}
            loading={registerBusy}
          />
            </> :

        <>
              <HelpTip
                text={`${t("Este servidor no permite elegir el nombre. Puedes generar una dirección automática en")} ${domainLabel} ${t("o reclamar un nombre con un código del operador.")}`}
              />
              {randomAllowed ?
          <Button
            title={t("Generar dirección automática")}
            onPress={() => register({ random: true })}
            loading={registerBusy}
          /> :
          null}
            </>
        }
          {claimAllowed ?
        <>
              <Button
            title={
            claimOpen ? t("Ocultar código de reclamo") : t("Tengo un código de reclamo")


            }
            variant="secondary"
            onPress={() => setClaimOpen((open) => !open)}
          />
              {claimOpen ?
          <>
                  <Field
              label={t("Código de reclamo")}
              value={claimCode}
              onChangeText={setClaimCode}
              placeholder={t("Código del operador")}
              autoCapitalize="none"
              autoCorrect={false}
            />
                  <Field
              label={t("Nombre de usuario (si el código lo pide)")}
              value={username}
              onChangeText={setUsername}
              placeholder="tu-nombre"
              autoCapitalize="none"
              autoCorrect={false}
            />
                  <Button
              title={t("Reclamar dirección")}
              onPress={() => register({ username, claimCode })}
              loading={registerBusy}
            />
                </> :
          null}
            </> :
        null}
        </>
      }
      {lnurlError ? <ErrorBanner message={lnurlError} /> : null}
    </SettingsScreen>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  sessionEvent: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17
  }
});
