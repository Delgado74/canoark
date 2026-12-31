import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Parchea android/app/build.gradle para generar en una sola compilación
 * `./gradlew assembleRelease` los tres APKs de distribución:
 *   - app-universal-release.apk
 *   - app-arm64-v8a-release.apk
 *   - app-armeabi-v7a-release.apk
 *
 * Se ejecuta después de `expo prebuild`, es idempotente y respeta las
 * arquitecturas definidas en app.json (`arm64-v8a` y `armeabi-v7a`).
 */

const buildGradlePath = resolve('android/app/build.gradle');
if (!existsSync(buildGradlePath)) {
  console.error(
    'No existe android/app/build.gradle. Ejecuta primero `expo prebuild`.'
  );
  process.exit(1);
}

let gradle = readFileSync(buildGradlePath, 'utf8');

if (gradle.includes('universalApk true') && gradle.includes('splits {')) {
  console.log('Los splits ABI ya estaban configurados en build.gradle.');
  process.exit(0);
}

const anchor = '    buildTypes {';
const anchorIndex = gradle.indexOf(anchor);
if (anchorIndex === -1) {
  console.error('No se encontró el bloque buildTypes en android/app/build.gradle.');
  process.exit(1);
}

const splitsBlock = `    splits {
        abi {
            enable true
            reset()
            include "armeabi-v7a", "arm64-v8a"
            universalApk true
        }
    }

`;

gradle = gradle.slice(0, anchorIndex) + splitsBlock + gradle.slice(anchorIndex);
writeFileSync(buildGradlePath, gradle);
console.log(
  'build.gradle parcheado con splits ABI (armeabi-v7a, arm64-v8a y universal).'
);
