import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  assetIdOf,
  fromAtomic,
  legacyMarketCorridor,
  marketCorridor,
  orderSolverMarkets,
  pairSideLabel,
  sideLimits,
  solverId,
  validateCard,
  type Card,
  type DiscoveredMarket,
  type LocalCardInput,
  type Market,
  type Network,
  type Side,
  type SolverRoutingPreferences,
} from '@arkade-os/solver-discovery';
import { BTC_ASSET_ID } from '@arkade-os/swap/protocol';
import {
  Badge,
  Button,
  ErrorBanner,
  Paragraph,
  Row,
  Segmented,
} from './ui';
import { Icon } from './Icon';
import { radius, spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import {
  fetchRemoteSolverCard,
  getCardRendezvous,
} from '../lib/arkade/solverCardRemote';
import { putCustomSolverCard } from '../lib/arkade/solverCards';
import {
  effectiveSolverRouting,
  enableSolverGlobally,
  isSolverGloballyEnabled,
  readSolverRouting,
  saveSolverRouting,
} from '../lib/arkade/solverRouting';
import { copyToClipboard } from '../lib/device';
import { errorMessage, formatSats, shorten } from '../lib/format';
import { formatUnits } from '../lib/arkade/assets';
import { t } from '../lib/i18n';

const RAIL_NAMES: Record<string, string> = {
  arkade: 'Arkade',
  bolt11: 'Lightning',
  bitcoin: 'Bitcoin',
  eip155: 'EVM',
};

const assetTicker = (asset: Market['base_asset']): string => {
  if (asset.ticker) return asset.ticker;
  const id = String(assetIdOf(asset) ?? '');
  if (id === BTC_ASSET_ID || id.toLowerCase().endsWith(':btc')) return 'BTC';
  return id.slice(0, 8) || '?';
};

const isBtcLeg = (asset: Market['base_asset']): boolean => {
  const id = String(assetIdOf(asset) ?? '').toLowerCase();
  return id === BTC_ASSET_ID || id === 'btc' || id.endsWith(':btc');
};

export function marketPairLabel(market: Market): string {
  return `${pairSideLabel(
    legacyMarketCorridor(market, 'base'),
    assetTicker(market.base_asset)
  )}/${pairSideLabel(
    legacyMarketCorridor(market, 'quote'),
    assetTicker(market.quote_asset)
  )}`;
}

export function directionLabelOf(card: Market, give: Side): string {
  const take: Side = give === 'base' ? 'quote' : 'base';
  const giveAsset = give === 'base' ? card.base_asset : card.quote_asset;
  const takeAsset = take === 'base' ? card.base_asset : card.quote_asset;
  const giveRail = RAIL_NAMES[marketCorridor(card, give)] ?? marketCorridor(card, give);
  const takeRail = RAIL_NAMES[marketCorridor(card, take)] ?? marketCorridor(card, take);
  return `${giveRail} ${assetTicker(giveAsset)} → ${takeRail} ${assetTicker(takeAsset)}`;
}

export function feeLabelOf(card: Market, give: Side): string {
  const fee = card.solver_fee?.[give];
  const flat = fee?.flat ?? (!card.solver_fee ? card.fee_flat : undefined);
  const flatAsset = fee
    ? give === 'base'
      ? card.base_asset
      : card.quote_asset
    : card.quote_asset;
  const flatIsBtc = isBtcLeg(flatAsset);
  const flatLabel =
    flat !== undefined && BigInt(flat) > 0n
      ? `${fromAtomic(BigInt(flat), flatIsBtc ? 0 : flatAsset.decimals)} ${
          flatIsBtc ? 'sats' : assetTicker(flatAsset)
        }`
      : undefined;
  const bps = fee?.bps ?? card.fee_bps ?? 0;
  return `${bps} bps${flatLabel ? ` + ${flatLabel}` : ''}`;
}

function amountRangeLabel(
  limits: { min: bigint; max: bigint },
  asset: Market['base_asset']
): string {
  if (isBtcLeg(asset)) {
    return `${formatSats(Number(limits.min))} – ${formatSats(Number(limits.max))} sats`;
  }
  return `${formatUnits(limits.min, asset.decimals)} – ${formatUnits(
    limits.max,
    asset.decimals
  )} ${assetTicker(asset)}`;
}

type RemoteState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'no-relays' }
  | { status: 'not-found' }
  | { status: 'error' }
  | { status: 'has-remote'; card: Card };

