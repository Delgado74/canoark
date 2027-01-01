import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  orderSolverMarkets,
  sideLimits,
  solverDirectionKey,
  solverId,
  type Card,
  type DiscoveredMarket,
  type LocalCardInput,
  type Network,
} from '@arkade-os/solver-discovery';
import { discoverMarkets } from '@arkade-os/swap/protocol';
import {
  Badge,
  Button,
  Card as PanelCard,
  ErrorBanner,
  Paragraph,
  Row,
  Segmented,
} from '../../components/ui';
import { Icon } from '../../components/Icon';
import { SettingsScreen } from '../../components/SettingsScreen';
import {
  DirectionRoutingModal,
  SolverCardEditorModal,
  SolverCardInfoModal,
  directionLabelOf,
  marketPairLabel,
  type DirectionCandidate,
} from '../../components/SolverCardModals';
import { radius, spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import { getArkadeSession } from '../../lib/arkade/client';
import {
  bundledSolverCards,
  cardIdentity,
  getCustomSolverCards,
  getSolverCardsVersion,
  hydrateCustomSolverCards,
  removeCustomSolverCard,
  subscribeSolverCards,
} from '../../lib/arkade/solverCards';
import { solverDiscoveryOptions } from '../../lib/arkade/solverDiscovery';
import {
  effectiveSolverRouting,
  getSolverRoutingVersion,
  hydrateSolverRouting,
  isSolverCardEnabled,
  readSolverRouting,
  saveSolverCardEnabled,
  subscribeSolverRouting,
} from '../../lib/arkade/solverRouting';
import { openExternalUrl } from '../../lib/device';
import { errorMessage, shorten } from '../../lib/format';
import { t } from '../../lib/i18n';

type SolversTab = 'priority' | 'cards';

/** Agrupa los mercados anunciados por el registro en una tarjeta de solo lectura por solver. */
function registryCardsFromMarkets(
  markets: DiscoveredMarket[],
  network: Network
): [string, LocalCardInput][] {
  const grouped = new Map<string, LocalCardInput>();
  for (const market of markets) {
    if (market.sourceType !== 'registry') continue;
    const key = JSON.stringify([
      market.source,
      market.solver,
      market.discovery_pubkey ?? null,
    ]);
    const existing = grouped.get(key)?.card as Card | undefined;
    const card: Card = existing ?? {
      version: 0,
      name: market.solver,
      discovery_pubkey: market.discovery_pubkey,
      transports: market.transports,
      markets: [],
    };
    card.markets = [...(card.markets ?? []), market];
    grouped.set(key, {
      network,
      label: market.solver,
      card: card as LocalCardInput['card'],
    });
  }
  return [...grouped.entries()];
}

export default function SolversScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { status, network } = useWallet();
  const swapNetwork = network.swapNetwork as Network;

  useSyncExternalStore(
    subscribeSolverCards,
    getSolverCardsVersion,
    getSolverCardsVersion
  );
  useSyncExternalStore(
    subscribeSolverRouting,
    getSolverRoutingVersion,
    getSolverRoutingVersion
  );

  const [tab, setTab] = useState<SolversTab>('priority');
  const [discoveredMarkets, setDiscoveredMarkets] = useState<DiscoveredMarket[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [infoCard, setInfoCard] = useState<LocalCardInput | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<LocalCardInput | undefined>(
    undefined
  );
  const [activeDirection, setActiveDirection] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (status !== 'unlocked') return;
    setLoading(true);
    setError(null);
    try {
      await Promise.all([
        hydrateCustomSolverCards(swapNetwork),
        hydrateSolverRouting(swapNetwork),
      ]);
      const { storage } = getArkadeSession();
      const discovered = await discoverMarkets({
        ...solverDiscoveryOptions(network),
        repository: storage.swapRepository,
        useCache: false,
      });
      setDiscoveredMarkets(discovered);
    } catch (err) {
      setError(errorMessage(err));
      setDiscoveredMarkets([]);
    } finally {
      setLoading(false);
    }
  }, [status, network, swapNetwork]);

  useEffect(() => {
    void load();
  }, [load]);

  const builtInCards = useMemo(
    () => bundledSolverCards(swapNetwork),
    [swapNetwork]
  );
  const customCards = getCustomSolverCards(swapNetwork);
  const registryCards = useMemo(
    () => registryCardsFromMarkets(discoveredMarkets, swapNetwork),
    [discoveredMarkets, swapNetwork]
  );

  const directions = useMemo(() => {
    const map = new Map<string, DirectionCandidate[]>();
    for (const card of discoveredMarkets) {
      for (const give of ['base', 'quote'] as const) {
        if (!sideLimits(card, give === 'base' ? 'quote' : 'base')) continue;
        const direction = solverDirectionKey(card, give, swapNetwork);
        const group = map.get(direction) ?? [];
        if (
          !group.some(
            (candidate) =>
              solverId(candidate.card, swapNetwork) ===
              solverId(card, swapNetwork)
          )
        ) {
          group.push({ card, give });
        }
        map.set(direction, group);
      }
    }
    return map;
  }, [discoveredMarkets, swapNetwork]);

  const confirmRemove = (input: LocalCardInput) => {
    const label = input.label ?? (input.card as Card).name;
    Alert.alert(
      t("Eliminar tarjeta"),
      t("¿Quieres eliminar la tarjeta «{0}» de este dispositivo?", [label]),
      [
        { text: t("Cancelar"), style: 'cancel' },
        {
          text: t("Eliminar"),
          style: 'destructive',
          onPress: () => {
            void removeCustomSolverCard(input)
              .then(() => load())
              .catch((err) => setError(errorMessage(err)));
          },
        },
      ]
    );
  };

  const toggleCard = (input: LocalCardInput, next: boolean) => {
    void saveSolverCardEnabled(input, next).catch((err) =>
      setError(errorMessage(err))
    );
  };

  const renderCardRow = ({
    keyId,
    input,
    badge,
    pausable,
    editable,
  }: {
    keyId: string;
    input: LocalCardInput;
    badge: string;
    pausable: boolean;
    editable: boolean;
  }) => {
    const card = input.card as Card;
    const enabled = isSolverCardEnabled(input);
    const pairs =
      card.markets && card.markets.length > 0
        ? card.markets.map(marketPairLabel).join(', ')
        : t("Mercados publicados en vivo");

    return (
      <View key={keyId} style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.cardInfo}>
            <View style={styles.cardTitleRow}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {input.label ?? card.name}
              </Text>
              <Badge label={badge} tone="neutral" />
            </View>
            <Text style={styles.cardPairs} numberOfLines={2}>
              {pairs}
            </Text>
            {card.discovery_pubkey ? (
              <Text style={styles.cardPubkey} numberOfLines={1}>
                {shorten(card.discovery_pubkey, 10, 8)}
              </Text>
            ) : null}
          </View>

          {pausable ? (
            <View style={styles.switchCol}>
              <Switch
                value={enabled}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.surface}
                onValueChange={(next) => toggleCard(input, next)}
                accessibilityLabel={t("Activar o pausar tarjeta {0}", [
                  input.label ?? card.name,
                ])}
              />
              {!enabled ? (
                <Text style={styles.pausedLabel}>{t("Pausada")}</Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.cardActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setInfoCard(input)}
            style={({ pressed }) => [
              styles.pillBtn,
              pressed && styles.pressed,
            ]}
          >
            <Icon name="information-circle-outline" size={15} color={colors.primary} />
            <Text style={styles.pillBtnText}>{t("Ver info")}</Text>
          </Pressable>

          {editable ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setEditingCard(input);
                  setEditorOpen(true);
                }}
                style={({ pressed }) => [
                  styles.pillBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="create-outline" size={15} color={colors.text} />
                <Text style={styles.pillBtnText}>{t("Editar")}</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => confirmRemove(input)}
                style={({ pressed }) => [
                  styles.pillBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="trash-outline" size={15} color={colors.danger} />
                <Text style={[styles.pillBtnText, styles.dangerText]}>
                  {t("Eliminar")}
                </Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    );
  };

  const selectedCandidates = activeDirection
    ? directions.get(activeDirection) ?? []
    : [];

  return (
    <SettingsScreen
      title={t("Solvers")}
      onRefresh={() => void load()}
      refreshing={loading}
    >
      <PanelCard>
        <Row label={t("Red")} value={swapNetwork} />
        <Row label={t("Registro")} value={network.solverRegistryUrl} mono />
        <Text style={styles.summaryText}>
          {t("{0} integradas · {1} del registro · {2} propias", [
            builtInCards.length,
            registryCards.length,
            customCards.length,
          ])}
        </Text>
        <View style={styles.topButtons}>
          <View style={styles.flexOne}>
            <Button
              title={t("Añadir tarjeta")}
              onPress={() => {
                setTab('cards');
                setEditingCard(undefined);
                setEditorOpen(true);
              }}
            />
          </View>
          <View style={styles.flexOne}>
            <Button
              title={t("Actualizar")}
              variant="secondary"
              onPress={() => void load()}
              loading={loading}
            />
          </View>
        </View>
        <Button
          title={t("Abrir registro de solvers")}
          variant="ghost"
          onPress={() => {
            void openExternalUrl(network.solverRegistryUrl);
          }}
        />
      </PanelCard>

      {error ? (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      ) : null}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'priority', label: t("Prioridad") },
          { value: 'cards', label: t("Tarjetas") },
        ]}
      />

      {tab === 'priority' ? (
        <>
          <Paragraph muted>
            {t("Elige qué solver cotiza primero en cada dirección o pausa los que no quieras usar.")}
          </Paragraph>

          {directions.size === 0 && !loading ? (
            <Paragraph muted>
              {t("No hay direcciones de swap disponibles para esta red.")}
            </Paragraph>
          ) : (
            <View style={styles.list}>
              {[...directions.entries()].map(([direction, candidates]) => {
                const label = directionLabelOf(
                  candidates[0].card,
                  candidates[0].give
                );
                const prefs = readSolverRouting(swapNetwork, direction);
                const modeLabel =
                  prefs.mode === 'cost' ? t("Menor comisión") : t("Manual");
                const enabled = orderSolverMarkets(candidates, {
                  network: swapNetwork,
                  preferences: effectiveSolverRouting(
                    swapNetwork,
                    direction,
                    candidates
                  ),
                });
                const preferred = enabled.find(
                  ({ card }) =>
                    solverId(card, swapNetwork) === prefs.preferFirst
                );

                return (
                  <Pressable
                    key={direction}
                    accessibilityRole="button"
                    onPress={() => setActiveDirection(direction)}
                    style={({ pressed }) => [
                      styles.directionCard,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.directionTextBlock}>
                      <Text style={styles.directionTitle}>{label}</Text>
                      <Text style={styles.directionSummary}>
                        {preferred
                          ? t("{0} primero · {1}", [
                              preferred.card.solver,
                              modeLabel,
                            ])
                          : modeLabel}
                      </Text>
                    </View>
                    <Badge
                      label={`${enabled.length}/${candidates.length}`}
                      tone={enabled.length > 0 ? 'neutral' : 'warning'}
                    />
                    <Icon
                      name="chevron-forward"
                      size={18}
                      color={colors.textMuted}
                    />
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      ) : (
        <>
          <Paragraph muted>
            {t("Pausar una tarjeta la desactiva en todas sus direcciones. Toca «Ver info» para comparar la tarjeta original con la actual en Nostr y ver su JSON.")}
          </Paragraph>

          {builtInCards.length + registryCards.length + customCards.length ===
            0 && !loading ? (
            <Paragraph muted>
              {t("No hay tarjetas de solver cargadas para esta red. Puedes añadir una tarjeta propia con su JSON.")}
            </Paragraph>
          ) : (
            <View style={styles.list}>
              {builtInCards.map((input) =>
                renderCardRow({
                  keyId: `builtin:${cardIdentity(input)}`,
                  input,
                  badge: t("Integrada"),
                  pausable: true,
                  editable: false,
                })
              )}
              {registryCards.map(([key, input]) =>
                renderCardRow({
                  keyId: `registry:${key}`,
                  input,
                  badge: t("Registro"),
                  pausable: Boolean((input.card as Card).discovery_pubkey),
                  editable: false,
                })
              )}
              {customCards.map((input) =>
                renderCardRow({
                  keyId: `custom:${cardIdentity(input)}`,
                  input,
                  badge: t("Propia"),
                  pausable: true,
                  editable: true,
                })
              )}
            </View>
          )}
        </>
      )}

      <SolverCardInfoModal
        input={infoCard}
        visible={infoCard !== null}
        onClose={() => setInfoCard(null)}
      />

      <SolverCardEditorModal
        network={swapNetwork}
        original={editingCard}
        visible={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditingCard(undefined);
        }}
        onSaved={() => void load()}
      />

      <DirectionRoutingModal
        network={swapNetwork}
        direction={activeDirection}
        candidates={selectedCandidates}
        visible={activeDirection !== null && selectedCandidates.length > 0}
        onClose={() => setActiveDirection(null)}
      />
    </SettingsScreen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    summaryText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '600',
    },
    topButtons: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    flexOne: {
      flex: 1,
    },
    list: {
      gap: spacing.sm,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
      gap: spacing.sm,
    },
    cardTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    cardInfo: {
      flex: 1,
      gap: 4,
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    cardTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '700',
      flexShrink: 1,
    },
    cardPairs: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 17,
    },
    cardPubkey: {
      color: colors.textMuted,
      fontSize: 11,
      fontFamily: 'monospace',
    },
    switchCol: {
      alignItems: 'flex-end',
      gap: 2,
    },
    pausedLabel: {
      color: colors.warning,
      fontSize: 11,
      fontWeight: '700',
    },
    cardActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      gap: spacing.xs,
      paddingTop: 2,
    },
    pillBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceAlt,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    pillBtnText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '700',
    },
    dangerText: {
      color: colors.danger,
    },
    directionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
    },
    directionTextBlock: {
      flex: 1,
      gap: 2,
    },
    directionTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
    },
    directionSummary: {
      color: colors.textMuted,
      fontSize: 12,
    },
    pressed: {
      opacity: 0.75,
    },
  });
