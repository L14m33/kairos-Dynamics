// Recorrido e2e: misiones (objetivo → misión → evidencia → evaluación → XP → nivel → HOME → persistencia).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(__dirname, '..', 'output', 'quests');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';
const IMG = path.join(OUT, 'evidence-source.png');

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
  const closeOverlayIfAny = async () => {
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(500);
      const cont = page.getByRole('dialog').getByRole('button', { name: 'Continuar' });
      if (await cont.count()) { await cont.first().click(); await page.waitForTimeout(400); } else break;
    }
  };
  const totalXp = async () => {
    await page.goto(BASE + '#/');
    const t = await page.locator('text=/XP total/').first().textContent();
    return Number(t.replace(/[^0-9]/g, ''));
  };
  const req = (name, scope = page) => scope.getByLabel(new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( \\*)?$'));
  const questId = () => page.url().match(/#\/quests\/([^/?]+)/)?.[1];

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

  await step('home shows no active quests but links to tutorial quests', async () => {
    await page.getByRole('heading', { name: 'Misiones activas' }).waitFor();
    await page.getByRole('link', { name: 'Ver disponibles (3)' }).waitFor({ timeout: 3000 });
    await page.getByRole('heading', { name: 'Misiones activas' }).scrollIntoViewIfNeeded();
    await shot('01-home-active-empty.png');
  });

  await step('board: tutorial quests available', async () => {
    await page.goto(BASE + '#/quests');
    await page.getByRole('heading', { name: 'Quests' }).waitFor();
    await page.getByRole('tab', { name: /Disponibles/ }).click();
    await page.getByText('Primer paso: tu mapa personal', { exact: false }).or(page.getByRole('link', { name: /tutorial|Primer/i })).first().waitFor({ timeout: 3000 }).catch(() => {});
    const cards = await page.locator('#quest-list a[href^="#/quests/"]').count();
    if (cards !== 3) throw new Error(`Esperaba 3 misiones disponibles, hay ${cards}`);
    await shot('02-board-available.png', true);
  });

  await step('create goal', async () => {
    await page.getByRole('tab', { name: /Objetivos/ }).click();
    await page.getByRole('link', { name: 'Nuevo objetivo' }).first().click();
    await page.getByRole('heading', { name: 'Nuevo objetivo' }).waitFor();
    await page.getByRole('button', { name: 'Crear objetivo' }).click();
    await page.getByRole('alert').first().waitFor();
    await req('Objetivo').fill('Leer ciencia divulgativa cada semana');
    await req('Descripción').fill('Quiero entender mejor la física y explicarla con mis palabras.');
    const grp = page.getByRole('group', { name: 'Skills del objetivo' });
    await grp.getByRole('button', { name: /INTELLIGENCE/ }).click();
    await grp.getByRole('button', { name: /CULTURE/ }).click();
    await shot('03-goal-editor.png', true);
    await page.getByRole('button', { name: 'Crear objetivo' }).click();
    await toast('[ NEW OBJECTIVE DETECTED ]').waitFor();
    await page.waitForURL(/#\/quests\/goals\/[^/]+$/);
    await page.getByRole('heading', { name: 'Leer ciencia divulgativa cada semana' }).waitFor();
    await shot('04-goal-detail.png', true);
  });

  let qid;
  await step('create manual quest from goal (validation first)', async () => {
    await page.getByRole('link', { name: 'Nueva misión' }).first().click();
    await page.getByRole('heading', { name: 'Nueva misión' }).waitFor();
    const goalSel = await page.getByLabel('Objetivo vinculado').inputValue();
    if (!goalSel) throw new Error('El objetivo no quedó preseleccionado');
    const skillSel = await req('Skill').inputValue();
    if (skillSel !== 'intelligence') throw new Error('Skill preseleccionada: ' + skillSel);
    await page.getByRole('button', { name: 'Crear misión' }).click();
    await page.getByText('Revisa los campos marcados en rojo.').waitFor();
    await req('Nombre').fill('Resumen: el origen del universo');
    await req('Objetivo').fill('Explicar con mis palabras el Big Bang tras leer el capítulo 1.');
    await req('Descripción').fill('Lectura: capítulo 1 del libro de divulgación elegido.');
    await page.getByRole('radio', { name: /Dificultad B/ }).click();
    await req('Tiempo estimado (minutos)').fill('60');
    await req('Criterio 1').fill('El resumen explica las ideas principales con mis palabras');
    await page.getByRole('button', { name: 'Añadir criterio' }).click();
    await req('Criterio 2').fill('Incluye un ejemplo o analogía propia');
    await req('Qué debe mostrar').first().fill('Resumen escrito del capítulo');
    // B exige dos evidencias: el panel lo avisa
    await page.getByText(/al menos 2/).first().waitFor();
    await page.getByRole('button', { name: 'Añadir evidencia' }).click();
    await page.getByLabel('Evidencia 2: tipo').selectOption('link');
    await req('Qué debe mostrar').nth(1).fill('Enlace a la fuente consultada');
    await page.getByRole('button', { name: 'Añadir evidencia' }).click();
    await page.getByLabel('Evidencia 3: tipo').selectOption('image');
    await req('Qué debe mostrar').nth(2).fill('Foto de mis notas a mano');
    await page.getByRole('button', { name: 'Añadir evidencia' }).click();
    await page.getByLabel('Evidencia 4: tipo').selectOption('log');
    await req('Qué debe mostrar').nth(3).fill('Registro de la sesión de lectura');
    const xpText = await page.locator('p[aria-live="polite"]').filter({ hasText: 'XP' }).first().textContent();
    console.log('     XP potencial mostrada:', xpText.trim());
    await shot('05-quest-editor-full.png', true);
    await page.getByRole('button', { name: 'Crear misión' }).click();
    await toast('Misión creada').waitFor();
    await closeOverlayIfAny();
    await page.waitForURL(/#\/quests\/[^/]+$/);
    qid = questId();
    await page.getByText('Paso 2 de 6').waitFor();
    await shot('06-quest-detail-accepted.png', true);
  });

  await step('evidence: text with min chars', async () => {
    await page.getByRole('button', { name: 'Añadir evidencia' }).nth(0).click();
    await dialog().getByLabel('Contenido').fill('Muy corto.');
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await dialog().getByText(/al menos 100 caracteres/).first().waitFor();
    await dialog().getByLabel('Contenido').fill('El universo comenzó hace unos 13 800 millones de años en un estado muy caliente y denso. Desde entonces se expande y se enfría; las galaxias se alejan unas de otras, como puntos en un globo que se infla.');
    await shot('07-evidence-text.png');
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await toast('Evidencia añadida').waitFor();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.getByText('Paso 3 de 6').waitFor(); // auto-start: EN CURSO
  });

  await step('evidence: link rejects javascript:', async () => {
    await page.getByRole('button', { name: 'Añadir evidencia' }).nth(1).click();
    await req('Enlace', dialog()).fill('javascript:alert(1)');
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await dialog().getByRole('alert').first().waitFor();
    await req('Enlace', dialog()).fill('https://es.wikipedia.org/wiki/Big_Bang');
    await dialog().getByLabel('Qué muestra (opcional)').fill('Artículo de referencia');
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await toast('Evidencia añadida').waitFor();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });

  await step('evidence: image upload is compressed locally', async () => {
    await page.screenshot({ path: IMG, clip: { x: 0, y: 0, width: 300, height: 200 } });
    await page.getByRole('button', { name: 'Añadir evidencia' }).nth(2).click();
    await dialog().getByLabel('Elegir imagen').setInputFiles(IMG);
    await dialog().locator('img').first().waitFor();
    await dialog().getByLabel('Descripción (opcional)').fill('Mis notas del capítulo');
    await shot('08-evidence-image.png');
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await toast('Evidencia añadida').waitFor();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });

  await step('evidence: log via Registrar y vincular', async () => {
    const before = await page.getByRole('button', { name: 'Entregar para evaluación' }).isDisabled();
    if (!before) throw new Error('Entregar debería estar deshabilitado sin el registro');
    await page.getByRole('button', { name: 'Registrar y vincular' }).click();
    await dialog().getByLabel('Tema estudiado').fill('Capítulo 1: el origen del universo');
    await dialog().getByLabel('Tiempo de estudio (min)').fill('60');
    await dialog().getByLabel('Conceptos aprendidos').fill('La radiación de fondo de microondas es el eco térmico del universo temprano.');
    await page.getByRole('button', { name: 'Guardar · +10 XP' }).click();
    await toast('Registro vinculado como evidencia').waitFor({ timeout: 5000 });
    await closeOverlayIfAny();
    await page.getByText('Tienes toda la evidencia. Entrega la misión para evaluarla.').waitFor();
    await shot('09-detail-all-evidence.png', true);
  });

  await step('remove + re-add evidence keeps rules', async () => {
    // Quitar el enlace y comprobar que bloquea la entrega
    await page.getByRole('button', { name: 'Quitar evidencia' }).nth(1).click();
    await page.getByRole('dialog', { name: '¿Quitar esta evidencia?' }).getByRole('button', { name: 'Quitar' }).click();
    await toast('Evidencia quitada').waitFor();
    await page.getByText(/Faltan 1 requisito|Falta evidencia/).first().waitFor();
    await page.getByRole('button', { name: 'Añadir evidencia' }).nth(1).click();
    await req('Enlace', dialog()).fill('https://es.wikipedia.org/wiki/Big_Bang');
    await dialog().getByRole('button', { name: 'Añadir evidencia' }).click();
    await toast('Evidencia añadida').waitFor();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.getByText('Tienes toda la evidencia. Entrega la misión para evaluarla.').waitFor();
  });

  let xpBeforeEval;
  await step('submit -> evaluate (rubric) -> pass', async () => {
    await page.getByRole('button', { name: 'Entregar para evaluación' }).click();
    await page.waitForURL(/\/evaluate$/);
    await page.getByRole('heading', { name: 'Rúbrica' }).waitFor();
    await page.getByText('Tu evidencia').waitFor();
    await page.getByRole('button', { name: 'Enviar evaluación' }).click();
    await page.getByText(/Valora el criterio 1/).waitFor();
    await page.getByRole('radiogroup', { name: 'Valoración del criterio 1' }).getByRole('radio', { name: 'Cumplido', exact: true }).click();
    await page.getByRole('radiogroup', { name: 'Valoración del criterio 2' }).getByRole('radio', { name: 'Parcial' }).click();
    await page.getByLabel('Comentario sobre tu entrega (opcional)').fill('Me costó la parte de la inflación cósmica.');
    await shot('10-evaluate-rubric.png', true);
    await page.getByRole('button', { name: 'Enviar evaluación' }).click();
    await page.getByText('[ QUEST COMPLETED ]').first().waitFor();
    await shot('11-evaluate-result-overlay.png');
    await closeOverlayIfAny();
    await shot('12-evaluate-result.png', true);
  });

  await step('quest is completed; evaluate URL refuses re-evaluation', async () => {
    await page.goto(BASE + `#/quests/${qid}`);
    await page.getByText('Paso 6 de 6').waitFor();
    await page.getByText(/Completada con \d+\/100 · \+\d+ XP/).waitFor();
    if (await page.getByRole('button', { name: 'Entregar para evaluación' }).count()) throw new Error('Sigue habiendo botón de entrega');
    await shot('13-detail-completed.png', true);
    await page.goto(BASE + `#/quests/${qid}/evaluate`);
    await page.getByText('Esta misión no está entregada').waitFor();
  });

  await step('home reflects XP, level and recent activity; persistence after reload', async () => {
    xpBeforeEval = await totalXp();
    console.log('     XP total tras completar:', xpBeforeEval);
    if (xpBeforeEval <= 10) throw new Error('La XP de la misión no llegó a HOME');
    await shot('14-home-after-quest.png', true);
    await page.reload();
    await page.locator('text=/XP total/').first().waitFor();
    const again = Number((await page.locator('text=/XP total/').first().textContent()).replace(/[^0-9]/g, ''));
    if (again !== xpBeforeEval) throw new Error(`Tras recargar la XP cambió: ${again} vs ${xpBeforeEval}`);
  });

  await step('profile/history: XP ledger has quest reward once', async () => {
    const n = await page.evaluate(async (id) => {
      const open = indexedDB.open('life-rpg');
      const db = await new Promise((res, rej) => { open.onsuccess = () => res(open.result); open.onerror = () => rej(open.error); });
      const tx = db.transaction('xpTransactions', 'readonly');
      const all = await new Promise((res) => { const r = tx.objectStore('xpTransactions').getAll(); r.onsuccess = () => res(r.result); });
      db.close();
      return all.filter((t) => t.questId === id).length;
    }, qid);
    if (n !== 1) throw new Error(`Esperaba 1 transacción de XP para la misión, hay ${n}`);
  });

  await step('tutorial exam: accept -> answer -> check -> rubric -> result', async () => {
    await page.goto(BASE + '#/quests/tutorial-first-exam');
    await page.getByRole('button', { name: 'Aceptar misión' }).click();
    await toast('Misión aceptada').first().waitFor();
    await closeOverlayIfAny();
    await page.getByRole('button', { name: 'Presentar examen' }).click();
    await page.waitForURL(/\/evaluate$/);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByText('Responde la pregunta 1 antes de continuar.').waitFor();
    await page.getByRole('radio', { name: '1969' }).check();
    await page.getByRole('radio', { name: 'Júpiter' }).check();
    await page.getByRole('group', { name: /Pregunta 3/ }).getByRole('radio', { name: 'Verdadero' }).check().catch(async () => {
      await page.getByRole('radio', { name: 'Verdadero' }).nth(0).check();
    });
    await page.getByRole('group', { name: /Pregunta 4/ }).getByRole('radio', { name: 'Falso' }).check().catch(async () => {
      await page.getByRole('radio', { name: 'Falso' }).nth(1).check();
    });
    await page.getByLabel('Tu respuesta').fill('Porque el eje de la Tierra está inclinado, y eso cambia el ángulo de la luz solar y las horas de luz a lo largo del año. No es por la distancia al Sol.');
    await shot('15-exam-questions.png', true);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByText('Puntos clave', { exact: true }).waitFor();
    for (const k of ['El eje de rotación de la Tierra está inclinado', 'Cambia el ángulo con que llega la luz del Sol y las horas de luz', 'No se debe a la distancia entre la Tierra y el Sol']) {
      await page.getByLabel(k).check();
    }
    await shot('16-exam-check.png', true);
    await page.getByRole('button', { name: 'Continuar a la rúbrica' }).click();
    await page.getByRole('radiogroup', { name: 'Valoración del criterio 1' }).getByRole('radio', { name: 'Cumplido', exact: true }).click();
    await page.getByRole('button', { name: 'Enviar evaluación' }).click();
    await page.getByText('[ QUEST COMPLETED ]').first().waitFor();
    await closeOverlayIfAny();
    await shot('17-exam-result.png', true);
  });

  await step('reject with reason -> reconsider -> edit -> archive -> restore', async () => {
    await page.goto(BASE + '#/quests/tutorial-first-step');
    await page.getByRole('button', { name: 'Rechazar' }).click();
    await dialog().getByLabel('Motivo (opcional)').fill('Ahora no tengo tiempo');
    await dialog().getByRole('button', { name: 'Rechazar' }).click();
    await toast('Misión rechazada').first().waitFor();
    await page.getByText('Rechazada: «Ahora no tengo tiempo».').waitFor();
    await shot('18-rejected.png');
    await page.getByRole('button', { name: 'Reconsiderar' }).click();
    await toast('La misión vuelve a estar disponible.').first().waitFor();
    await page.getByRole('link', { name: 'Editar misión' }).click();
    await page.getByRole('heading', { name: 'Editar misión' }).waitFor();
    await req('Nombre').fill('Primer paso: mi mapa personal (editada)');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await toast('Misión actualizada').first().waitFor();
    await page.getByRole('heading', { name: 'Primer paso: mi mapa personal (editada)' }).waitFor();
    await page.getByRole('button', { name: 'Archivar' }).click();
    await page.getByRole('dialog', { name: '¿Archivar la misión?' }).getByRole('button', { name: 'Archivar' }).click();
    await toast('Misión archivada.').first().waitFor();
    await page.getByText(/Archivada \(estaba disponible\)/i).waitFor();
    await page.getByRole('button', { name: 'Restaurar' }).click();
    await toast('Misión restaurada.').first().waitFor();
    await page.getByRole('button', { name: 'Aceptar misión' }).waitFor();
  });

  await step('fail evaluation -> retry needs new evidence; pause/resume', async () => {
    await page.goto(BASE + '#/quests/tutorial-first-log');
    await page.getByRole('button', { name: 'Aceptar misión' }).click();
    await toast('Misión aceptada').first().waitFor();
    await closeOverlayIfAny();
    // Pausa y reanudación (sin evidencia todavía)
    await page.getByRole('button', { name: 'Empezar misión' }).click();
    await toast('Misión en curso.').first().waitFor();
    await page.getByRole('button', { name: 'Pausar' }).click();
    await toast('Misión en pausa').first().waitFor();
    await page.getByText('retómala cuando quieras', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Retomar misión' }).click();
    await toast('Misión en curso.').first().waitFor();
    // Primera entrega con un registro nuevo (la XP del diario de hoy ya se ganó: se guarda sin XP)
    await page.getByRole('button', { name: 'Registrar y vincular' }).click();
    await dialog().getByLabel('Tema estudiado').fill('Repaso rápido');
    await dialog().getByLabel('Conceptos aprendidos').fill('Poco.');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await toast('Registro vinculado como evidencia').waitFor({ timeout: 5000 });
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Entregar para evaluación' }).click();
    await page.waitForURL(/\/evaluate$/);
    for (const i of [1, 2, 3]) {
      await page.getByRole('radiogroup', { name: `Valoración del criterio ${i}` }).getByRole('radio', { name: 'No cumplido', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Enviar evaluación' }).click();
    await page.getByText('[ EVALUATION RESULT ]').first().waitFor();
    if (await page.getByText(/\+\d+ XP/).count()) throw new Error('Una evaluación suspendida mostró XP');
    await shot('27-eval-failed.png', true);
    await page.goto(BASE + '#/quests/tutorial-first-log');
    await page.getByText(/Última evaluación: \d+\/100, no superada/).waitFor();
    const disabled = await page.getByRole('button', { name: 'Entregar para evaluación' }).isDisabled();
    if (!disabled) throw new Error('Se podía reentregar la misma evidencia ya evaluada');
    await shot('28-retry-blocked.png', true);
    // Evidencia nueva -> se puede volver a entregar
    await page.getByRole('button', { name: 'Registrar y vincular' }).click();
    await dialog().getByLabel('Tema estudiado').fill('Fotosíntesis: fase luminosa y fase oscura');
    await dialog().getByLabel('Tiempo de estudio (min)').fill('40');
    await dialog().getByLabel('Conceptos aprendidos').fill('En la fase luminosa la clorofila capta luz y produce ATP; en la oscura se fija el CO2.');
    await dialog().getByLabel('Reflexión personal').fill('Dibujar el esquema me ayudó más que releer.');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await toast('Registro vinculado como evidencia').first().waitFor({ timeout: 5000 });
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Entregar para evaluación' }).waitFor();
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Entregar para evaluación'));
      return b && !b.disabled;
    }, null, { timeout: 5000 });
    await page.getByRole('button', { name: 'Entregar para evaluación' }).click();
    await page.waitForURL(/\/evaluate$/);
    for (const i of [1, 2, 3]) {
      await page.getByRole('radiogroup', { name: `Valoración del criterio ${i}` }).getByRole('radio', { name: 'Cumplido', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Enviar evaluación' }).click();
    await page.getByText('[ QUEST COMPLETED ]').first().waitFor();
    await closeOverlayIfAny();
    await page.goto(BASE + '#/quests/tutorial-first-log');
    await page.getByText('NOT PASSED', { exact: false }).first().waitFor();
    await page.getByText(/PASSED · 100\/100/).first().waitFor();
    await shot('29-retry-passed.png', true);
  });

  await step('board tabs + category filter', async () => {
    await page.goto(BASE + '#/quests?status=completed');
    await page.getByRole('tab', { name: /Completadas/, selected: true }).waitFor();
    await page.locator('#quest-list a[href^="#/quests/"]').first().waitFor();
    await page.waitForTimeout(400);
    const done = await page.locator('#quest-list a[href^="#/quests/"]').count();
    if (done !== 3) throw new Error(`Esperaba 3 completadas, hay ${done}`);
    await shot('19-board-completed.png', true);
    await page.goto(BASE + '#/quests?status=available');
    await page.getByRole('radio', { name: /^EXAM/ }).click().catch(() => {});
    await page.waitForTimeout(300);
    await shot('20-board-available-filter.png', true);
  });

  await step('insights: add suggestion to board and customize another', async () => {
    await page.goto(BASE + '#/skills/technology?tab=insights');
    await page.getByRole('button', { name: 'Añadir al tablero' }).first().waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Añadir al tablero' }).first().click();
    await toast('[ QUEST GENERATED ]').waitFor();
    await page.getByText('Ya está en tu tablero').first().waitFor();
    await shot('21-insights-added.png', true);
    await page.getByRole('button', { name: 'Personalizar' }).first().click();
    await page.getByRole('heading', { name: 'Nueva misión' }).waitFor();
    await page.getByText('Propuesta de THE SYSTEM (modo local)', { exact: false }).waitFor();
    const title = await req('Nombre').inputValue();
    if (!title) throw new Error('La propuesta no rellenó el nombre');
    await shot('22-editor-from-draft.png', true);
    await page.getByRole('button', { name: 'Crear misión' }).click();
    await toast('Misión creada').waitFor();
    await closeOverlayIfAny();
    await page.getByText(/Propuesta local de THE SYSTEM|THE SYSTEM \(local\)|modo local/i).first().waitFor();
  });

  await step('mobile 360px screens', async () => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(BASE + '#/quests');
    await page.waitForTimeout(500);
    await shot('23-m360-board.png', true);
    await page.goto(BASE + `#/quests/${qid}`);
    await page.waitForTimeout(500);
    await shot('24-m360-detail.png', true);
    await page.goto(BASE + '#/quests/new');
    await page.waitForTimeout(500);
    await shot('25-m360-editor.png', true);
    await page.goto(BASE + '#/');
    await page.waitForTimeout(500);
    await shot('26-m360-home.png', true);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (overflow) throw new Error('Desbordamiento horizontal en 360px');
  });

  console.log('\nProblemas de consola:', problems.length ? '\n' + problems.join('\n') : 'ninguno');
  await browser.close();
  // Un error o aviso inesperado en consola también es un fallo.
  if (problems.length) process.exit(1);
})();
