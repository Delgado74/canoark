# Contribuir a CanoArk

Gracias por interesarte en mejorar **CanoArk**. Para mantener la calidad, seguridad y estabilidad de la billetera seguimos unas reglas claras y sencillas.

## Flujo de trabajo obligatorio

Todo cambio funcional, corrección o refactor sigue estos pasos:

1. **Crear un issue** en GitHub describiendo el problema o mejora antes de escribir código.
2. **Crear una rama** desde `main` (por ejemplo `feat/123-mi-mejora` o `fix/123-mi-fix`).
3. **Implementar y verificar** localmente:
   ```bash
   npm run typecheck
   npm run test:compat
   ```
4. **Abrir un Pull Request** contra `main` referenciando el issue con `Closes #<N>`.
5. **Probar la APK en dispositivo** antes de hacer merge a `main` (especialmente si se tocan permisos, cámara, almacenamiento o módulos nativos).

## Buenas prácticas del proyecto

### Internacionalización (i18n)
- Todo texto visible nuevo (pantallas, botones, diálogos, errores y etiquetas de accesibilidad) debe envolverse con `t(...)` (`src/lib/i18n.ts`) usando **español** como clave de origen.
- Añade en el mismo commit las traducciones correspondientes en `en` y `pt` dentro de `src/lib/i18n/translations.ts`.
- `test/i18n.test.ts` verifica automáticamente que ninguna clave `t(...)` literal en `src/` quede sin traducción en inglés o portugués.

### Terminología oficial de Arkade
- En la UI y documentación usamos los términos actuales de Arkade: **salida virtual** (no *VTXO*), **intercambio por lotes** (no *ronda*), **el operador** (no *ASP* / *Ark server*), **vale** (no *Arkade Cash*) y **dentro de Arkade**.
- `test/terminology.test.ts` protege automáticamente contra regresiones de terminología.

### Tema y diseño
- Todos los colores deben salir de la paleta activa (`useThemedStyles(createStyles)` en `src/hooks/useTheme.tsx`) para funcionar en ambos temas (**Noche Caribeña** y **Arena y Mar**).
- No hardcodear colores ni valores de red fuera de `src/constants/`.

### Dependencias y seguridad
- Respeta las versiones fijadas en `package.json` (`nostr-tools` exacto `2.24.1`, `react-native-svg` exacto `15.16.0`, `@arkade-os/*` sin actualizaciones automáticas). Nunca uses `--legacy-peer-deps`.
- Nunca subas archivos `.jks`, contraseñas, `.env.local` ni el directorio `android/` generado por `expo prebuild`.
- Consulta [`AGENTS.md`](AGENTS.md) para decisiones técnicas detalladas y arquitectura del repositorio.