/**
 * Modal de información detallada de una tarjeta de solver:
 * metadatos, selector Original / Actual (tarjeta viva en Nostr kind 38859),
 * mercados/comisiones/límites y visor JSON copiable.
 */
export function SolverCardInfoModal({
  input,
  visible,
  onClose,
}: {
  input: LocalCardInput | null;
  visible: boolean;
  onClose: () => void;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [remote, setRemote] = useState<RemoteState>({ status: 'idle' });
  const [view, setView] = useState<'original' | 'current'>('original');
  const [showJson, setShowJson] = useState(false);

  const card = input ? (input.card as Card) : null;
  const network = ((input?.network ?? 'bitcoin') as Network);

  useEffect(() => {
    if (!visible || !card) {
      setView('original');
      setShowJson(false);
      setRemote({ status: 'idle' });
      return;
    }

    let cancelled = false;
    if (!getCardRendezvous(card)) {
      setRemote({ status: 'no-relays' });
      return;
    }
    setRemote({ status: 'checking' });
    fetchRemoteSolverCard(card, network)
      .then((found) => {
        if (cancelled) return;
        if (!found) {
          setRemote({ status: 'not-found' });
          return;
        }
        setRemote({ status: 'has-remote', card: found.card });
      })
      .catch(() => {
        if (!cancelled) setRemote({ status: 'error' });
      });

    return () => {
      cancelled = true;
    };
  }, [visible, card, network]);

  if (!visible || !input || !card) return null;

  const remoteCard = remote.status === 'has-remote' ? remote.card : null;
  const shownCard = view === 'current' && remoteCard ? remoteCard : card;
  const relays = shownCard.transports?.nostr?.relays ?? [];
  const rawJson = JSON.stringify(shownCard, null, 2);

  const directionRows = (shownCard.markets ?? []).flatMap((market, index) =>
    (['base', 'quote'] as const).flatMap((give) => {
      const take: Side = give === 'base' ? 'quote' : 'base';
      const limits = sideLimits(market, take);
      if (!limits) return [];
      return [
        {
          key: `${index}-${give}`,
          label: directionLabelOf(market, give),
          fee: feeLabelOf(market, give),
          range: amountRangeLabel(
            limits,
            take === 'base' ? market.base_asset : market.quote_asset
          ),
        },
      ];
    })
  );

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={t("Cerrar información del solver")}
          onPress={onClose}
        />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.sheetHeader}>
            <View style={styles.sheetTitleBlock}>
              <Text style={styles.sheetTitle} numberOfLines={1}>
                {input.label ?? card.name}
              </Text>
              <Text style={styles.sheetSubtitle}>
                {t("Información de la tarjeta del solver")}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("Cerrar")}
              hitSlop={10}
            >
              <Icon name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetContent}
          >
            <View style={styles.infoBox}>
              <Row label={t("Nombre")} value={shownCard.name} />
              <Row label={t("Red")} value={network} />
              {shownCard.discovery_pubkey ? (
                <Row
                  label={t("Clave")}
                  value={shorten(shownCard.discovery_pubkey, 10, 8)}
                  mono
                />
              ) : null}
              {relays.length > 0 ? (
                <Row label={t("Relays")} value={relays.join(', ')} mono />
              ) : null}
              {shownCard.version !== undefined ? (
                <Row label={t("Versión")} value={String(shownCard.version)} />
              ) : null}
            </View>

            {remoteCard ? (
              <Segmented
                value={view}
                onChange={setView}
                options={[
                  { value: 'original', label: t("Original") },
                  { value: 'current', label: t("Actual") },
                ]}
              />
            ) : null}

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>{t("Mercados")}</Text>
              {directionRows.length === 0 ? (
                <Paragraph muted>
                  {t("Esta tarjeta no declara límites de mercados activos.")}
                </Paragraph>
              ) : (
                <View style={styles.directionsBox}>
                  {directionRows.map((row, idx) => (
                    <View
                      key={row.key}
                      style={[
                        styles.directionRow,
                        idx > 0 && styles.directionRowBorder,
                      ]}
                    >
                      <View style={styles.directionLeft}>
                        <Text style={styles.directionLabel}>{row.label}</Text>
                        <Text style={styles.directionFee}>{row.fee}</Text>
                      </View>
                      <Text style={styles.directionRange}>{row.range}</Text>
                    </View>
                  ))}
                </View>
              )}

              {remote.status === 'checking' ? (
                <View style={styles.remoteRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.remoteHint}>
                    {t("Consultando tarjeta en vivo en Nostr…")}
                  </Text>
                </View>
              ) : remote.status === 'no-relays' ? (
                <Text style={styles.remoteHint}>
                  {t("Esta tarjeta no anuncia relays Nostr para consultar actualizaciones.")}
                </Text>
              ) : remote.status === 'not-found' ? (
                <Text style={styles.remoteHint}>
                  {t("No se encontró una versión más reciente en los relays.")}
                </Text>
              ) : remote.status === 'error' ? (
                <Text style={styles.remoteHint}>
                  {t("No se pudo consultar la tarjeta en vivo en este momento.")}
                </Text>
              ) : null}
            </View>

            <View style={styles.sectionBlock}>
              <View style={styles.jsonActions}>
                <View style={styles.flexOne}>
                  <Button
                    title={showJson ? t("Ocultar JSON") : t("Ver JSON")}
                    variant="secondary"
                    onPress={() => setShowJson((prev) => !prev)}
                  />
                </View>
                {showJson ? (
                  <View style={styles.flexOne}>
                    <Button
                      title={t("Copiar JSON")}
                      variant="secondary"
                      onPress={() =>
                        void copyToClipboard(rawJson, {
                          alertTitle: t("Copiado"),
                          alertMessage: t("El JSON de la tarjeta se copió al portapapeles."),
                        })
                      }
                    />
                  </View>
                ) : null}
              </View>
              {showJson ? (
                <View style={styles.jsonBox}>
                  <Text style={styles.jsonText} selectable>
                    {rawJson}
                  </Text>
                </View>
              ) : null}
            </View>
          </ScrollView>

          <View style={styles.sheetFooter}>
            <Button title={t("Cerrar")} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Modal para añadir o editar una tarjeta de solver en formato JSON.
 * Valida la sintaxis y el esquema oficial con `validateCard`.
 */
