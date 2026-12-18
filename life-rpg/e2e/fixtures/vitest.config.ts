// Genera los datos de prueba de los recorridos e2e con los servicios reales de la app
// (IndexedDB simulada). No forma parte de `npm test`.
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['e2e/fixtures/*.fixture.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
