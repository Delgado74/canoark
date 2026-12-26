const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const defaultResolveRequest = config.resolver.resolveRequest;

/**
 * `@arkade-os/solver-discovery@0.5.0` importa `ws` de forma dinámica como
 * fallback para entornos sin `WebSocket` global (Node). Metro resuelve la
 * entrada ESM de `ws` (`wrapper.mjs`), que arrastra `stream`/`net` de Node y
 * rompe el bundle de Android/iOS aunque ese código nunca se ejecute en React
 * Native. Aquí se resuelve a la entrada de navegador de `ws`, que usa el
 * `WebSocket` nativo (o falla explícitamente si no existe).
 */
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromSolverDiscovery = context.originModulePath
    .split(path.sep)
    .includes('@arkade-os')
    && context.originModulePath.split(path.sep).includes('solver-discovery');

  if (platform !== 'web' && moduleName === 'ws' && fromSolverDiscovery) {
    try {
      const wsPackage = require.resolve('ws/package.json', {
        paths: [path.dirname(context.originModulePath)],
      });
      return {
        type: 'sourceFile',
        filePath: path.join(path.dirname(wsPackage), 'browser.js'),
      };
    } catch {
      // Si no se encuentra el paquete, se deja resolver al resolver por defecto.
    }
  }

  return (defaultResolveRequest ?? context.resolveRequest)(
    context,
    moduleName,
    platform
  );
};

module.exports = config;
