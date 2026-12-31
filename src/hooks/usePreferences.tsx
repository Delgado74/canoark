import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
  type AutoLockMinutes,
  type BitcoinUnit,
  type FiatCurrency,
  type Preferences,
} from '../lib/preferences';
import { AppState } from 'react-native';
import type { ThemeName } from '../constants/theme';
import {
  EMPTY_FIAT_PRICES,
  fetchFiatPrices,
  formatFiat,
  priceFor,
  toFiatAmount,
  type FiatPrices,
} from '../lib/fiat';
import { formatBitcoinAmount, formatBitcoinParts } from '../lib/format';
import { setLanguage as setActiveLanguage, type Language } from '../lib/i18n';

type PreferencesContextValue = {
  preferences: Preferences;
  loaded: boolean;
  setUnit: (unit: BitcoinUnit) => void;
  setCurrency: (currency: FiatCurrency) => void;
  setTheme: (theme: ThemeName) => void;
  setLanguage: (language: Language) => void;
  setAutoLockMinutes: (minutes: AutoLockMinutes) => void;
  toggleHaptics: () => void;
  /** Importe en la unidad de bitcoin elegida (BTC / sats / ₿). */
  formatBitcoin: (sats: number | null | undefined) => string;
  /** Importe y unidad por separado, para la pantalla principal. */
  bitcoinParts: (sats: number | null | undefined) => {
    value: string;
    unit: string;
  };
};

type FiatPricesContextValue = {
  prices: FiatPrices;
  /** Importe en la moneda fiat elegida (o BTC si así se seleccionó). */
  formatFiatValue: (sats: number | null | undefined) => string;
};

const PreferencesContext = createContext<PreferencesContextValue | null>(null);
const FiatPricesContext = createContext<FiatPricesContextValue | null>(null);

const PRICE_REFRESH_MS = 5 * 60 * 1000;

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(
    DEFAULT_PREFERENCES
  );
  const [loaded, setLoaded] = useState(false);
  const [prices, setPrices] = useState<FiatPrices>(EMPTY_FIAT_PRICES);
  const preferencesRef = useRef(preferences);

  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = await loadPreferences();
      if (cancelled) return;
      setActiveLanguage(stored.language);
      setPreferences(stored);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loaded || preferences.currency === 'BTC') return;
    let cancelled = false;
    const refresh = async () => {
      if (AppState.currentState && AppState.currentState !== 'active') return;
      const next = await fetchFiatPrices();
      if (!cancelled) setPrices(next);
    };
    void refresh();
    const timer = setInterval(() => void refresh(), PRICE_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [loaded, preferences.currency]);

  const update = useCallback((next: Preferences) => {
    setActiveLanguage(next.language);
    preferencesRef.current = next;
    setPreferences(next);
    void savePreferences(next);
  }, []);

  const setUnit = useCallback(
    (unit: BitcoinUnit) => update({ ...preferencesRef.current, unit }),
    [update]
  );

  const setCurrency = useCallback(
    (currency: FiatCurrency) =>
      update({ ...preferencesRef.current, currency }),
    [update]
  );

  const setTheme = useCallback(
    (theme: ThemeName) => update({ ...preferencesRef.current, theme }),
    [update]
  );

  const setLanguage = useCallback(
    (language: Language) =>
      update({ ...preferencesRef.current, language }),
    [update]
  );

  const setAutoLockMinutes = useCallback(
    (autoLockMinutes: AutoLockMinutes) =>
      update({ ...preferencesRef.current, autoLockMinutes }),
    [update]
  );

  const toggleHaptics = useCallback(
    () =>
      update({
        ...preferencesRef.current,
        haptics: !preferencesRef.current.haptics,
      }),
    [update]
  );

  const formatBitcoin = useCallback(
    (sats: number | null | undefined) =>
      formatBitcoinAmount(sats, preferences.unit),
    [preferences.unit]
  );

  const bitcoinParts = useCallback(
    (sats: number | null | undefined) =>
      formatBitcoinParts(sats, preferences.unit),
    [preferences.unit]
  );

  const formatFiatValue = useCallback(
    (sats: number | null | undefined) => {
      if (preferences.currency === 'BTC') {
        return formatBitcoinAmount(sats ?? 0, 'BTC');
      }
      if (priceFor(prices, preferences.currency) <= 0) {
        return '';
      }
      const amount = toFiatAmount(sats ?? 0, preferences.currency, prices);
      return formatFiat(amount, preferences.currency);
    },
    [preferences.currency, prices]
  );

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      loaded,
      setUnit,
      setCurrency,
      setTheme,
      setLanguage,
      setAutoLockMinutes,
      toggleHaptics,
      formatBitcoin,
      bitcoinParts,
    }),
    [
      preferences,
      loaded,
      setUnit,
      setCurrency,
      setTheme,
      setLanguage,
      setAutoLockMinutes,
      toggleHaptics,
      formatBitcoin,
      bitcoinParts,
    ]
  );

  const fiatValue = useMemo<FiatPricesContextValue>(
    () => ({
      prices,
      formatFiatValue,
    }),
    [prices, formatFiatValue]
  );

  return (
    <PreferencesContext.Provider value={value}>
      <FiatPricesContext.Provider value={fiatValue}>
        {children}
      </FiatPricesContext.Provider>
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error(
      'usePreferences debe usarse dentro de PreferencesProvider.'
    );
  }
  return context;
}

export function useFiatPrices(): FiatPricesContextValue {
  const context = useContext(FiatPricesContext);
  if (!context) {
    throw new Error(
      'useFiatPrices debe usarse dentro de PreferencesProvider.'
    );
  }
  return context;
}
