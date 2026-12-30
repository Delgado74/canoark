import * as SQLite from 'expo-sqlite';
import type { ThemeName } from '../constants/theme';
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  type Language } from
'./i18n';import { t } from "./i18n";

export type BitcoinUnit = 'BTC' | 'sats' | 'BIP177';

export type AutoLockMinutes = 2 | 5 | 10 | 60 | 360 | 720 | 1440;

export const AUTO_LOCK_OPTIONS: {value: AutoLockMinutes;label: string;}[] = [
{ value: 2, label: '2 min' },
{ value: 5, label: '5 min' },
{ value: 10, label: '10 min' },
{ value: 60, label: '1 h' },
{ value: 360, label: '6 h' },
{ value: 720, label: '12 h' },
{ value: 1440, label: '24 h' }];


export const DEFAULT_AUTO_LOCK_MINUTES: AutoLockMinutes = 360;

export function autoLockLabel(minutes: AutoLockMinutes): string {
  return (
    t(AUTO_LOCK_OPTIONS.find((option) => option.value === minutes)?.label ?? '') ||
    `${minutes} min`);

}

export type FiatCurrency =
'BRL' |
'BTC' |
'CHF' |
'CNY' |
'CUP' |
'EUR' |
'GBP' |
'JPY' |
'USD';

export type Preferences = {
  theme: ThemeName;
  language: Language;
  unit: BitcoinUnit;
  currency: FiatCurrency;
  haptics: boolean;
  autoLockMinutes: AutoLockMinutes;
};

export const BITCOIN_UNITS: {value: BitcoinUnit;label: string;}[] = [
{ value: 'BTC', label: 'BTC' },
{ value: 'sats', label: 'Sats' },
{ value: 'BIP177', label: '₿' }];


export const FIAT_CURRENCIES: FiatCurrency[] = [
'BRL',
'BTC',
'CHF',
'CNY',
'CUP',
'EUR',
'GBP',
'JPY',
'USD'];


export const DEFAULT_PREFERENCES: Preferences = {
  // Oscuro por defecto, como hasta ahora; el tema claro se elige en Pantalla.
  theme: 'dark',
  // La interfaz se mantiene en español hasta que el usuario elija otro idioma.
  language: DEFAULT_LANGUAGE,
  // Arkade Wallet muestra BTC por defecto.
  unit: 'BTC',
  currency: 'USD',
  haptics: true,
  autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES
};

const PREFERENCES_DB = 'canoark-preferences.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const database = SQLite.openDatabaseSync(PREFERENCES_DB);
      await database.runAsync(
        'CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);'
      );
      return database;
    })().catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

const isTheme = (value: unknown): value is ThemeName =>
value === 'dark' || value === 'light';

const isUnit = (value: unknown): value is BitcoinUnit =>
value === 'BTC' || value === 'sats' || value === 'BIP177';

const isCurrency = (value: unknown): value is FiatCurrency =>
typeof value === 'string' &&
(FIAT_CURRENCIES as string[]).includes(value);

const isAutoLockMinutes = (value: unknown): value is AutoLockMinutes =>
typeof value === 'string' &&
AUTO_LOCK_OPTIONS.some((option) => String(option.value) === value);

export async function loadPreferences(): Promise<Preferences> {
  try {
    const database = await getDb();
    const rows = await database.getAllAsync<{key: string;value: string;}>(
      'SELECT key, value FROM preferences'
    );
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    const theme = stored.get('theme');
    const language = stored.get('language');
    const unit = stored.get('unit');
    const currency = stored.get('currency');
    const haptics = stored.get('haptics');
    const autoLockMinutes = stored.get('autoLockMinutes');
    // Versión previa: el bloqueo por defecto era 5 min. Al actualizar se pasa
    // una vez a la nueva persistencia de 6 h; luego manda lo que elija el usuario.
    const lockVersion = stored.get('autoLockVersion');
    return {
      theme: isTheme(theme) ? theme : DEFAULT_PREFERENCES.theme,
      language: isLanguage(language) ?
      language :
      DEFAULT_PREFERENCES.language,
      unit: isUnit(unit) ? unit : DEFAULT_PREFERENCES.unit,
      currency: isCurrency(currency) ?
      currency :
      DEFAULT_PREFERENCES.currency,
      haptics:
      haptics === undefined ?
      DEFAULT_PREFERENCES.haptics :
      haptics === 'true',
      autoLockMinutes:
      lockVersion === '2' && isAutoLockMinutes(autoLockMinutes) ?
      Number(autoLockMinutes) as AutoLockMinutes :
      DEFAULT_PREFERENCES.autoLockMinutes
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(preferences: Preferences): Promise<void> {
  const entries: [string, string][] = [
  ['theme', preferences.theme],
  ['language', preferences.language],
  ['unit', preferences.unit],
  ['currency', preferences.currency],
  ['haptics', String(preferences.haptics)],
  ['autoLockMinutes', String(preferences.autoLockMinutes)],
  ['autoLockVersion', '2']];

  try {
    const database = await getDb();
    await database.withTransactionAsync(async () => {
      for (const [key, value] of entries) {
        await database.runAsync(
          'INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          [key, value]
        );
      }
    });
  } catch {

    // Las preferencias son cosméticas: no deben romper la app.
  }}
