import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

/** Empaqueta el proxy (con los esquemas de la app) en dist-proxy/server.js para ejecutarlo con Node. */
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  publicDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  build: {
    ssr: 'proxy/server.ts',
    outDir: 'dist-proxy',
    emptyOutDir: true,
    target: 'node22',
    sourcemap: true,
  },
});
