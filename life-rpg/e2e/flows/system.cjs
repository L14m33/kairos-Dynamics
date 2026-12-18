// Recorrido e2e: THE SYSTEM (modo local, objetivos → misiones, informes, exámenes, proxy remoto con respaldo local).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(__dirname, '..', 'output', 'system');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (!['error', 'warning'].includes(m.type())) return;
    // Esperado: el proxy de prueba (127.0.0.1:9) no existe.
    if (/ERR_CONNECTION_REFUSED|127\.0\.0\.1:9/.test(m.text() + JSON.stringify(m.location()))) return;
    problems.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  const shot = (name, full = false) => page.screenshot({ path: path.join(OUT, name), fullPage: full });
  const step = async (label, fn) => {
    try {
      await fn();
      console.log('OK  ', label);
    } catch (e) {
      console.log('FAIL', label, '-', e.message.split('\n')[0]);
      await shot(`fail-${label.replace(/\W+/g, '_')}.png`, true).catch(() => {});
      console.log(problems.join('\n'));
      await browser.close();
      process.exit(1);
    }
  };
  const closeOverlayIfAny = async () => {
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(500);
      const cont = page.getByRole('dialog').getByRole('button', { name: 'Continuar' });
      if (await cont.count()) {
        await cont.first().click();
        await page.waitForTimeout(400);
      } else break;
    }
  };
  const messages = () => page.locator('[role="log"] > ol > li');
  const lastMessage = () => messages().last();
  const composer = () => page.getByLabel('Mensaje para THE SYSTEM');
  const lastId = () => lastMessage().getAttribute('data-message-id');
  // El canal muestra los 30 últimos mensajes: se espera por identificador, no por cantidad.
  const waitReplies = (id, n = 2) =>
    page.waitForFunction(
      ([prev, needed]) => {
        const items = [...document.querySelectorAll('[role="log"] > ol > li')];
        const i = items.findIndex((li) => li.dataset.messageId === prev);
        return i !== -1 && items.length - 1 - i >= needed;
      },
      [id, n],
      { timeout: 15000 },
    );
  const send = async (text) => {
    const before = await lastId();
    await composer().fill(text);
    await composer().press('Enter');
    // Mensaje del jugador + respuesta de THE SYSTEM.
    await waitReplies(before);
  };
  const chip = (name) => page.getByRole('toolbar', { name: 'Accesos rápidos de THE SYSTEM' }).getByRole('button', { name });
  const runChip = async (name) => {
    const before = await lastId();
    await chip(name).click();
    await waitReplies(before);
  };
  const bannerOfLast = async () => (await lastMessage().locator('.system-banner').first().textContent())?.trim();

  await step('awaken', async () => {
    await page.goto(BASE);
    await page.waitForURL(/#\/awaken/);
    await page.waitForFunction(() => !document.querySelector('button[disabled]'), null, { timeout: 8000 });
    await page.getByRole('button', { name: 'Aceptar el despertar' }).click();
    await page.getByLabel('Nombre de jugador').fill('Kai');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Despertar' }).click();
    await page.getByRole('dialog').getByText('AWAKENING COMPLETE').waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });

  await step('home badge says local mode', async () => {
    await page.getByText('Modo local', { exact: true }).first().waitFor();
  });

  await step('system channel opens in local mode', async () => {
    await page.getByRole('link', { name: /The System/ }).first().click();
    await page.waitForURL(/#\/system/);
    await page.getByRole('heading', { name: 'The System' }).waitFor();
    await page.getByLabel('THE SYSTEM en modo local').waitFor();
    await lastMessage().waitFor();
    const banner = await bannerOfLast();
    if (!/SYSTEM ONLINE/.test(banner)) throw new Error(`Primer mensaje inesperado: ${banner}`);
    await shot('01-system-empty.png');
  });

  await step('goal B2 → proposal (INTELLIGENCE + CULTURE)', async () => {
    await send('Quiero mejorar mi inglés y alcanzar un nivel B2.');
    await lastMessage().getByText('[ NEW OBJECTIVE DETECTED ]').waitFor();
    const card = lastMessage();
    await card.getByText('Pendiente', { exact: true }).waitFor();
    const skills = await card.getByRole('list', { name: 'Skills del objetivo' }).textContent();
    if (!/INTELLIGENCE/.test(skills) || !/CULTURE/.test(skills)) throw new Error(`Skills del plan: ${skills}`);
    const boxes = await card.getByRole('checkbox').count();
    if (boxes < 5) throw new Error(`El plan B2 debería tener varias misiones; tiene ${boxes}`);
    const footer = await card.locator('footer').textContent();
    if (!/MODO LOCAL/.test(footer)) throw new Error(`Pie sin procedencia local: ${footer}`);
    await shot('02-proposal.png');
    await shot('02b-proposal-full.png', true);
  });

  let planned = 0;
  await step('revise: solo tengo 15 minutos', async () => {
    await send('solo tengo 15 minutos al día');
    await lastMessage().getByText('[ PLAN UPDATED ]').waitFor();
    const all = await messages().count();
    // El plan anterior queda marcado como reemplazado.
    await page.getByText('Reemplazado', { exact: true }).first().waitFor();
    const text = await lastMessage().textContent();
    if (!/15 min/.test(text)) throw new Error('El plan revisado no refleja 15 minutos');
    planned = await lastMessage().getByRole('checkbox').count();
    console.log('     mensajes:', all, '· misiones en el plan revisado:', planned);
  });

  let skipped = '';
  await step('uncheck one quest and accept', async () => {
    const card = lastMessage();
    const boxes = card.getByRole('checkbox');
    const target = boxes.nth(planned - 2); // una de las finales (no activa al aceptar)
    skipped = ((await target.getAttribute('aria-label')) || '').replace(/^Incluir «|»$/g, '');
    await target.uncheck();
    await card.getByText(`${planned - 1} misiones`, { exact: false }).waitFor();
    await card.getByRole('button', { name: 'Aceptar plan' }).click();
    await page.getByText('[ QUEST GENERATED ]').first().waitFor({ timeout: 5000 });
    await closeOverlayIfAny();
    await page.getByRole('link', { name: 'Ver objetivo' }).last().waitFor();
    await page.getByText('Aceptado', { exact: true }).last().waitFor();
    console.log('     sin incluir:', skipped);
    await shot('03-accepted.png');
  });

  await step('board shows the accepted quests (not the skipped one)', async () => {
    await page.goto(BASE + '#/quests');
    await page.getByRole('heading', { name: 'Quests' }).waitFor();
    await page.waitForTimeout(400);
    const titles = [];
    for (const tab of [/Activas/, /Disponibles/]) {
      await page.getByRole('tab', { name: tab }).click();
      await page.waitForTimeout(300);
      titles.push(...(await page.locator('#quest-list a[href^="#/quests/"]').allTextContents()));
    }
    const joined = titles.join(' | ');
    if (!/diagn/i.test(joined)) throw new Error(`No aparece la misión de diagnóstico: ${joined.slice(0, 300)}`);
    if (skipped && joined.includes(skipped)) throw new Error(`La misión desmarcada «${skipped}» está en el tablero`);
    await page.getByRole('tab', { name: /Activas/ }).click();
    await shot('04-board.png', true);
  });

  await step('weekly report', async () => {
    await page.goto(BASE + '#/system');
    await composer().waitFor();
    await runChip('Informe semanal');
    await lastMessage().getByText('[ WEEKLY REPORT ]').waitFor();
    await lastMessage().getByText('XP', { exact: true }).first().waitFor();
    await shot('05-weekly.png');
  });

  await step('skill gaps', async () => {
    await runChip('Skills descuidadas');
    const banner = await bannerOfLast();
    if (!/SKILL GAPS DETECTED|ANALYSIS COMPLETE/.test(banner)) throw new Error(`Banner: ${banner}`);
    await shot('06-gaps.png');
  });

  await step('journal analysis', async () => {
    await runChip('Analizar diarios');
    const banner = await bannerOfLast();
    if (!/ANALYSIS COMPLETE/.test(banner)) throw new Error(`Banner: ${banner}`);
  });

  await step('exam: verified English bank', async () => {
    await chip('Crear examen').click();
    const sheet = page.getByRole('dialog', { name: 'Crear examen' });
    await sheet.waitFor();
    await page.waitForTimeout(500);
    await shot('07-exam-sheet.png');
    const before = await lastId();
    await sheet.locator('li', { hasText: /ingles/i }).first().getByRole('button', { name: 'Preparar' }).click();
    await sheet.waitFor({ state: 'detached' });
    await waitReplies(before);
    const examCard = page.locator(`[data-message-id="${await lastId()}"]`);
    await examCard.getByText('[ EXAM READY ]').waitFor();
    await examCard.getByText(/verificad/i).first().waitFor();
    await examCard.getByRole('button', { name: 'Añadir al tablero' }).click();
    await examCard.getByRole('link', { name: /Ya está en tu tablero/ }).waitFor();
    await lastMessage().getByText('[ QUEST GENERATED ]').waitFor();
    await shot('08-exam-ready.png');
  });

  await step('exam: recall without logs explains why', async () => {
    await chip('Crear examen').click();
    const sheet = page.getByRole('dialog', { name: 'Crear examen' });
    await sheet.getByRole('radio', { name: /CULTURE/ }).click();
    const before = await lastId();
    await sheet.getByRole('button', { name: /Crear repaso de CULTURE/ }).click();
    await waitReplies(before);
    const text = await lastMessage().textContent();
    if (!/registro/i.test(text)) throw new Error(`Respuesta del repaso: ${text.slice(0, 200)}`);
    if (/banco verificado/.test(text)) throw new Error('El repaso no debe decir que falta un banco');
  });

  await step('exam: free topic without bank is refused honestly', async () => {
    await chip('Crear examen').click();
    const sheet = page.getByRole('dialog', { name: 'Crear examen' });
    await sheet.getByLabel('Tema del examen').fill('astrofísica cuántica');
    const before = await lastId();
    await sheet.getByRole('button', { name: 'Pedir examen' }).click();
    await waitReplies(before);
    const text = await lastMessage().textContent();
    if (!/no invento preguntas/.test(text)) throw new Error(`Respuesta: ${text.slice(0, 220)}`);
  });

  await step('challenge sheet', async () => {
    await chip('Desafío práctico').click();
    const sheet = page.getByRole('dialog', { name: 'Desafío práctico' });
    await sheet.getByRole('radio', { name: /FINANCE/ }).click();
    const before = await lastId();
    await sheet.getByRole('button', { name: 'Proponer desafíos' }).click();
    await waitReplies(before);
    await lastMessage().getByText('[ CHALLENGE READY ]').waitFor();
  });

  await step('resources with safe external links', async () => {
    await chip('Recursos').click();
    const sheet = page.getByRole('dialog', { name: 'Recursos para aprender' });
    await sheet.getByLabel('Tema (opcional)').fill('inglés');
    const before = await lastId();
    await sheet.getByRole('button', { name: 'Ver recursos' }).click();
    await waitReplies(before);
    await lastMessage().getByText('[ RESOURCES ]').waitFor();
    const links = lastMessage().locator('a[target="_blank"]');
    const n = await links.count();
    if (!n) throw new Error('Sin enlaces externos');
    for (let i = 0; i < n; i++) {
      const rel = await links.nth(i).getAttribute('rel');
      if (!/noopener/.test(rel || '') || !/noreferrer/.test(rel || '')) throw new Error(`rel inseguro: ${rel}`);
    }
    await shot('09-resources.png');
  });

  await step('goals list', async () => {
    await runChip('Mis objetivos');
    await lastMessage().getByText(/ingl[eé]s/i).first().waitFor();
  });

  await step('help example fills the composer', async () => {
    await runChip('Ayuda');
    await lastMessage().getByRole('button').first().waitFor();
    const example = lastMessage().getByRole('button', { name: /^«/ }).first();
    await example.click();
    const value = await composer().inputValue();
    if (!value.trim()) throw new Error('El ejemplo no rellenó el compositor');
    await composer().fill('');
    await shot('10-help.png');
  });

  await step('free chat in local mode does not pretend', async () => {
    await send('¿Qué opinas de la vida?');
    const text = await lastMessage().textContent();
    if (!/no voy a fingir|modo local/i.test(text)) throw new Error(`Respuesta: ${text.slice(0, 200)}`);
  });

  await step('composer sits above the nav hexagon', async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    const box = await composer().boundingBox();
    const hex = await page.getByRole('link', { name: /^The System/ }).last().boundingBox();
    if (!box || !hex) throw new Error('Sin cajas');
    if (box.y + box.height > hex.y - 2) throw new Error(`El compositor (${box.y + box.height}) se solapa con el hexágono (${hex.y})`);
    // El último mensaje queda visible por encima del compositor.
    const last = await lastMessage().boundingBox();
    const panelTop = await page.getByRole('toolbar', { name: 'Accesos rápidos de THE SYSTEM' }).boundingBox();
    if (last.y + last.height > panelTop.y) throw new Error('El último mensaje queda tapado por el compositor');
    await shot('11-bottom.png');
  });

  await step('settings: secret URL rejected, unreachable proxy saved', async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: /Configurar THE SYSTEM/ }).click();
    await page.waitForURL(/#\/profile/);
    const panel = page.locator('#system-settings');
    await panel.waitFor();
    await page.waitForTimeout(500);
    const top = (await panel.boundingBox()).y;
    if (top < -5 || top > 200) throw new Error(`El panel no quedó a la vista (y=${top})`);
    await panel.getByRole('radio', { name: 'Proxy de IA propio' }).click();
    await panel.getByText('Nunca pegues una API key aquí.').waitFor();
    const url = panel.getByLabel('URL de tu proxy');
    await url.fill('https://proxy.example.com/run?api_key=123');
    await url.blur();
    await panel.getByText(/parece contener una clave/).waitFor();
    await panel.getByRole('button', { name: 'Guardar configuración' }).click();
    await page.waitForTimeout(300);
    await shot('12-settings-secret.png');
    await url.fill('https://127.0.0.1:9/life-rpg');
    await panel.getByRole('button', { name: 'Probar conexión' }).click();
    await panel.getByText(/La prueba falló: no se pudo conectar con el proxy/).waitFor({ timeout: 10000 });
    await panel.getByRole('button', { name: 'Guardar configuración' }).click();
    await page.getByRole('status').getByText('Proxy de IA guardado').waitFor();
    await panel.getByText(/proxy remoto · 127\.0\.0\.1:9/).waitFor();
    await shot('13-settings-remote.png');
  });

  await step('remote down → local fallback, clearly labelled', async () => {
    await page.goto(BASE + '#/system');
    await page.getByRole('button', { name: /IA remota\. Configurar/ }).waitFor();
    await send('Quiero aprender a programar en Python para automatizar tareas');
    const msg = lastMessage();
    await msg.getByText(/No se pudo usar el proveedor remoto/).waitFor();
    const footer = await msg.locator('footer').textContent();
    if (!/MODO LOCAL/.test(footer)) throw new Error(`Pie: ${footer}`);
    if (/IA remota/.test(footer)) throw new Error('Una respuesta local se presenta como IA');
    await msg.getByText('[ NEW OBJECTIVE DETECTED ]').waitFor();
    await shot('14-fallback.png');
  });

  await step('back to local mode', async () => {
    await page.goto(BASE + '#/profile');
    const panel = page.locator('#system-settings');
    await panel.getByRole('radio', { name: 'Modo local' }).click();
    await panel.getByRole('button', { name: 'Guardar configuración' }).click();
    await page.getByRole('status').getByText('THE SYSTEM en modo local').waitFor();
  });

  await step('persistence after reload', async () => {
    await page.goto(BASE + '#/system');
    await page.reload();
    await lastMessage().waitFor();
    const count = await messages().count();
    if (count < 20) throw new Error(`Tras recargar hay ${count} mensajes`);
    await page.getByText('Aceptado', { exact: true }).first().waitFor();
  });

  await step('mobile 360px: no overflow', async () => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(BASE + '#/system');
    await lastMessage().waitFor();
    await page.waitForTimeout(600);
    await shot('15-m360-system.png');
    let overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (overflow) throw new Error('Desbordamiento horizontal en THE SYSTEM a 360px');
    await chip('Crear examen').click();
    await page.getByRole('dialog', { name: 'Crear examen' }).waitFor();
    await page.waitForTimeout(400);
    await shot('16-m360-exam-sheet.png');
    await page.keyboard.press('Escape');
    await page.goto(BASE + '#/profile');
    await page.locator('#system-settings').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (overflow) throw new Error('Desbordamiento horizontal en Profile a 360px');
    await shot('17-m360-settings.png');
  });

  console.log('\nProblemas de consola:', problems.length ? '\n' + problems.join('\n') : 'ninguno');
  await browser.close();
  // Un error o aviso inesperado en consola también es un fallo.
  if (problems.length) process.exit(1);
})();
