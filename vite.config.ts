import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => {
  const isChrome = mode === 'chrome';
  const isFirefox = mode === 'firefox';
  const isExtensionBuild = isChrome || isFirefox;

  return {
    plugins: [react(), tailwindcss()],
    base: isExtensionBuild ? './' : '/',
    define: {
      __QUICKFLOW_TARGET__: JSON.stringify(isChrome ? 'chrome' : isFirefox ? 'firefox' : 'web'),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: isExtensionBuild
      ? {
          outDir: isChrome ? 'chrome-dist' : 'firefox-dist',
          emptyOutDir: false,
          sourcemap: false,
          rollupOptions: {
            input: {
              editor: path.resolve(__dirname, 'index.html'),
              popup: path.resolve(__dirname, 'popup/index.html'),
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