export function SolverCardEditorModal({
  network,
  original,
  visible,
  onClose,
  onSaved,
}: {
  network: Network;
  original?: LocalCardInput;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [jsonText, setJsonText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setJsonText(original ? JSON.stringify(original.card, null, 2) : '');
  }, [visible, original]);

  if (!visible) return null;

  const pasteJson = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text) {
        setJsonText(text.trim());
        setError(null);
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleSave = async () => {
    const raw = jsonText.trim();
    if (!raw) {
      setError(t("Pega o escribe el JSON de la tarjeta del solver."));
      return;
    }

    let parsed: Card;
    try {
      parsed = JSON.parse(raw) as Card;
    } catch (err) {
      setError(t("JSON no válido: {0}", [errorMessage(err)]));
      return;
    }

    const validation = validateCard(parsed);
    if (!validation.ok) {
      setError(
        t("La tarjeta del solver no es válida: {0}", [
          validation.errors.join('; '),
        ])
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await putCustomSolverCard(
        {
          network,
          label: parsed.name,
          card: parsed as LocalCardInput['card'],
        },
        original
      );
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={t("Cerrar editor de tarjeta")}
          onPress={onClose}
        />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.sheetHeader}>
            <View style={styles.sheetTitleBlock}>
              <Text style={styles.sheetTitle}>
                {original
                  ? t("Editar tarjeta de solver")
                  : t("Añadir tarjeta de solver")}
              </Text>
              <Text style={styles.sheetSubtitle}>
                {t("Pega el JSON completo de la tarjeta para la red {0}.", [
                  network,
                ])}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("Cerrar")}
              hitSlop={10}
            >
              <Icon name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
          >
            {error ? (
              <ErrorBanner message={error} onDismiss={() => setError(null)} />
            ) : null}

            <Button
              title={t("Pegar JSON")}
              variant="secondary"
              onPress={() => void pasteJson()}
            />

            <TextInput
              value={jsonText}
              onChangeText={(value) => {
                setJsonText(value);
                if (error) setError(null);
              }}
              placeholder={'{\n  "version": 0,\n  "name": "mi-solver",\n  "markets": []\n}'}
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.primary}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              textAlignVertical="top"
              style={styles.jsonInput}
              accessibilityLabel={t("JSON de la tarjeta del solver")}
            />
          </ScrollView>

          <View style={styles.footerRow}>
            <View style={styles.flexOne}>
              <Button
                title={t("Cancelar")}
                variant="secondary"
                onPress={onClose}
              />
            </View>
            <View style={styles.flexOne}>
              <Button
                title={t("Guardar")}
                onPress={() => void handleSave()}
                loading={saving}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export type DirectionCandidate = {
  card: DiscoveredMarket;
  give: Side;
};

/**
 * Modal de prioridad y pausa de solvers para una dirección concreta
 * (p. ej. Arkade BTC → Lightning BTC).
 */
export function DirectionRoutingModal({
  network,
  direction,
  candidates,
  visible,
  onClose,
}: {
  network: string;
  direction: string | null;
  candidates: DirectionCandidate[];
  visible: boolean;
  onClose: () => void;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [error, setError] = useState<string | null>(null);

  if (!visible || !direction || candidates.length === 0) return null;

  const prefs = readSolverRouting(network, direction);
  const mode = prefs.mode === 'cost' ? 'cost' : 'manual';
  const ordered = orderSolverMarkets(candidates, {
    network,
    preferences: { ...prefs, disabled: undefined },
  });
  const enabledIds = new Set(
    orderSolverMarkets(candidates, {
      network,
      preferences: effectiveSolverRouting(network, direction, candidates),
    }).map(({ card }) => solverId(card, network))
  );

  const save = async (next: SolverRoutingPreferences) => {
    try {
      await saveSolverRouting(network, direction, next);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const canMove = (index: number, delta: number): boolean => {
    const current = ordered[index];
    const next = ordered[index + delta];
    if (!current || !next) return false;
    const currentId = solverId(current.card, network);
    const nextId = solverId(next.card, network);
    return currentId !== prefs.preferFirst && nextId !== prefs.preferFirst;
  };

  const move = (index: number, delta: number) => {
    if (!canMove(index, delta)) return;
    const ids = ordered.map(({ card }) => solverId(card, network));
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    void save({ ...prefs, mode: 'manual', priority: ids });
  };

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={t("Cerrar prioridad de solvers")}
          onPress={onClose}
        />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.sheetHeader}>
            <View style={styles.sheetTitleBlock}>
              <Text style={styles.sheetTitle}>
                {directionLabelOf(candidates[0].card, candidates[0].give)}
              </Text>
              <Text style={styles.sheetSubtitle}>{network}</Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("Cerrar")}
              hitSlop={10}
            >
              <Icon name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetContent}
          >
            {error ? (
              <ErrorBanner message={error} onDismiss={() => setError(null)} />
            ) : null}

            {enabledIds.size === 0 ? (
              <Paragraph muted>
                {t("Todos los solvers están pausados para esta dirección.")}
              </Paragraph>
            ) : null}

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>{t("Orden de prioridad")}</Text>
              <Segmented
                value={mode}
                onChange={(nextMode) =>
                  void save({ ...prefs, mode: nextMode })
                }
                options={[
                  { value: 'manual', label: t("Manual") },
                  { value: 'cost', label: t("Menor comisión") },
                ]}
              />
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>{t("Preferir primero")}</Text>
              <View style={styles.chipRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void save({ ...prefs, preferFirst: undefined })}
                  style={[
                    styles.chip,
                    !prefs.preferFirst && styles.chipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      !prefs.preferFirst && styles.chipTextActive,
                    ]}
                  >
                    {t("Sin preferencia")}
                  </Text>
                </Pressable>
                {candidates.map(({ card }) => {
                  const id = solverId(card, network);
                  const active = prefs.preferFirst === id;
                  return (
                    <Pressable
                      key={id}
                      accessibilityRole="button"
                      onPress={() => void save({ ...prefs, preferFirst: id })}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && styles.chipTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {card.solver}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>{t("Solvers disponibles")}</Text>
              <View style={styles.directionsBox}>
                {ordered.map(({ card, give }, index) => {
                  const id = solverId(card, network);
                  const globallyEnabled = isSolverGloballyEnabled(card, network);
                  const enabled = enabledIds.has(id);
                  return (
                    <View
                      key={id}
                      style={[
                        styles.routingRow,
                        index > 0 && styles.directionRowBorder,
                      ]}
                    >
                      {mode === 'manual' ? (
                        <Text style={styles.rank}>{index + 1}</Text>
                      ) : null}
                      <View style={styles.routingInfo}>
                        <View style={styles.routingNameRow}>
                          <Text style={styles.directionLabel} numberOfLines={1}>
                            {card.solver}
                          </Text>
                          {!enabled ? (
                            <Badge
                              label={
                                globallyEnabled
                                  ? t("Pausado")
                                  : t("Tarjeta pausada")
                              }
                              tone="warning"
                            />
                          ) : null}
                        </View>
                        <Text style={styles.directionFee}>
                          {feeLabelOf(card, give)}
                        </Text>
                        <Text style={styles.routingSource} numberOfLines={1}>
                          {card.discovery_pubkey
                            ? shorten(card.discovery_pubkey, 8, 6)
                            : card.source}{' '}
                          · {card.sourceType === 'local' ? t("Local") : t("Registro")}
                        </Text>
                        {!globallyEnabled ? (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() =>
                              void enableSolverGlobally(card, network).catch(
                                (err) => setError(errorMessage(err))
                              )
                            }
                            style={styles.reactivateBtn}
                          >
                            <Text style={styles.reactivateText}>
                              {t("Reactivar tarjeta")}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <View style={styles.routingControls}>
                        <Switch
                          value={enabled}
                          disabled={!globallyEnabled}
                          trackColor={{
                            false: colors.border,
                            true: colors.primary,
                          }}
                          thumbColor={colors.surface}
                          onValueChange={(next) => {
                            const disabled = new Set(prefs.disabled);
                            if (next) disabled.delete(id);
                            else disabled.add(id);
                            void save({ ...prefs, disabled: [...disabled] });
                          }}
                        />
                        {mode === 'manual' ? (
                          <View style={styles.orderButtons}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={t("Subir prioridad de {0}", [
                                card.solver,
                              ])}
                              disabled={!canMove(index, -1)}
                              onPress={() => move(index, -1)}
                              style={[
                                styles.orderBtn,
                                !canMove(index, -1) && styles.orderBtnDisabled,
                              ]}
                            >
                              <Icon
                                name="chevron-up"
                                size={16}
                                color={colors.text}
                              />
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={t("Bajar prioridad de {0}", [
                                card.solver,
                              ])}
                              disabled={!canMove(index, 1)}
                              onPress={() => move(index, 1)}
                              style={[
                                styles.orderBtn,
                                !canMove(index, 1) && styles.orderBtnDisabled,
                              ]}
                            >
                              <Icon
                                name="chevron-down"
                                size={16}
                                color={colors.text}
                              />
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <View style={styles.sheetFooter}>
            <Button title={t("Cerrar")} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '88%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
      padding: spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    sheetTitleBlock: {
      flex: 1,
      gap: 2,
    },
    sheetTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '800',
    },
    sheetSubtitle: {
      color: colors.textMuted,
      fontSize: 12,
    },
    sheetScroll: {
      flexShrink: 1,
    },
    sheetContent: {
      padding: spacing.lg,
      gap: spacing.md,
    },
    sheetFooter: {
      padding: spacing.lg,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    footerRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      padding: spacing.lg,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    flexOne: {
      flex: 1,
    },
    infoBox: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.md,
      padding: spacing.md,
      gap: spacing.xs,
    },
    sectionBlock: {
      gap: spacing.sm,
    },
    sectionHeading: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '800',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    directionsBox: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    directionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      padding: spacing.md,
    },
    directionRowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    directionLeft: {
      flex: 1,
      gap: 2,
    },
    directionLabel: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '700',
    },
    directionFee: {
      color: colors.textMuted,
      fontSize: 12,
    },
    directionRange: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '600',
      textAlign: 'right',
    },
    remoteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    remoteHint: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 17,
    },
    jsonActions: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    jsonBox: {
      backgroundColor: colors.background,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
    },
    jsonText: {
      color: colors.text,
      fontFamily: 'monospace',
      fontSize: 11,
      lineHeight: 16,
    },
    jsonInput: {
      minHeight: 220,
      maxHeight: 320,
      backgroundColor: colors.background,
      color: colors.text,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
      fontFamily: 'monospace',
      fontSize: 12,
      lineHeight: 17,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceAlt,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '700',
    },
    chipTextActive: {
      color: colors.background,
    },
    routingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
    },
    rank: {
      width: 18,
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '700',
    },
    routingInfo: {
      flex: 1,
      gap: 2,
    },
    routingNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    routingSource: {
      color: colors.textMuted,
      fontSize: 11,
      fontFamily: 'monospace',
    },
    reactivateBtn: {
      alignSelf: 'flex-start',
      marginTop: 4,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.sm,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.primary,
    },
    reactivateText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '700',
    },
    routingControls: {
      alignItems: 'flex-end',
      gap: 6,
    },
    orderButtons: {
      flexDirection: 'row',
      gap: 4,
    },
    orderBtn: {
      width: 30,
      height: 30,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    orderBtnDisabled: {
      opacity: 0.35,
    },
  });
