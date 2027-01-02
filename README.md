<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/brand/banner-light.svg" />
    <img alt="CanoArk — La canoa que guarda tu tesoro" src="docs/brand/banner-dark.svg" width="100%" />
  </picture>
</p>

<p align="center">
  <strong>Canoa + Arkade</strong> · Billetera Android sin custodia para <a href="https://docs.arkadeos.com">Arkade</a>, Bitcoin y Lightning, con identidad caribeña.
</p>

<p align="center">
  <img alt="Platform Android" src="https://img.shields.io/badge/Android-APK-1EC8B8?style=flat-square&logo=android&logoColor=071318" />
  <img alt="Expo 58" src="https://img.shields.io/badge/Expo-58-071318?style=flat-square&logo=expo&logoColor=F5EFE6" />
  <img alt="Arkade SDK" src="https://img.shields.io/badge/Arkade%20SDK-0.5.25-F7931A?style=flat-square" />
  <img alt="Idiomas" src="https://img.shields.io/badge/i18n-ES%20%7C%20EN%20%7C%20PT-E8A33D?style=flat-square" />
</p>

---

## ¿Qué es CanoArk?

**CanoArk** une dos ideas: la **canoa taína** del Caribe (navegación ligera, cercana y soberana) y el **arca (Ark)** de [Arkade](https://docs.arkadeos.com), el protocolo de Bitcoin que permite mover sats al instante mediante salidas virtuales sin ceder la custodia de tus llaves.

Tus 12 palabras viven cifradas únicamente en tu teléfono (PBKDF2 + XChaCha20-Poly1305 sobre Android Keystore) y nunca salen del dispositivo.

---

## Capturas

| Billetera (Noche Caribeña) | Billetera (Arena y Mar) | Recibir |
| :---: | :---: | :---: |
| <img src="docs/screenshots/wallet-dark.jpeg" width="230" alt="Billetera en tema oscuro Noche Caribeña" /> | <img src="docs/screenshots/wallet-light.jpeg" width="230" alt="Billetera en tema claro Arena y Mar" /> | <img src="docs/screenshots/receive-dark.jpeg" width="230" alt="Pantalla Recibir en Arkade" /> |

| Enviar | Historial con búsqueda | Vales al portador |
| :---: | :---: | :---: |
| <img src="docs/screenshots/send-dark.jpeg" width="230" alt="Pantalla Enviar" /> | <img src="docs/screenshots/history-light.jpeg" width="230" alt="Historial con barra de búsqueda" /> | <img src="docs/screenshots/vouchers-light.jpeg" width="230" alt="Vales al portador" /> |

---

## Funcionalidades reales

### Pagos y liquidez
- **Pagos Arkade instantáneos:** envía y recibe sats dentro de Arkade sin esperar confirmaciones de Bitcoin.
- **Lightning Network vía solvers:** paga facturas BOLT11 y Lightning Address (`usuario@dominio` por LNURL-pay), recibe facturas Lightning y registra tu propia **Lightning Address** (nombre configurable en **Mutinynet** y asignado directamente por el servidor en **mainnet**, con **LNURL** copiable, recuperación automática desde tu seed de 12 palabras al reinstalar o cambiar de teléfono, sesión SSE en primer plano y fallback offline a tu dirección Arkade).
- **Bitcoin onchain:**
  - **Depósito (boarding):** recibe BTC en tu dirección de boarding y el operador lo liquida a tu saldo Arkade.
  - **Salida colaborativa (`Enviar`):** envía a cualquier dirección Bitcoin con liquidación coordinada por el operador (`wallet.settle`), sin solver.
  - **Corredor por solver (`Cambiar → BTC → onchain`):** envío onchain mediante Arkade Intent (`unified-htlc-v1`) en Mutinynet y mainnet.
  - **Cambio BTC / USD:** intercambio entre BTC y activos estables publicados por solvers (Mutinynet).
- **Arkade Assets (Mutinynet):** emite, recibe, consulta saldo y envía activos Arkade junto a sus sats de portador (disponible en Mutinynet).
- **Vales al portador:** emite un vale desde tu saldo Arkade, compártelo como QR o token y reclámalo pegando o escaneando su QR. Guarda estado real, TXID e historial cifrados en el dispositivo.

### Uso diario, QR, NFC y personalización
- **Escáner QR directo desde Billetera:** botón **Escanear** junto a *Recibir*, *Cambiar* y *Enviar* que detecta automáticamente destinos de pago (Arkade, Lightning, Lightning Address, onchain/BIP21) o vales al portador.
- **Escáner completo:** cámara con **Flash**, **Girar cámara** y **Galería** (lector de QR desde imágenes/archivos del sistema sin permisos extra).
- **Lectura NFC (Android):** en **Enviar** lee tarjetas NFC con dirección Arkade o dirección Lightning (`usuario@dominio`, BOLT11, `lnurlp://`, `lnurl1…`); en **Recibir** lee tarjetas **LNURL-W** (Bolt Card) para cobrar al instante en tu saldo Arkade.
- **Selector `sats` / fiat e importes rápidos:** elige escribir el importe en `sats` o en tu moneda fiat (USD, EUR, CUP, BRL, GBP, CHF, CNY, JPY) en Enviar, Recibir y Emitir vale; incluye chips `25%`, `50%` y `Máx`, equivalencia en vivo y unidad `BTC`, `sats` o `₿` BIP177.
- **Historial con búsqueda y notas:** filtra por *Todos / Recibidos / Enviados*, busca por **nota**, **TXID** o **importe**, edita notas locales y abre cada TXID en el explorador.
- **Temas e idiomas:** tema oscuro **Noche Caribeña** y claro **Arena y Mar**; interfaz localizada en **Español, Inglés y Portugués** (incluida la localización de *Cambiar / Swap / Trocar*).

### Seguridad y custodia
- **Semilla cifrada en reposo:** 12 palabras BIP39 protegidas por contraseña (≥ 10 caracteres) con PBKDF2-HMAC-SHA256 (210,000 iteraciones) + XChaCha20-Poly1305 en `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
- **Desbloqueo flexible:** contraseña manual, biometría fuerte (Class 3) o contraseña recordada en el Keystore del dispositivo (incluye Android 10).
- **Bloqueo configurable en segundo plano:** `2 min`, `5 min`, `10 min`, `1 h`, `6 h`, `12 h` o `24 h`, respetando el plazo elegido incluso si Android cierra el proceso en segundo plano; bloquear manualmente revoca la sesión al instante.
- **Control avanzado:** inspección de salidas virtuales, recuperación de polvo/subdust, consolidación, gestión de **Solvers** (prioridad por dirección, pausa global/por dirección, comparación *Original / Actual* en Nostr, visor JSON y alta manual de tarjetas propias) y preparación/ejecución de **salida unilateral** (unilateral exit).

---

## Descarga (Releases en GitHub)

En la sección **[Releases](../../releases)** se publican los APKs firmados en tres variantes (junto a `SHA256SUMS.txt` para verificar su huella):

| Archivo | Para qué dispositivo |
| --- | --- |
| `canoark-<red>-vX.Y.Z-arm64-v8a.apk` | **Recomendado** para la mayoría de móviles Android modernos (64 bits) |
| `canoark-<red>-vX.Y.Z-armeabi-v7a.apk` | Móviles Android más antiguos de 32 bits |
| `canoark-<red>-vX.Y.Z-universal.apk` | Compatible con ambas arquitecturas (mayor tamaño) |

---

## Reproducción y desarrollo local

### Requisitos
- **Node.js 22**
- **JDK 17**
- **Android SDK** (`ANDROID_HOME` configurado)
- Dispositivo Android físico o emulador

### Puesta en marcha

```bash
git clone https://github.com/Delgado74/canoark.git
cd canoark
npm install
cp .env.example .env.local   # elige red (mutinynet/mainnet) y LNURL si aplica
npx expo prebuild --platform android --clean
npx expo run:android
```

> `android/` está en `.gitignore` y se regenera con `prebuild --clean`. Cualquier cambio nativo debe vivir en `app.json` o en un script bajo `scripts/`.

### Variables de entorno

Se inlinean al compilar (no son secretos de ejecución):

| Variable | Valores | Por defecto |
| --- | --- | --- |
| `EXPO_PUBLIC_ARKADE_NETWORK` | `mutinynet`, `mainnet` | `mutinynet` |
| `EXPO_PUBLIC_LNURL_BASE_URL` | URL del servidor LNURL | vacío |
| `EXPO_PUBLIC_LNURL_DOMAIN` | Dominio de la Lightning Address | host de la URL |

### Verificación y tests

```bash
npm run typecheck          # TypeScript estricto (incluye tests)
npm run test:compat        # Capa 1: SDK/swap/LNURL reales + SQLite en memoria + guard i18n y terminología
```

### Compilar APK release local

```bash
npm run android:release
```

Salida: `android/app/build/outputs/apk/release/app-release.apk`. Sin variables de firma (`ANDROID_KEYSTORE_PATH` o `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) firma con debug (útil para pruebas, no publicable). Más detalles en [`AGENTS.md`](AGENTS.md#firma-apk).

---

## CI y Releases en GitHub Actions

- **`.github/workflows/release-apk.yml`**: compila en una sola ejecución los **3 APKs release firmados** (`universal`, `arm64-v8a`, `armeabi-v7a`) + `SHA256SUMS.txt`, verifica con `apksigner` que ninguno use clave debug, sube los artifacts y —si se indica un tag— crea el **GitHub Release** automáticamente (por defecto compilando en **`mutinynet`**).
- **`.github/workflows/release-apk-arm64.yml`**: workflow rápido para compilar y firmar únicamente el APK **`arm64-v8a`** (64 bits) + `SHA256SUMS.txt`, ideal para pruebas en dispositivo físico.
- **`.github/workflows/build-apk.yml`**: APK debug semanal/manual para pruebas con Metro.
- **Capa 1 (`test:compat` + `typecheck`)**: obligatoria en cada PR (en los workflows de release, `test:compat` corre siempre con `EXPO_PUBLIC_ARKADE_NETWORK=mutinynet`).
- **Capa 2 (`test:regtest`)**: pruebas E2E contra `ArkLabsHQ/arkade-regtest` en PRs con etiqueta `arkade`, tags `v*` o ejecución manual.

Consulta el historial de cambios completo en [`CHANGELOG.md`](CHANGELOG.md).

---

## Estructura del proyecto

```text
assets/                    Iconos, splash y fuentes (Space Grotesk + IBM Plex Mono)
docs/                      Marca para README y capturas de pantalla
scripts/                   Parches post-prebuild (firma release y splits ABI)
src/app/                   Pantallas y rutas (expo-router)
src/components/            UI reutilizable (BrandMark, QrScannerModal, vistas de envío…)
src/constants/             Redes (mutinynet/mainnet) y paleta caribeña (oscuro/claro)
src/hooks/                 WalletProvider, PreferencesProvider, tema y vales
src/lib/arkade/            Identidad cifrada, cliente SDK, Lightning, swaps, assets y vales
src/lib/i18n/              Diccionario completo (es/en/pt)
src/lib/storage/           Adaptador SQLite y almacenamiento local cifrado
test/                      Suite de compatibilidad, terminología e i18n
```

---

## Cómo contribuir

¡Las contribuciones son bienvenidas! Antes de abrir un cambio, lee **[`CONTRIBUTING.md`](CONTRIBUTING.md)** y [`AGENTS.md`](AGENTS.md). En resumen:

1. **Abre un issue** usando los formularios del repositorio antes de empezar.
2. **Crea una rama** desde `main` vinculada al issue (`feat/...`, `fix/...`).
3. **Localiza todo texto visible** con `t(...)` y añade sus traducciones `en` y `pt` (un test automático falla si falta alguna clave).
4. **Pasa las pruebas:** `npm run typecheck` y `npm run test:compat`.
5. **Abre un Pull Request** con `Closes #<N>` y **prueba la APK en dispositivo** antes del merge.

---

## Aviso

CanoArk es software experimental. **Mutinynet** utiliza bitcoin de prueba sin valor económico. En **mainnet**, verifica siempre direcciones, importes y comisiones antes de confirmar. Tu frase de recuperación de 12 palabras es la única forma de restaurar tus fondos.
