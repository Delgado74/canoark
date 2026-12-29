import { translations } from './i18n/translations';

export type Language = 'es' | 'en' | 'pt';

export const LANGUAGES: { value: Language; label: string; hint: string }[] = [
  { value: 'es', label: 'Español', hint: 'Idioma actual de la interfaz.' },
  { value: 'en', label: 'English', hint: 'Interfaz en inglés.' },
  { value: 'pt', label: 'Português', hint: 'Interface em português.' },
];

export const DEFAULT_LANGUAGE: Language = 'es';

export function isLanguage(value: unknown): value is Language {
  return value === 'es' || value === 'en' || value === 'pt';
}

export function languageLabel(language: Language): string {
  return (
    LANGUAGES.find(option => option.value === language)?.label ?? 'Español'
  );
}

let activeLanguage: Language = DEFAULT_LANGUAGE;
let localizedSources: Set<string> | null = null;

export function setLanguage(language: Language): void {
  activeLanguage = language;
}

export function getLanguage(): Language {
  return activeLanguage;
}

const LOCALES: Record<Language, string> = {
  es: 'es-ES',
  en: 'en-US',
  pt: 'pt-BR',
};

/** Locale para fechas y números según el idioma activo. */
export function getLocale(): string {
  return LOCALES[activeLanguage];
}

type ParamValue = string | number | bigint | null | undefined;
export type TranslationParams =
  | Record<string, ParamValue>
  | ParamValue[];

function replaceParams(text: string, params?: TranslationParams): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => {
    if (Array.isArray(params)) {
      const index = Number(key);
      return Number.isInteger(index) && index >= 0 && index < params.length
        ? String(params[index])
        : match;
    }
    return params[key] !== undefined ? String(params[key]) : match;
  });
}

/**
 * Traduce un texto usando el español como clave de origen. Si falta una
 * traducción para el idioma activo se conserva el texto original.
 */
export function t(source: string, params?: TranslationParams): string {
  const template =
    activeLanguage === 'es'
      ? source
      : translations[activeLanguage][source] ?? source;
  return replaceParams(template, params);
}

function getLocalizedSources(): Set<string> {
  if (!localizedSources) {
    localizedSources = new Set<string>();
    for (const dictionary of Object.values(translations)) {
      for (const [key, value] of Object.entries(dictionary)) {
        localizedSources.add(key);
        localizedSources.add(value);
      }
    }
  }
  return localizedSources;
}

/** Comprueba si un texto ya viene de nuestro diccionario o de `t()`. */
export function isLocalizedMessage(message: string): boolean {
  return getLocalizedSources().has(message.trim());
}
