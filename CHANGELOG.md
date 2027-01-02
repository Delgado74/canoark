# Changelog

Todos los cambios relevantes de CanoArk se documentan en este archivo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

## [0.3.1] - 2027-01-01

### Añadido
- **LNURL (`lnurl1…`) copiable junto a la Lightning Address:** al registrar o recuperar una Lightning Address (`usuario@dominio`), CanoArk deriva su `lnurl1…` bech32 (LUD-01 / LUD-16) y lo ofrece listo para copiar en **Configuración → Dirección Lightning** y **Recibir → Lightning**.

### Corregido
- **Recuperación automática de la Lightning Address desde la seed:** tras reinstalar la app o restaurar la billetera en otro teléfono con las 12 palabras, `getOrCreateLnurlToken()` deriva siempre el mismo token determinista (ECDSA) desde la identidad reconstruida y `loadLightningAddress()` consulta `lnurl-server` (`GET /lnurl/address`) para recuperar automáticamente la dirección existente (re-vinculando la identidad Arkade offline si hace falta) sin necesidad de registrarla de nuevo.

### Documentación
- Aclarado en `README.md` y `AGENTS.md` que **Arkade Assets** está disponible en **Mutinynet**, que la **Lightning Address** es configurable en **Mutinynet** y asignada automáticamente en **mainnet**, y que se recupera automáticamente al restaurar con la seed.

## [0.3.0] - 2027-01-01

### Añadido
- **Lectura NFC en Android (`react-native-nfc-manager@4.3.1`):**
  - En **Enviar**, lee tarjetas NFC con dirección Arkade (`ark1…` / `tark1…`, `ark:`, `bitcoin:?ark=…`) o dirección Lightning (`usuario@dominio`, `lightning:`, BOLT11, `lnurlp://`, `lnurl1…`).
  - En **Recibir**, lee tarjetas NFC con **LNURL-W (LNURL-withdraw / Bolt Card)** generando una factura exacta (`receiveExactForLnurl`) y enviando el callback `k1`/`pr`.
  - Detección segura de hardware (`isNfcSupported`) y aviso con acceso directo a Ajustes NFC si está desactivado.
- **Selector `sats` / fiat al introducir importes:** componente reutilizable `AmountInput` integrado en **Enviar** (modo BTC), **Recibir** (Lightning y Onchain) y **Emitir vale**, con soporte para `.` y `,`, conversión en vivo y sincronización con botones rápidos (`25%`, `50%`, `Máx`).
- **Rediseño de la pantalla Solvers (`Configuración → Avanzado → Solvers`):**
  - Pestañas **Prioridad** (orden `Manual` / `Menor comisión`, preferir primero, reordenar ↑/↓ y pausa por dirección) y **Tarjetas** (tarjetas integradas, del registro y propias con pausa global).
  - Modal **Ver info** con metadatos, comparación **Original / Actual** consultando la tarjeta viva por Nostr (`kind 38859`), mercados/comisiones/límites y visor **Ver JSON / Copiar JSON**.
  - Alta, edición y eliminación de tarjetas propias en formato JSON validadas con `validateCard` y persistidas en `canoark-app.db`.
  - Eliminadas las listas de swaps y registros onchain de la pantalla Solvers (permanecen en Historial).
- **Regreso automático a Home** al pulsar **«Entendido»** (o cerrar el modal) tras recibir un pago.
- **Localización completa de «Swap»:** `Cambiar` / `cambio` en español, `Swap` / `swap` en inglés y `Trocar` / `troca` en portugués.
- **CI dedicado para `arm64-v8a`:** nuevo workflow `.github/workflows/release-apk-arm64.yml` para compilar rápidamente un único APK release firmado de 64 bits.

### Corregido
- **Avisos repetidos de activos recibidos:** la detección de pagos entrantes ahora usa totales poseídos (`raw.total` y `raw.assets`) en lugar de `availableAssets` y deduplica de forma persistente por transacción `RECEIVED` vista en `canoark-app.db`, evitando falsos positivos durante reservas, renovaciones o ciclos de polling.
- **CI de releases en `mainnet`:** fijado `EXPO_PUBLIC_ARKADE_NETWORK=mutinynet` en el paso `Compatibility tests` de `release-apk.yml` y `release-apk-arm64.yml` para que los tests de Capa 1 no fallen al compilar `mainnet`.

## [0.2.0] - 2026-12-31

### Añadido
- Identidad visual caribeña (logo canoa taína, temas **Noche Caribeña** y **Arena y Mar**, fuentes Space Grotesk e IBM Plex Mono).
- Escáner QR directo desde Billetera, lectura de QR desde galería/archivos, flash y cambio de cámara.
- Búsqueda en Historial por nota, TXID o importe; importes rápidos (`25%`, `50%`, `Máx`) y contexto independiente de precios fiat.
- Guard automático de i18n (`es` / `en` / `pt`) y workflow de release con los 3 APKs (`universal`, `arm64-v8a`, `armeabi-v7a`) + `SHA256SUMS.txt`.
