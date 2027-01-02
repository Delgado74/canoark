# CanoArk

Fuentes: APIs/términos Arkade → skill + MCP `arkade-docs`. Este archivo → decisiones del proyecto. Conflicto de API: gana doc oficial. Conflicto de decisión: gana este archivo.

## Flujo de trabajo (obligatorio para toda implementación)
1. **Crear issue** en GitHub describiendo el cambio o mejora antes de empezar.
2. **Crear rama** desde `main` (enlazada al issue, p. ej. `feat/...` o `fix/...`).
3. **Implementar y verificar** (`npm run typecheck`, `npm run test:compat` y traducciones `en`/`pt`).
4. **Crear Pull Request** contra `main` referenciando el issue (`Closes #<N>`).
5. **Probar la APK** antes de hacer merge; solo se mergea a `main` tras validar la APK en dispositivo.

## Internacionalización (i18n)
- Todo texto visible que se introduzca en una nueva función, pantalla, diálogo, error o etiqueta de accesibilidad **debe** envolverse con `t(...)` (`src/lib/i18n.ts`) usando español como clave de origen, y añadir sus traducciones correspondientes para `en` y `pt` en `src/lib/i18n/translations.ts` en el mismo cambio. No dejar textos visibles hardcodeados ni claves `t(...)` sin entrada en `en` y `pt`.

