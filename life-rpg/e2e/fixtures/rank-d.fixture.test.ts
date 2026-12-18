/**
 * Copia de seguridad realista con los hitos del rango D cumplidos y la Prueba de Rango
 * TODAVÍA sin generar: 5 misiones completadas con evidencia y evaluación, 6 registros
 * del diario en días distintos (7 días activos) y nivel 4. Se escribe en
 * e2e/output/fixtures/rank-d.json con el mismo formato que «Exportar copia».
 */
import { it, vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { clearAllTables, db } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import type { SkillId } from '@/domain/schemas';
import { addDays, toLocalDateKey } from '@/lib/dates';
import { createBackup, serializeBackup } from '@/services/backupService';
import { saveLog } from '@/services/logService';
import { awakenPlayer } from '@/services/playerService';
import { addQuestEvidence, createQuest, evaluateQuest, transitionQuest } from '@/services/questService';

// La prueba debe generarla la app al arrancar, no este script.
vi.mock('@/services/rankService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/rankService')>()),
  ensureRankTrial: async () => [],
}));

const OUT_DIR = fileURLToPath(new URL('../output/fixtures/', import.meta.url));
const today = toLocalDateKey();
const report = (what: string) =>
  `Informe: ${what}. Planifiqué el trabajo en tres sesiones, anoté cada paso y revisé el resultado al final. Lo más difícil fue mantener el ritmo; lo resolví con bloques cortos y una lista de tareas.`;

it('genera rank-d.json', async () => {
  await clearAllTables();
  await ensureBaseData();
  await awakenPlayer({ name: 'Kai', title: 'Aprendiz', avatar: { sigil: 'flame', hue: 220 }, soundEnabled: false });

  const quests: Array<[SkillId, 'A' | 'B', string]> = [
    ['intelligence', 'A', 'Curso de estadística básica: módulo 1'],
    ['physical', 'A', 'Plan de movilidad de tres semanas'],
    ['finance', 'A', 'Presupuesto mensual por categorías'],
    ['culture', 'B', 'Ensayo sobre la historia de mi ciudad'],
    ['technology', 'B', 'Automatizar mis copias de seguridad'],
  ];
  for (const [skillId, difficulty, title] of quests) {
    const { quest } = await createQuest(
      {
        title,
        description: `Completar «${title}» y documentar el resultado con evidencia.`,
        objective: `Terminar «${title}» y explicar qué aprendí.`,
        skillId,
        category: 'main',
        difficulty,
        estimatedMinutes: 120,
        evaluationMethod: 'project',
        criteria: [
          { text: 'El resultado está terminado y es utilizable', weight: 3, required: true },
          { text: 'Explica el proceso y lo aprendido', weight: 2, required: true },
        ],
        evidenceRequirements: [
          { kind: 'text', description: 'Informe de lo realizado', minChars: 120 },
          { kind: 'any', description: 'Enlace o captura del resultado' },
        ],
        passThreshold: 70,
        recurrence: 'none',
      },
      { origin: 'manual' },
    );
    await transitionQuest(quest.id, 'accept');
    const q = (await db.quests.get(quest.id))!;
    await addQuestEvidence(q.id, q.evidenceRequirements[0]!.id, { kind: 'text', text: report(title) });
    await addQuestEvidence(q.id, q.evidenceRequirements[1]!.id, { kind: 'link', url: `https://example.com/${skillId}` });
    await transitionQuest(q.id, 'submit');
    await evaluateQuest(q.id, { criteria: q.criteria.map((c) => ({ criterionId: c.id, level: 'met' as const })), answers: [] });
  }

  const logs: Array<[SkillId, number, string, string]> = [
    ['intelligence', 1, 'Repaso de probabilidad', 'Entendí la diferencia entre probabilidad condicionada y conjunta con ejemplos de dados.'],
    ['physical', 2, 'Rutina de movilidad', 'Aprendí a calentar caderas y hombros antes de entrenar; noté menos rigidez al terminar.'],
    ['intelligence', 3, 'Ejercicios de media y mediana', 'La mediana resiste mejor los valores extremos que la media en datos de gastos.'],
    ['physical', 4, 'Caminata larga', 'Mantener un ritmo constante me permitió caminar 8 km sin cansarme tanto como la semana pasada.'],
    ['culture', 5, 'Lectura sobre la fundación de mi ciudad', 'La ciudad nació como un puerto comercial; eso explica el trazado de las calles del centro.'],
    ['culture', 6, 'Visita al museo local', 'Las fotografías antiguas muestran cómo cambió el barrio del mercado en cien años.'],
  ];
  for (const [skillId, ago, activity, learning] of logs) {
    await saveLog({
      skillId,
      date: addDays(today, -ago),
      activity,
      durationMin: 40,
      learning,
      reflection: 'Me ayudó tomar notas breves al terminar la sesión.',
      fields: {},
      customFields: [],
      evidence: [],
    });
  }

  // El jugador despertó hace 12 días (los registros del diario son posteriores).
  const player = (await db.players.get('player'))!;
  const awakened = new Date(Date.now() - 12 * 86_400_000).toISOString();
  await db.players.put({ ...player, createdAt: awakened, updatedAt: awakened });

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(`${OUT_DIR}rank-d.json`, serializeBackup(await createBackup()));
});
