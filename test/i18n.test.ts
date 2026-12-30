import { errorMessage } from '../src/lib/errors';
import {
  getLanguage,
  isLanguage,
  isLocalizedMessage,
  LANGUAGES,
  setLanguage,
  t,
} from '../src/lib/i18n';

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
});