## Versiones (no cambiar sin verificar peer)
- Expo 58 (`expo@~58.1.3`, `expo-router@~58.1.1`, `react-native-screens~4.31.0`, `expo-camera@~58.0.15`), RN 0.88.2, React 19.3.1 (pin intencional; `expo install --check` pedirá 19.3.0)
- `@arkade-os/sdk` 0.5.25, `@arkade-os/swap` 0.1.27, `@arkade-os/lnurl-client` 0.9.4
- Migración al HTLC unificado (`unified-htlc-v1`, issue #33): verificado el 2026-12-26 en Mutinynet y mainnet que ambos solvers sirven el corredor `arkade → onchain` (`claimCovenantOnchainFill` no es export público; el claim por defecto del drive ya lo usa). Los swaps guardados con contratos anteriores a `unified-htlc-v1` no se reconstruyen y el cliente los marca `needs_recovery`. Dependabot ignora `@arkade-os/sdk` y `swap` por completo (los 0.x rompen en parches): actualizar a mano con versión exacta y ejecutar Capa 1 (y Capa 2 si toca swaps). `@arkade-os/sdk@0.5.25`/`swap@0.1.27` traen el cambio rupturante «connect by network, read the chain over Electrum by default».
- `nostr-tools` **exacto `2.24.1`** (swap lo fija como dependency; antes era peer exacto). No `^2.26.0`. No `--legacy-peer-deps`.
- `@expo/vector-icons` `^15.1.1` (Ionicons mediante `src/components/Icon.tsx`), `react-native-svg` **exacto `15.16.0`** (QR en `src/components/QrCode.tsx`) y `react-native-nfc-manager` `^4.3.1` (TurboModule / New Architecture + Expo Config Plugin en `app.json` para `android.permission.NFC`).
- Node 22, JDK 17

## Terminología (doc oficial Arkade)
En textos visibles, comentarios y docs se usa el término actual. En código se conservan los identificadores del SDK (`Vtxo`, `getVtxos`, `VtxoManager`, `kind: 'vtxo'`) y no se renombran rutas ni funciones.

| Obsoleto | Actual en CanoArk |
|---|---|
| VTXO (en prosa) | salida virtual |
| ronda / round | intercambio por lotes (batch swap) |
| round transaction | transacción de compromiso |
| Ark address | dirección Arkade |
| Ark transaction / arkoor / out-of-round | transacción Arkade |
| ASP / Ark server / Ark service provider | el operador |
| refresh | renovación |
| virtual mempool | ejecución offchain |
| UTXO (en prosa) | output onchain |

- "Dentro de Arkade", nunca "en/sobre Arkade". Un solo operador, nunca "operadores".
- `test/terminology.test.ts` falla si reaparecen `VTXO`, `ronda`, `Arkade Mint`, `Arkade Cash`, `Batch` o el título `Servidor` en `src/app` y `src/components`. La única excepción es el literal del SDK `No VTXOs found`.

## Red (inlineada al compilar; no runtime)
`EXPO_PUBLIC_ARKADE_NETWORK` = `mutinynet` | `mainnet`

| red | operator/indexer | prefix | swapNetwork |
|---|---|---|---|
| mutinynet | `https://mutinynet.arkade.sh` | `tark1` | `mutinynet` |
| mainnet | `https://arkade.computer` | `ark1` | `bitcoin` |

- `src/constants/network.ts` centraliza urls, prefix, swapNetwork, vtxoThresholdSeconds. No duplicar.
- Mnemónica: `MnemonicIdentity.fromMnemonic(m, { isMainnet: ACTIVE_NETWORK.isMainnet })`.

## Expo/RN
- Usar `ExpoOperatorProvider` + `ExpoIndexerProvider` (`@arkade-os/sdk/adapters/expo`).
- **Obsoleto:** `ExpoArkProvider`, `arkProvider`. Migrar a `ExpoOperatorProvider`/`operatorProvider`.
- `index.js` debe polyfillear `crypto.getRandomValues` con `require` (no `import`) antes de `expo-router/entry`. `package.json`: `"main": "index.js"`.
- Iconos decorativos con `Icon` (Ionicons); el significado va en el texto o `accessibilityLabel` del control. El QR se dibuja con `react-native-svg` (un solo `Svg`/`Path`). Listas largas: `SectionList` en Historial; polling de billetera/vales conserva referencias si los datos no cambian.
- Tema claro y oscuro: paletas en `src/constants/theme.ts` (`themes`), preferencia `theme` en SQLite; `ThemeProvider`/`useTheme` y `useThemedStyles(createStyles)` en `src/hooks/useTheme.tsx`. Los estilos se declaran como `createStyles(colors)` y nunca con `colors` estático; los colores semánticos (`successSoft`, `overlay`, etc.) salen de la paleta activa. `Appearance.setColorScheme` y el `StatusBar` siguen el tema elegido. Por defecto, oscuro.

## Mnemónica (no tocar sin migración + test de restore)
- 12 palabras (`@scure/bip39`), contraseña obligatoria ≥10, nunca en claro. El término visible es **contraseña** (no «passphrase»); los identificadores internos (`Passphrase`, `savedPassphraseMode`, claves `canoark.passphrase*.v1`) se conservan.
- Cifrado: PBKDF2-HMAC-SHA256 210000 iter, salt 16B + XChaCha20-Poly1305.
- Blob `{v,kdf,iter,salt,nonce,ciphertext}` en `expo-secure-store` `WHEN_UNLOCKED_THIS_DEVICE_ONLY`.
- Recordar contraseña es opcional (`canoark.passphraseSaved.v1`): con `canUseBiometricAuthentication()` (BIOMETRIC_STRONG/Class3) se guarda con `requireAuthentication:true` (`mode='biometric'`); sin biometría se guarda cifrada por el Keystore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`, `mode='device'`) con aviso explícito. Se activa/olvida en Configuración → Seguridad → Bloqueo, en `unlock` (casilla «Recordar contraseña») o al crear/restaurar; se actualiza al cambiar contraseña. Al reabrir con modo `device`, la contraseña se autorrellena y solo hay un botón **Desbloquear**; con `biometric`, ese botón pide huella/rostro. Si en `unlock` se desmarca la casilla con una contraseña guardada, se avisa y se olvida.
- Android 10: `canUseBiometricAuthentication()` = false → sin prompt biométrico (evita `Biometric authentication status is unknown`); el modo `device` permite desbloquear con un toque.
- Marcador `canoark.hasWallet.v1` (no dispara prompt biométrico al arrancar).
- Migrar `canoark.mnemonic.v1` → esquema cifrado en primer unlock con contraseña.
- Huellas invalidadas → avisar, desbloquear con contraseña, no perder wallet.
- Bloqueo configurable en background (`AppState`; 2 min, 5 min, 10 min, 1 h, 6 h, 12 h o 24 h; por defecto 6 h): cierra sesión SDK + borra mnemónica de memoria. Con contraseña guardada el desbloqueo es con huella (`biometric`) o un toque (`device`); tras cerrar sesión a mano o vencer el bloqueo no se desbloquea solo.

## SQLite
- `src/lib/storage/sqlite.ts` adapta `expo-sqlite` a `SQLExecutor` (`run`/`get`/`all`). Android compila con `android.allowBackup=false` para no copiar bases ni SecureStore en backups del sistema.
- `canoark-wallet.db`: `SQLiteWalletRepository`, `SQLiteContractRepository`, `SQLiteIntentRepository`.
- `canoark-swaps.db`: `SQLiteAssetSwapRepository`.
- `canoark-app.db` (`src/lib/storage/appData.ts`): notas de movimientos, vales guardados, paquetes de salida unilateral, claves de transacciones entrantes vistas (`seen_incoming_events`), tarjetas propias de solver (`solver_cards`) y preferencias de prioridad/pausa de solvers (`solver_routing`). Base y executor propios, abiertos de forma perezosa.
- Vales cifrados en reposo: token con XChaCha20-Poly1305 (`nonce`+`ciphertext`), clave 32B en `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); la tabla guarda `token_hash` (SHA-256) para buscar/marcar/borrar sin descifrar. Las filas antiguas en claro se migran solas en la primera operación de cash, dentro de una transacción. En el SDK 0.5.25 el subdust de un vale ya no es un motivo de `unclaimed` (`recovering` lo cubre); los motivos son `already-spent`, `exited`, `has-assets`, `sweep-failed`, `recovery-failed`.
- **Un executor por archivo durante todo el proceso.** Dos executors = escrituras intercaladas.
- `wipeStorageDatabases()`: cerrar conexiones + `SQLite.deleteDatabaseAsync()`. Ejecutar tras cerrar sesión SDK.

