import { describe, expect, it } from 'vitest';
import { questDesignProblems } from '@/domain/questRules';
import { QuestDraftSchema } from '@/domain/questDraft';
import { GoalPlanSchema, type GoalPlan } from '@/system/contract';
import { buildPlan, parseGoalRequest, planFromText, revisePlanLocally } from '@/system/local/planner';
import { detectTemplate, understand } from '@/system/local/understand';
import { TEMPLATES } from '@/system/local/understand';

/** Toda misión de un plan debe poder evaluarse con evidencia real. */
function expectValidPlan(plan: GoalPlan) {
  const parsed = GoalPlanSchema.safeParse(plan);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues.slice(0, 3)));
  for (const q of plan.quests) {
    expect(QuestDraftSchema.safeParse(q).success).toBe(true);
    expect(questDesignProblems(q)).toEqual([]);
  }
}

describe('THE SYSTEM local: comprensión', () => {
  it('reconoce intenciones básicas', () => {
    expect(understand('hola', { pendingPlan: false }).type).toBe('greeting');
    expect(understand('¿Qué puedes hacer?', { pendingPlan: false }).type).toBe('help');
    expect(understand('Dame mi informe semanal', { pendingPlan: false }).type).toBe('weekly_report');
    expect(understand('¿Qué skills tengo descuidadas?', { pendingPlan: false }).type).toBe('skill_gaps');
    expect(understand('Analiza mis diarios', { pendingPlan: false }).type).toBe('journal_analysis');
    expect(understand('Hazme un examen de historia', { pendingPlan: false })).toMatchObject({ type: 'exam', topic: 'historia' });
    expect(understand('Quiero mejorar mi inglés y alcanzar un nivel B2.', { pendingPlan: false }).type).toBe('goal');
  });

  it('distingue un ajuste del plan pendiente de un objetivo nuevo', () => {
    expect(understand('Hazlo más fácil', { pendingPlan: true, pendingTemplate: 'language' }).type).toBe('revise');
    expect(understand('Solo tengo 15 minutos al día', { pendingPlan: true, pendingTemplate: 'language' }).type).toBe('revise');
    expect(understand('Tengo B1', { pendingPlan: true, pendingTemplate: 'language' }).type).toBe('revise');
    // Un objetivo de otro ámbito no es un ajuste aunque contenga «tengo».
    expect(understand('Tengo que aprender a programar en Python para mi trabajo', { pendingPlan: true, pendingTemplate: 'language' }).type).toBe('goal');
  });

  it('elige la plantilla y el enfoque', () => {
    expect(detectTemplate('Quiero mejorar mi inglés y alcanzar un nivel B2')).toEqual({ template: 'language', focus: undefined });
    expect(detectTemplate('Quiero correr 5k')).toMatchObject({ template: 'fitness', focus: 'running' });
    expect(detectTemplate('Quiero salir de mis deudas')).toMatchObject({ template: 'finance', focus: 'debt' });
    expect(detectTemplate('Aprender Python')).toMatchObject({ template: 'programming', focus: 'python' });
    expect(detectTemplate('Perder el miedo a hablar en público')).toMatchObject({ template: 'speaking', focus: 'public' });
    expect(detectTemplate('Quiero ser mejor persona').template).toBe('generic');
  });
});

describe('THE SYSTEM local: planificador', () => {
  it('convierte «inglés B2» en un plan validado de INTELLIGENCE + CULTURE', () => {
    const plan = planFromText('Quiero mejorar mi inglés y alcanzar un nivel B2.');
    expectValidPlan(plan);
    expect(plan.goal.title).toBe('Mejorar mi inglés y alcanzar un nivel B2');
    expect(plan.goal.skillIds.slice(0, 2)).toEqual(['intelligence', 'culture']);
    expect(plan.goal.subSkills).toContainEqual({ skillId: 'intelligence', name: 'Idiomas' });
    expect(plan.quests.map((q) => q.key)).toEqual(['diag', 'daily', 'listening', 'writing', 'speaking', 'exam', 'boss']);
    // Partir de A2 hacia B2 son dos niveles: ~300 días de referencia.
    expect(plan.goal.targetDays).toBe(300);
    expect(plan.assumptions.join(' ')).toMatch(/A2/);
    // El examen de inglés usa el banco verificado.
    const exam = plan.quests.find((q) => q.category === 'exam')!;
    expect(exam.assessment?.note).toMatch(/verificado/);
    // Las recurrentes no tienen fecha límite; las demás sí, por fases.
    expect(plan.quests.find((q) => q.key === 'daily')!.deadlineDays).toBeUndefined();
    expect(plan.quests.find((q) => q.key === 'diag')!.deadlineDays).toBe(7);
    expect(plan.quests.find((q) => q.key === 'boss')!.deadlineDays).toBe(300);
    // Los borradores nunca traen XP.
    expect(JSON.stringify(plan)).not.toMatch(/xpReward/);
  });

  it('genera planes válidos para todas las plantillas', () => {
    const samples: Record<string, string> = {
      language: 'Quiero aprender francés',
      programming: 'Quiero aprender a programar en JavaScript',
      finance: 'Quiero ahorrar para un fondo de emergencia',
      fitness: 'Quiero ponerme en forma y bajar de peso',
      speaking: 'Quiero hacer amigos y conversar mejor',
      wellbeing: 'Quiero manejar mejor el estrés',
      reading: 'Quiero leer más libros',
      culture: 'Quiero aprender historia del arte',
      productivity: 'Quiero dejar de procrastinar',
      generic: 'Quiero ser mejor persona',
    };
    for (const template of TEMPLATES) {
      const params = parseGoalRequest(samples[template]!);
      expect(params.template).toBe(template);
      for (const shift of [-2, 0, 2]) expectValidPlan(buildPlan({ ...params, shift }));
    }
  });

  it('reencuadra metas de peso como hábitos y añade avisos de seguridad', () => {
    const plan = planFromText('Quiero bajar 10 kilos');
    expect(plan.notes.join(' ')).toMatch(/no crea metas de peso/);
    expect(plan.notes.join(' ')).toMatch(/profesional de la salud/);
    expect(JSON.stringify(plan.quests)).not.toMatch(/calor[ií]as/i);
  });

  it('usa los minutos y el plazo que da el jugador', () => {
    const plan = planFromText('Quiero aprender Python, tengo 45 minutos al día, en 6 meses');
    expect(plan.quests.find((q) => q.key === 'daily')!.estimatedMinutes).toBe(45);
    expect(plan.goal.targetDays).toBe(180);
    expect(plan.assumptions.join(' ')).not.toMatch(/Supuse \d+ minutos/);
  });
});

