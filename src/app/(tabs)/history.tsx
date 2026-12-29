import { useCallback, useMemo, useState } from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import type { ArkTransaction } from '@arkade-os/sdk';
import {
  Card,
  ErrorBanner,
  SectionLabel,
  Segmented,
  Title,
} from '../../components/ui';
import { radius, spacing, type ThemeColors } from '../../constants/theme';
import { useThemedStyles } from '../../hooks/useTheme';
import { useWallet } from '../../hooks/useWallet';
import {
  TransactionRow,
  transactionKey,
} from '../../components/TransactionRow';
import { errorMessage, formatSats } from '../../lib/format';
import { CashMovementRow } from '../../components/CashMovementRow';
import {
  listCashTokens,
  type SavedCashToken,
} from '../../lib/storage/appData';

type Filter = 'all' | 'received' | 'sent';

type CashMovement = {
  kind: 'cash';
  entry: SavedCashToken;
  txid: string;
  amount: number;
  direction: 'sent' | 'received';
  label: string;
  createdAt: number;
};

type HistoryEntry =
  | { kind: 'tx'; tx: ArkTransaction; createdAt: number; type: 'RECEIVED' | 'SENT' }
  | {
      kind: 'cash';
      cash: CashMovement;
      createdAt: number;
      type: 'RECEIVED' | 'SENT';
    };

type HistorySection = {
  key: string;
  title: string;
  data: HistoryEntry[];
};

const dayKey = (timestamp: number): string => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

const dayLabel = (timestamp: number): string => {
  if (!timestamp) return 'Sin fecha';
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (dayKey(timestamp) === dayKey(today.getTime())) return 'Hoy';
  if (dayKey(timestamp) === dayKey(yesterday.getTime())) return 'Ayer';

  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'long',
    year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
};

function cashMovements(tokens: SavedCashToken[]): CashMovement[] {
  const movements: CashMovement[] = [];
  for (const entry of tokens) {
    if (entry.action === 'issued') {
      for (const issue of entry.issues) {
        movements.push({
          kind: 'cash',
          entry,
          txid: issue.txid,
          amount: issue.amount > 0 ? issue.amount : entry.amount,
          direction: 'sent',
          label: 'Vale emitido',
          createdAt: entry.createdAt,
        });
      }
    } else {
      const claims =
        entry.claims.length > 0
          ? entry.claims
          : entry.claimTxid
            ? [{ txid: entry.claimTxid, amount: entry.amount }]
            : [];
      for (const claim of claims) {
        movements.push({
          kind: 'cash',
          entry,
          txid: claim.txid,
          amount: claim.amount > 0 ? claim.amount : entry.amount,
          direction: 'received',
          label: 'Vale reclamado',
          createdAt: entry.claimedAt ?? entry.createdAt,
        });
      }
    }
  }
  return movements;
}

