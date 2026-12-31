import fs from 'node:fs';
import path from 'node:path';
import { errorMessage } from '../src/lib/errors';
import {
  getLanguage,
  isLanguage,
  isLocalizedMessage,
  LANGUAGES,
  setLanguage,
  t,
} from '../src/lib/i18n';
import { translations } from '../src/lib/i18n/translations';

afterEach(() => {
  setLanguage('es');
});

describe('i18n — español, inglés y portugués', () => {
  test('español es el idioma por defecto y conserva el texto fuente', () => {
    expect(getLanguage()).toBe('es');
    expect(t('Billetera')).toBe('Billetera');
    expect(t('Vale de {0} sats, {1}', [1000, 'Emitido'])).toBe(
      'Vale de 1000 sats, Emitido'
    );
    expect(LANGUAGES.map(option => option.value)).toEqual(['es', 'en', 'pt']);
  });

  test('traduce al inglés y sustituye parámetros', () => {
    setLanguage('en');
    expect(getLanguage()).toBe('en');
    expect(t('Billetera')).toBe('Wallet');
    expect(t('Configuración')).toBe('Settings');
    expect(t('Ayuda')).toBe('Help');
    expect(t('Mostrar ayuda')).toBe('Show help');
    expect(t('Contraseña guardada en este dispositivo')).toBe(
      'Password saved on this device'
    );
    expect(t('Escribir otra contraseña')).toBe('Enter another password');
    expect(t('{0} copiado', ['TXID'])).toBe('TXID copied');
    expect(t('Vale de {0} sats, {1}', [1000, t('Emitido')])).toBe(
      'Voucher for 1000 sats, Issued'
    );
    expect(isLocalizedMessage(t('Billetera'))).toBe(true);
    expect(isLocalizedMessage('texto que no existe')).toBe(false);
  });

  test('traduce al portugués', () => {
    setLanguage('pt');
    expect(getLanguage()).toBe('pt');
    expect(t('Billetera')).toBe('Carteira');
    expect(t('Configuración')).toBe('Configurações');
    expect(t('Contraseña guardada en este dispositivo')).toBe(
      'Senha salva neste dispositivo'
    );
    expect(t('Escribir otra contraseña')).toBe('Digitar outra senha');
  });

  test('conserva el texto fuente si falta una traducción', () => {
    setLanguage('en');
    expect(t('Texto sin traducir en el diccionario')).toBe(
      'Texto sin traducir en el diccionario'
    );
  });

  test('valida los códigos de idioma admitidos', () => {
    expect(isLanguage('es')).toBe(true);
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('pt')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });

  test('errorMessage traduce los errores conocidos según el idioma', () => {
    setLanguage('en');
    expect(errorMessage(new Error('No VTXOs found'))).toBe(
      'No available virtual outputs were found.'
    );
    expect(errorMessage(new Error('Unexpected token < in JSON'))).toBe(
      'An unexpected error occurred. Try again.'
    );
    setLanguage('pt');
    expect(errorMessage(new Error('No VTXOs found'))).toBe(
      'Nenhuma saída virtual disponível foi encontrada.'
    );
  });

  test('todas las claves literales t(...) de src/ tienen traducción en en y pt', () => {
    const srcRoot = path.join(__dirname, '..', 'src');
    const collect = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return collect(full);
        return /\.(?:ts|tsx)$/.test(entry.name) &&
          entry.name !== 'translations.ts'
          ? [full]
          : [];
      });

    const literalRe =
      /\bt\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
    const missingEn: string[] = [];
    const missingPt: string[] = [];

    for (const file of collect(srcRoot)) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(path.join(__dirname, '..'), file);
      let match: RegExpExecArray | null;
      while ((match = literalRe.exec(content)) !== null) {
        const raw = match[1] ?? match[2];
        if (!raw) continue;
        // Decodifica escapes estándar (\n, \", \', etc.) tal como los evalúa JS.
        const key = match[1] !== undefined
          ? (JSON.parse(`"${raw}"`) as string)
          : raw.replace(/\\'/g, "'").replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
        if (!(key in translations.en)) missingEn.push(`${rel}: ${key}`);
        if (!(key in translations.pt)) missingPt.push(`${rel}: ${key}`);
      }
    }

    expect(missingEn).toEqual([]);
    expect(missingPt).toEqual([]);
  });
});