## Pagos
- Arkade: `wallet.send({ recipients:[{address, amount:sats}] })`. Instantáneo, sin solver. Un importe por debajo del dust del operador es válido: la salida virtual del destinatario es subdust, no se puede gastar offchain suelta y entra en `recoverable` hasta el siguiente batch; el aviso de recibido lo explica.
- Lightning (BOLT11): `swaps.pay(invoice, { maxFee:{amount:BigInt(max), asset:btcOn('arkade', swapNetwork)} })`. Sin `amount`: lo lleva la factura.
- Lightning Address (`usuario@dominio`): `resolveLightningAddress(address, sats)` (`src/lib/arkade/lnurl-pay.ts`) pide la factura por LNURL-pay y luego `swaps.pay(invoice, {maxFee})`.
- Onchain (salida del operador, sin solver): enviar mediante `sendCollaborativeExit(wallet, dest, sats, maxFee)` en `src/lib/arkade/offboard.ts` → `wallet.settle({inputs, outputs})`. El operador participa en la liquidación y la commitment transaction paga la dirección de destino. El destino puede ser cualquier dirección Bitcoin; no está limitado a una wallet propia. Recibir mediante depósito a la dirección de boarding; al liquidarse, los fondos pasan al saldo Arkade.
- Onchain por solver (Arkade Intent, corredor `arkade:BTC → onchain:BTC`): `src/lib/arkade/onchainSend.ts` (`quoteOnchainSwap`, `sendOnchainSwap`, `assertOnchainSwapFee`). Se pide exactamente el importe del destinatario con `amountOn:'take'`; el cliente (`@arkade-os/swap@0.1.27`) suma el presupuesto del claim L1 antes de la RFQ y devuelve `quote.take.amount` neto, `quote.fee.amount` con la comisión total (solver + claim) y `quote.give.amount` como total del saldo. **La app no hace gross-up manual**; el TXID del claim llega después (`onchainSwapClaimTxid` lee `profile.claimTxid`). En `client.ts`, `corridors.onchain` cablea `chain: { provider }` y `claimFeeRateSatVb` (suelo de relé; el cliente lo sube con la estimación en vivo) y el drive construye el claim por defecto del covenant con `wallet.cosignOnchainTx`; no hay override `claim` propio ni reintento manual. La pantalla Enviar usa **solo** la salida colaborativa del operador; el corredor del solver vive en Swap → «BTC → onchain» (`src/app/swap.tsx`), disponible en Mutinynet y mainnet, sin preferencia que lo desactive. Mantener el cliente de swaps activo hasta `claimed` (lo cubre `hasPendingSwaps`; no se bloquea mientras haya swaps pendientes salvo `filled`, que ya es terminal).
- El registro de mainnet está vacío, pero la tarjeta viva de `beta-solver` por Nostr sí publica el corredor onchain (40 bps + 3.000 sats flat, 10.000–500.000 sats); `resolveTransportCards` sustituye los mercados de la tarjeta bundleada por los vivos (descarta tarjetas de más de 2 h). Mutinynet publica `BTC/onchain:BTC` en su registro (25 bps + 500 sats). El cliente calcula el presupuesto del claim con la tarifa en vivo de la fuente de cadena (suelo 1 sat/vB); si no hay mercado, la tarjeta está caducada, Swap avisa y remite a Enviar (salida del operador).
- `pay()` → `{kind:'swap',swap}` | `{kind:'payment',txid}`.
- **Solver**: `discovery` = registro de la red + `localSolverCards()`. El registro de mainnet (`solver-registry/bitcoin.json`) está vacío (`markets: []`, `solvers: []`); el mercado Lightning lo aporta la tarjeta `beta-solver` bundleada en `src/lib/arkade/solver-cards/` (la misma que trae Arkade Wallet). Si Ark Labs rota la pubkey/relay, actualizar ese JSON.
- **Selección de mercado**: el registro puede publicar varias tarjetas para el mismo par de activos. `policy.selectMarket` (`src/lib/arkade/marketSelection.ts`) prefiere `backend:'feed'` y, si la UI ya eligió un mercado, fija su `key` antes de cotizar. En Mutinynet la tarjeta RFQ `ln-solver-mutinynet` (`BTC/f121ac9b`) responde `unsupported_pair`; el mercado real es `frenchman` (`BTC/USDT`, feed). `findBtcUsdMarkets` deduplica por par de activos para no ofrecer dos veces el mismo mercado.
- `SwapUpdate.outcome`: accepted|funding|funded|open|paid|claimed|refunded|lapsed|failed|needs_recovery.
- Mantener cliente swaps vivo + `onUpdate()` para claim/refund/estado. Sin pago del solver → refund al vencer `refundLocktime`.

