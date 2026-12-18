import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllTables, db, TABLE_NAMES } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import { toLocalDateKey } from '@/lib/dates';
import { saveLog } from '@/services/logService';
import { awakenPlayer } from '@/services/playerService';
import { addQuestEvidence, createQuest, evaluateQuest, transitionQuest } from '@/services/questService';
import { updateSettings } from '@/services/settingsService';
import { BACKUP_FORMAT, createBackup, parseBackup, resetAllData, restoreBackup, serializeBackup, type BackupFile } from '@/services/backupService';

const REPORT =
  'Resumen propio del capítulo 3: la ciudad nació como puerto comercial y creció alrededor del mercado. Mi opinión: el trazado del centro se explica por esa historia.';

/** Estado realista: jugador, misión completada con evidencia (texto + enlace) y un registro del diario. */
async function buildState() {
  await awakenPlayer({ name: 'Kai', title: 'Aprendiz', avatar: { sigil: 'flame', hue: 220 }, soundEnabled: false });
  const { quest } = await createQuest(
    {
      title: 'Resumen del capítulo 3',
      description: 'Leer el capítulo 3 del libro de historia y escribir un resumen propio.',
      objective: 'Escribir un resumen propio del capítulo 3.',
      skillId: 'culture',
      category: 'side',
      difficulty: 'B',
      estimatedMinutes: 60,
      evaluationMethod: 'reading_reflection',
      criteria: [
        { text: 'Resume las ideas principales', weight: 3, required: true },
        { text: 'Incluye una opinión personal', weight: 1, required: false },
      ],
      evidenceRequirements: [
        { kind: 'text', description: 'Resumen escrito', minChars: 80 },
        { kind: 'link', description: 'Fuente consultada' },
      ],
      passThreshold: 70,
      recurrence: 'none',
    },
    { origin: 'manual' },
  );
  await transitionQuest(quest.id, 'accept');
  const q = (await db.quests.get(quest.id))!;
  await addQuestEvidence(q.id, q.evidenceRequirements[0]!.id, { kind: 'text', text: REPORT });
  await addQuestEvidence(q.id, q.evidenceRequirements[1]!.id, { kind: 'link', url: 'https://es.wikipedia.org/wiki/Historia' });
  await transitionQuest(q.id, 'submit');
  await evaluateQuest(q.id, { criteria: q.criteria.map((c) => ({ criterionId: c.id, level: 'met' as const })), answers: [] });
  await saveLog({
    skillId: 'intelligence',
    date: toLocalDateKey(),
    activity: 'Ecuaciones cuadráticas',
    durationMin: 45,
    learning: 'Entendí cómo usar el discriminante para saber cuántas soluciones hay.',
    reflection: 'Me ayudó hacer los ejercicios a mano.',
    fields: {},
    customFields: [],
    evidence: [],
  });
  return q.id;
}

async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const name of TABLE_NAMES) out[name] = (await db.table(name).toArray()).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return out;
}

function tamper(backup: BackupFile, mutate: (data: Record<string, Array<Record<string, unknown>>>) => void): string {
  const copy = JSON.parse(serializeBackup(backup)) as BackupFile;
  mutate(copy.data as unknown as Record<string, Array<Record<string, unknown>>>);
  return JSON.stringify(copy);
}

beforeEach(async () => {
  await clearAllTables();
  await ensureBaseData();
});

describe('copias de seguridad (JSON)', () => {
  it('exportar → borrar → importar restaura exactamente el mismo estado', async () => {
    await buildState();
    const before = await snapshot();
    const backup = await createBackup();
    expect(backup).toMatchObject({ format: BACKUP_FORMAT, version: 1 });

    await clearAllTables();
    const parsed = parseBackup(serializeBackup(backup));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.summary).toMatchObject({ playerName: 'Kai', remoteDisabled: false });
    expect(parsed.summary.totalXp).toBeGreaterThan(0);
    expect(parsed.summary.counts.quests).toBe(before.quests!.length);

    await restoreBackup(parsed.backup);
    expect(await snapshot()).toEqual(before);
  });

  it('rechaza archivos que no son copias de LIFE RPG', () => {
    expect(parseBackup('no es json')).toEqual({ ok: false, error: 'El archivo no es un JSON válido.' });
    expect(parseBackup(JSON.stringify({ hello: 'world' }))).toMatchObject({ ok: false, error: expect.stringContaining('no es una copia') });
    const future = JSON.stringify({ format: BACKUP_FORMAT, version: 99, exportedAt: new Date().toISOString(), data: {} });
    expect(parseBackup(future)).toMatchObject({ ok: false, error: expect.stringContaining('más reciente') });
    const extra = JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), data: { secretos: [] } });
    expect(parseBackup(extra)).toMatchObject({ ok: false, error: expect.stringContaining('secciones desconocidas') });
  });

  it('valida cada registro: un enlace javascript: invalida la copia y no se escribe nada', async () => {
    await buildState();
    const backup = await createBackup();
    const before = await snapshot();
    const bad = tamper(backup, (data) => {
      const link = data.evidence!.find((e) => e.kind === 'link')!;
      link.url = 'javascript:alert(1)';
    });
    const result = parseBackup(bad);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('evidencias') });
    expect(await snapshot()).toEqual(before);
  });

  it('comprueba la integridad: un jugador, ids únicos y recompensas sin duplicar', async () => {
    await buildState();
    const backup = await createBackup();
    expect(parseBackup(tamper(backup, (d) => void (d.players = [])))).toMatchObject({ ok: false, error: expect.stringContaining('un jugador') });
    expect(parseBackup(tamper(backup, (d) => d.quests!.push({ ...d.quests![0]! })))).toMatchObject({
      ok: false,
      error: expect.stringContaining('repetidos en misiones'),
    });
    expect(
      parseBackup(
        tamper(backup, (d) => {
          const tx = d.xpTransactions![0]!;
          d.xpTransactions!.push({ ...tx, id: 'otra-id' });
        }),
      ),
    ).toMatchObject({ ok: false, error: expect.stringContaining('duplicada') });
  });

  it('una copia con THE SYSTEM remoto se importa en modo local (el archivo no puede redirigir tus datos)', async () => {
    await buildState();
    await updateSettings({ system: { mode: 'remote', endpoint: 'https://proxy.example.com/life-rpg', timeoutMs: 30000, autoWeeklyReport: true } });
    const parsed = parseBackup(serializeBackup(await createBackup()));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.summary.remoteDisabled).toBe(true);
    expect(parsed.backup.data.settings[0]!.system).toMatchObject({ mode: 'local', endpoint: 'https://proxy.example.com/life-rpg' });
    await restoreBackup(parsed.backup);
    expect((await db.settings.get('settings'))!.system.mode).toBe('local');
  });

  it('reiniciar borra el progreso y deja la base lista para un nuevo despertar', async () => {
    await buildState();
    await resetAllData();
    expect(await db.players.count()).toBe(0);
    expect(await db.quests.count()).toBe(0);
    expect(await db.xpTransactions.count()).toBe(0);
    expect(await db.settings.count()).toBe(1);
    expect(await db.skills.count()).toBe(8);
  });
});
