import { SectionLabel } from '../../components/ui';
import {
  ChoiceRow,
  SettingsGroup,
  SettingsScreen } from
'../../components/SettingsScreen';
import { usePreferences } from '../../hooks/usePreferences';
import { FIAT_CURRENCIES, type FiatCurrency } from '../../lib/preferences';import { t } from "../../lib/i18n";

const LABELS: Record<FiatCurrency, {label: string;symbol: string;}> = {
  BRL: { label: 'Real brasileño', symbol: 'R$' },
  BTC: { label: 'Bitcoin', symbol: '₿' },
  CHF: { label: 'Franco suizo', symbol: 'CHF' },
  CNY: { label: 'Yuan chino', symbol: '¥' },
  CUP: { label: 'Peso cubano', symbol: '$' },
  EUR: { label: 'Euro', symbol: '€' },
  GBP: { label: 'Libra esterlina', symbol: '£' },
  JPY: { label: 'Yen japonés', symbol: '¥' },
  USD: { label: 'Dólar estadounidense', symbol: '$' }
};

export default function CurrencySettingsScreen() {
  const { preferences, setCurrency } = usePreferences();

  return (
    <SettingsScreen title={t("Moneda")}>
      <SectionLabel>{t("Mostrar equivalencia en")}</SectionLabel>
      <SettingsGroup>
        {FIAT_CURRENCIES.map((currency) =>
        <ChoiceRow
          key={currency}
          label={t(LABELS[currency].label)}
          hint={`${currency} · ${LABELS[currency].symbol}`}
          selected={preferences.currency === currency}
          onPress={() => setCurrency(currency)}
        />
        )}
      </SettingsGroup>
    </SettingsScreen>);

}
