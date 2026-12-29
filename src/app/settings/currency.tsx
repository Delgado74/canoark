import { SectionLabel } from '../../components/ui';
import {
  ChoiceRow,
  SettingsGroup,
  SettingsScreen } from
'../../components/SettingsScreen';
import { usePreferences } from '../../hooks/usePreferences';
import { FIAT_CURRENCIES, type FiatCurrency } from '../../lib/preferences';import { t } from "../../lib/i18n";

const LABELS: Record<FiatCurrency, {label: string;hint?: string;}> = {
  BRL: { label: 'Real brasileño', hint: 'BRL' },
  BTC: { label: 'Bitcoin', hint: 'BTC' },
  CHF: { label: 'Franco suizo', hint: 'CHF' },
  CNY: { label: 'Yuan chino', hint: 'CNY' },
  CUP: { label: 'Peso cubano', hint: 'CUP' },
  EUR: { label: 'Euro', hint: '€' },
  GBP: { label: 'Libra esterlina', hint: '£' },
  JPY: { label: 'Yen japonés', hint: '¥' },
  USD: { label: 'Dólar estadounidense', hint: '$' }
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
          hint={LABELS[currency].hint}
          selected={preferences.currency === currency}
          onPress={() => setCurrency(currency)}
        />
        )}
      </SettingsGroup>
    </SettingsScreen>);

}
