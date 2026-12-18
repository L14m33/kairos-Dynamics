// Recorrido e2e: THE SYSTEM en modo remoto contra el proxy de referencia (dist-proxy) en un navegador real.
// Comprueba CORS, la prueba de conexión, un plan que llega validado y etiquetado como IA, y que un rechazo del
// modelo vuelve a modo local diciéndolo. Solo la llamada a la API de Anthropic está simulada (no hay clave aquí):
// el cliente simulado vive en esta prueba, nunca en el proxy.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const OUT = path.join(__dirname, '..', 'output', 'remote');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';
const PROXY_BUNDLE = path.join(__dirname, '..', '..', 'dist-proxy', 'server.js');

const PLAN = {
  goal: {
    title: 'Fluidez en inglés (plan remoto)',
    description: 'Llegar a un B2 sólido con práctica diaria y exámenes periódicos.',
    skillIds: ['intelligence', 'social'],
    subSkills: [{ skillId: 'intelligence', name: 'Inglés' }],
    targetDays: 180,
  },
  summary: 'Exposición diaria, conversación semanal y un examen al final de cada fase.',
  phases: [
    { title: 'Diagnóstico', description: 'Saber desde dónde partes.' },
    { title: 'Base diaria', description: 'Crear el hábito.' },
  ],
  quests: [
    {
      title: 'Prueba de nivel con informe',
      description: 'Haz una prueba de nivel gratuita y apunta el resultado por destreza.',
      objective: 'Conocer tu nivel actual',
      skillId: 'intelligence',
      subSkillName: 'Inglés',
      category: 'main',
      difficulty: 'D',
      estimatedMinutes: 45,
      evaluationMethod: 'deliverable',
      criteria: [{ text: 'Resultado con nivel por destreza', weight: 2, required: true }],
      evidenceRequirements: [{ kind: 'text', description: 'Resultado y destreza más débil', minChars: 60 }],
      phase: 0,
    },
    {
      title: 'Conversación de 15 minutos',
      description: 'Habla en inglés con alguien o con un grupo de intercambio.',
      objective: 'Practicar la expresión oral',
      skillId: 'social',
      category: 'weekly',
      recurrence: 'weekly',
      difficulty: 'C',
      estimatedMinutes: 30,
      evaluationMethod: 'activity_log',
      criteria: [{ text: 'Conversación real de al menos 15 minutos', weight: 2, required: true }],
      evidenceRequirements: [{ kind: 'log', description: 'Con quién, de qué hablaste y qué te costó' }],
      phase: 1,
    },
  ],
  assumptions: ['Puedes dedicar unos 30 minutos al día.'],
  notes: [],
};

/** Sustituto de la API de Anthropic: responde según la tarea y registra lo que recibe. */
function scriptedClient(seen) {
  const reply = (body) => {
    const content = body.messages[0].content;
    const task = /^Tarea: (\w+)/.exec(content)[1];
    seen.push({ task, body });
    const message = (text, extra = {}) => ({
      id: 'msg_e2e', type: 'message', role: 'assistant', model: body.model,
      content: [{ type: 'text', text, citations: null }],
      stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, ...extra,
    });
    if (content.includes('PRUEBA DE RECHAZO')) return message('', { stop_reason: 'refusal', stop_details: { type: 'refusal', category: null, explanation: null } });
    if (task === 'plan_goal') return message(JSON.stringify(PLAN));
    if (task === 'chat') return message(JSON.stringify({ kind: 'text', text: 'Respuesta de prueba del modelo.' }));
    throw new Error(`tarea no prevista en la prueba: ${task}`);
  };
  return {
    beta: { messages: { stream: (body) => ({ finalMessage: async () => reply(body) }) } },
    models: { retrieve: async (id) => ({ id }) },
  };
}

