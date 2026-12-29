import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  Button,
  ErrorBanner,
  Field,
  Notice,
  Paragraph,
  Row,
  SectionLabel,
} from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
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
  type LnurlCapabilities,
} from '../../lib/arkade/lightning';
import { errorMessage, formatSats, satsFromInput } from '../../lib/format';

function outcomeLabel(outcome: string): string {
  switch (outcome) {
    case 'accepted':
      return 'esperando pago';
    case 'funding':
    case 'funded':
    case 'open':
      return 'procesando pago';
    case 'claimed':
    case 'paid':
      return 'pago recibido';
    case 'refunded':
      return 'reembolsado al pagador';
    case 'lapsed':
      return 'expirado';
    case 'failed':
      return 'falló';
    case 'needs_recovery':
      return 'requiere recuperación manual';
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
        const stored = await loadLightningAddress();
        if (!cancelled) setLnurlAddress(stored);
      } catch (err) {
        if (!cancelled) {
          setLnurlError(
            `No se pudo leer la dirección guardada: ${errorMessage(err)}`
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
  }, []);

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
      setLnurlError('La dirección Arkade todavía no está lista.');
      return;
    }
    const chosenUsername = options.username?.trim() ?? '';
    const chosenClaimCode = options.claimCode?.trim() ?? '';
    if (!options.random && !chosenUsername && !chosenClaimCode) {
      setLnurlError('Elige un nombre de usuario o pega un código de reclamo.');
      return;
    }
    setRegisterBusy(true);
    try {
      const { registered } = await registerLightningAddress({
        arkadeAddress: address,
        boardingAddress: boardingAddress ?? undefined,
        ...(chosenUsername ? { username: chosenUsername } : {}),
        ...(chosenClaimCode ? { claimCode: chosenClaimCode } : {}),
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
      setLnurlError('Indica una comisión máxima válida en sats.');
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
            setLastEvent(`Factura de ${formatSats(sats)} sats enviada.`);
          },
          onOutcome: (_swapId, outcome) => {
            if (!isCurrent()) return;
            setLastEvent(`Recepción: ${outcomeLabel(outcome)}`);
            if (outcome === 'claimed' || outcome === 'paid') {
              void refresh();
            }
          },
          onError: err => {
            if (!isCurrent()) return;
            setLnurlError(errorMessage(err));
          },
        },
        { maxFeeSats: feeSats }
      );
      if (!isCurrent()) {
        session.close();
        return;
      }
      sessionRef.current = session;
      setSessionActive(true);
      setLastEvent('Escuchando pagos…');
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

  return (
    <SettingsScreen title="Dirección Lightning">
      <SectionLabel>Servidor LNURL</SectionLabel>
      <Row label="Servidor" value={lnurl?.baseUrl ?? 'No configurado'} mono />
      <Row label="Dominio" value={lnurl?.domain ?? '—'} />
      {lnurlAddress ? (
        <>
          <Row label="Tu dirección" value={lnurlAddress} mono />
          <Field
            label="Comisión máxima por factura (sats)"
            value={maxFee}
            onChangeText={setMaxFee}
            hint="Techo de la comisión del solver al crear cada factura."
            keyboardType="number-pad"
          />
          <Button
            title={
              sessionActive
                ? 'Detener recepción'
                : 'Escuchar pagos (primer plano)'
            }
            variant={sessionActive ? 'secondary' : 'primary'}
            onPress={toggleSession}
            loading={sessionBusy}
          />
          {lastEvent ? (
            <Text style={styles.sessionEvent}>{lastEvent}</Text>
          ) : null}
        </>
      ) : !capabilitiesLoaded ? (
        <Paragraph muted>Cargando opciones del servidor…</Paragraph>
      ) : capabilitiesError ? (
        <>
          <ErrorBanner
            message={`No se pudieron cargar las opciones del servidor LNURL: ${capabilitiesError}`}
          />
          <Button
            title="Reintentar"
            variant="secondary"
            onPress={() => void loadCapabilities()}
          />
        </>
      ) : (
        <>
          {selfAllowed ? (
            <>
              <Field
                label="Nombre de usuario"
                value={username}
                onChangeText={setUsername}
                placeholder="tu-nombre"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Button
                title="Registrar dirección"
                onPress={() => register({ username })}
                loading={registerBusy}
              />
            </>
          ) : (
            <>
              <Notice tone="info">
                Este servidor no permite elegir el nombre. Puedes generar una
                dirección automática en {domainLabel} o reclamar un nombre con
                un código del operador.
              </Notice>
              {randomAllowed ? (
                <Button
                  title="Generar dirección automática"
                  onPress={() => register({ random: true })}
                  loading={registerBusy}
                />
              ) : null}
            </>
          )}
          {claimAllowed ? (
            <>
              <Button
                title={
                  claimOpen
                    ? 'Ocultar código de reclamo'
                    : 'Tengo un código de reclamo'
                }
                variant="secondary"
                onPress={() => setClaimOpen(open => !open)}
              />
              {claimOpen ? (
                <>
                  <Field
                    label="Código de reclamo"
                    value={claimCode}
                    onChangeText={setClaimCode}
                    placeholder="Código del operador"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Field
                    label="Nombre de usuario (si el código lo pide)"
                    value={username}
                    onChangeText={setUsername}
                    placeholder="tu-nombre"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Button
                    title="Reclamar dirección"
                    onPress={() => register({ username, claimCode })}
                    loading={registerBusy}
                  />
                </>
              ) : null}
            </>
          ) : null}
        </>
      )}
      {lnurlError ? <ErrorBanner message={lnurlError} /> : null}
      <Paragraph muted>
        Con la sesión activa la app responde facturas al instante. Deténla
        cuando no la necesites para ahorrar batería.
      </Paragraph>
    </SettingsScreen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  sessionEvent: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
});
