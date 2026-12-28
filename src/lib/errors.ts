/**
 * Traducción de errores técnicos a mensajes legibles en español.
 *
 * El SDK, los proveedores HTTP y las librerías lanzan errores en inglés con
 * nombres internos (`FetchError`, `InsufficientFundsError`, …). La UI no debe
 * mostrar eso tal cual: `errorMessage` devuelve un mensaje corto y accionable,
 * y `rawErrorMessage` conserva el texto original para el campo «copiar
 * detalles» cuando la pantalla lo ofrece.
 */

const KNOWN_ERRORS: { pattern: RegExp; message: string }[] = [
  {
    pattern:
      /network request failed|failed to fetch|fetch failed|networkerror|load failed|econnrefused|econnreset|enotfound|etimedout|socket hang up|connection (refused|reset|closed)/i,
    message:
      'No se pudo conectar con el servidor. Comprueba tu conexión a internet e inténtalo de nuevo.',
  },
  {
    pattern: /timed? ?out|timeout/i,
    message: 'La operación tardó demasiado. Inténtalo de nuevo.',
  },
  {
    pattern: /\baborterror\b|operation was aborted|signal is aborted/i,
    message: 'La operación se canceló.',
  },
  {
    pattern: /http 429|status 429|too many requests/i,
    message: 'Demasiadas solicitudes. Espera un momento e inténtalo de nuevo.',
  },
  {
    pattern: /http 401|http 403|status 401|status 403|unauthorized|forbidden/i,
    message: 'El servidor rechazó la solicitud (permiso denegado).',
  },
  {
    pattern:
      /http 5\d\d|status 5\d\d|internal server error|bad gateway|service unavailable/i,
    message:
      'El servidor no respondió correctamente. Inténtalo de nuevo en unos minutos.',
  },
  {
    pattern:
      /insufficient ?(funds|balance)|not enough (funds|balance)|insufficientfunds/i,
    message: 'Saldo insuficiente para completar la operación.',
  },
  {
    pattern: /no vtxos found/i,
    message: 'No se encontraron salidas virtuales disponibles.',
  },
  {
    pattern: /max ?fee|fee.*exceed|exceed.*fee/i,
    message: 'La comisión supera el límite configurado.',
  },
  {
    pattern: /unsupported[_ ]pair|no market|no solver/i,
    message: 'No hay un mercado disponible para este intercambio en este momento.',
  },
  {
    pattern: /below min|minimum amount|amount too small/i,
    message: 'El importe está por debajo del mínimo permitido.',
  },
  {
    pattern: /above max|maximum amount|amount too large/i,
    message: 'El importe supera el máximo permitido.',
  },
  {
    pattern: /\bdust\b/i,
    message: 'El importe está por debajo del límite mínimo de la red.',
  },
  {
    pattern: /already ?(spent|claimed)|outpoint.*spent/i,
    message: 'Esa salida ya se gastó o reclamó.',
  },
  {
    pattern: /quote.*expir|expir.*quote/i,
    message: 'La cotización expiró. Pide una nueva.',
  },
  {
    pattern: /invoice.*expir|expir.*invoice/i,
    message: 'La factura Lightning expiró.',
  },
  {
    pattern: /\b(expired|lapsed)\b/i,
    message: 'La operación expiró. Vuelve a intentarlo.',
  },
  {
    pattern: /another operator|operator mismatch/i,
    message:
      'Este vale no pertenece al operador de la red activa. CanoArk usa un solo operador.',
  },
  {
    pattern: /invalid.*(mnemonic|seed|phrase)|mnemonic.*invalid/i,
    message: 'La frase de recuperación no es válida.',
  },
  {
    pattern: /invalid.*(address|script|hrp)|address.*invalid/i,
    message: 'La dirección no es válida para esta red.',
  },
  {
    pattern: /invalid.*(invoice|bolt11)|bolt11.*invalid/i,
    message: 'La factura Lightning no es válida.',
  },
  {
    pattern:
      /invalid.*(arkadecash|arkade cash|tarkadecash|cash token)|(arkadecash|tarkadecash).*invalid/i,
    message: 'El vale no es válido. Revisa que lo hayas pegado completo.',
  },
  {
    pattern: /already registered|username.*taken|\btaken\b/i,
    message: 'Ese nombre ya está en uso. Prueba con otro.',
  },
  {
    pattern: /biometric|keychain|keystore|secure ?store|user authentication/i,
    message:
      'No se pudo acceder al almacén seguro del dispositivo. Inténtalo de nuevo.',
  },
  {
    pattern: /database is locked|sqlite/i,
    message:
      'No se pudo acceder a los datos locales del dispositivo. Inténtalo de nuevo.',
  },
];

/** Texto original del error, para detalles técnicos copiables. */
export function rawErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name || 'Error desconocido';
  }
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return 'Error desconocido';
  }
}

/**
 * Heurística para no «traducir» mensajes que ya vienen en español desde el
 * propio código de la app (validaciones, mensajes del operador, etc.).
 */
function looksSpanish(text: string): boolean {
  if (/[áéíóúñü¿¡]/i.test(text)) return true;
  return /\b(no se pudo|no hay|no es|indica|saldo insuficiente|la billetera|el servidor|el vale|la frase|la direccion|la factura|comprueba|intentalo|vuelve a|tienes|debes|elige|pega|escribe|demasiados|operacion|pendiente|revisa|vencio|el operador|salida virtual|intercambio)\b/i.test(
    text
  );
}

export function errorMessage(error: unknown): string {
  const raw = rawErrorMessage(error).trim();

  // Si el mensaje ya viene redactado en español desde la propia app, conservarlo
  // intacto para no perder contexto específico.
  if (raw && looksSpanish(raw)) return raw;

  for (const { pattern, message } of KNOWN_ERRORS) {
    if (pattern.test(raw)) return message;
  }

  if (error instanceof Error && looksSpanish(error.name)) return error.name;

  return 'Ocurrió un error inesperado. Inténtalo de nuevo.';
}