describe('THE SYSTEM local: ajustes del plan', () => {
  const base = planFromText('Quiero mejorar mi inglés y alcanzar un nivel B2.');

  it('baja la dificultad sin romper las reglas de evidencia', () => {
    const r = revisePlanLocally(base, 'Hazlo más fácil');
    expect(r.understood).toBe(true);
    expectValidPlan(r.plan!);
    expect(r.plan!.quests.find((q) => q.key === 'boss')!.difficulty).toBe('C');
    // El examen del banco conserva su dificultad.
    expect(r.plan!.quests.find((q) => q.key === 'exam')!.difficulty).toBe(base.quests.find((q) => q.key === 'exam')!.difficulty);
  });

  it('sube la dificultad y añade la evidencia que exige el nuevo rango', () => {
    const r = revisePlanLocally(base, 'más difícil');
    expectValidPlan(r.plan!);
    const boss = r.plan!.quests.find((q) => q.key === 'boss')!;
    expect(boss.difficulty).toBe('A');
    const writing = r.plan!.quests.find((q) => q.key === 'writing')!;
    expect(writing.difficulty).toBe('B');
    expect(writing.evidenceRequirements.length).toBeGreaterThanOrEqual(2);
  });

  it('quita misiones por número y por tipo, y las recupera', () => {
    const r1 = revisePlanLocally(base, 'Quita la misión 4 y sin examen');
    expect(r1.understood).toBe(true);
    expect(r1.plan!.quests.map((q) => q.key)).toEqual(['diag', 'daily', 'listening', 'speaking', 'boss']);
    const r2 = revisePlanLocally(r1.plan!, 'Devuelve las misiones');
    expect(r2.plan!.quests.map((q) => q.key)).toContain('writing');
  });

  it('cambia minutos, plazo, niveles e idioma', () => {
    const r = revisePlanLocally(base, 'Solo tengo 15 minutos al día y quiero lograrlo en 8 meses');
    expect(r.plan!.quests.find((q) => q.key === 'daily')!.estimatedMinutes).toBe(15);
    expect(r.plan!.goal.targetDays).toBe(240);
    const levels = revisePlanLocally(base, 'Tengo B1 y quiero C1');
    expect(levels.plan!.quests.find((q) => q.key === 'boss')!.title).toMatch(/C1/);
    const french = revisePlanLocally(base, 'Mejor que sea para francés');
    expect(french.plan!.quests[0]!.title).toMatch(/francés/);
    // Sin banco verificado de francés: autoevaluación honesta.
    expect(french.plan!.quests.find((q) => q.category === 'exam')!.assessment?.note).toMatch(/autoevaluación/);
  });

  it('dice qué puede ajustar cuando no entiende la petición', () => {
    const r = revisePlanLocally(base, 'mmm no sé');
    expect(r.understood).toBe(false);
    expect(r.plan).toBeUndefined();
    expect(r.note).toMatch(/más fácil/);
  });

  it('ajusta directamente un plan que no viene de una plantilla local', () => {
    const external: GoalPlan = { ...base, meta: undefined };
    const r = revisePlanLocally(external, 'menos misiones, 10 minutos al día');
    expect(r.understood).toBe(true);
    expectValidPlan(r.plan!);
    expect(r.plan!.quests.some((q) => q.category === 'side' || q.category === 'special')).toBe(false);
    expect(r.plan!.quests.find((q) => q.recurrence === 'daily')!.estimatedMinutes).toBe(10);
    expect(revisePlanLocally(external, 'para francés').understood).toBe(false);
  });
});
