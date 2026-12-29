import { useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { ArkNote } from '@arkade-os/sdk';
import {
  Button,
  ErrorBanner,
  Field,
  Notice,
  Paragraph,
  Row,
  SectionLabel } from
'../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { useWallet } from '../../hooks/useWallet';
import { errorMessage, formatSats } from '../../lib/format';
import { router } from 'expo-router';import { t } from "../../lib/i18n";
import { usePreferences } from '../../hooks/usePreferences';

type ParsedNote = {value: number;error: string | null;};

function parseNote(raw: string): ParsedNote | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const notes = trimmed.split(/\s+/).filter(Boolean);
    const value = notes.reduce(
      (total, note) => total + ArkNote.fromString(note).value,
      0
    );
    return { value, error: null };
  } catch (err) {
    return { value: 0, error: errorMessage(err) };
  }
}

export default function NotesSettingsScreen() {
  usePreferences();
  const { redeemNotes } = useWallet();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => parseNote(note), [note]);

  const redeem = async () => {
    if (!note.trim()) {
      setError(t("Introduce una nota Ark."));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await redeemNotes(note);
      Alert.alert(t("Nota canjeada"), t("El importe se añadió a tu saldo Arkade.")


      );
      router.back();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsScreen title={t("Notas")}>
      <SectionLabel>{t("Canjear nota Ark")}</SectionLabel>
      <Field
        label={t("Nota (arknote...)")}
        value={note}
        onChangeText={(value) => {
          setNote(value);
          setError(null);
        }}
        placeholder="arknote1..."
        multiline
        autoCapitalize="none"
        autoCorrect={false}
      />
      {parsed && !parsed.error ?
      <Row label={t("Importe")} value={`${formatSats(parsed.value)} sats`} /> :
      null}
      {parsed?.error && note.trim() ?
      <ErrorBanner message={parsed.error} /> :
      null}
      {error ? <ErrorBanner message={error} /> : null}
      <Button
        title={t("Canjear nota")}
        onPress={redeem}
        loading={busy}
        disabled={Boolean(parsed?.error) || !note.trim()}
      />
      <Notice tone="info">{t("Las notas Ark son pagos al portador: quien tenga la nota puede canjearla. Se pueden pegar varias separadas por espacios.")}


      </Notice>
      <Paragraph muted>{t("Al canjear, la nota entra en tu saldo virtual y se liquida en el siguiente lote de liquidación del operador.")}


      </Paragraph>
    </SettingsScreen>);

}