## Recibir Lightning
- `swaps.receive({via:'lightning', amount:BigInt(sats)})` → `request.artifact.kind==='invoice'` → `.bolt11`.
- App abierta hasta `claimed`|`lapsed`; cerrar detiene el cliente que reclama.
- LNURL-pay (importe exacto): `receive()` no sirve (pide de más). Usar `quote({via:'lightning',amount,amountOn:'give'})` → validar `quote.fee.amount <= maxFee` → `swaps.accept(quote)`. `accept()` no aplica techo de comisión.

## Lightning Address
- Env: `EXPO_PUBLIC_LNURL_BASE_URL`, `EXPO_PUBLIC_LNURL_DOMAIN`.
- **Modos por dominio** (`GET /lnurl/domain` → `allocationModes`): `self` (usuario elige nombre), `random` (servidor asigna), `admin` (reservas/códigos), `session` (sin nombre, LNURL de sesión).
- mainnet `lnurl.arkade.sh` (dominio visible `arkade.money`) = `random`+`admin`+`session`, **sin `self`**: elegir nombre da `403 forbidden_mode`. Solo se logra con `claimCode` emitido por el operador (Ark Labs, admin privado) o sirviendo un dominio propio.
- `getLnurlCapabilities()` adapta la UI; `registerLightningAddress` acepta `username?`/`claimCode?` (sin username = nombre aleatorio). `lnurlErrorMessage()` traduce los códigos del servidor.
- Token con **ECDSA** determinista (no Schnorr; Schnorr aleatorio → token distinto cada arranque): `deriveLnurlTokenForIdentity` usa `deriveSessionTokenWithSigner((m,t)=>identity.signMessage(m,t), domain)`. `getOrCreateLnurlToken` deriva siempre desde `wallet.identity` (reconstruida desde la seed BIP39) y sincroniza `SecureStore`.
- **Recuperación desde la seed:** `loadLightningAddress()` y `recoverLightningAddress()` consultan `client.listAddresses(token)` (`GET /lnurl/address`) en `lnurl-server` cuando `SecureStore` está vacío (tras reinstalar o restaurar), recuperando automáticamente la dirección activa del dominio y re-vinculando `registerArkadeIdentity` si faltaba.
- **LNURL copiable:** `lightningAddressToLnurl` (`src/lib/arkade/lnurl-withdraw.ts`) deriva el `lnurl1…` bech32 (LUD-01 / LUD-16) y se muestra como `CopyField` junto a la Lightning Address en `advanced/lnurl.tsx` y `receive.tsx`.
- `registerAddress({token,username?,claimCode?,nameless?,domain})`; `registerArkadeIdentity({token,handle,domain,arkadeAddress,claimPublicKey,boardingAddress})`. `claimPublicKey` = pubkey comprimida 33B hex.
- `openSession({token}, handlers)` SSE; responder `invoice_request` con factura del solver.
- Al claim: preimagen vía `preimageForSwapRecord(wallet, projection)` desde `profile.hashlock`, verificar contra `paymentHash`, `session.reportSettled(preimage)`. Best-effort; si falla, pago offline por dirección Arkade.
- SSE solo foreground. App cerrada → servidor LNURL usa dirección Arkade registrada. La sesión se cierra al desmontar/desbloquear; sus suscripciones de swap se limpian también al cerrar y en cuanto el swap llega a estado terminal. El techo de comisión por factura (`maxFeeSats`, por defecto 500) se elige en Ajustes → Dirección Lightning.

