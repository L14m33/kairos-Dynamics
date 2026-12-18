// Recorrido e2e: informe semanal automático al arrancar, una sola vez por semana.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  await page.goto(BASE);
  await page.waitForURL(/#\/awaken/);
  await page.waitForFunction(() => !document.querySelector('button[disabled]'), null, { timeout: 8000 });
  await page.getByRole('button', { name: 'Aceptar el despertar' }).click();
  await page.getByLabel('Nombre de jugador').fill('Ari');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Despertar' }).click();
  await page.getByRole('dialog').getByText('AWAKENING COMPLETE').waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  // Simula que el jugador despertó hace 20 días (raw IndexedDB, sin tocar la app).
  const dbName = 'life-rpg';
  await page.evaluate(async (name) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open(name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const tx = db.transaction(['players', 'settings'], 'readwrite');
    const players = tx.objectStore('players');
    const settings = tx.objectStore('settings');
    const p = await new Promise((res) => { const r = players.get('player'); r.onsuccess = () => res(r.result); });
    p.createdAt = new Date(Date.now() - 20 * 86400000).toISOString();
    players.put(p);
    const s = await new Promise((res) => { const r = settings.get('settings'); r.onsuccess = () => res(r.result); });
    delete s.lastWeeklyReportWeek;
    settings.put(s);
    await new Promise((res) => { tx.oncomplete = res; });
    db.close();
  }, dbName);
  await page.reload();
  await page.goto(BASE + '#/system');
  await page.getByText('[ WEEKLY REPORT AVAILABLE ]').first().waitFor({ timeout: 8000 });
  const n1 = await page.getByText('[ WEEKLY REPORT AVAILABLE ]').count();
  await page.reload();
  await page.waitForTimeout(1500);
  const n2 = await page.getByText('[ WEEKLY REPORT AVAILABLE ]').count();
  console.log('informes automáticos tras 1.ª carga:', n1, '· tras recargar:', n2);
  if (n1 !== 1 || n2 !== 1) { console.log('FAIL: debe generarse una sola vez por semana'); process.exit(1); }
  console.log('OK   auto weekly report once per week');
  console.log('Problemas de consola:', problems.length ? '\n' + problems.join('\n') : 'ninguno');
  await browser.close();
  // Un error o aviso inesperado en consola también es un fallo.
  if (problems.length) process.exit(1);
})();
