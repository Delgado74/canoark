import { errorMessage, rawErrorMessage } from '../src/lib/errors';
import { parseSatsInput } from '../src/lib/format';

describe('errors — traducción y preservación de mensajes', () => {
  test('traduce errores técnicos de red, HTTP y timeouts a español', () => {
    expect(errorMessage(new Error('Network request failed'))).toContain(
      'No se pudo conectar'
    );
    expect(errorMessage(new Error('Request timed out after 10000ms'))).toContain(
      'tardó demasiado'
    );
    expect(errorMessage(new Error('AbortError: signal is aborted'))).toContain(
      'canceló'
    );
    expect(errorMessage(new Error('HTTP 429 Too Many Requests'))).toContain(
      'Demasiadas solicitudes'
    );
    expect(errorMessage(new Error('HTTP 403 Forbidden'))).toContain(
      'permiso denegado'
    );
    expect(errorMessage(new Error('HTTP 503 Service Unavailable'))).toContain(
      'servidor no respondió'
    );
  });

  test('traduce errores frecuentes de Arkade, swaps, vales y SQLite', () => {
    expect(errorMessage(new Error('Insufficient funds'))).toContain(
      'Saldo insuficiente'
    );
    expect(errorMessage(new Error('No VTXOs found'))).toBe(
      'No se encontraron salidas virtuales disponibles.'
    );
    expect(errorMessage(new Error('Fee exceeds maxFee'))).toContain(
      'comisión supera el límite'
    );
    expect(errorMessage(new Error('unsupported_pair'))).toContain(
      'No hay un mercado disponible'
    );
    expect(errorMessage(new Error('Amount below minimum'))).toContain(
      'por debajo del mínimo'
    );
    expect(errorMessage(new Error('Quote expired'))).toContain(
      'cotización expiró'
    );
    expect(errorMessage(new Error('Invoice expired'))).toContain(
      'factura Lightning expiró'
    );
    expect(
      errorMessage(new Error('Token belongs to another operator'))
    ).toContain('no pertenece al operador');
    expect(errorMessage(new Error('SQLITE_BUSY: database is locked'))).toContain(
      'datos locales'
    );
  });

  test('conserva mensajes propios redactados en español sin pisarlos', () => {
    const msg1 = 'El vale tarkadecash1abc ya venció hace 2 días.';
    expect(errorMessage(new Error(msg1))).toBe(msg1);

    const msg2 = 'La cotización falló por timeout del operador.';
    expect(errorMessage(new Error(msg2))).toBe(msg2);

    const msg3 = 'No se pudo leer la biometría del dispositivo.';
    expect(errorMessage(new Error(msg3))).toBe(msg3);
  });

  test('devuelve mensaje genérico seguro para errores desconocidos en inglés', () => {
    expect(errorMessage(new Error('Unexpected token < in JSON at position 0'))).toBe(
      'Ocurrió un error inesperado. Inténtalo de nuevo.'
    );
  });

  test('rawErrorMessage conserva el texto técnico original', () => {
    expect(rawErrorMessage(new Error('ECONNREFUSED 127.0.0.1:7070'))).toBe(
      'ECONNREFUSED 127.0.0.1:7070'
    );
    expect(rawErrorMessage('raw string')).toBe('raw string');
    expect(rawErrorMessage({ code: 500 })).toBe('{"code":500}');
  });
});

describe('parseSatsInput — vacío vs formato inválido', () => {
  test('distingue campo vacío de formato inválido', () => {
    expect(parseSatsInput('', 'Indica cuántos sats quieres enviar.')).toEqual({
      ok: false,
      reason: 'empty',
      message: 'Indica cuántos sats quieres enviar.',
    });
    expect(parseSatsInput('   ')).toEqual({
      ok: false,
      reason: 'empty',
      message: 'Indica cuántos sats.',
    });
    expect(parseSatsInput('10,00')).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Importe no válido. Usa coma para miles y punto para decimales.',
    });
    expect(parseSatsInput('abc')).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Importe no válido. Usa coma para miles y punto para decimales.',
    });
    expect(parseSatsInput('0')).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Importe no válido. Usa coma para miles y punto para decimales.',
    });
  });

  test('acepta importes válidos con o sin coma de miles', () => {
    expect(parseSatsInput('1,000')).toEqual({ ok: true, sats: 1000 });
    expect(parseSatsInput('10,500.75')).toEqual({ ok: true, sats: 10500 });
    expect(parseSatsInput('250')).toEqual({ ok: true, sats: 250 });
  });
});
