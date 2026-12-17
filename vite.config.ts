import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const configDir = path.dirname(fileURLToPath(import.meta.url));
const safeD3HtmlPath = path.resolve(configDir, 'src/core/security/safeD3Html.ts');

function quickflowSafeDomPlugin(): Plugin {
  return {
    name: 'quickflow-safe-dom',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer) return null;
      const normalizedImporter = importer.replace(/\\/g, '/');
      if (
        normalizedImporter.includes('/node_modules/d3-selection/src/selection/') &&
        (source === './html.js' || source === './html')
      ) {
        return safeD3HtmlPath;
      }
      return null;
    },
    transform(code, id) {
      const normalizedId = id.replace(/\\/g, '/');
      if (normalizedId.endsWith('/node_modules/react-dom/cjs/react-dom-client.production.js')) {
        const targetSnippet = '(domElement.innerHTML = key)';
        const replacementSnippet = '(domElement.textContent = "" + key)';
        const occurrences = code.split(targetSnippet).length - 1;
        if (occurrences > 0) {
          return {
            code: code.split(targetSnippet).join(replacementSnippet),
            map: null,
          };
        }
      }
      return null;
    },
  };
}

export default defineConfig(({ mode }) => {
  const isChrome = mode === 'chrome';
  const isFirefox = mode === 'firefox';
  const isExtensionBuild = isChrome || isFirefox;

  return {
    plugins: [quickflowSafeDomPlugin(), react(), tailwindcss()],
    base: isExtensionBuild ? './' : '/',
    define: {
      __QUICKFLOW_TARGET__: JSON.stringify(isChrome ? 'chrome' : isFirefox ? 'firefox' : 'web'),
      ...(isExtensionBuild ? { 'process.env.NODE_ENV': JSON.stringify('production') } : {}),
    },
    resolve: {
      alias: {
        '@': path.resolve(configDir, '.'),
      },
    },
    build: isExtensionBuild
      ? {
          outDir: isChrome ? 'chrome-dist' : 'firefox-dist',
          emptyOutDir: false,
          sourcemap: false,
          rollupOptions: {
            input: {
              editor: path.resolve(configDir, 'index.html'),
              popup: path.resolve(configDir, 'popup/index.html'),
              options: path.resolve(configDir, 'options/index.html'),
            },
          },
        }
      : {
          outDir: 'dist',
        },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