export default function HistoryScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { history, refresh, refreshing } = useWallet();
  const [filter, setFilter] = useState<Filter>('all');
  const [cashTokens, setCashTokens] = useState<SavedCashToken[]>([]);
  const [cashError, setCashError] = useState<string | null>(null);

  const loadCash = useCallback(async () => {
    try {
      setCashTokens(await listCashTokens());
      setCashError(null);
    } catch (err) {
      // El historial del SDK sigue disponible aunque falle la base local,
      // pero avisamos de que los vales guardados pueden faltar.
      setCashError(
        `No se pudieron leer los vales guardados: ${errorMessage(err)}`
      );
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadCash();
    }, [loadCash])
  );

  const handleRefresh = useCallback(async () => {
    await Promise.all([refresh(), loadCash()]);
  }, [refresh, loadCash]);

  const entries = useMemo<HistoryEntry[]>(() => {
    const knownTxids = new Set<string>();
    for (const tx of history) {
      for (const id of [
        tx.key.arkTxid,
        tx.key.boardingTxid,
        tx.key.commitmentTxid,
      ]) {
        if (id) knownTxids.add(id);
      }
    }
    const seen = new Set(knownTxids);
    const result: HistoryEntry[] = history.map(tx => ({
      kind: 'tx',
      tx,
      createdAt: tx.createdAt,
      type: tx.type === 'RECEIVED' ? 'RECEIVED' : 'SENT',
    }));
    for (const movement of cashMovements(cashTokens)) {
      if (seen.has(movement.txid)) continue;
      seen.add(movement.txid);
      result.push({
        kind: 'cash',
        cash: movement,
        createdAt: movement.createdAt,
        type: movement.direction === 'received' ? 'RECEIVED' : 'SENT',
      });
    }
    result.sort((a, b) => b.createdAt - a.createdAt);
    return result;
  }, [history, cashTokens]);

  const filtered = useMemo(
    () =>
      entries.filter(entry => {
        if (filter === 'received') return entry.type === 'RECEIVED';
        if (filter === 'sent') return entry.type === 'SENT';
        return true;
      }),
    [entries, filter]
  );

  const sections = useMemo<HistorySection[]>(() => {
    const map = new Map<string, HistorySection>();
    for (const entry of filtered) {
      const key = dayKey(entry.createdAt);
      const section = map.get(key);
      if (section) section.data.push(entry);
      else {
        map.set(key, {
          key,
          title: dayLabel(entry.createdAt),
          data: [entry],
        });
      }
    }
    return Array.from(map.values());
  }, [filtered]);

  const totals = useMemo(() => {
    let received = 0;
    let sent = 0;
    for (const entry of filtered) {
      const amount =
        entry.kind === 'tx'
          ? Math.abs(entry.tx.amount)
          : Math.abs(entry.cash.amount);
      if (entry.type === 'RECEIVED') received += amount;
      else sent += amount;
    }
    return { received, sent };
  }, [filtered]);

  const keyExtractor = useCallback((entry: HistoryEntry, index: number) => {
    return entry.kind === 'tx'
      ? `tx-${transactionKey(entry.tx)}-${index}`
      : `cash-${entry.cash.entry.id}-${entry.cash.txid}-${index}`;
  }, []);

  const renderItem = useCallback(
    ({
      item,
      index,
      section,
    }: {
      item: HistoryEntry;
      index: number;
      section: HistorySection;
    }) => {
      const first = index === 0;
      const last = index === section.data.length - 1;
      return (
        <View
          style={[
            styles.itemWrap,
            first && styles.itemFirst,
            last && styles.itemLast,
          ]}
        >
          {item.kind === 'tx' ? (
            <TransactionRow tx={item.tx} />
          ) : (
            <CashMovementRow
              entry={item.cash.entry}
              txid={item.cash.txid}
              amount={item.cash.amount}
              direction={item.cash.direction}
              label={item.cash.label}
              createdAt={item.cash.createdAt}
            />
          )}
        </View>
      );
    },
    []
  );

  const renderSectionHeader = useCallback(
    ({ section }: { section: HistorySection }) => (
      <View style={styles.group}>
        <SectionLabel>{section.title}</SectionLabel>
      </View>
    ),
    []
  );

  const header = (
    <View style={styles.headerWrap}>
      <View style={styles.topRow}>
        <Title>Historial</Title>
        <Text style={styles.count}>
          {entries.length} {entries.length === 1 ? 'movimiento' : 'movimientos'}
        </Text>
      </View>

      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'received', label: 'Recibidos' },
          { value: 'sent', label: 'Enviados' },
        ]}
      />

      {cashError ? <ErrorBanner message={cashError} /> : null}

      {filtered.length > 0 ? (
        <Card tone="alt">
          <View style={styles.summary}>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>Recibido</Text>
              <Text style={[styles.summaryValue, { color: colors.success }]}>
                +{formatSats(totals.received)} sats
              </Text>
            </View>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>Enviado</Text>
              <Text style={styles.summaryValue}>
                −{formatSats(totals.sent)} sats
              </Text>
            </View>
          </View>
        </Card>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <SectionList<HistoryEntry, HistorySection>
        sections={sections}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Card>
            <Text style={styles.muted}>
              {entries.length === 0
                ? 'Todavía no hay movimientos en esta billetera. Cuando envíes o recibas sats aparecerán aquí.'
                : 'No hay movimientos con este filtro. Cambia a «Todos» para verlos.'}
            </Text>
          </Card>
        }
        stickySectionHeadersEnabled={false}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={7}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  headerWrap: {
    gap: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  count: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  summary: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  summaryItem: {
    flex: 1,
    gap: 2,
  },
  summaryLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  summaryValue: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  group: {
    paddingTop: spacing.xs,
  },
  itemWrap: {
    backgroundColor: colors.surface,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  itemFirst: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  itemLast: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  muted: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
});
