// Recorrido e2e: Prueba de Rango D generada al arrancar, superarla (RANK UP) e historial de XP.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(__dirname, '..', 'output', 'ranks');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'output', 'fixtures', 'rank-d.json'), 'utf8')).data;
const REPORT =
  'Objetivo: escribir una guía breve de la historia de mi barrio para compartirla con mis vecinos. Día 1: busqué fuentes en la biblioteca y tomé notas. ' +
  'Día 2: entrevisté a dos vecinos mayores y ordené los hechos por épocas. Día 3: redacté la guía y la revisé con una amiga. Resultado: una guía de ' +
  'cuatro páginas. Aprendí a contrastar fuentes orales con documentos; el siguiente paso es añadir fotografías antiguas.';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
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
  const req = (name, scope = page) => scope.getByLabel(new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( \\*)?$'));
  const closeOverlayIfAny = async () => {
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(500);
      const btn = page.getByRole('dialog').getByRole('button', { name: /^(Continuar|Siguiente)$/ });
      if (await btn.count()) { await btn.first().click(); await page.waitForTimeout(400); } else break;
    }
  };
  const trialCount = () =>
    page.evaluate(async () => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('life-rpg'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const all = await new Promise((res) => { const r = db.transaction('quests').objectStore('quests').getAll(); r.onsuccess = () => res(r.result); });
      db.close();
      return all.filter((q) => q.rankTrial).length;
    });
  const ledgerRows = () => page.locator('section[aria-labelledby^="day-"] li').count();
  const focusedText = () => page.evaluate(() => document.activeElement?.textContent?.trim());

  await step('seed: estado real con los hitos del rango D (5 misiones, 7 días activos, nivel 4)', async () => {
    await page.goto(BASE);
    await page.waitForURL(/#\/awaken/);
    await page.waitForFunction(() => !document.querySelector('button[disabled]'), null, { timeout: 8000 });
    await page.evaluate(async (data) => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('life-rpg'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const names = Object.keys(data).filter((n) => db.objectStoreNames.contains(n));
      const tx = db.transaction(names, 'readwrite');
      for (const n of names) {
        const store = tx.objectStore(n);
        store.clear();
        for (const rec of data[n]) store.put(rec);
      }
      await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      db.close();
    }, FIXTURE);
  });

  await step('al arrancar: overlay con la Prueba de Rango D y trampa de foco con dos botones', async () => {
    await page.goto(BASE + '#/');
    await page.reload();
    const d = page.getByRole('dialog');
    await d.getByText('Prueba de Rango D').first().waitFor({ timeout: 8000 });
    await shot('01-boot-overlay.png');
    if ((await focusedText()) !== 'Continuar') throw new Error(`Foco inicial en «${await focusedText()}»`);
    await page.keyboard.press('Tab');
    if ((await focusedText()) !== 'Ver la prueba') throw new Error(`Tab llevó a «${await focusedText()}»`);
    await page.keyboard.press('Tab');
    if ((await focusedText()) !== 'Continuar') throw new Error('El foco escapó del diálogo');
    await page.keyboard.press('Shift+Tab');
    if ((await focusedText()) !== 'Ver la prueba') throw new Error('Shift+Tab no recorre hacia atrás');
    await page.keyboard.press('Enter');
    await page.waitForURL(/#\/quests\/rank-trial-d-1$/);
    await page.getByText('[ RANK TRIAL D ]').waitFor();
    await page.getByText(/superarla te asciende al rango D/).waitFor();
    await shot('02-trial-detail.png', true);
  });

  await step('THE SYSTEM la anuncia una sola vez; recargar no duplica prueba, aviso ni overlay', async () => {
    await page.goto(BASE + '#/system');
    await page.getByText('[ RANK TRIAL AVAILABLE ]').first().waitFor();
    await page.reload();
    await page.waitForTimeout(1500);
    const notices = await page.getByText('[ RANK TRIAL AVAILABLE ]').count();
    if (notices !== 1) throw new Error(`Avisos de prueba: ${notices}`);
    if ((await trialCount()) !== 1) throw new Error('Se creó más de una prueba');
    if (await page.getByRole('dialog').count()) throw new Error('El overlay se repitió al recargar');
  });

  await step('PROFILE: panel de rango con la prueba abierta y enlace a ella', async () => {
    await page.goto(BASE + '#/profile');
    await page.getByRole('link', { name: 'Ver y aceptar la prueba' }).waitFor();
    await page.getByText('Prueba de Rango D').first().waitFor();
    await shot('03-profile-rank-panel.png', true);
    await page.getByRole('link', { name: 'Ver y aceptar la prueba' }).click();
    await page.waitForURL(/rank-trial-d-1$/);
  });

  await step('aceptar la prueba y aportar la evidencia exigida (informe ≥300 + enlace)', async () => {
    await page.getByRole('button', { name: 'Aceptar misión' }).click();
    await page.getByText('Paso 2 de 6').waitFor();
    await page.getByRole('button', { name: 'Añadir evidencia' }).nth(0).click();
    await dialog().getByLabel('Contenido').fill('Informe corto.');
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await dialog().getByText(/al menos 300 caracteres/).first().waitFor();
    await dialog().getByLabel('Contenido').fill(REPORT);
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await toast('Evidencia añadida').waitFor();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Añadir evidencia' }).nth(1).click();
    await dialog().getByRole('radio', { name: /Enlace/ }).click();
    await dialog().getByRole('textbox', { name: /^Enlace/ }).fill('https://example.com/guia-del-barrio');
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await toast('Evidencia añadida').waitFor();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.getByText('Tienes toda la evidencia. Entrega la misión para evaluarla.').waitFor();
  });

  await step('entregar y evaluar con la rúbrica → RANK UP', async () => {
    await page.getByRole('button', { name: 'Entregar para evaluación' }).click();
    await page.waitForURL(/\/evaluate$/);
    await page.getByRole('heading', { name: 'Rúbrica' }).waitFor();
    for (let i = 1; i <= 4; i++) {
      await page.getByRole('radiogroup', { name: `Valoración del criterio ${i}` }).getByRole('radio', { name: 'Cumplido', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Enviar evaluación' }).click();
    await page.getByText('[ RANK UP ]').first().waitFor({ timeout: 8000 });
    await shot('04-rank-up.png');
    await closeOverlayIfAny();
  });

  await step('PROFILE refleja el rango D, la prueba superada y el siguiente objetivo (C)', async () => {
    await page.goto(BASE + '#/profile');
    await page.getByText(/^D · /).first().waitFor();
    await page.getByText('Pruebas superadas').waitFor();
    await page.getByRole('link', { name: /Rango D · Iniciado/ }).first().waitFor();
    await shot('05-profile-rank-d.png', true);
  });

  await step('Historial de XP: totales, días, filtros, vacío con filtros y enlaces', async () => {
    await page.getByRole('link', { name: 'Historial de XP' }).click();
    await page.waitForURL(/#\/profile\/history$/);
    await page.getByRole('heading', { name: 'Historial de XP' }).waitFor();
    const all = await ledgerRows();
    const expected = FIXTURE.xpTransactions.length + 1;
    if (all !== expected) throw new Error(`Filas: ${all}, esperadas ${expected}`);
    await page.getByRole('heading', { name: /Hoy/ }).waitFor();
    await shot('06-xp-history.png', true);
    await page.getByRole('group', { name: 'Filtrar por origen' }).getByRole('button', { name: 'Diario' }).click();
    const diary = await ledgerRows();
    const diaryExpected = FIXTURE.xpTransactions.filter((t) => t.sourceType === 'daily_log').length;
    if (diary !== diaryExpected) throw new Error(`Diario: ${diary}, esperadas ${diaryExpected}`);
    await page.getByRole('group', { name: 'Filtrar por skill' }).getByRole('button', { name: /FINANCE/ }).click();
    await page.getByText('Sin recompensas con estos filtros').waitFor();
    await page.getByRole('button', { name: 'Quitar filtros' }).click();
    if ((await ledgerRows()) !== expected) throw new Error('Quitar filtros no restauró la lista');
    await page.getByRole('link', { name: /Ensayo sobre la historia/ }).click();
    await page.waitForURL(/#\/quests\/[^/]+$/);
    await page.getByRole('heading', { name: /Ensayo sobre la historia/ }).waitFor();
  });

  await step('360 px: sin desbordamiento horizontal (historial, perfil, prueba)', async () => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const route of ['#/profile/history', '#/profile', '#/quests/rank-trial-d-1']) {
      await page.goto(BASE + route);
      await page.waitForTimeout(700);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 0) throw new Error(`${route} desborda ${overflow}px`);
    }
    await page.goto(BASE + '#/profile/history');
    await page.waitForTimeout(500);
    await shot('07-history-360.png', true);
  });

  console.log('Problemas de consola:', problems.length ? '\n' + problems.join('\n') : 'ninguno');
  await browser.close();
  if (problems.length) process.exit(1);
})();