## Activos (Arkade Assets)
- Emitir: `wallet.assetManager.issue({ amount, metadata:{name,ticker,decimals,icon}, controlAssetId? })`.
- Enviar: `wallet.send({ recipients:[{ address, assets:[{ assetId, amount }] }] })`. Sólo dirección Arkade; `amount` de BTC por defecto = dust del operador (sats de portador).
- Recibir: el activo llega a la salida virtual de la dirección Arkade; no hay dirección por activo. Compartir dirección + `assetId`.
- Saldo: `WalletBalance.assets` (todo) y `availableAssets` (gastable, lo que usa `BalanceView.assets`).
- `assetId` en el saldo es hex sin prefijo; los mercados lo publican CAIP (`arkade:<red>/asset:<hex>`) → normalizar con `bareAssetId`.
- Metadatos (ticker/decimals): `assetManager.getAssetDetails`, con caché en `lib/arkade/assetInfo.ts`.
- UI: tocar un activo en Billetera abre `app/asset.tsx` (Enviar / Recibir / Swap); `send?assetId=` y `receive?assetId=` van en modo activo.

## Renovación
- `settlementConfig.vtxoThreshold` = 259200 s (3 días).
- `ExpoWallet.setup` sincroniza al arrancar pero **NO renueva**. Renovación solo con app abierta + gestor settlement activo.
- Al volver de background: sincronizar + dejar app abierta unos segundos.
- Bloqueo automático (2 min…24 h, por defecto 6 h) cierra sesión y detiene renovación (trade-off seguridad/desatendido).

## Recuperar polvo
- `WalletBalance.recoverable` es el bruto «en principio» (subdust + barridas + lockups); `VtxoManager.getRecoverableBalance()` es lo que un lote devolvería **hoy**, ya sin comisiones. Pueden discrepar y no es un bug.
- El SDK solo mete el subdust en el lote si el total recuperable ≥ `dust` del operador (330 sats en Mutinynet). Con 106 sats recuperables el neto es 0 y no hay nada que liquidar.
- `advanced/vtxos.tsx` muestra «Recuperable / polvo» (bruto) y «Neto tras comisiones» (`recoverable`), desactiva el botón cuando el neto es 0 y explica cuánto falta para el mínimo.

## Build local (sin EAS)
npm install
cp .env.example .env.local
npx expo prebuild --platform android --clean
npx expo run:android

- Release: `npm run android:release` → `android/app/build/outputs/apk/release/app-release.apk`.
- `android/` en `.gitignore`, se regenera con prebuild. Cambios nativos → config plugin/script, no solo `android/`.

