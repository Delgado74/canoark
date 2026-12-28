import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  ArkadeCash,
  ArkadeCashCreateError,
  ArkadeCashOperatorMismatchError,
  type ArkadeCashClaimResult,
} from '@arkade-os/sdk';
import {
  Badge,
  Button,
  Card,
  CopyField,
  ErrorBanner,
  Field,
  Notice,
  Paragraph,
  Row,
  SectionLabel,
  Segmented,
} from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { CashClaimResultCard } from '../../components/CashClaimResult';
import { QrScannerModal } from '../../components/QrScannerModal';
import { colors, spacing } from '../../constants/theme';
import { useCashTokens } from '../../hooks/useCashTokens';
import { useWallet } from '../../hooks/useWallet';
import {
  buildCashShareMessage,
  CASH_ACTION_LABEL,
  CASH_STATUS_LABEL,
  cashStatusTone,
  extractCashToken,
  formatCashDate,
} from '../../lib/arkade/cash';
import { errorMessage, formatSats, satsFromInput, shorten } from '../../lib/format';
import {
  saveCashToken,
  updateCashTokenStatus,
  type CashTokenAction,
  type SavedCashToken,
} from '../../lib/storage/appData';

type Mode = 'vouchers' | 'create' | 'claim';
type VoucherFilter = CashTokenAction;

function ModeButton({
  icon,
  label,
  hint,
  active,
  onPress,
}: {
  icon: string;
  label: string;
  hint: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.modeButton,
        active && styles.modeButtonActive,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.modeIcon}>{icon}</Text>
      <Text style={[styles.modeLabel, active && styles.modeLabelActive]}>
        {label}
      </Text>
      <Text style={styles.modeHint}>{hint}</Text>
    </Pressable>
  );
}

