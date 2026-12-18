// Recorrido e2e: copias de seguridad. Restaurar en un dispositivo nuevo (desde el despertar), rechazo de archivos
// manipulados, exportar, reiniciar con confirmación escrita e importar reemplazando datos (THE SYSTEM vuelve a modo local).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(__dirname, '..', 'output', 'backup');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';
const FIXTURE_PATH = path.join(__dirname, '..', 'output', 'fixtures', 'rank-d.json');
const FIXTURE = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));

// Archivos de prueba: no-JSON, evidencia con enlace javascript: y copia con THE SYSTEM conectado a un proxy.
const NOT_JSON = path.join(OUT, 'no-es-json.json');
fs.writeFileSync(NOT_JSON, 'esto no es una copia');
const TAMPERED = path.join(OUT, 'copia-manipulada.json');
const tampered = JSON.parse(JSON.stringify(FIXTURE));
tampered.data.evidence.find((e) => e.kind === 'link').url = 'javascript:alert(1)';
fs.writeFileSync(TAMPERED, JSON.stringify(tampered));
const WITH_PROXY = path.join(OUT, 'copia-con-proxy.json');
const withProxy = JSON.parse(JSON.stringify(FIXTURE));
withProxy.data.settings[0].system = { ...withProxy.data.settings[0].system, mode: 'remote', endpoint: 'https://proxy.example.com/life-rpg' };
fs.writeFileSync(WITH_PROXY, JSON.stringify(withProxy));

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  const shot = (name, full = false) => page.screenshot({ path: path.join(OUT, name), fullPage: full });
  const step = async (label, fn) => {
    try { await fn(); console.log('OK  ', label); }
    catch (e) {
      console.log('FAIL', label, '-', e.message.split('\n')[0]);
      await shot(`fail-${label.replace(/\W+/g, '_')}.png`, true);
      console.log(problems.join('\n'));
      await browser.close(); process.exit(1);
    }
  };
  const dialog = () => page.getByRole('dialog').last();
  const toast = (text) => page.getByRole('status').getByText(text).first();
  const closeOverlayIfAny = async () => {
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(500);
      const btn = page.getByRole('dialog').getByRole('button', { name: /^(Continuar|Siguiente)$/ });
      if (await btn.count()) { await btn.first().click(); await page.waitForTimeout(400); } else break;
    }
  };
  const count = (store) =>
    page.evaluate(async (name) => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('life-rpg'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const n = await new Promise((res) => { const r = db.transaction(name).objectStore(name).count(); r.onsuccess = () => res(r.result); });
      db.close();
      return n;
    }, store);
  const bootReady = () => page.waitForFunction(() => !document.querySelector('button[disabled]'), null, { timeout: 8000 });

  await step('dispositivo nuevo: restaurar desde el despertar rechaza archivos no válidos sin escribir nada', async () => {
    await page.goto(BASE);
    await page.waitForURL(/#\/awaken/);
    await bootReady();
    await page.getByRole('button', { name: 'Restaurar una copia de seguridad' }).click();
    await dialog().getByRole('heading', { name: 'Importar copia de seguridad' }).waitFor();
    await dialog().getByLabel('Elegir archivo de copia').setInputFiles(NOT_JSON);
    await dialog().getByRole('alert').getByText('El archivo no es un JSON válido.').waitFor();
    await dialog().getByLabel('Elegir archivo de copia').setInputFiles(TAMPERED);
    await dialog().getByRole('alert').getByText(/de evidencias no es válido/).waitFor();
    if (!(await dialog().getByRole('button', { name: 'Restaurar', exact: true }).isDisabled())) throw new Error('Se puede restaurar una copia rechazada');
    await shot('01-rejected.png');
    if ((await count('players')) !== 0) throw new Error('Una copia rechazada escribió datos');
  });

  await step('restaurar una copia válida: resumen, restauración, HOME y revisión de recompensas', async () => {
    await dialog().getByLabel('Elegir archivo de copia').setInputFiles(FIXTURE_PATH);
    await dialog().getByText(/Copia válida/).waitFor();
    await dialog().getByText('Kai', { exact: true }).waitFor();
    await shot('02-valid-summary.png');
    await dialog().getByRole('button', { name: 'Restaurar', exact: true }).click();
    await toast('Copia restaurada').waitFor();
    await page.waitForURL(/#\/$/);
    // La copia cumple los hitos del rango D: la revisión tras restaurar genera la prueba.
    await page.getByRole('dialog').getByText('Prueba de Rango D').first().waitFor();
    await closeOverlayIfAny();
    await page.getByText('Kai', { exact: true }).first().waitFor();
    if ((await count('quests')) !== FIXTURE.data.quests.length + 1) throw new Error('Faltan misiones tras restaurar');
  });

  let exported;
  await step('exportar copia desde PROFILE: descarga un JSON válido con todo el progreso', async () => {
    await page.goto(BASE + '#/profile');
    await page.getByRole('heading', { name: 'Datos y copia de seguridad' }).waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar copia (JSON)' }).click()]);
    if (!/^life-rpg-copia-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename())) throw new Error(`Nombre: ${download.suggestedFilename()}`);
    exported = path.join(OUT, download.suggestedFilename());
    await download.saveAs(exported);
    const data = JSON.parse(fs.readFileSync(exported, 'utf8'));
    if (data.format !== 'life-rpg.backup' || data.data.quests.length !== FIXTURE.data.quests.length + 1) throw new Error('Contenido exportado incorrecto');
    await toast('Copia exportada').waitFor();
  });

  await step('reiniciar exige escribir REINICIAR exactamente y vuelve al despertar', async () => {
    await page.getByRole('button', { name: 'Reiniciar progreso' }).click();
    const confirm = dialog().getByRole('button', { name: 'Borrar todo' });
    if (!(await confirm.isDisabled())) throw new Error('Se puede borrar sin confirmar');
    await dialog().getByRole('textbox').fill('reiniciar');
    if (!(await confirm.isDisabled())) throw new Error('Acepta una confirmación distinta');
    await dialog().getByRole('textbox').fill('REINICIAR');
    await shot('03-reset-confirm.png');
    await confirm.click();
    await page.waitForURL(/#\/awaken/);
    if ((await count('players')) !== 0 || (await count('xpTransactions')) !== 0) throw new Error('Quedaron datos tras reiniciar');
  });

  await step('restaurar la copia exportada devuelve exactamente lo exportado', async () => {
    await bootReady();
    await page.getByRole('button', { name: 'Restaurar una copia de seguridad' }).click();
    await dialog().getByLabel('Elegir archivo de copia').setInputFiles(exported);
    await dialog().getByRole('button', { name: 'Restaurar', exact: true }).click();
    await toast('Copia restaurada').waitFor();
    await closeOverlayIfAny();
    const data = JSON.parse(fs.readFileSync(exported, 'utf8')).data;
    for (const store of ['quests', 'evidence', 'evaluations', 'xpTransactions', 'dailyLogs', 'achievements', 'systemMessages']) {
      if ((await count(store)) !== data[store].length) throw new Error(`${store}: ${await count(store)} ≠ ${data[store].length}`);
    }
  });

  await step('importar reemplazando datos pide confirmación y deja THE SYSTEM en modo local', async () => {
    await page.goto(BASE + '#/profile');
    await page.getByRole('button', { name: 'Importar copia' }).click();
    await dialog().getByLabel('Elegir archivo de copia').setInputFiles(WITH_PROXY);
    await dialog().getByText(/se importará en modo local/).waitFor();
    const replace = dialog().getByRole('button', { name: 'Reemplazar', exact: true });
    if (!(await replace.isDisabled())) throw new Error('Se puede reemplazar sin confirmar');
    await dialog().getByLabel('Entiendo que mis datos actuales se reemplazarán').check();
    await shot('04-replace-confirm.png', true);
    await replace.click();
    await toast('Copia restaurada').waitFor();
    await closeOverlayIfAny();
    await page.goto(BASE + '#/profile');
    await page.getByText(/Estado actual:\s*modo local/).waitFor();
  });

  await step('360 px: PROFILE con el panel de datos sin desbordamiento', async () => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(BASE + '#/profile');
    await page.getByRole('heading', { name: 'Datos y copia de seguridad' }).scrollIntoViewIfNeeded();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 0) throw new Error(`Desborda ${overflow}px`);
    await shot('05-data-panel-360.png');
  });

  console.log('Problemas de consola:', problems.length ? '\n' + problems.join('\n') : 'ninguno');
  await browser.close();
  if (problems.length) process.exit(1);
})();