## Firma APK
- Sin keystore propio → firma debug (instalable, no publicable).
- `keytool -genkeypair -v -keystore canoark-release.jks -alias canoark -keyalg RSA -keysize 2048 -validity 10000`
- Env: `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- `scripts/configure-android-signing.mjs` acepta `ANDROID_KEYSTORE_BASE64`, escribe `release.keystore`, idempotente.
- Nunca subir `.jks`, contraseñas ni `android/` generado.

## CI
Sin EAS. Dos workflows con el mismo pipeline base (Node22+JDK17+AndroidSDK → `npm ci` → `npx expo prebuild --platform android --clean --no-install` → gradle):
- `.github/workflows/build-apk.yml`: solo `workflow_dispatch` + cron semanal (lunes 06:00 UTC). `assembleDebug` → artifact `canoark-debug-*` (`app-debug.apk`, 7 días). Pruebas, no publicable.
  - `assembleDebug` **no embebe el bundle de JS** (`assets/index.android.bundle` no existe en el APK): instalado a secas se queda en la pantalla splash esperando a Metro. Para usarlo, con el móvil por USB: `adb reverse tcp:8081 tcp:8081` y `npx expo start`.
  - Para instalar y probar en el dispositivo, compilar release: `npm run android:release` (firmado con la clave configurada o, sin secretos, con la de debug; se instala como actualización sobre la anterior).
- `.github/workflows/release-apk.yml`: **solo** `workflow_dispatch` (input `network`, opcional `release_tag`). Exige secretos de firma, `assembleRelease` con splits ABI (`universal`, `arm64-v8a`, `armeabi-v7a`), verifica con `apksigner` que no sea clave debug, sube artifacts (90 días) y publica GitHub Release si se indica tag.
- `.github/workflows/release-apk-arm64.yml`: **solo** `workflow_dispatch` (input `network`). Compila únicamente el APK release firmado `arm64-v8a` (`-PreactNativeArchitectures=arm64-v8a`), verifica firma y ABI, y sube artifact + `SHA256SUMS.txt` (90 días). En ambos workflows de release, el paso `Compatibility tests` fija `EXPO_PUBLIC_ARKADE_NETWORK=mutinynet`.
- Vars repo: `ARKADE_NETWORK`, `LNURL_BASE_URL`, `LNURL_DOMAIN`.
- Secretos firma: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- `scripts/configure-android-signing.mjs` con `ANDROID_SIGNING_REQUIRED=1` falla si faltan secretos (evita APK release firmado con debug).
- `app.json` → `expo-build-properties` → `android.buildArchs` = `["arm64-v8a","armeabi-v7a"]`: fuera x86/x86_64 (solo emuladores). No compilar solo arm64: deja fuera móviles 32-bit.

## Tests de compatibilidad Arkade
- Capa 1 (obligatoria en cada PR): `npm run test:compat` (Jest 30 + `jest-expo@~58`, SQLite real en memoria con `sql.js`). Usa los paquetes reales `@arkade-os/sdk`, `@arkade-os/swap` y `@arkade-os/lnurl-client`; solo se mockean las fronteras nativas (`expo-sqlite`, `expo-secure-store`, `expo-crypto`). Polyfills de `crypto` en `test/setup.ts` antes de importar el SDK.
- Capa 2 (regtest en GitHub Actions): `npm run test:regtest` contra `ArkLabsHQ/arkade-regtest` fijado en el submódulo de `ts-sdk` para SDK 0.5.25 (`66554d9`). Se dispara en PRs con etiqueta `arkade`, en tags `v*` y por dispatch; usa `test/e2e/regtest.env` y `openArkadeSession(mnemonic, mode, overrides)` para apuntar a localhost. `test/e2e/regtest.env` fija arkd/arkd-wallet/arkd-signer `v0.9.27` y emulator `v0.0.9`, que es lo que prueba el SDK 0.5.25. No es requisito local: Docker Hub está geo-bloqueado en la red del desarrollador. El workflow serializa los stacks (un regtest a la vez) y reintenta el arranque una vez: el fallo típico es Fulcrum/mempool sin responder en los 3 min del orquestador, no el código.
- `npm test` = Capa 1 (no incluye `test/e2e/`). `npm run typecheck` incluye todos los tests (`types: ["jest","node"]` en `tsconfig.json`).
- Dependabot grouped semanal (`@arkade-os/*`, `nostr-tools`, `light-bolt11-decoder`, `@noble/*`, `@scure/*`) y **sin auto-merge**. La etiqueta `arkade` **no** se pone automáticamente: se añade a mano solo cuando el PR toca `@arkade-os/*`, porque es la que lanza la Capa 2. `nostr-tools` está en `ignore` (swap lo fija exacto) y los majors de `typescript` y `@babel/core` también, hasta que Expo SDK 58 los soporte. `@arkade-os/sdk` y `@arkade-os/swap` están ignorados del todo: los 0.x rompen en parches, así que se actualizan a mano con versión exacta (y Capa 2 si toca swaps). Los majors de `expo*`/`jest-expo` también (el SDK se sube entero con `npx expo install`). Todo PR de Dependabot pasa Capa 1.
- `nostr-tools` sigue en `2.24.1` exacto; `deps.test.ts` falla si la versión de `nostr-tools` que declara `@arkade-os/swap` deja de coincidir o si `package.json` deja de fijar la versión instalada.
- **Delegación al Executor desactivada**: no configurar `executorProvider` ni llamar a `registerBoarding`/`registerRenewal`. El servicio sigue en 0.0.x, los operadores de Mutinynet/mainnet no publican su URL y cambia la dirección de boarding y la renovación. `test/executor-off.test.ts` falla si alguien lo activa. `UnilateralExit.Executor` es distinto: es el ejecutor local de la salida unilateral y se mantiene.

## Troubleshooting
| síntoma | acción |
|---|---|
| Gradle timeout/403 | No insistir local; usar GitHub Actions. Opcional: `sed -i 's/networkTimeout=10000/networkTimeout=120000/' android/gradle/wrapper/gradle-wrapper.properties` |
| `ERESOLVE` nostr-tools | Fijar `"nostr-tools":"2.24.1"`. No `--legacy-peer-deps`. |
| `crypto.getRandomValues is not a function` | `"main":"index.js"` + polyfill con `require`. |
| No conecta al operador | Verificar red compilada + internet. Mutinynet puede caer. Endpoints inlineados. |
| Biometría falla tras cambiar huellas | Desbloquear con contraseña; reactivar recreando bóveda o reimportando frase. |
| Sin opción biometría (Xiaomi/Android10) | Esperado (BIOMETRIC_STRONG/Class3). Escribir contraseña o marcarla para recordarla en Keystore (modo `device`, se autorrellena). |
| Recepción Lightning pendiente | Reabrir app: cliente swaps restaura registros; sincronizar + esperar. |
| Lightning Address no emite facturas | Sin SSE activa. Mantener Recibir abierta o usar dirección Arkade offline. |
| Escáner QR sin cámara | Rechazar/aceptar el permiso en el diálogo o abrir Ajustes desde el propio escáner; si se añadió `expo-camera` sin recompilar, reconstruir el APK. |

## Avisos de pago recibido
- `src/lib/arkade/incomingPayments.ts` (`detectIncomingPayment`) compara los **totales poseídos** (`raw.total` y `raw.assets` — no `availableAssets`) junto con las transacciones `RECEIVED` no vistas (persistidas en `seen_incoming_events` de `canoark-app.db`). Así una salida virtual que entra temporalmente en reserva, intent o renovación nunca vuelve a disparar el aviso por una transacción antigua.
- `src/components/ReceivedPayment.tsx`, montado en `app/_layout.tsx`, muestra el aviso sobre cualquier pantalla; al pulsar **«Entendido»** (o cerrar por fondo / Atrás) cierra el aviso y regresa a Home (`router.replace('/(tabs)')`), mientras que **«Ver historial»** abre `/(tabs)/history`.
- Sólo la sincronización más reciente mueve la línea base (`connectSeqRef`) para no contar dos veces el mismo pago; dos recepciones seguidas se acumulan en el mismo aviso.
- La línea base se conserva al bloquear, así que un pago que llega con la app bloqueada avisa al desbloquear. Se reinicia (junto con `seen_incoming_events`) al crear/restaurar o borrar la wallet.
- La Billetera muestra el **saldo total** (`available + recoverable`): un subdust recibido sube el total y aparece como «Recuperable» en el desglose, con la parte «Gastable» aparte. El popup usa el mismo criterio.

## Pantallas
- `welcome` (nueva/restaurar), `create` (seed+confirm+contraseña guardada opcional), `restore`, `unlock` (contraseña autorrellenada si está recordada, casilla Recordar contraseña, un solo botón Desbloquear; biometría en modo `biometric`).
- Tabs: Billetera (saldo, Recibir/Escanear/Cambiar/Enviar), Historial (`wallet.getTransactionHistory()`), Configuración (General/Seguridad/Avanzado, filas expandibles).
- Stack: `receive` (tabs Arkade/Lightning/Onchain, QR, Copiar/Compartir, «Reclamar vale», «Cobrar con tarjeta NFC» LNURL-W y selector `sats`/fiat), `send` (salida del operador; escáner QR, lector NFC para dirección Arkade/Lightning, selector `sats`/fiat `AmountInput`, botones rápidos y acceso para emitir un vale si no hay destino), `swap` (Cambiar: BTC/USD en Mutinynet y BTC → onchain con el solver en ambas redes), `cash/[id]` (detalle de vale), `settings/cash` (Configuración → Vales, con `AmountInput`), `advanced/solvers` (pestañas **Prioridad** y **Tarjetas**, modal Ver info Original/Actual + JSON, alta/edición/pausa de tarjetas propias; sin lista de swaps).
- Recibir → Onchain muestra y comprueba **solo** la dirección de boarding activa; no lista direcciones históricas. Configuración → Pantalla → Tema elige Oscuro/Claro (`settings/theme`). En Enviar, «Escanear QR», «NFC» (si el hardware lo soporta) y «Pegar» son botones separados con icono y borde propio.

## Formato de números
- Coma para los miles y punto para los decimales: `1,000`, `10,000`, `2.50 USD`, `45.25 CUP`. Aplica a `formatSats`, `formatBtc`, `formatUnits`, `formatFiat` y a los ejemplos de la UI; `satsFromInput` y `parseUnits` aceptan coma de miles (`1,000.50`) y punto decimal, y rechazan comas mal agrupadas.

## Notas y explorador
- `send` y la factura Lightning aceptan una nota opcional; se guarda en `canoark-app.db` con `saveTransactionNote({key,note,direction,amount,createdAt})`.
- Al enviar, la clave es el TXID (Arkade/onchain) o `swap:<id>`; en facturas `invoice:<id>`. `findTransactionNote()` busca por TXID y, si no, por sentido+importe+fecha de la nota (`invoice:`/`swap:`).
- `src/components/TransactionNote.tsx` permite ver/editar/borrar la nota en el detalle de cualquier movimiento.
- Enlaces: `src/lib/arkade/explorer.ts` → `arkadeExplorerTxUrl()` (`explorerUrl/tx/…`) y `onchainExplorerTxUrl()` (`onchainExplorerUrl/tx/…`). Se muestran en la pantalla de éxito del envío y en el detalle del historial.

## Vales guardados
- Término visible: **vale / vales**. Evitar «Arkade Cash» en textos, comentarios y docs; en código se conservan `ArkadeCash`, `readArkadeCash`, `arkadecash1…`/`tarkadecash1…` y las rutas/funciones existentes.
- `settings/cash.tsx` lista vales emitidos y reclamados (`action` `issued`/`claimed`), permite emitir y reclamar, y abre el detalle `/cash/[id]` con QR, copiar/compartir token, TXID con explorador, reclamación y reintento. También se emite desde Enviar cuando no hay destino y se reclama desde Recibir → «Reclamar vale».
- `cash_tokens` guarda estado real (`available`/`claimed`/`recovering`/`expired`/`exited`/`unissued`), `issues`/`claims`, `funding_txid`/`claim_txid` y nota. El estado se refresca con `readArkadeCash` al enfocar, volver del segundo plano y mientras el detalle está visible (`useCashTokens`, `pollMs` en detalle).
- En estados terminales (`claimed`/`exited`) se borra el nonce/ciphertext y se conserva el historial sin token. La frase de recuperación **no** recupera los vales guardados ni las notas: son datos locales del dispositivo. La UI lo avisa en crear/restaurar y en Configuración → Vales.
- QR y cámara: `components/QrScannerModal.tsx` usa `expo-camera` (solo `barcodeTypes: ['qr']`, sin permiso de micrófono: `app.json` plugin con `recordAudioAndroid: false` y `cameraPermission` en español). Se usa en Vales → Reclamar (el QR contiene el token en claro y equivale a él) y en Enviar → Escanear QR del destino (`parseDestination` valida dirección Arkade/onchain, factura Lightning, BIP21 o Lightning Address; en modo activo exige Arkade y rellena importe si el QR lo trae). Escanear no guarda imágenes. Si el permiso de cámara está denegado permanentemente, el modal remite a los ajustes del sistema. Al ser módulo nativo, tras añadirlo o actualizarlo hay que recompilar el APK.


## Refs
- <https://docs.arkadeos.com/llms.txt>
- <https://docs.arkadeos.com/wallets/advanced/expo-react-native>
- <https://docs.arkadeos.com/wallets/advanced/lightning-services>
- <https://docs.arkadeos.com/intents/build/lightning>

PWA `arkade-os/wallet` solo referencia de flujos UX; no copiar código. Usar APIs actuales del SDK/swap/LNURL.
