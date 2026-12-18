#!/usr/bin/env node
/**
 * Ejecuta los recorridos e2e en un navegador real contra la build de producción.
 *
 *   npm run build && npm run e2e          todos los recorridos
 *   npm run e2e -- ranks backup           solo algunos
 *   E2E_BASE=http://localhost:4173/ ...   reutiliza un servidor ya en marcha
 *
 * Requiere Playwright con Chromium instalado (ver e2e/README.md).
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FLOWS = ['quests', 'system', 'weekly-report', 'ranks', 'backup', 'remote'];
const PORT = Number(process.env.E2E_PORT || 4173);

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function ping(url) {
  return new Promise((resolve) => {
    http
      .get(url, (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      })
      .on('error', () => resolve(false));
  });
}

try {
  require.resolve('playwright');
} catch {
  fail('Falta Playwright. Ejecuta «npm install» y «npx playwright install chromium» (ver e2e/README.md).');
}

const selected = process.argv.slice(2);
const unknown = selected.filter((name) => !FLOWS.includes(name));
if (unknown.length) fail(`Recorridos desconocidos: ${unknown.join(', ')}. Disponibles: ${FLOWS.join(', ')}.`);
const flows = selected.length ? selected : FLOWS;

if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) fail('No hay build de producción. Ejecuta antes «npm run build».');

if (flows.includes('remote')) {
  console.log('▶ Empaquetando el proxy de referencia de THE SYSTEM…');
  const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const proxy = spawnSync(process.execPath, [vite, 'build', '--config', 'proxy/vite.config.ts', '--logLevel', 'warn'], { cwd: ROOT, stdio: 'inherit' });
  if (proxy.status !== 0) fail('No se pudo empaquetar el proxy.');
}

console.log('▶ Generando datos de prueba con los servicios de la app…');
const vitest = path.join(ROOT, 'node_modules', 'vitest', 'vitest.mjs');
const fixtures = spawnSync(process.execPath, [vitest, 'run', '--config', 'e2e/fixtures/vitest.config.ts'], { cwd: ROOT, stdio: 'inherit' });
if (fixtures.status !== 0) fail('No se pudieron generar los datos de prueba.');

(async () => {
  let server;
  let base = process.env.E2E_BASE;
  if (!base) {
    base = `http://localhost:${PORT}/`;
    if (await ping(base)) fail(`El puerto ${PORT} ya está en uso. Detén ese servidor o reutilízalo con E2E_BASE=${base}`);
    const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    server = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
    for (let i = 0; i < 60 && !(await ping(base)); i++) await new Promise((r) => setTimeout(r, 500));
    if (!(await ping(base))) {
      server.kill();
      fail('vite preview no respondió.');
    }
  }

  const results = [];
  for (const flow of flows) {
    console.log(`\n▶ ${flow}`);
    const started = Date.now();
    const run = spawnSync(process.execPath, [path.join(__dirname, 'flows', `${flow}.cjs`)], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, E2E_BASE: base },
    });
    results.push({ flow, ok: run.status === 0, seconds: ((Date.now() - started) / 1000).toFixed(1) });
  }
  server?.kill();

  console.log('\nResumen e2e');
  for (const r of results) console.log(`${r.ok ? '✔' : '✖'} ${r.flow} (${r.seconds} s)`);
  console.log(`Capturas: ${path.join('e2e', 'output')}`);
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})();
