# CanoArk

Billetera Android de [Arkade](https://docs.arkadeos.com) con Expo, React Native y `@arkade-os/sdk`.

- Pagos instantáneos dentro de Arkade.
- Envío y recepción de activos Arkade (Arkade Assets) entre billeteras.
- Vales al portador: emite un vale desde tu saldo Arkade, compártelo por QR o token y reclámalo pegando el token o escaneando su QR con la cámara. Conserva estado real, TXID e historial de emitidos y reclamados.
- Pagos Lightning vía solvers: factura BOLT11 o Lightning Address (se resuelve a BOLT11 con LNURL-pay).
- Envíos a direcciones Bitcoin desde la app por salida colaborativa (`wallet.settle`): el operador participa en la liquidación y no interviene un solver. El destino puede ser cualquier dirección Bitcoin, no solo una dirección propia.
- Recepción onchain por boarding: se deposita en la dirección de boarding y el operador liquida el depósito; no interviene un solver.
- Arkade Intents también define pagos onchain dirigidos con solver: el usuario paga desde su saldo Arkade y el solver aporta el BTC onchain que el cliente reclama para el destinatario. Esta ruta está disponible en Mutinynet y es distinta del envío que hoy ofrece la app.
- Recepción Lightning con factura o Lightning Address (LNURL).
- Aviso a pantalla completa cuando entra un pago (Arkade, Lightning u onchain).
- Mnemónica cifrada con Android Keystore; estado en SQLite.
- Sin EAS Build: APK local con Gradle o GitHub Actions.

## Qué leer según la tarea

| Tarea | Archivo |
| --- | --- |
| Contexto y decisiones del proyecto (versiones, gotchas, flujos) | [`AGENTS.md`](AGENTS.md) |
| APIs, términos y redes de Arkade | skill de Arkade + MCP `arkade-docs` |
| Compilar, firmar, CI, troubleshooting | [`AGENTS.md`](AGENTS.md#build-local-sin-eas) |

Si hay conflicto: doc oficial de Arkade gana para APIs; `AGENTS.md` gana para decisiones del proyecto.

Para distinguir las dos formas de enviar a una dirección Bitcoin, consulta [Pagos onchain en Arkade Intents](https://docs.arkadeos.com/intents/build/onchain.md) y [Boarding y offboarding](https://docs.arkadeos.com/wallets/advanced/boarding.md).

## Requisitos

- Node.js 22
- JDK 17
- Android SDK con `ANDROID_HOME`
- Dispositivo o emulador Android

## Puesta en marcha

```bash
npm install
cp .env.example .env.local   # red y, si aplica, servidor LNURL
npx expo prebuild --platform android --clean
npx expo run:android
```

`prebuild --clean` recrea `android/`. Si editas código nativo, guárdalo en un config plugin o script.

## APK release

```bash
npm run android:release
```

Salida: `android/app/build/outputs/apk/release/app-release.apk`.

Sin keystore de release, Gradle firma con el de debug (instalable, no publicable). Firma real: ver [`AGENTS.md`](AGENTS.md#firma-apk) o los secretos de GitHub Actions.

## Vales al portador

- **Emitir**: desde **Enviar** sin dirección de destino («Emitir un vale») o desde **Configuración → Vales → Emitir**. Se puede emitir cualquier entero positivo; si el importe queda por debajo del dust del operador se avisa, pero no se bloquea.
- **Reclamar**: desde **Recibir → Reclamar vale** o **Configuración → Vales → Reclamar**, pegando el token o pulsando **Escanear QR del vale**.
- **Detalle**: cada vale guardado abre `/cash/[id]` con su estado real, QR, copiar/compartir token, TXID de financiación/reclamo con enlace al explorador, y reclamo o reintento en `recovering`.
- **Enlaces entrantes**: `canoark://claim?token=…` abre la app directamente en el reclamo del vale. Si la billetera está bloqueada o aún no existe, el vale queda pendiente en memoria y se abre al desbloquearla o crearla. Al emitir y en el detalle se puede **Compartir enlace**; el mensaje incluye el enlace y el token. Si la app receptora (p. ej. WhatsApp) no hace clicable `canoark://`, el receptor puede copiar el mensaje completo y pegarlo con **Pegar token o enlace** o en el campo de reclamo: se extrae el token automáticamente.
- **Privacidad**: los vales se guardan cifrados solo en este dispositivo (`canoark-app.db`); la frase de recuperación restaura la billetera y el saldo, pero no los vales ni las notas. Los estados terminales (`claimed`/`exited`) conservan el historial sin guardar el secreto.
- **Cámara**: el escáner usa `expo-camera` solo para leer códigos QR, sin permiso de micrófono ni guardar imágenes. Al añadir o cambiar módulos nativos hay que recompilar el APK.

## GitHub Actions

- `.github/workflows/build-apk.yml`: APK **debug** para pruebas; solo `workflow_dispatch` o cron semanal (lunes 06:00 UTC). Artifact `canoark-debug-*` durante 7 días. No incluye el bundle de JS: para instalarlo hay que servir Metro (`adb reverse tcp:8081 tcp:8081` + `npx expo start`).
- `.github/workflows/release-apk.yml`: APK **release firmado**; solo `workflow_dispatch` con input `network` (`mainnet`/`mutinynet`). Exige los secretos de firma, comprueba con `apksigner` que no sea clave debug y sube `canoark-<red>-v<version>-code<versionCode>-run<N>.apk` (90 días).
- Pruebas: `npm run test:compat` (Capa 1, obligatoria): compatibilidad con los paquetes reales de Arkade y SQLite en memoria; `npm run typecheck`. La Capa 2 de regtest se lanza en PRs con etiqueta `arkade`, tags `v*` o manualmente.

Recomendado si tu red tiene geobloqueos: evita 403/timeouts de `services.gradle.org` y Maven.

Secretos requeridos para `release-apk.yml`: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Las vars de red son `ARKADE_NETWORK`, `LNURL_BASE_URL` y `LNURL_DOMAIN`.

## Variables de entorno

Se inlinean al compilar; no son secretos de ejecución.

| Variable | Valores | Por defecto |
| --- | --- | --- |
| `EXPO_PUBLIC_ARKADE_NETWORK` | `mutinynet`, `mainnet` | `mutinynet` |
| `EXPO_PUBLIC_LNURL_BASE_URL` | URL del servidor LNURL | vacío |
| `EXPO_PUBLIC_LNURL_DOMAIN` | dominio de la Lightning Address | host de la URL |

## Estructura

```text
src/app/                   Rutas de expo-router
src/app/cash/[id].tsx      Detalle de un vale (QR, estado, TXID y reclamo)
src/app/claim.tsx          Entrada de enlaces canoark://claim?token=…
src/components/            Componentes de interfaz (incluye QrScannerModal)
src/hooks/useWallet.tsx    Estado central de la billetera
src/hooks/useCashTokens.ts Lista y refresco de estado de vales
src/lib/arkade/            Identidad, cliente SDK, Lightning y vales
src/lib/storage/           Adaptador SQLite y repositorios (notas y vales)
src/constants/             Red y tema
```

## Aviso

Software experimental. Mutinynet usa bitcoin de prueba. En mainnet, verifica direcciones, importes y comisiones antes de firmar. La frase de recuperación es la única forma de restaurar la billetera.