(async () => {
  const { createProxyServer, configFromEnv } = await import(pathToFileURL(PROXY_BUNDLE).href);
  const seen = [];
  const appOrigin = new URL(BASE).origin;
  const config = { ...configFromEnv({ LIFE_RPG_ALLOWED_ORIGINS: appOrigin }), port: 0 };
  const server = createProxyServer({ config, client: scriptedClient(seen) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/`;

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  const outgoing = [];
  page.on('request', (r) => { if (r.url().startsWith(endpoint)) outgoing.push({ method: r.method(), headers: r.headers(), body: r.postData() ?? '' }); });
  const shot = (name, full = false) => page.screenshot({ path: path.join(OUT, name), fullPage: full });
  const finish = async (code) => { await browser.close(); server.close(); process.exit(code); };
  const step = async (label, fn) => {
    try { await fn(); console.log('OK  ', label); }
    catch (e) {
      console.log('FAIL', label, '-', e.message.split('\n')[0]);
      await shot(`fail-${label.replace(/\W+/g, '_')}.png`, true).catch(() => {});
      console.log(problems.join('\n'));
      await finish(1);
    }
  };
  const messages = () => page.locator('[role="log"] > ol > li');
  const lastMessage = () => messages().last();
  const composer = () => page.getByLabel('Mensaje para THE SYSTEM');
  const send = async (text) => {
    const before = await lastMessage().getAttribute('data-message-id');
    await composer().fill(text);
    await composer().press('Enter');
    await page.waitForFunction(
      (prev) => {
        const items = [...document.querySelectorAll('[role="log"] > ol > li')];
        const i = items.findIndex((li) => li.dataset.messageId === prev);
        return i !== -1 && items.length - 1 - i >= 2;
      },
      before,
      { timeout: 15000 },
    );
  };

  await step('despertar', async () => {
    await page.goto(BASE);
    await page.getByRole('button', { name: 'Aceptar el despertar' }).click();
    await page.getByLabel('Nombre de jugador').fill('Ari');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Despertar' }).click();
    await page.getByRole('dialog').getByText('AWAKENING COMPLETE').waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });

  await step('ajustes: probar conexión con el proxy (CORS) y guardar', async () => {
    await page.goto(BASE + '#/profile');
    const panel = page.locator('#system-settings');
    await panel.waitFor();
    await panel.getByRole('radio', { name: 'Proxy de IA propio' }).click();
    await panel.getByLabel('URL de tu proxy').fill(endpoint);
    await panel.getByRole('button', { name: 'Probar conexión' }).click();
    await panel.getByText(/Conexión correcta con 127\.0\.0\.1:\d+ \(Anthropic · Claude · claude-opus-5-5\)/).waitFor({ timeout: 10000 });
    await panel.getByRole('button', { name: 'Guardar configuración' }).click();
    await page.getByRole('status').getByText('Proxy de IA guardado').waitFor();
    if (!outgoing.length) throw new Error('El navegador no llegó al proxy');
    await shot('01-settings.png');
  });

  await step('objetivo → plan generado por el proveedor, validado y etiquetado como IA', async () => {
    await page.goto(BASE + '#/system');
    await page.getByRole('button', { name: /IA remota\. Configurar/ }).waitFor();
    await send('Quiero mejorar mi inglés y alcanzar un nivel B2.');
    const card = lastMessage();
    await card.getByText('[ NEW OBJECTIVE DETECTED ]').waitFor();
    await card.getByText('Fluidez en inglés (plan remoto)').first().waitFor();
    await card.getByText('Prueba de nivel con informe').waitFor();
    const footer = await card.locator('footer').textContent();
    if (!/IA remota/.test(footer)) throw new Error(`Pie sin procedencia de IA: ${footer}`);
    if (/MODO LOCAL/.test(footer)) throw new Error(`Una respuesta de IA aparece como local: ${footer}`);
    const call = seen.find((s) => s.task === 'plan_goal');
    if (!call) throw new Error('El proxy no recibió la tarea plan_goal');
    if (!call.body.messages[0].content.includes('"name":"Ari"')) throw new Error('El contexto del jugador no llegó al proxy');
    if (call.body.fallbacks !== 'default') throw new Error('La petición a Claude no lleva fallbacks por defecto');
    await shot('02-remote-plan.png');
  });

  await step('aceptar el plan crea las misiones', async () => {
    const card = lastMessage();
    await card.getByRole('button', { name: 'Aceptar plan' }).click();
    await page.getByRole('link', { name: 'Ver objetivo' }).last().waitFor();
    // Aceptar el primer plan desbloquea un logro: su ventana de recompensa se cierra como haría el jugador.
    await page.getByRole('dialog').getByText('[ ACHIEVEMENT UNLOCKED ]').waitFor({ timeout: 5000 });
    await page.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.goto(BASE + '#/quests');
    await page.getByText('Prueba de nivel con informe').first().waitFor();
  });

  await step('un rechazo del modelo vuelve a modo local y lo dice', async () => {
    await page.goto(BASE + '#/system');
    await page.getByRole('button', { name: /IA remota\. Configurar/ }).waitFor();
    await lastMessage().waitFor();
    await page.waitForTimeout(400);
    await send('PRUEBA DE RECHAZO: cuéntame algo');
    const msg = lastMessage();
    await msg.getByText(/No se pudo usar el proveedor remoto: el proveedor rechazó la petición: el modelo rechazó la petición/).waitFor();
    const footer = await msg.locator('footer').textContent();
    if (!/MODO LOCAL/.test(footer) || /IA remota/.test(footer)) throw new Error(`Pie tras el rechazo: ${footer}`);
    await shot('03-refusal-fallback.png');
  });

  await step('ninguna petición del navegador lleva credenciales', async () => {
    const leaks = outgoing.filter((r) => /authorization|x-api-key|cookie/i.test(Object.keys(r.headers).join(' ')) || /sk-ant|api[_-]?key/i.test(r.body));
    if (leaks.length) throw new Error(`Peticiones con credenciales: ${leaks.length}`);
    if (!outgoing.length) throw new Error('No se registraron peticiones al proxy');
  });

  if (problems.length) {
    console.log('Problemas en consola:\n' + problems.join('\n'));
    await finish(1);
  }
  console.log('Problemas de consola: ninguno');
  await finish(0);
})();