function VoucherRow({
  entry,
  onPress,
}: {
  entry: SavedCashToken;
  onPress: () => void;
}) {
  const txid = entry.claimTxid ?? entry.fundingTxid;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Vale de ${formatSats(entry.amount)} sats, ${
        CASH_STATUS_LABEL[entry.status]
      }`}
      onPress={onPress}
      style={({ pressed }) => [styles.voucherRow, pressed && styles.pressed]}
    >
      <View style={styles.voucherTop}>
        <Text style={styles.voucherAmount}>
          {formatSats(entry.amount)} sats
        </Text>
        <Badge
          label={CASH_STATUS_LABEL[entry.status]}
          tone={cashStatusTone(entry.status)}
        />
      </View>
      <Text style={styles.voucherMeta} numberOfLines={1}>
        {CASH_ACTION_LABEL[entry.action]} · {formatCashDate(entry.createdAt)}
      </Text>
      {entry.note ? (
        <Text style={styles.voucherNote} numberOfLines={2}>
          {entry.note}
        </Text>
      ) : null}
      <View style={styles.voucherBottom}>
        <Text style={styles.voucherTx} numberOfLines={1}>
          {txid ? shorten(txid, 10, 8) : 'Sin TXID todavía'}
          {entry.token ? ' · token guardado' : ' · secreto eliminado'}
        </Text>
        <Text style={styles.voucherChevron}>Ver ›</Text>
      </View>
    </Pressable>
  );
}

export default function CashSettingsScreen() {
  const params = useLocalSearchParams<{
    mode?: string | string[];
    token?: string | string[];
  }>();
  const requestedMode = Array.isArray(params.mode)
    ? params.mode[0]
    : params.mode;
  const requestedToken = Array.isArray(params.token)
    ? params.token[0]
    : params.token;
  const {
    createCash,
    readCashStatus,
    claimCash,
    cashDustSats,
    balance,
    network,
    refresh,
    refreshing,
  } = useWallet();
  const {
    tokens,
    loading,
    busy: cashBusy,
    error: cashError,
    reload,
    refreshStatuses,
  } = useCashTokens();

  const [mode, setMode] = useState<Mode>(() =>
    requestedToken || requestedMode === 'claim'
      ? 'claim'
      : requestedMode === 'create'
        ? 'create'
        : 'vouchers'
  );

  useEffect(() => {
    if (requestedMode === 'create') setMode('create');
    else if (requestedMode === 'claim') setMode('claim');
  }, [requestedMode]);

  const [filter, setFilter] = useState<VoucherFilter>('issued');

  const counts = useMemo(
    () => ({
      issued: tokens.filter(entry => entry.action === 'issued').length,
      claimed: tokens.filter(entry => entry.action === 'claimed').length,
    }),
    [tokens]
  );

  const filtered = useMemo(
    () => tokens.filter(entry => entry.action === filter),
    [tokens, filter]
  );

  const handleRefresh = useCallback(async () => {
    await Promise.all([refresh(), refreshStatuses()]);
  }, [refresh, refreshStatuses]);

  /* -------------------------------------------------------------- */
  /* Crear                                                           */
  /* -------------------------------------------------------------- */

  const [amount, setAmount] = useState('');
  const [createNote, setCreateNote] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [pendingCash, setPendingCash] = useState<string | null>(null);
  const [createWarning, setCreateWarning] = useState<string | null>(null);

  const amountSats = satsFromInput(amount);
  const expectedHrp = network.isMainnet ? 'arkadecash' : 'tarkadecash';
  // El SDK deriva el HRP de la red (`ark` o `tark`); el prefijo visible añade
  // el separador bech32m, así que aquí no se usa `addressPrefix`.
  const addressHrp = network.addressHrp;

  const amountProblem = useMemo(() => {
    if (!amount.trim()) return null;
    if (amountSats <= 0) return 'Indica un importe en sats.';
    if (balance && amountSats > balance.available) {
      return `Saldo insuficiente: tienes ${formatSats(
        balance.available
      )} sats disponibles.`;
    }
    return null;
  }, [amount, amountSats, balance]);

  const isSubdust = amountSats > 0 && amountSats < cashDustSats;

  const saveAndSyncCreated = useCallback(
    async (
      token: string,
      valueSats: number,
      note: string
    ): Promise<string | null> => {
      await saveCashToken({
        token,
        amount: valueSats,
        note,
        action: 'issued',
      });
      const before = await reload();
      const id = before.find(entry => entry.token === token)?.id ?? null;
      try {
        const report = await readCashStatus(token);
        await updateCashTokenStatus(
          { id: id ?? undefined, token },
          {
            status: report.status,
            issues: report.issues,
            claims: report.claims,
          }
        );
      } catch {
        // El vale queda guardado aunque no se pueda consultar su estado aún.
      }
      await reload();
      return id;
    },
    [readCashStatus, reload]
  );

  const submitCreate = async () => {
    setCreateError(null);
    setCreateWarning(null);
    setCreated(null);
    setCreatedId(null);
    setPendingCash(null);

    if (amountProblem) {
      setCreateError(amountProblem);
      return;
    }
    if (amountSats <= 0) {
      setCreateError('Indica un importe en sats.');
      return;
    }

    setCreateBusy(true);
    try {
      const cash = await createCash(amountSats);
      setCreated(cash);
      try {
        const id = await saveAndSyncCreated(cash, amountSats, createNote);
        setCreatedId(id);
      } catch {
        setCreateWarning(
          'El vale se creó, pero no se pudo guardar en tus vales. Cópialo o compártelo antes de salir para no perder los sats.'
        );
      }
    } catch (error) {
      if (error instanceof ArkadeCashCreateError) {
        setPendingCash(error.cash);
        let savedLocally = false;
        try {
          const id = await saveAndSyncCreated(
            error.cash,
            amountSats,
            createNote
          );
          setCreatedId(id);
          savedLocally = true;
        } catch {
          savedLocally = false;
        }
        setCreateWarning(
          savedLocally
            ? 'El envío pudo completarse pero falló la confirmación. Conserva este vale: puedes reclamarlo tú mismo o entregarlo. Ya está guardado en tus vales.'
            : 'El envío pudo completarse pero falló la confirmación y tampoco se pudo guardar en tus vales. Copia o comparte este token antes de salir para no perder los sats.'
        );
      } else {
        setCreateError(errorMessage(error));
      }
    } finally {
      setCreateBusy(false);
    }
  };

  const shareCash = async (cash: string) => {
    try {
      await Share.share({ message: cash });
    } catch (error) {
      Alert.alert('No se pudo compartir', errorMessage(error));
    }
  };

  const shareClaimLink = async (token: string) => {
    try {
      await Share.share({ message: buildCashShareMessage(token) });
    } catch (error) {
      Alert.alert('No se pudo compartir', errorMessage(error));
    }
  };

  const resetCreate = () => {
    setAmount('');
    setCreateNote('');
    setCreated(null);
    setCreatedId(null);
    setPendingCash(null);
    setCreateWarning(null);
    setCreateError(null);
  };

  /* -------------------------------------------------------------- */
  /* Reclamar                                                        */
  /* -------------------------------------------------------------- */

  const [cashInput, setCashInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimResult, setClaimResult] = useState<ArkadeCashClaimResult | null>(
    null
  );
  const [claimedId, setClaimedId] = useState<string | null>(null);

  useEffect(() => {
    if (!requestedToken) return;
    setCashInput(extractCashToken(requestedToken) ?? requestedToken);
    setMode('claim');
    setClaimError(null);
    setClaimResult(null);
    setClaimedId(null);
  }, [requestedToken]);

  const extractedCash = useMemo(
    () => extractCashToken(cashInput),
    [cashInput]
  );

  const parsedCash = useMemo(() => {
    const raw = cashInput.trim();
    if (!raw) return null;
    const token = extractedCash ?? raw;
    try {
      const cash = ArkadeCash.fromString(token);
      return { cash, token, error: null as string | null, hrp: cash.hrp };
    } catch (error) {
      return {
        cash: null,
        token: null,
        error: errorMessage(error),
        hrp: null as string | null,
      };
    }
  }, [cashInput, extractedCash]);

  const hrpWarning = useMemo(() => {
    if (!parsedCash?.hrp) return null;
    if (parsedCash.hrp !== expectedHrp) {
      return `Este vale es «${parsedCash.hrp}», pero la app está en ${network.label} («${expectedHrp}»). El operador activo no podrá reclamarlo.`;
    }
    return null;
  }, [parsedCash, expectedHrp, network.label]);

  const handleScan = useCallback(
    (data: string): string | null => {
      const raw = extractCashToken(data);
      if (!raw) {
        return 'Ese QR no contiene un vale válido. Prueba con el QR de un vale.';
      }
      try {
        ArkadeCash.fromString(raw);
      } catch {
        return 'Ese QR no contiene un vale válido. Prueba con el QR de un vale.';
      }
      setCashInput(raw);
      setClaimError(null);
      setClaimResult(null);
      setClaimedId(null);
      setScannerOpen(false);
      return null;
    },
    []
  );

  const submitClaim = async () => {
    setClaimError(null);
    setClaimResult(null);
    setClaimedId(null);
    if (!cashInput.trim()) {
      setClaimError('Pega un vale (arkadecash1… / tarkadecash1…).');
      return;
    }
    if (parsedCash?.error) {
      setClaimError(parsedCash.error);
      return;
    }
    const token = parsedCash?.token ?? extractCashToken(cashInput);
    if (!token) {
      setClaimError(
        'No se encontró un token de vale en el texto pegado. Pega el token o el enlace completo.'
      );
      return;
    }

    setClaimBusy(true);
    try {
      const result = await claimCash(token);
      setClaimResult(result);
      setCashInput('');

      const total =
        result.swept + result.recovering.amount + result.unclaimed.amount;
      await saveCashToken({
        token,
        amount: total,
        action: 'claimed',
      }).catch(() => undefined);

      const before = await reload();
      const id = before.find(entry => entry.token === token)?.id ?? null;
      const fallbackStatus =
        result.recovering.amount > 0
          ? ('recovering' as const)
          : result.unclaimed.vtxos.length > 0 &&
              result.unclaimed.vtxos.every(entry => entry.reason === 'exited')
            ? ('exited' as const)
            : result.swept > 0 ||
                (result.claims?.length ?? 0) > 0 ||
                result.unclaimed.vtxos.some(
                  entry => entry.reason === 'already-spent'
                )
              ? ('claimed' as const)
              : ('available' as const);

      try {
        const report = await readCashStatus(token);
        await updateCashTokenStatus(
          { id: id ?? undefined, token },
          {
            status: report.status,
            issues: report.issues,
            claims:
              report.claims.length > 0
                ? report.claims
                : (result.claims ?? []),
          }
        );
      } catch {
        await updateCashTokenStatus(
          { id: id ?? undefined, token },
          { status: fallbackStatus, claims: result.claims }
        );
      }

      const after = await reload();
      const claimedEntry = after.find(entry => entry.id === id);
      if (id) setClaimedId(id);
      if (claimedEntry) setFilter(claimedEntry.action);
    } catch (error) {
      if (error instanceof ArkadeCashOperatorMismatchError) {
        setClaimError(
          'Este vale no pertenece al operador al que está conectada la billetera. CanoArk usa el operador de la red activa; vuelve a intentarlo con el vale emitido por ese mismo operador.'
        );
      } else if (
        error instanceof Error &&
        error.message.includes('No VTXOs found')
      ) {
        setClaimError(
          'No hay saldo pendiente en este vale. Puede que ya se haya reclamado o que la salida haya vencido y lo haya barrido el operador.'
        );
      } else {
        setClaimError(errorMessage(error));
      }
    } finally {
      setClaimBusy(false);
    }
  };

  return (
    <SettingsScreen
      title="Vales"
      badge="Vales al portador"
      onRefresh={handleRefresh}
      refreshing={refreshing || cashBusy}
    >
      <Paragraph muted>
        Un vale lleva una llave privada y lo puede reclamar quien
        lo posea. Aquí ves los vales que emites y los que reclamas, con su
        estado real en el operador, sus TXID y su código QR para entregarlos.
      </Paragraph>

      <Notice tone="warning">
        Los vales guardados viven solo en este dispositivo. La frase de
        recuperación restaura tu saldo Arkade, pero no estos tokens: si
        restauras la billetera en otro móvil o borras la app, desaparecen de la
        lista. Comparte o copia los que quieras conservar.
      </Notice>

      <View style={styles.modeRow}>
        <ModeButton
          icon="▤"
          label="Vales"
          hint="Emitidos y reclamados"
          active={mode === 'vouchers'}
          onPress={() => setMode('vouchers')}
        />
        <ModeButton
          icon="◆"
          label="Emitir"
          hint="Genera un vale con saldo"
          active={mode === 'create'}
          onPress={() => setMode('create')}
        />
        <ModeButton
          icon="⇲"
          label="Reclamar"
          hint="Cobra un vale recibido"
          active={mode === 'claim'}
          onPress={() => setMode('claim')}
        />
      </View>

      {mode === 'vouchers' ? (
        <>
          <SectionLabel>TUS VALES</SectionLabel>
          <Card tone="alt">
            <Row
              label="Emitidos por ti"
              value={`${counts.issued} ${counts.issued === 1 ? 'vale' : 'vales'}`}
            />
            <Row
              label="Reclamados por ti"
              value={`${counts.claimed} ${counts.claimed === 1 ? 'vale' : 'vales'}`}
            />
            <Paragraph muted>
              El estado se consulta al abrir esta pantalla, al volver del
              segundo plano y al deslizar hacia abajo. Los vales reclamados o
              con salida unilateral conservan su historial sin guardar el
              secreto.
            </Paragraph>
          </Card>

          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'issued', label: `Emitidos (${counts.issued})` },
              { value: 'claimed', label: `Reclamados (${counts.claimed})` },
            ]}
          />

          {cashError ? <ErrorBanner message={cashError} /> : null}

          {loading ? (
            <Card>
              <Text style={styles.mutedText}>Cargando vales…</Text>
            </Card>
          ) : filtered.length === 0 ? (
            <Card>
              <Text style={styles.mutedText}>
                {filter === 'issued'
                  ? 'Todavía no has emitido ningún vale.'
                  : 'Todavía no has reclamado ningún vale emitido por otra persona.'}
              </Text>
              <Button
                title={
                  filter === 'issued'
                    ? 'Emitir un vale'
                    : 'Reclamar un vale'
                }
                variant="secondary"
                onPress={() =>
                  setMode(filter === 'issued' ? 'create' : 'claim')
                }
              />
            </Card>
          ) : (
            <View style={styles.voucherList}>
              {filtered.map(entry => (
                <VoucherRow
                  key={entry.id}
                  entry={entry}
                  onPress={() =>
                    router.push({
                      pathname: '/cash/[id]',
                      params: { id: entry.id },
                    })
                  }
                />
              ))}
            </View>
          )}

          <Button
            title="Actualizar estados"
            variant="secondary"
            onPress={() => void refreshStatuses()}
            loading={cashBusy}
          />

          <Card title="Cómo funciona" tone="alt">
            <Row label="Formato" value={`${expectedHrp}1…`} mono />
            <Row label="Red" value={network.label} />
            <Row label="Firma" value="Llave única del vale" />
            <Badge
              label={network.isMainnet ? 'Dinero real' : 'Bitcoin de prueba'}
              tone={network.isMainnet ? 'warning' : 'neutral'}
            />
          </Card>
        </>
      ) : mode === 'create' ? (
        <>
          <SectionLabel>EMITIR UN VALE</SectionLabel>
          <Card>
            <Row
              label="Saldo disponible"
              value={balance ? `${formatSats(balance.available)} sats` : '—'}
            />
            <Row
              label="Dust del operador"
              value={`${formatSats(cashDustSats)} sats`}
            />
            <Field
              label="Importe (sats)"
              value={amount}
              onChangeText={value => {
                setAmount(value);
                setCreateError(null);
                setCreated(null);
                setCreatedId(null);
              }}
              placeholder="1000"
              keyboardType="number-pad"
              hint={`Cualquier entero positivo. Prefijo del vale: ${expectedHrp}1…`}
            />
            <Field
              label="Nota (opcional)"
              value={createNote}
              onChangeText={setCreateNote}
              placeholder="Ej.: pago a Pedro, feria…"
              multiline
              numberOfLines={2}
              hint="Te ayuda a distinguir varios vales guardados."
            />
            {amountProblem ? (
              <Text style={styles.warnText}>{amountProblem}</Text>
            ) : null}
            {isSubdust ? (
              <Notice tone="warning">
                {formatSats(amountSats)} sats está por debajo del dust del
                operador ({formatSats(cashDustSats)} sats). El vale se puede
                emitir, pero la salida será subdust: quien lo reclame solo
                podrá recuperarla junto a monedas propias suficientes para
                superar el dust.
              </Notice>
            ) : null}
            <Button
              title="EMITIR VALE"
              onPress={submitCreate}
              loading={createBusy}
              disabled={createBusy || !amount.trim() || Boolean(amountProblem)}
            />
          </Card>

          {createError ? <ErrorBanner message={createError} /> : null}
          {createWarning ? <Notice tone="warning">{createWarning}</Notice> : null}

          {created || pendingCash ? (
            <Card
              title={created ? 'Vale emitido' : 'Vale pendiente de confirmación'}
              subtitle="Entrega este token a quien deba cobrarlo."
            >
              <CopyField
                label="Token del vale"
                value={created ?? pendingCash ?? ''}
                displayValue={shorten(created ?? pendingCash ?? '', 24, 18)}
              />
              {created ? (
                <Row label="Importe" value={`${formatSats(amountSats)} sats`} />
              ) : null}
              {createNote.trim() ? (
                <Row label="Nota" value={createNote.trim()} />
              ) : null}
              <View style={styles.inlineButtons}>
                <Button
                  title="Compartir"
                  variant="secondary"
                  onPress={() => void shareCash(created ?? pendingCash ?? '')}
                />
                {createdId ? (
                  <Button
                    title="Ver vale"
                    variant="secondary"
                    onPress={() =>
                      router.push({
                        pathname: '/cash/[id]',
                        params: { id: createdId },
                      })
                    }
                  />
                ) : null}
              </View>
              <Button
                title="Compartir enlace"
                variant="secondary"
                onPress={() =>
                  void shareClaimLink(created ?? pendingCash ?? '')
                }
              />
              <View style={styles.inlineButtons}>
                {created ? (
                  <Button
                    title="Reclamar en esta billetera"
                    variant="secondary"
                    onPress={() => {
                      setCashInput(created);
                      setCreated(null);
                      setAmount('');
                      setMode('claim');
                    }}
                  />
                ) : null}
                <Button
                  title="Crear otro"
                  variant="ghost"
                  onPress={resetCreate}
                />
              </View>
              <Notice tone="danger">
                Quien tenga este token puede gastarlo. No lo publiques. Reclámalo
                pronto: si la salida vence, el operador la barre y solo se puede
                recuperar con el mismo token.
              </Notice>
            </Card>
          ) : null}

          <Notice tone="info">
            Al emitir, el importe sale de tu saldo Arkade y queda en una salida
            controlada por una llave nueva. No consume la dirección de
            recepción.
          </Notice>
        </>
      ) : (
        <>
          <SectionLabel>RECLAMAR UN VALE</SectionLabel>
          <Card>
            <Button
              title="Escanear QR del vale"
              variant="secondary"
              onPress={() => {
                setScannerOpen(true);
              }}
            />
            <Button
              title="Pegar token o enlace"
              variant="secondary"
              onPress={() => {
                void (async () => {
                  try {
                    const clip = await Clipboard.getStringAsync();
                    const token = extractCashToken(clip);
                    if (!token) {
                      setClaimError(
                        'El portapapeles no contiene un token ni un enlace de vale.'
                      );
                      return;
                    }
                    setCashInput(token);
                    setClaimError(null);
                    setClaimResult(null);
                    setClaimedId(null);
                  } catch (error) {
                    setClaimError(errorMessage(error));
                  }
                })();
              }}
            />
            <Field
              label="Token o enlace del vale"
              value={cashInput}
              onChangeText={value => {
                setCashInput(value);
                setClaimError(null);
                setClaimResult(null);
                setClaimedId(null);
              }}
              placeholder={`${expectedHrp}1…`}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              hint="Pega el token completo, el enlace o el mensaje que lo contenga. Se extrae el token automáticamente."
            />
            {parsedCash && !parsedCash.error ? (
              <>
                <Row label="Prefijo" value={parsedCash.hrp ?? '—'} mono />
                <Row
                  label="Dirección del vale"
                  value={shorten(
                    parsedCash.cash?.address(addressHrp).encode() ?? '',
                    14,
                    10
                  )}
                  mono
                />
              </>
            ) : null}
            {parsedCash?.error && cashInput.trim() ? (
              <ErrorBanner message={parsedCash.error} />
            ) : null}
            {hrpWarning ? <Notice tone="danger">{hrpWarning}</Notice> : null}
            <Button
              title="RECLAMAR VALE"
              onPress={submitClaim}
              loading={claimBusy}
              disabled={
                claimBusy ||
                !cashInput.trim() ||
                !extractedCash ||
                Boolean(parsedCash?.error)
              }
            />
          </Card>

          {claimError ? <ErrorBanner message={claimError} /> : null}

          {claimResult ? (
            <CashClaimResultCard
              result={claimResult}
              onViewVoucher={
                claimedId
                  ? () =>
                      router.push({
                        pathname: '/cash/[id]',
                        params: { id: claimedId },
                      })
                  : undefined
              }
              onClaimAnother={() => {
                setClaimResult(null);
                setClaimedId(null);
                setCashInput('');
              }}
            />
          ) : null}

          <Notice tone="warning">
            Reclama el vale antes de que venza la salida. Pasado ese punto el
            operador puede barrerlo y el barrido directo ya no es posible: el
            SDK intenta recuperarlo, pero no está garantizado.
          </Notice>

          <QrScannerModal
            visible={scannerOpen}
            title="Escanear QR del vale"
            hint="Apunta la cámara al QR que te compartieron. Al detectarlo se rellena el token para que lo reclames."
            onClose={() => setScannerOpen(false)}
            onScanned={handleScan}
          />
        </>
      )}
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  modeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  modeButton: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  modeButtonActive: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(255, 153, 0, 0.10)',
  },
  modeIcon: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: '800',
  },
  modeLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  modeLabelActive: {
    color: colors.primary,
  },
  modeHint: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
  inlineButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  warnText: {
    color: colors.warning,
    fontSize: 12,
    lineHeight: 17,
  },
  mutedText: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  voucherList: {
    gap: spacing.sm,
  },
  voucherRow: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  voucherTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  voucherAmount: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  voucherMeta: {
    color: colors.textMuted,
    fontSize: 12,
  },
  voucherNote: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 18,
  },
  voucherBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  voucherTx: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'monospace',
  },
  voucherChevron: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
});
