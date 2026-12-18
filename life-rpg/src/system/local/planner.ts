/**
 * Planificador local de THE SYSTEM (modo local, sin IA).
 *
 * Convierte un objetivo escrito en un plan con fases y misiones usando
 * plantillas deterministas por ámbito. Entiende parámetros concretos (idioma,
 * nivel MCER, minutos al día, plazo, enfoque) y declara lo que supone. Todas
 * las misiones cumplen las reglas de diseño (criterios y evidencia mínima);
 * el jugador decide si acepta, ajusta o rechaza el plan.
 */
import type { QuestDraft } from '@/domain/questDraft';
import { PROGRESSION } from '@/domain/progression';
import { evidenceStrength } from '@/domain/questRules';
import { RANKS, type QuestCategory, type Rank, type SkillId } from '@/domain/schemas';
import { SKILLS, isSkillId } from '@/domain/skills';
import { normalizeText, truncate } from '@/lib/text';
import type { GoalPlan, PlanMeta, PlanQuest, PlanRevision } from '../contract';
import { BANKS_BY_ID, bankExamDraft, selfCheckExamDraft } from './exams';
import {
  CEFR,
  detectCefr,
  detectHorizonDays,
  detectLanguage,
  detectMinutesPerDay,
  detectSkills,
  detectTemplate,
  goalTitleFrom,
  hasPhrase,
  languageByKey,
  mentionsWeightGoal,
  TEMPLATES,
  type Cefr,
  type TemplateKey,
} from './understand';

/* ------------------------------------------------------------------ */
/* Parámetros                                                          */
/* ------------------------------------------------------------------ */

export interface PlanParams {
  template: TemplateKey;
  /** Texto del objetivo tal como lo escribió el jugador. */
  text: string;
  title: string;
  focus?: string;
  /** Clave del idioma (plantilla de idiomas). */
  language?: string;
  current?: Cefr;
  target?: Cefr;
  /** Minutos al día; sin valor se usa el de la plantilla. */
  minutes?: number;
  /** Plazo en días; sin valor se estima. */
  days?: number;
  /** Ajuste de dificultad: −2 … +2. */
  shift: number;
  /** Claves de misiones que el jugador quitó. */
  removed: string[];
  exam: 'auto' | 'yes' | 'no';
  skills: SkillId[];
  /** Mencionó peso o calorías (se reencuadra como hábitos). */
  weight: boolean;
}

const DEFAULT_MINUTES: Record<TemplateKey, number> = {
  language: 20,
  programming: 30,
  finance: 10,
  fitness: 20,
  speaking: 10,
  wellbeing: 10,
  reading: 20,
  culture: 15,
  productivity: 10,
  generic: 20,
};

const DEFAULT_DAYS: Record<TemplateKey, number> = {
  language: 150,
  programming: 120,
  finance: 90,
  fitness: 84,
  speaking: 90,
  wellbeing: 60,
  reading: 90,
  culture: 90,
  productivity: 42,
  generic: 90,
};

export function parseGoalRequest(text: string): PlanParams {
  const { template, focus } = detectTemplate(text);
  const cefr = template === 'language' ? detectCefr(text) : {};
  return {
    template,
    focus,
    text: text.trim().replace(/\s+/g, ' ').slice(0, 1000),
    title: goalTitleFrom(text),
    language: template === 'language' ? detectLanguage(text)?.key : undefined,
    current: cefr.current,
    target: cefr.target,
    minutes: detectMinutesPerDay(text),
    days: detectHorizonDays(text),
    shift: 0,
    removed: [],
    exam: 'auto',
    skills: detectSkills(text).slice(0, 3),
    weight: mentionsWeightGoal(text),
  };
}

function toMeta(p: PlanParams): PlanMeta {
  const params: Record<string, string | number> = { title: p.title, shift: p.shift, exam: p.exam, weight: p.weight ? 1 : 0 };
  if (p.focus) params.focus = p.focus;
  if (p.language) params.language = p.language;
  if (p.current) params.current = p.current;
  if (p.target) params.target = p.target;
  if (p.minutes) params.minutes = p.minutes;
  if (p.days) params.days = p.days;
  if (p.removed.length) params.removed = p.removed.join(',');
  if (p.skills.length) params.skills = p.skills.join(',');
  return { template: p.template, params };
}

const clampInt = (value: number | undefined, min: number, max: number) =>
  value === undefined || !Number.isFinite(value) ? undefined : Math.min(max, Math.max(min, Math.round(value)));

const asCefr = (value?: string): Cefr | undefined => ((CEFR as readonly string[]).includes(value ?? '') ? (value as Cefr) : undefined);

/** Reconstruye los parámetros de un plan local (para poder ajustarlo). */
export function paramsFromMeta(meta: PlanMeta, description: string): PlanParams | null {
  if (!(TEMPLATES as readonly string[]).includes(meta.template)) return null;
  const str = (k: string) => (typeof meta.params[k] === 'string' ? (meta.params[k] as string) : undefined);
  const num = (k: string) => (typeof meta.params[k] === 'number' ? (meta.params[k] as number) : undefined);
  const exam = str('exam');
  const language = str('language');
  return {
    template: meta.template as TemplateKey,
    text: description,
    title: str('title') ?? 'Nuevo objetivo',
    focus: str('focus'),
    language: language && languageByKey(language) ? language : undefined,
    current: asCefr(str('current')),
    target: asCefr(str('target')),
    minutes: clampInt(num('minutes'), 5, 180),
    days: clampInt(num('days'), 7, 730),
    shift: clampInt(num('shift'), -2, 2) ?? 0,
    removed: (str('removed') ?? '').split(',').filter(Boolean),
    exam: exam === 'yes' || exam === 'no' ? exam : 'auto',
    skills: (str('skills') ?? '').split(',').filter(isSkillId),
    weight: num('weight') === 1,
  };
}

/* ------------------------------------------------------------------ */
/* Utilidades de misiones                                              */
/* ------------------------------------------------------------------ */

type Evidence = QuestDraft['evidenceRequirements'][number];

const C = (text: string, weight = 2, required = true) => ({ text, weight, required });
const ev = (kind: Evidence['kind'], description: string, minChars?: number): Evidence => (minChars ? { kind, description, minChars } : { kind, description });
const logOf = (skillId: SkillId, what = 'Registro de la sesión') => ev('log', `${what} en el diario de ${SKILLS[skillId].name}`);

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

export function shiftRank(rank: Rank, by: number): Rank {
  const i = Math.min(RANKS.length - 1, Math.max(0, RANKS.indexOf(rank) + by));
  return RANKS[i]!;
}

/** Añade requisitos de evidencia hasta cumplir el mínimo de la dificultad. */
export function ensureEvidence<T extends QuestDraft>(quest: T): T {
  const needed = PROGRESSION.minEvidenceByDifficulty[quest.difficulty];
  const reqs = [...quest.evidenceRequirements];
  const extras: Evidence[] = [
    ev('text', 'Reflexión: qué hiciste, qué aprendiste y qué mejorarías', 200),
    ev('any', 'Prueba adicional de tu trabajo (enlace, imagen o registro)'),
    logOf(quest.skillId),
  ];
  for (const extra of extras) {
    if (evidenceStrength({ evidenceRequirements: reqs, assessment: quest.assessment }) >= needed || reqs.length >= 6) break;
    if (!reqs.some((r) => r.kind === extra.kind && r.description === extra.description)) reqs.push(extra);
  }
  return { ...quest, evidenceRequirements: reqs };
}

function horizonText(days: number): string {
  if (days < 60) return `${Math.max(1, Math.round(days / 7))} semanas`;
  const months = Math.round(days / 30);
  return months === 1 ? '1 mes' : `${months} meses`;
}

/** Plazo de cada misión según su fase: el plan avanza por etapas. */
function deadlineFor(quest: PlanQuest, targetDays: number): number | undefined {
  if (quest.recurrence && quest.recurrence !== 'none') return undefined;
  const phase = quest.phase ?? 2;
  const days = phase === 0 ? 7 : phase === 1 ? 14 : phase === 2 ? 30 : targetDays;
  return Math.max(1, Math.min(365, targetDays, days));
}

/* ------------------------------------------------------------------ */
/* Plantillas                                                          */
/* ------------------------------------------------------------------ */

interface Ctx {
  p: PlanParams;
  minutes: number;
}

interface Built {
  skillIds: SkillId[];
  days: number;
  summary: string;
  phases: Array<{ title: string; description: string }>;
  quests: PlanQuest[];
  assumptions: string[];
  notes: string[];
  /** Examen que se añade si el jugador lo pide y la plantilla no lo incluye. */
  examFallback: QuestDraft;
}

const PROFESSIONAL_HEALTH = 'Si tienes una lesión, dolor o una condición médica, consulta a un profesional de la salud antes de empezar o cambiar tu actividad física.';
const NO_WEIGHT_GOALS = 'THE SYSTEM no crea metas de peso ni de calorías: el progreso se mide en hábitos, capacidad y cómo te sientes.';

function languagePlan({ p, minutes }: Ctx): Built {
  const lang = p.language ? languageByKey(p.language) : undefined;
  const name = lang?.name ?? 'el idioma';
  const assumptions: string[] = [];
  if (!lang) assumptions.push('No indicaste qué idioma; el plan usa «el idioma» de forma genérica. Dime, por ejemplo, «es para francés».');
  let { current, target } = p;
  if (target && !current) {
    const ti = CEFR.indexOf(target);
    current = ti >= 2 ? 'A2' : ti === 1 ? 'A1' : undefined;
    if (current) assumptions.push(`Supuse que partes de ${current}. Si no es así, dime tu nivel («tengo B1»).`);
  }
  if (current && !target && current !== 'C2') {
    target = CEFR[CEFR.indexOf(current) + 1];
    assumptions.push(`No indicaste un nivel meta; el plan apunta a ${target}.`);
  }
  if (!current && !target) assumptions.push('No indicaste niveles MCER (A1–C2); el plan busca subir un nivel. Puedes decir «tengo A2, quiero B2».');
  const steps = current && target ? Math.max(1, CEFR.indexOf(target) - CEFR.indexOf(current)) : 1;
  const days = p.days ?? Math.min(730, steps * DEFAULT_DAYS.language);
  if (!p.days) assumptions.push(`Plazo de referencia: ~${horizonText(days)} (unos 5 meses por nivel MCER con práctica diaria). Cámbialo con «en 8 meses».`);
  const levelText = target ? (current ? `${current} → ${target}` : `nivel ${target}`) : 'un nivel más';
  const I: SkillId = 'intelligence';
  const sub = 'Idiomas';
  const useBank = lang?.key === 'en' && (!target || CEFR.indexOf(target) >= 2);
  const bank = BANKS_BY_ID.get('english-b1b2');
  const exam: QuestDraft = useBank && bank ? bankExamDraft(bank) : selfCheckExamDraft(I, name, sub);

  return {
    skillIds: ['intelligence', 'culture'],
    days,
    summary: `Plan de ${name} (${levelText}) en ~${horizonText(days)} con ${minutes} min al día: diagnóstico, hábito diario, comprensión semanal con contenido real, producción escrita y oral, examen y un simulacro final.`,
    phases: [
      { title: 'Diagnóstico', description: 'Conoce tu nivel real y tus puntos débiles.' },
      { title: 'Hábito', description: 'Práctica diaria breve y escucha semanal de contenido real.' },
      { title: 'Producción y control', description: 'Escribir, hablar y comprobar lo aprendido con un examen.' },
      { title: 'Prueba de nivel', description: `Simulacro completo ${target ? `del nivel ${target}` : 'de nivel'}.` },
    ],
    quests: [
      {
        key: 'diag',
        phase: 0,
        title: `Diagnóstico de ${name}: tu nivel real`,
        description: `Haz una prueba de nivel gratuita y completa (lectura, comprensión auditiva y gramática) sin ayuda. ${
          lang?.key === 'en' ? 'Por ejemplo, el test en línea de Cambridge English o el de British Council.' : 'Busca una prueba de nivel en línea de una institución reconocida.'
        } Anota el resultado y tus puntos débiles.`,
        objective: 'Conocer tu nivel actual y qué practicar primero.',
        skillId: I,
        subSkillName: sub,
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 40,
        evaluationMethod: 'research',
        criteria: [C('Hice una prueba de nivel completa sin ayuda', 3), C('Anoté mi nivel estimado y 3 puntos débiles concretos', 2), C('Elegí qué practicar primero', 1, false)],
        evidenceRequirements: [ev('text', 'Resultado de la prueba y tus 3 puntos débiles', 120)],
      },
      {
        key: 'daily',
        phase: 1,
        title: `Práctica diaria de ${name} (${minutes} min)`,
        description: 'Vocabulario con repetición espaciada, un poco de gramática y lectura o escucha breve. Lo importante es no romper la cadena.',
        objective: `Practicar ${name} al menos ${minutes} minutos cada día.`,
        skillId: I,
        subSkillName: sub,
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C(`Practiqué al menos ${minutes} minutos`, 2), C('Anoté una palabra, expresión o estructura nueva', 2)],
        evidenceRequirements: [logOf(I, 'Registro del día')],
      },
      {
        key: 'listening',
        phase: 1,
        title: `Escucha semanal: contenido real en ${name}`,
        description: `Escucha al menos 30 minutos de contenido auténtico en ${name} (podcast, serie, noticias o un video largo) y resume lo que entendiste.`,
        objective: 'Entrenar la comprensión auditiva con material real.',
        skillId: 'culture',
        subSkillName: 'Cultura general',
        category: 'weekly',
        difficulty: 'D',
        estimatedMinutes: 45,
        recurrence: 'weekly',
        evaluationMethod: 'reading_reflection',
        criteria: [C('Escuché al menos 30 minutos de contenido real', 2), C('Resumí la idea principal', 2), C('Anoté 5 expresiones nuevas con su significado', 2)],
        evidenceRequirements: [ev('text', 'Resumen de lo que entendiste y 5 expresiones nuevas', 200)],
      },
      {
        key: 'writing',
        phase: 2,
        title: `Escribe 250 palabras en ${name}`,
        description: 'Un correo, una opinión o una historia breve. Escríbelo sin traductor automático y después revísalo con un diccionario o corrector gramatical.',
        objective: 'Producir un texto claro y corregir tus propios errores.',
        skillId: I,
        subSkillName: sub,
        category: 'side',
        difficulty: 'C',
        estimatedMinutes: 60,
        evaluationMethod: 'deliverable',
        criteria: [
          C('El texto tiene introducción, desarrollo y cierre', 2),
          C(`Usé al menos 3 estructuras ${target ? `de nivel ${target}` : 'que estoy aprendiendo'}`, 3),
          C('Revisé y corregí mis errores sin traductor automático', 2),
        ],
        evidenceRequirements: [ev('text', 'Tu texto final (y, si quieres, los errores que corregiste)', 1000)],
      },
      {
        key: 'speaking',
        phase: 2,
        title: `Conversación de 15 minutos en ${name}`,
        description: 'Con un compañero de intercambio, un profesor o grabándote si aún no tienes con quién. Habla 15 minutos seguidos sin cambiar al español.',
        objective: 'Mantener una conversación y detectar qué te cuesta expresar.',
        skillId: 'social',
        subSkillName: 'Comunicación',
        category: 'special',
        difficulty: 'C',
        estimatedMinutes: 30,
        evaluationMethod: 'practical',
        criteria: [C('Hablé 15 minutos sin cambiar al español', 3), C('Anoté qué me costó expresar', 2), C('Identifiqué 3 errores para corregir', 2)],
        evidenceRequirements: [ev('text', 'Con quién hablaste, de qué y qué te costó', 200)],
      },
      { ...exam, key: 'exam', phase: 2 },
      {
        key: 'boss',
        phase: 3,
        title: `Simulacro de examen ${target ? `nivel ${target}` : 'de nivel'}`,
        description: `Haz un examen modelo completo y cronometrado${target ? ` de nivel ${target}` : ''}. Los exámenes oficiales publican modelos gratuitos. Registra tu puntuación por sección.`,
        objective: target ? `Demostrar que alcanzas el nivel ${target} en un simulacro realista.` : 'Comprobar tu progreso con un examen completo.',
        skillId: I,
        subSkillName: sub,
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 150,
        evaluationMethod: 'practical',
        criteria: [
          C('Hice el simulacro completo y cronometrado', 2),
          C('Registré la puntuación de cada sección', 2),
          C('Alcancé el aprobado en al menos 3 de 4 secciones', 3),
          C('Escribí un plan para mi sección más débil', 1, false),
        ],
        evidenceRequirements: [ev('text', 'Puntuación por sección y análisis de resultados', 250), ev('any', 'Captura, foto o enlace del resultado')],
      },
    ],
    assumptions,
    notes: ['Los exámenes oficiales (Cambridge, DELF, DELE, Goethe…) publican modelos gratuitos: úsalos para el simulacro final.'],
    examFallback: exam,
  };
}

function fitnessPlan({ p, minutes }: Ctx): Built {
  const focus = p.focus === 'running' || p.focus === 'strength' || p.focus === 'mobility' ? p.focus : 'general';
  const P: SkillId = 'physical';
  const sub = focus === 'strength' ? 'Fuerza' : focus === 'mobility' ? 'Movilidad' : 'Resistencia';
  const label = { running: 'carrera', strength: 'fuerza', mobility: 'movilidad', general: 'condición física' }[focus];
  const days = p.days ?? DEFAULT_DAYS.fitness;
  const test = {
    running: 'Camina o trota 20 minutos a ritmo cómodo. Anota la distancia, el ritmo y tu esfuerzo percibido (1–10).',
    strength: 'Con buena técnica, anota tus máximas repeticiones de sentadillas y flexiones (en el suelo o en la pared) y cuántos segundos aguantas en plancha.',
    mobility: 'Anota hasta dónde llegas al intentar tocar las puntas de los pies, cómo es tu sentadilla profunda y si puedes juntar las manos tras la espalda.',
    general: 'Haz 15 minutos de caminata rápida y anota tus máximas sentadillas con buena técnica y cuántos segundos aguantas en plancha.',
  }[focus];
  const session = {
    running: 'Sesiones de carrera progresivas: alterna caminar y trotar y aumenta poco a poco el tiempo corriendo.',
    strength: 'Sesiones de fuerza de cuerpo completo: sentadilla, empuje, tirón, bisagra de cadera y core, con descanso entre días.',
    mobility: 'Sesiones de movilidad y estiramientos de 20–30 minutos para caderas, columna, hombros y tobillos.',
    general: 'Sesiones de 30 minutos combinando caminata rápida o bici con ejercicios básicos de fuerza.',
  }[focus];
  const boss = {
    running: { title: 'Corre 5 km (o 30 minutos seguidos)', objective: 'Completar 5 km o 30 minutos de carrera continua a tu ritmo.' },
    strength: { title: 'Supera tus marcas iniciales de fuerza', objective: 'Mejorar tus marcas de la prueba inicial en al menos 2 de los 3 ejercicios.' },
    mobility: { title: 'Repite el test de movilidad y compara', objective: 'Mejorar en al menos 2 de las 3 pruebas del test inicial.' },
    general: { title: 'Repite la prueba inicial y compara', objective: 'Mejorar tus resultados de la prueba inicial.' },
  }[focus];
  const notes = [NO_WEIGHT_GOALS, PROFESSIONAL_HEALTH];
  const assumptions: string[] = [];
  if (p.weight) assumptions.push('Mencionaste peso o calorías: el plan se centra en hábitos de movimiento sostenibles en lugar de una cifra.');
  if (focus === 'general') assumptions.push('No indicaste un deporte concreto; el plan combina resistencia y fuerza básica. Puedes decir «mejor enfocado en correr».');

  return {
    skillIds: ['physical', 'strategy'],
    days,
    summary: `Plan de ${label} de ~${horizonText(days)}: prueba inicial, semana planificada, movimiento diario de ${minutes} min, 3 sesiones por semana, técnica y una prueba final para comparar con tu punto de partida.`,
    phases: [
      { title: 'Punto de partida', description: 'Mide cómo estás hoy y planifica tu semana.' },
      { title: 'Constancia', description: 'Movimiento diario breve y tres sesiones por semana.' },
      { title: 'Técnica', description: 'Moverte mejor para progresar sin lesionarte.' },
      { title: 'Prueba', description: 'Repite la medición y compara con el inicio.' },
    ],
    quests: [
      {
        key: 'base',
        phase: 0,
        title: `Prueba inicial de ${label}`,
        description: `${test} Si sientes dolor, para.`,
        objective: 'Registrar tu punto de partida para poder comparar después.',
        skillId: P,
        subSkillName: sub,
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 30,
        evaluationMethod: 'practical',
        criteria: [C('Hice la prueba completa con buena técnica', 3), C('Anoté resultados concretos (tiempo, repeticiones o distancia)', 2), C('Anoté cómo me sentí', 1, false)],
        evidenceRequirements: [logOf(P, 'Registro de la prueba')],
      },
      {
        key: 'plan',
        phase: 0,
        title: 'Diseña tu semana de entrenamiento',
        description: 'Decide qué días y a qué hora entrenas, qué harás cada día y qué harás si un día no puedes (plan B). Incluye días de descanso.',
        objective: 'Tener un plan semanal realista que puedas cumplir.',
        skillId: 'strategy',
        subSkillName: 'Planificación',
        category: 'side',
        difficulty: 'E',
        estimatedMinutes: 20,
        evaluationMethod: 'deliverable',
        criteria: [C('El plan indica días, horas y tipo de sesión', 2), C('Incluye días de descanso', 2), C('Tiene un plan B para días complicados', 1, false)],
        evidenceRequirements: [ev('text', 'Tu plan semanal', 150)],
      },
      {
        key: 'daily',
        phase: 1,
        title: `Movimiento diario (${minutes} min)`,
        description: 'Caminata, movilidad o actividad ligera. No hace falta intensidad: el objetivo es moverte cada día.',
        objective: `Moverte al menos ${minutes} minutos al día.`,
        skillId: P,
        subSkillName: 'Movilidad',
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C(`Me moví al menos ${minutes} minutos`, 2), C('Anoté qué hice y cómo me sentí', 1)],
        evidenceRequirements: [logOf(P, 'Registro del día')],
      },
      {
        key: 'sessions',
        phase: 1,
        title: `3 sesiones de ${label} esta semana`,
        description: session,
        objective: 'Completar tres sesiones con descanso entre ellas.',
        skillId: P,
        subSkillName: sub,
        category: 'weekly',
        difficulty: 'D',
        estimatedMinutes: 90,
        recurrence: 'weekly',
        evaluationMethod: 'activity_log',
        criteria: [C('Completé 3 sesiones', 3), C('Dejé al menos un día de descanso entre sesiones intensas', 2), C('Anoté el esfuerzo percibido (1–10) de cada sesión', 1)],
        evidenceRequirements: [logOf(P, 'Registro de cada sesión')],
      },
      {
        key: 'technique',
        phase: 2,
        title: focus === 'running' ? 'Técnica de carrera: postura y cadencia' : focus === 'mobility' ? 'Crea tu rutina de movilidad de 15 minutos' : 'Técnica de los ejercicios básicos',
        description:
          focus === 'running'
            ? 'Estudia una guía fiable sobre postura, pisada y cadencia. Aplícala en una sesión y describe qué cambiaste.'
            : focus === 'mobility'
              ? 'Elige 6–8 ejercicios que cubran todo el cuerpo, pruébalos y escribe tu rutina con tiempos y sensaciones.'
              : 'Estudia la técnica de la sentadilla, la bisagra de cadera y el empuje en una guía fiable. Practícala despacio y describe los puntos clave.',
        objective: 'Moverte con mejor técnica para progresar sin lesionarte.',
        skillId: P,
        subSkillName: sub,
        category: 'side',
        difficulty: 'C',
        estimatedMinutes: 45,
        evaluationMethod: 'practical',
        criteria: [C('Consulté una fuente fiable', 1), C('Practiqué aplicando lo aprendido', 3), C('Describí qué cambié y cómo se sintió', 2)],
        evidenceRequirements: [ev('text', 'Qué aprendiste y qué cambiaste en la práctica', 200)],
      },
      {
        key: 'boss',
        phase: 3,
        title: boss.title,
        description: 'Repite la medición de la prueba inicial en condiciones parecidas y compara. Si algo duele, para: progresar también es saber cuándo descansar.',
        objective: boss.objective,
        skillId: P,
        subSkillName: sub,
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 45,
        evaluationMethod: 'practical',
        criteria: [C('Completé la prueba con buena técnica', 3), C('Comparé con mis resultados iniciales', 2), C('Anoté qué me ayudó a progresar', 1, false)],
        evidenceRequirements: [logOf(P, 'Registro de la prueba final'), ev('text', 'Comparación con tu prueba inicial', 150)],
      },
    ],
    assumptions,
    notes,
    examFallback: selfCheckExamDraft(P, `entrenamiento de ${label}`, sub),
  };
}

function financePlan({ p, minutes }: Ctx): Built {
  const F: SkillId = 'finance';
  const days = p.days ?? DEFAULT_DAYS.finance;
  const focusQuest: Record<string, Omit<PlanQuest, 'key' | 'phase'>> = {
    savings: {
      title: 'Fondo de emergencia: primer paso',
      description: 'Calcula tus gastos esenciales de un mes, define una meta de fondo de emergencia y automatiza un ahorro mensual, aunque sea pequeño.',
      objective: 'Tener una meta de fondo de emergencia y un ahorro automático en marcha.',
      skillId: F,
      subSkillName: 'Ahorro',
      category: 'special',
      difficulty: 'C',
      estimatedMinutes: 45,
      evaluationMethod: 'practical',
      criteria: [C('Calculé mis gastos esenciales de un mes', 2), C('Definí una meta concreta de fondo de emergencia', 2), C('Programé un ahorro automático', 3)],
      evidenceRequirements: [ev('text', 'Tu meta y cómo la vas a alcanzar (sin datos bancarios)', 150)],
    },
    debt: {
      title: 'Plan de deudas: bola de nieve o avalancha',
      description: 'Lista tus deudas con saldo, interés y pago mínimo. Elige un método (primero la más pequeña o la de mayor interés) y fija el orden de pago.',
      objective: 'Tener un orden de pago claro y un pago extra definido.',
      skillId: F,
      subSkillName: 'Finanzas personales',
      category: 'special',
      difficulty: 'C',
      estimatedMinutes: 60,
      evaluationMethod: 'deliverable',
      criteria: [C('Listé todas mis deudas con su interés', 3), C('Elegí un método y justifiqué por qué', 2), C('Definí cuánto pagaré de más cada mes', 2)],
      evidenceRequirements: [ev('text', 'Tu plan de pago (sin números de cuenta)', 200)],
    },
    investing: {
      title: 'Aprende antes de invertir: conceptos clave',
      description: 'Investiga interés compuesto, diversificación, comisiones, riesgo y horizonte temporal en fuentes oficiales o educativas. Explica cada concepto con tus palabras.',
      objective: 'Entender los conceptos básicos antes de arriesgar dinero.',
      skillId: F,
      subSkillName: 'Finanzas personales',
      category: 'special',
      difficulty: 'C',
      estimatedMinutes: 90,
      evaluationMethod: 'research',
      criteria: [C('Expliqué los 5 conceptos con mis palabras', 3), C('Usé fuentes oficiales o educativas', 2), C('Definí mi perfil de riesgo y horizonte', 2)],
      evidenceRequirements: [ev('text', 'Tus explicaciones y las fuentes que usaste', 400)],
    },
    business: {
      title: 'Valida tu idea con 5 personas',
      description: 'Habla con 5 posibles clientes sobre el problema que quieres resolver (no sobre tu solución) y anota lo que aprendiste.',
      objective: 'Comprobar si el problema es real antes de invertir tiempo o dinero.',
      skillId: F,
      subSkillName: 'Negocios',
      category: 'special',
      difficulty: 'C',
      estimatedMinutes: 150,
      evaluationMethod: 'research',
      criteria: [C('Hablé con 5 personas del público objetivo', 3), C('Pregunté por su problema, no por mi idea', 2), C('Resumí qué confirma o descarta la idea', 2)],
      evidenceRequirements: [ev('text', 'Resumen de las 5 conversaciones y conclusiones', 300)],
    },
    general: {
      title: 'Caza de gastos hormiga y suscripciones',
      description: 'Revisa tus pagos recurrentes y gastos pequeños del último mes. Cancela o reduce al menos dos.',
      objective: 'Liberar dinero cada mes recortando gastos que no aportan.',
      skillId: F,
      subSkillName: 'Presupuestos',
      category: 'special',
      difficulty: 'C',
      estimatedMinutes: 45,
      evaluationMethod: 'practical',
      criteria: [C('Revisé todos mis pagos recurrentes', 2), C('Cancelé o reduje al menos dos gastos', 3), C('Calculé el ahorro mensual resultante', 2)],
      evidenceRequirements: [ev('text', 'Qué recortaste y cuánto ahorras al mes', 120)],
    },
  };
  const focus = p.focus && p.focus in focusQuest ? p.focus : 'general';
  const bank = BANKS_BY_ID.get('finance-basics');
  const exam: QuestDraft = bank ? bankExamDraft(bank) : selfCheckExamDraft(F, 'finanzas personales');

  return {
    skillIds: ['finance', 'strategy'],
    days,
    summary: `Plan financiero de ~${horizonText(days)}: radiografía de tu situación, registro diario de gastos (${minutes} min), presupuesto 50/30/20, examen de conceptos, una misión enfocada en tu meta y un mes completo cumpliendo el presupuesto.`,
    phases: [
      { title: 'Diagnóstico', description: 'Entiende a dónde va tu dinero.' },
      { title: 'Control', description: 'Registra gastos y define un presupuesto.' },
      { title: 'Conocimiento y acción', description: 'Aprende los conceptos y ataca tu meta concreta.' },
      { title: 'Prueba', description: 'Un mes entero cumpliendo tu presupuesto.' },
    ],
    quests: [
      {
        key: 'xray',
        phase: 0,
        title: 'Radiografía financiera',
        description: 'Resume tus ingresos mensuales, gastos fijos, gastos variables, deudas y ahorros por categorías. No escribas números de cuenta ni datos bancarios.',
        objective: 'Saber con claridad cuánto entra, cuánto sale y en qué.',
        skillId: F,
        subSkillName: 'Finanzas personales',
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 45,
        evaluationMethod: 'research',
        criteria: [C('Anoté ingresos y gastos del último mes por categorías', 3), C('Identifiqué mis 3 categorías de mayor gasto', 2), C('Anoté deudas y ahorros actuales', 1)],
        evidenceRequirements: [ev('text', 'Resumen por categorías (sin datos bancarios)', 200)],
      },
      {
        key: 'expenses',
        phase: 1,
        title: `Registro diario de gastos (${minutes} min)`,
        description: 'Anota cada gasto del día con su categoría. Al final, una línea: ¿qué gasto no volverías a hacer?',
        objective: 'Saber exactamente en qué gastas cada día.',
        skillId: F,
        subSkillName: 'Presupuestos',
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C('Registré todos mis gastos del día', 3), C('Anoté una conclusión del día', 1)],
        evidenceRequirements: [logOf(F, 'Registro de gastos del día')],
      },
      {
        key: 'budget',
        phase: 1,
        title: 'Presupuesto 50/30/20',
        description: 'Reparte tus ingresos en necesidades (≈50 %), deseos (≈30 %) y ahorro o deudas (≈20 %). Ajusta los porcentajes a tu realidad.',
        objective: 'Tener un presupuesto mensual con un monto de ahorro definido.',
        skillId: F,
        subSkillName: 'Presupuestos',
        category: 'side',
        difficulty: 'D',
        estimatedMinutes: 45,
        evaluationMethod: 'deliverable',
        criteria: [C('Clasifiqué mis gastos en necesidades, deseos y ahorro', 2), C('Definí un monto de ahorro concreto', 3), C('Identifiqué 2 gastos para recortar', 2)],
        evidenceRequirements: [ev('text', 'Tu presupuesto por categorías', 200)],
      },
      { ...exam, key: 'exam', phase: 2 },
      { ...focusQuest[focus]!, key: 'focus', phase: 2 },
      {
        key: 'boss',
        phase: 3,
        title: 'Un mes cumpliendo tu presupuesto',
        description: 'Sigue tu presupuesto durante un mes completo. Al final compara lo planeado con lo real, categoría por categoría.',
        objective: 'Cumplir tu presupuesto un mes y aprender de las desviaciones.',
        skillId: F,
        subSkillName: 'Presupuestos',
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 120,
        evaluationMethod: 'deliverable',
        criteria: [C('Registré gastos durante todo el mes', 2), C('Me mantuve dentro del presupuesto en la mayoría de categorías', 3), C('Alcancé mi monto de ahorro', 3), C('Escribí qué ajustaré el próximo mes', 1, false)],
        evidenceRequirements: [ev('text', 'Comparación planeado vs. real y conclusiones', 300), logOf(F, 'Registro de cierre de mes')],
      },
    ],
    assumptions: focus === 'general' ? ['No indicaste una meta concreta (ahorrar, deudas, invertir o negocio); el plan empieza por ordenar tus gastos.'] : [],
    notes: ['THE SYSTEM no da asesoría financiera personalizada: para decisiones importantes consulta a un profesional.', 'Nunca escribas números de cuenta, tarjetas ni contraseñas en la app.'],
    examFallback: exam,
  };
}

const TECH_NAMES: Record<string, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  web: 'desarrollo web',
  data: 'análisis de datos',
  ai: 'inteligencia artificial',
  automation: 'automatización',
};

const TECH_PROJECTS: Record<string, string> = {
  python: 'un script que automatice una tarea real tuya',
  javascript: 'una página interactiva publicada en internet',
  web: 'una página web propia publicada en internet',
  data: 'un análisis de un conjunto de datos público con conclusiones',
  ai: 'un prototipo que use una librería o API de IA con un propósito claro',
  automation: 'una automatización de una tarea que repites cada semana',
};

function programmingPlan({ p, minutes }: Ctx): Built {
  const T: SkillId = 'technology';
  const days = p.days ?? DEFAULT_DAYS.programming;
  const focus = p.focus ?? 'general';
  const tech = TECH_NAMES[focus] ?? 'programación';
  const sub = focus === 'data' ? 'Análisis de datos' : focus === 'ai' ? 'Inteligencia artificial' : focus === 'automation' ? 'Automatización' : 'Programación';
  const project = TECH_PROJECTS[focus] ?? 'un programa pequeño que resuelva un problema tuyo';
  const bank = BANKS_BY_ID.get('programming-basics');
  const exam: QuestDraft = bank ? bankExamDraft(bank) : selfCheckExamDraft(T, tech, sub);
  const assumptions = focus === 'general' ? ['No indicaste un lenguaje o área; el plan es general. Puedes decir «mejor con Python».'] : [];

  return {
    skillIds: ['technology', 'intelligence'],
    days,
    summary: `Plan de ${tech} de ~${horizonText(days)}: entorno listo, ${minutes} min de código al día, examen de fundamentos, ejercicios prácticos y un mini proyecto final: ${project}.`,
    phases: [
      { title: 'Entorno', description: 'Herramientas instaladas y primer programa funcionando.' },
      { title: 'Hábito', description: 'Programar un poco cada día.' },
      { title: 'Fundamentos', description: 'Comprobar conceptos y resolver ejercicios.' },
      { title: 'Proyecto', description: 'Construir algo real y explicarlo.' },
    ],
    quests: [
      {
        key: 'setup',
        phase: 0,
        title: `Prepara tu entorno de ${tech}`,
        description: 'Instala el editor y las herramientas que necesitas, crea una carpeta de proyectos y haz funcionar tu primer programa.',
        objective: 'Tener un entorno listo y un primer programa que funcione.',
        skillId: T,
        subSkillName: sub,
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 45,
        evaluationMethod: 'practical',
        criteria: [C('Instalé las herramientas necesarias', 2), C('Ejecuté un primer programa que funciona', 3), C('Anoté los problemas que encontré y cómo los resolví', 1, false)],
        evidenceRequirements: [ev('any', 'Captura, enlace o texto con tu programa funcionando')],
      },
      {
        key: 'daily',
        phase: 1,
        title: `Programa ${minutes} minutos`,
        description: 'Escribe código cada día: ejercicios, un tutorial aplicado o tu proyecto. Ver videos sin escribir código no cuenta.',
        objective: `Programar al menos ${minutes} minutos al día.`,
        skillId: T,
        subSkillName: sub,
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C('Escribí código (no solo vi tutoriales)', 3), C('Anoté un concepto nuevo o un error que resolví', 2)],
        evidenceRequirements: [logOf(T, 'Registro del día')],
      },
      { ...exam, key: 'exam', phase: 2 },
      {
        key: 'exercises',
        phase: 2,
        title: `Resuelve 5 ejercicios de ${tech}`,
        description: 'En una plataforma de ejercicios o de un curso. Intenta cada uno al menos 20 minutos antes de mirar la solución.',
        objective: 'Aplicar los fundamentos resolviendo problemas por tu cuenta.',
        skillId: T,
        subSkillName: sub,
        category: 'side',
        difficulty: 'C',
        estimatedMinutes: 150,
        evaluationMethod: 'practical',
        criteria: [C('Resolví 5 ejercicios', 3), C('Intenté cada uno antes de ver la solución', 2), C('Expliqué el ejercicio más difícil', 2)],
        evidenceRequirements: [ev('any', 'Tu código: enlace, captura o texto'), ev('text', 'Explicación del ejercicio más difícil', 150)],
      },
      {
        key: 'boss',
        phase: 3,
        title: `Mini proyecto de ${tech}`,
        description: `Construye ${project}. Escribe un README breve: qué hace, cómo se usa y qué aprendiste.`,
        objective: `Terminar ${project}.`,
        skillId: T,
        subSkillName: sub,
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 600,
        evaluationMethod: 'project',
        criteria: [C('El proyecto funciona de principio a fin', 3), C('El README explica qué hace y cómo usarlo', 2), C('Expliqué qué aprendí y qué mejoraría', 2)],
        evidenceRequirements: [ev('any', 'Enlace al repositorio, demo o capturas'), ev('text', 'README o explicación del proyecto', 300)],
      },
    ],
    assumptions,
    notes: [],
    examFallback: exam,
  };
}

function speakingPlan({ p, minutes }: Ctx): Built {
  const S: SkillId = 'social';
  const days = p.days ?? DEFAULT_DAYS.speaking;
  const isPublic = p.focus === 'public';
  const quests: PlanQuest[] = isPublic
    ? [
        {
          key: 'diag',
          phase: 0,
          title: 'Grábate hablando 2 minutos',
          description: 'Elige un tema que conozcas y grábate explicándolo 2 minutos. Mira la grabación y anota 3 cosas que harías mejor.',
          objective: 'Conocer tu punto de partida al hablar en público.',
          skillId: S,
          subSkillName: 'Oratoria',
          category: 'main',
          difficulty: 'E',
          estimatedMinutes: 20,
          evaluationMethod: 'practical',
          criteria: [C('Me grabé hablando al menos 2 minutos', 3), C('Vi la grabación completa', 1), C('Anoté 3 mejoras concretas', 2)],
          evidenceRequirements: [ev('text', 'Qué observaste y tus 3 mejoras', 150)],
        },
        {
          key: 'daily',
          phase: 1,
          title: `Ejercicio diario de voz y claridad (${minutes} min)`,
          description: 'Lee en voz alta, practica pausas o improvisa 1 minuto sobre un tema al azar.',
          objective: 'Ganar soltura y claridad al hablar.',
          skillId: S,
          subSkillName: 'Oratoria',
          category: 'daily',
          difficulty: 'E',
          estimatedMinutes: minutes,
          recurrence: 'daily',
          evaluationMethod: 'activity_log',
          criteria: [C(`Practiqué al menos ${minutes} minutos en voz alta`, 2), C('Anoté qué mejoró o qué me costó', 1)],
          evidenceRequirements: [logOf(S, 'Registro del ejercicio')],
        },
        {
          key: 'nerves',
          phase: 1,
          title: 'Participa en voz alta esta semana',
          description: 'En una reunión, clase o grupo, haz al menos una intervención. Antes, usa una técnica de respiración para regular los nervios.',
          objective: 'Hablar ante otros con los nervios bajo control.',
          skillId: 'emotional',
          subSkillName: 'Regulación emocional',
          category: 'weekly',
          difficulty: 'D',
          estimatedMinutes: 30,
          recurrence: 'weekly',
          evaluationMethod: 'practical',
          criteria: [C('Hice al menos una intervención', 3), C('Usé una técnica para regular los nervios', 2), C('Anoté cómo me sentí antes y después', 1)],
          evidenceRequirements: [ev('text', 'Qué dijiste, cómo te sentiste y qué funcionó', 150)],
        },
        {
          key: 'structure',
          phase: 2,
          title: 'Estructura una charla de 5 minutos',
          description: 'Gancho inicial, tres ideas con un ejemplo cada una y un cierre memorable. Escribe el guion o el esquema.',
          objective: 'Saber estructurar un mensaje para que se entienda y se recuerde.',
          skillId: S,
          subSkillName: 'Comunicación',
          category: 'side',
          difficulty: 'C',
          estimatedMinutes: 60,
          evaluationMethod: 'deliverable',
          criteria: [C('Tiene gancho, tres ideas y cierre', 3), C('Cada idea tiene un ejemplo concreto', 2), C('Lo ensayé en voz alta al menos una vez', 2)],
          evidenceRequirements: [ev('text', 'Guion o esquema de tu charla', 300)],
        },
        {
          key: 'boss',
          phase: 3,
          title: 'Presenta 5 minutos ante al menos 3 personas',
          description: 'Presenta tu charla en directo y pide retroalimentación concreta: qué se entendió y qué mejorarías.',
          objective: 'Dar una charla completa ante público y aprender de la retroalimentación.',
          skillId: S,
          subSkillName: 'Oratoria',
          category: 'boss',
          difficulty: 'B',
          estimatedMinutes: 60,
          evaluationMethod: 'practical',
          criteria: [C('Presenté al menos 5 minutos ante 3 o más personas', 3), C('Recibí retroalimentación concreta', 2), C('Comparé con mi grabación inicial', 2)],
          evidenceRequirements: [ev('text', 'Cómo fue y qué retroalimentación recibiste', 200), ev('any', 'Foto, grabación, enlace o registro del evento')],
        },
      ]
    : [
        {
          key: 'diag',
          phase: 0,
          title: 'Mapa de tus situaciones sociales',
          description: 'Anota qué situaciones sociales te resultan fáciles, cuáles difíciles y por qué. Elige una que quieras mejorar.',
          objective: 'Saber con precisión qué quieres mejorar en tu vida social.',
          skillId: 'emotional',
          subSkillName: 'Autoconocimiento',
          category: 'main',
          difficulty: 'E',
          estimatedMinutes: 20,
          evaluationMethod: 'reading_reflection',
          criteria: [C('Listé situaciones fáciles y difíciles', 2), C('Expliqué por qué me cuestan', 2), C('Elegí una situación concreta para mejorar', 2)],
          evidenceRequirements: [ev('text', 'Tu mapa de situaciones', 150)],
        },
        {
          key: 'daily',
          phase: 1,
          title: 'Una interacción intencional al día',
          description: 'Saluda a alguien nuevo, haz una pregunta abierta, agradece algo concreto o retoma contacto con alguien.',
          objective: 'Practicar pequeñas interacciones a diario.',
          skillId: S,
          subSkillName: 'Relaciones interpersonales',
          category: 'daily',
          difficulty: 'E',
          estimatedMinutes: minutes,
          recurrence: 'daily',
          evaluationMethod: 'activity_log',
          criteria: [C('Tuve al menos una interacción intencional', 2), C('Anoté cómo fue', 1)],
          evidenceRequirements: [logOf(S, 'Registro de la interacción')],
        },
        {
          key: 'weekly',
          phase: 1,
          title: 'Conversación de 10 minutos con alguien nuevo',
          description: 'O con alguien con quien hablas poco. Haz preguntas abiertas y escucha más de lo que hablas.',
          objective: 'Sostener una conversación con interés genuino.',
          skillId: S,
          subSkillName: 'Comunicación',
          category: 'weekly',
          difficulty: 'D',
          estimatedMinutes: 20,
          recurrence: 'weekly',
          evaluationMethod: 'practical',
          criteria: [C('Conversé al menos 10 minutos', 3), C('Hice preguntas abiertas', 2), C('Anoté algo que aprendí de esa persona', 1)],
          evidenceRequirements: [ev('text', 'Con quién hablaste y qué aprendiste', 120)],
        },
        {
          key: 'structure',
          phase: 2,
          title: 'Escucha activa durante una semana',
          description: 'En tus conversaciones, parafrasea lo que te dicen antes de responder y pregunta por detalles. Reflexiona sobre qué cambió.',
          objective: 'Mejorar la calidad de tus conversaciones escuchando mejor.',
          skillId: S,
          subSkillName: 'Comunicación',
          category: 'side',
          difficulty: 'C',
          estimatedMinutes: 60,
          evaluationMethod: 'practical',
          criteria: [C('Practiqué la escucha activa en al menos 3 conversaciones', 3), C('Describí cómo reaccionaron los demás', 2), C('Anoté qué me costó', 1)],
          evidenceRequirements: [ev('text', 'Tu reflexión sobre la semana', 200)],
        },
        {
          key: 'boss',
          phase: 3,
          title: 'Organiza o únete a un plan en grupo',
          description: 'Propón un plan (comida, deporte, juego, voluntariado) o súmate a una actividad de grupo con personas nuevas.',
          objective: 'Participar activamente en una actividad social de grupo.',
          skillId: S,
          subSkillName: 'Relaciones interpersonales',
          category: 'boss',
          difficulty: 'B',
          estimatedMinutes: 120,
          evaluationMethod: 'practical',
          criteria: [C('Organicé o me uní a un plan en grupo', 3), C('Conversé con al menos dos personas', 2), C('Reflexioné sobre cómo me sentí comparado con el inicio', 2)],
          evidenceRequirements: [ev('text', 'Cómo fue la experiencia', 200), ev('any', 'Foto, enlace o registro de la actividad')],
        },
      ];
  return {
    skillIds: ['social', 'emotional'],
    days,
    summary: isPublic
      ? `Plan de oratoria de ~${horizonText(days)}: grabación inicial, ${minutes} min diarios de voz, una intervención por semana, estructura de una charla y una presentación final ante público.`
      : `Plan social de ~${horizonText(days)}: mapa de situaciones, una interacción intencional al día, una conversación nueva por semana, escucha activa y un plan en grupo.`,
    phases: [
      { title: 'Punto de partida', description: 'Observa cómo te comunicas hoy.' },
      { title: 'Práctica', description: 'Pequeñas exposiciones frecuentes.' },
      { title: 'Habilidad', description: 'Estructura y escucha.' },
      { title: 'Prueba', description: 'Una situación real exigente.' },
    ],
    quests,
    assumptions: isPublic ? [] : ['Entendí que quieres mejorar tus relaciones y conversaciones. Si buscas hablar en público, dime «es para hablar en público».'],
    notes: [],
    examFallback: selfCheckExamDraft(S, isPublic ? 'hablar en público' : 'comunicación', isPublic ? 'Oratoria' : 'Comunicación'),
  };
}

function wellbeingPlan({ p, minutes }: Ctx): Built {
  const E: SkillId = 'emotional';
  const days = p.days ?? DEFAULT_DAYS.wellbeing;
  const focus = p.focus === 'stress' || p.focus === 'selfesteem' ? p.focus : 'general';
  const daily = {
    stress: { title: `Pausa de respiración (${minutes} min)`, description: 'Respiración lenta (por ejemplo, 4 segundos al inhalar y 6 al exhalar) o una pausa consciente sin pantallas.' },
    selfesteem: { title: 'Registro diario de logros', description: 'Anota tres cosas que hiciste bien hoy, por pequeñas que sean, y qué dicen de ti.' },
    general: { title: `Diario emocional (${minutes} min)`, description: 'Qué sentiste hoy, en qué situación y qué hiciste con esa emoción.' },
  }[focus];
  const tool = {
    stress: { title: 'Diseña tu plan contra el estrés', description: 'Identifica tus 3 principales fuentes de estrés y, para cada una, una acción preventiva y una respuesta para el momento.' },
    selfesteem: { title: 'Carta con evidencias de tus capacidades', description: 'Escribe una carta a ti mismo con hechos concretos que demuestran tus capacidades. Hechos, no adjetivos.' },
    general: { title: 'Detecta un patrón y diseña una respuesta', description: 'Revisa tus registros, identifica una emoción o situación que se repite y diseña cómo quieres responder la próxima vez.' },
  }[focus];
  const reflection = (key: string, phase: number, title: string, description: string): PlanQuest => ({
    key,
    phase,
    title,
    description,
    objective: 'Conocerte mejor y actuar con intención.',
    skillId: E,
    subSkillName: 'Reflexión',
    category: 'weekly',
    difficulty: 'D',
    estimatedMinutes: 25,
    recurrence: 'weekly',
    evaluationMethod: 'reading_reflection',
    criteria: [C('Revisé mis registros de la semana', 2), C('Identifiqué al menos un patrón', 3), C('Definí un pequeño ajuste para la semana siguiente', 2)],
    evidenceRequirements: [ev('text', 'Tu revisión semanal', 200)],
  });
  return {
    skillIds: ['emotional', 'physical'],
    days,
    summary: `Plan de bienestar de ~${horizonText(days)}: punto de partida, una práctica diaria breve, revisión semanal, movimiento que te sienta bien, una herramienta propia y una revisión final.`,
    phases: [
      { title: 'Punto de partida', description: 'Cómo estás hoy y qué te afecta.' },
      { title: 'Práctica', description: 'Hábitos breves diarios y revisión semanal.' },
      { title: 'Herramientas', description: 'Respuestas propias para lo que más te afecta.' },
      { title: 'Revisión', description: 'Compara con el inicio y decide cómo seguir.' },
    ],
    quests: [
      {
        key: 'checkin',
        phase: 0,
        title: 'Punto de partida: cómo estás hoy',
        description: 'Escribe con honestidad cómo te sientes estos días, qué situaciones te desgastan y cuáles te recargan.',
        objective: 'Tener una foto clara de tu estado actual.',
        skillId: E,
        subSkillName: 'Autoconocimiento',
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 20,
        evaluationMethod: 'reading_reflection',
        criteria: [C('Describí cómo me siento con ejemplos concretos', 2), C('Identifiqué qué me desgasta y qué me recarga', 3)],
        evidenceRequirements: [ev('text', 'Tu punto de partida', 150)],
      },
      {
        key: 'daily',
        phase: 1,
        title: daily.title,
        description: daily.description,
        objective: 'Sostener una práctica breve de bienestar cada día.',
        skillId: E,
        subSkillName: focus === 'stress' ? 'Regulación emocional' : 'Autoconocimiento',
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C('Hice la práctica del día', 2), C('Anoté cómo me sentí antes y después', 1)],
        evidenceRequirements: [logOf(E, 'Registro del día')],
      },
      reflection('weekly', 1, 'Revisión semanal de emociones', 'Relee tus registros de la semana. ¿Qué se repitió? ¿Qué te ayudó?'),
      {
        key: 'move',
        phase: 2,
        title: '3 caminatas de 20 minutos esta semana',
        description: 'Al aire libre si puedes, a ritmo cómodo y sin prisa. Observa cómo cambia tu estado de ánimo.',
        objective: 'Usar el movimiento suave como apoyo del bienestar emocional.',
        skillId: 'physical',
        subSkillName: 'Resistencia',
        category: 'side',
        difficulty: 'D',
        estimatedMinutes: 60,
        evaluationMethod: 'activity_log',
        criteria: [C('Hice 3 caminatas de al menos 20 minutos', 3), C('Anoté mi ánimo antes y después', 2)],
        evidenceRequirements: [logOf('physical', 'Registro de las caminatas')],
      },
      {
        key: 'tool',
        phase: 2,
        title: tool.title,
        description: tool.description,
        objective: 'Tener una herramienta propia para lo que más te afecta.',
        skillId: E,
        subSkillName: focus === 'stress' ? 'Regulación emocional' : 'Resiliencia',
        category: 'special',
        difficulty: 'C',
        estimatedMinutes: 45,
        evaluationMethod: 'deliverable',
        criteria: [C('Es concreto y aplicable', 3), C('Se basa en situaciones reales mías', 2), C('Lo probé al menos una vez', 2, false)],
        evidenceRequirements: [ev('text', 'Tu herramienta o carta', 300)],
      },
      {
        key: 'boss',
        phase: 3,
        title: 'Revisión final: compara con tu punto de partida',
        description: 'Relee tu punto de partida y tus revisiones semanales. ¿Qué cambió? ¿Qué prácticas quieres mantener?',
        objective: 'Reconocer tu progreso y decidir cómo seguir.',
        skillId: E,
        subSkillName: 'Reflexión',
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 45,
        evaluationMethod: 'reading_reflection',
        criteria: [C('Comparé con mi punto de partida con ejemplos', 3), C('Identifiqué qué prácticas me funcionaron', 2), C('Definí qué mantengo y qué cambio', 2)],
        evidenceRequirements: [ev('text', 'Tu revisión final', 400), logOf(E, 'Registro de cierre')],
      },
    ],
    assumptions: [],
    notes: [
      'Si el malestar te supera, dura semanas o afecta tu día a día, busca apoyo de un profesional de salud mental. En una emergencia, contacta con los servicios de emergencia de tu país.',
    ],
    examFallback: selfCheckExamDraft(E, 'bienestar emocional', 'Autoconocimiento'),
  };
}

function readingPlan({ p, minutes }: Ctx): Built {
  const K: SkillId = 'culture';
  const days = p.days ?? DEFAULT_DAYS.reading;
  return {
    skillIds: ['culture', 'intelligence'],
    days,
    summary: `Plan de lectura de ~${horizonText(days)}: elige tus libros, lee ${minutes} min al día, haz una ficha semanal, escribe una reseña crítica y termina conectando las ideas de tres libros.`,
    phases: [
      { title: 'Selección', description: 'Elige qué vas a leer y por qué.' },
      { title: 'Hábito', description: 'Lectura diaria y ficha semanal.' },
      { title: 'Análisis', description: 'Reseña crítica de un libro terminado.' },
      { title: 'Síntesis', description: 'Conecta las ideas de lo que leíste.' },
    ],
    quests: [
      {
        key: 'choose',
        phase: 0,
        title: 'Elige tus próximos 3 libros',
        description: 'Combina algo que te apetezca con algo que te rete. Para cada libro, anota por qué lo elegiste.',
        objective: 'Tener una lista de lectura con intención.',
        skillId: K,
        subSkillName: 'Literatura',
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 30,
        evaluationMethod: 'research',
        criteria: [C('Elegí 3 libros concretos', 2), C('Expliqué por qué elegí cada uno', 2)],
        evidenceRequirements: [ev('text', 'Tus 3 libros y por qué', 150)],
      },
      {
        key: 'daily',
        phase: 1,
        title: `Lee ${minutes} minutos`,
        description: 'Sin pantallas ni interrupciones. Al terminar, anota la página y una idea que te llamó la atención.',
        objective: `Leer al menos ${minutes} minutos al día.`,
        skillId: K,
        subSkillName: 'Literatura',
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C(`Leí al menos ${minutes} minutos`, 2), C('Anoté una idea o frase del día', 1)],
        evidenceRequirements: [logOf(K, 'Registro de lectura')],
      },
      {
        key: 'weekly',
        phase: 1,
        title: 'Ficha semanal de lectura',
        description: 'Resume lo leído en la semana, la idea más potente y una pregunta que te deja el texto.',
        objective: 'Retener y procesar lo que lees.',
        skillId: 'intelligence',
        subSkillName: 'Pensamiento crítico',
        category: 'weekly',
        difficulty: 'D',
        estimatedMinutes: 30,
        recurrence: 'weekly',
        evaluationMethod: 'reading_reflection',
        criteria: [C('Resumí lo leído con mis palabras', 2), C('Destaqué la idea más potente y por qué', 2), C('Formulé una pregunta propia', 2)],
        evidenceRequirements: [ev('text', 'Tu ficha de la semana', 250)],
      },
      {
        key: 'review',
        phase: 2,
        title: 'Reseña crítica de un libro terminado',
        description: 'Qué propone el autor, cómo lo argumenta o lo cuenta, qué te convenció, qué no y a quién se lo recomendarías.',
        objective: 'Analizar un libro con criterio propio.',
        skillId: K,
        subSkillName: 'Literatura',
        category: 'side',
        difficulty: 'C',
        estimatedMinutes: 90,
        evaluationMethod: 'deliverable',
        criteria: [C('Explica la propuesta central del libro', 2), C('Argumenta qué funciona y qué no', 3), C('Incluye una recomendación razonada', 1)],
        evidenceRequirements: [ev('text', 'Tu reseña', 800)],
      },
      {
        key: 'boss',
        phase: 3,
        title: 'Termina 3 libros y conecta sus ideas',
        description: 'Escribe un ensayo breve que relacione ideas de los tres libros: en qué coinciden, en qué chocan y qué te llevas.',
        objective: 'Sintetizar lo aprendido en varias lecturas.',
        skillId: K,
        subSkillName: 'Literatura',
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 120,
        evaluationMethod: 'deliverable',
        criteria: [C('Terminé los 3 libros', 3), C('Relacioné ideas de los tres', 3), C('Expliqué qué cambia en mi forma de pensar o actuar', 2)],
        evidenceRequirements: [ev('text', 'Tu ensayo de síntesis', 600), logOf(K, 'Registro del último libro terminado')],
      },
    ],
    assumptions: [],
    notes: [],
    examFallback: selfCheckExamDraft('culture', 'tus lecturas', 'Literatura'),
  };
}

const CULTURE_TOPICS: Record<string, { label: string; sub: string }> = {
  historia: { label: 'historia', sub: 'Historia' },
  arte: { label: 'arte', sub: 'Arte' },
  musica: { label: 'música', sub: 'Música' },
  cine: { label: 'cine', sub: 'Cine' },
  filosofia: { label: 'filosofía', sub: 'Filosofía' },
  ciencia: { label: 'ciencia', sub: 'Ciencia' },
  geografia: { label: 'geografía', sub: 'Geografía' },
  general: { label: 'cultura general', sub: 'Cultura general' },
};

function culturePlan({ p, minutes }: Ctx): Built {
  const K: SkillId = 'culture';
  const days = p.days ?? DEFAULT_DAYS.culture;
  const topic = CULTURE_TOPICS[p.focus ?? 'general'] ?? CULTURE_TOPICS.general!;
  const bank = BANKS_BY_ID.get('history-culture');
  const exam: QuestDraft = (p.focus === 'historia' || !p.focus) && bank ? bankExamDraft(bank) : selfCheckExamDraft(K, topic.label, topic.sub);
  return {
    skillIds: ['culture', 'intelligence'],
    days,
    summary: `Plan de ${topic.label} de ~${horizonText(days)}: mapa de temas, ${minutes} min al día, una pieza a fondo cada semana, examen, explicar un tema a alguien y una guía personal como proyecto final.`,
    phases: [
      { title: 'Mapa', description: 'Decide qué quieres conocer.' },
      { title: 'Exploración', description: 'Un poco cada día y una pieza a fondo cada semana.' },
      { title: 'Comprensión', description: 'Comprueba lo aprendido y explícalo.' },
      { title: 'Proyecto', description: 'Tu guía personal del tema.' },
    ],
    quests: [
      {
        key: 'map',
        phase: 0,
        title: `Mapa de ${topic.label}: qué quieres conocer`,
        description: 'Elige 5 subtemas, épocas, obras o preguntas que te interesen y ordénalos por curiosidad.',
        objective: 'Tener un mapa propio para explorar con intención.',
        skillId: K,
        subSkillName: topic.sub,
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 30,
        evaluationMethod: 'research',
        criteria: [C('Elegí 5 subtemas concretos', 2), C('Expliqué por qué me interesa cada uno', 2)],
        evidenceRequirements: [ev('text', 'Tu mapa de temas', 150)],
      },
      {
        key: 'daily',
        phase: 1,
        title: `${minutes} minutos de ${topic.label}`,
        description: 'Lee, escucha o mira algo de calidad sobre tu mapa de temas y anota una idea nueva.',
        objective: 'Explorar el tema un poco cada día.',
        skillId: K,
        subSkillName: topic.sub,
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C(`Dediqué al menos ${minutes} minutos`, 2), C('Anoté una idea nueva', 1)],
        evidenceRequirements: [logOf(K, 'Registro del día')],
      },
      {
        key: 'weekly',
        phase: 1,
        title: 'Una pieza a fondo por semana',
        description: 'Un documental, una obra, un libro o un artículo largo. Resume su contexto, su idea central y tu opinión.',
        objective: 'Profundizar en lugar de solo acumular datos.',
        skillId: K,
        subSkillName: topic.sub,
        category: 'weekly',
        difficulty: 'D',
        estimatedMinutes: 90,
        recurrence: 'weekly',
        evaluationMethod: 'reading_reflection',
        criteria: [C('Expliqué el contexto de la pieza', 2), C('Resumí su idea central', 2), C('Di mi opinión argumentada', 2)],
        evidenceRequirements: [ev('text', 'Tu resumen y opinión', 250)],
      },
      { ...exam, key: 'exam', phase: 2 },
      {
        key: 'explain',
        phase: 2,
        title: `Explica un tema de ${topic.label} a alguien`,
        description: 'Elige un subtema y explícaselo a otra persona en 10 minutos. Anota qué preguntas te hizo y cuáles no supiste responder.',
        objective: 'Comprobar que entiendes un tema al poder enseñarlo.',
        skillId: 'intelligence',
        subSkillName: 'Pensamiento crítico',
        category: 'side',
        difficulty: 'C',
        estimatedMinutes: 45,
        evaluationMethod: 'practical',
        criteria: [C('Lo expliqué durante al menos 10 minutos', 2), C('Respondí preguntas de la otra persona', 2), C('Anoté qué no supe responder', 2)],
        evidenceRequirements: [ev('text', 'Qué explicaste y qué preguntas surgieron', 250)],
      },
      {
        key: 'boss',
        phase: 3,
        title: `Proyecto: tu guía personal de ${topic.label}`,
        description: 'Una línea de tiempo, un mapa conceptual o una guía de una página con lo esencial de lo que aprendiste y tus recomendaciones.',
        objective: 'Sintetizar lo aprendido en una guía propia.',
        skillId: K,
        subSkillName: topic.sub,
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 180,
        evaluationMethod: 'project',
        criteria: [C('La guía cubre al menos 5 subtemas', 3), C('Está explicada con mis palabras', 2), C('Incluye fuentes y recomendaciones', 2)],
        evidenceRequirements: [ev('text', 'Tu guía o su contenido', 600), ev('any', 'Imagen, enlace o archivo de la guía')],
      },
    ],
    assumptions: p.focus ? [] : ['No indicaste un tema concreto; el plan es de cultura general. Puedes decir «mejor sobre filosofía».'],
    notes: [],
    examFallback: exam,
  };
}

function productivityPlan({ p, minutes }: Ctx): Built {
  const S: SkillId = 'strategy';
  const days = p.days ?? DEFAULT_DAYS.productivity;
  return {
    skillIds: ['strategy', 'emotional'],
    days,
    summary: `Plan de productividad de ~${horizonText(days)}: auditoría de tu tiempo, planificación diaria (${minutes} min), revisión semanal, un sistema propio de prioridades, tus disparadores de procrastinación y una semana de foco.`,
    phases: [
      { title: 'Auditoría', description: 'A dónde se va tu tiempo realmente.' },
      { title: 'Rutina', description: 'Planificar cada día y revisar cada semana.' },
      { title: 'Sistema', description: 'Prioridades claras y menos procrastinación.' },
      { title: 'Prueba', description: 'Una semana cumpliendo tu plan.' },
    ],
    quests: [
      {
        key: 'audit',
        phase: 0,
        title: 'Auditoría de tu tiempo (3 días)',
        description: 'Durante 3 días anota en bloques de una hora en qué se fue tu tiempo. Después resume qué te sorprendió.',
        objective: 'Saber en qué gastas tu tiempo de verdad.',
        skillId: S,
        subSkillName: 'Planificación',
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 60,
        evaluationMethod: 'research',
        criteria: [C('Registré 3 días completos', 3), C('Identifiqué mis 3 mayores fugas de tiempo', 2)],
        evidenceRequirements: [ev('text', 'Resumen de tu auditoría y conclusiones', 200)],
      },
      {
        key: 'daily',
        phase: 1,
        title: 'Planifica tu día: 3 prioridades',
        description: 'Cada mañana (o la noche anterior) elige 3 prioridades y bloquea tiempo para la más importante.',
        objective: 'Empezar cada día sabiendo qué importa.',
        skillId: S,
        subSkillName: 'Planificación',
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C('Definí 3 prioridades', 2), C('Anoté si cumplí la principal', 2)],
        evidenceRequirements: [logOf(S, 'Registro del día')],
      },
      {
        key: 'weekly',
        phase: 1,
        title: 'Revisión semanal',
        description: 'Revisa qué lograste, qué quedó pendiente y por qué. Define las 3 prioridades de la semana siguiente.',
        objective: 'Aprender cada semana y ajustar el rumbo.',
        skillId: S,
        subSkillName: 'Planificación',
        category: 'weekly',
        difficulty: 'D',
        estimatedMinutes: 30,
        recurrence: 'weekly',
        evaluationMethod: 'reading_reflection',
        criteria: [C('Revisé lo logrado y lo pendiente', 2), C('Identifiqué por qué quedó algo pendiente', 2), C('Definí 3 prioridades para la próxima semana', 2)],
        evidenceRequirements: [ev('text', 'Tu revisión semanal', 200)],
      },
      {
        key: 'system',
        phase: 2,
        title: 'Diseña tu sistema de prioridades',
        description: 'Clasifica tus tareas con la matriz de Eisenhower (urgente/importante) y diseña bloques de tiempo para lo importante.',
        objective: 'Tener un sistema simple para decidir qué hacer primero.',
        skillId: S,
        subSkillName: 'Toma de decisiones',
        category: 'side',
        difficulty: 'C',
        estimatedMinutes: 60,
        evaluationMethod: 'deliverable',
        criteria: [C('Clasifiqué mis tareas reales en la matriz', 2), C('Diseñé bloques de tiempo semanales', 3), C('Decidí qué delegar o eliminar', 2)],
        evidenceRequirements: [ev('text', 'Tu matriz y tus bloques de tiempo', 300)],
      },
      {
        key: 'triggers',
        phase: 2,
        title: 'Detecta tus disparadores de procrastinación',
        description: 'Durante una semana, cada vez que postergues algo anota qué tarea era, qué sentiste y qué hiciste en su lugar.',
        objective: 'Entender por qué postergas para responder distinto.',
        skillId: 'emotional',
        subSkillName: 'Autoconocimiento',
        category: 'special',
        difficulty: 'C',
        estimatedMinutes: 45,
        evaluationMethod: 'reading_reflection',
        criteria: [C('Registré al menos 5 momentos de procrastinación', 2), C('Identifiqué un patrón', 3), C('Definí una estrategia para ese patrón', 2)],
        evidenceRequirements: [ev('text', 'Tus registros, el patrón y tu estrategia', 250)],
      },
      {
        key: 'boss',
        phase: 3,
        title: 'Semana de foco: cumple tu plan 5 de 7 días',
        description: 'Aplica tu sistema durante una semana completa. Cumple tu prioridad principal al menos 5 de 7 días.',
        objective: 'Demostrar que tu sistema funciona en una semana real.',
        skillId: S,
        subSkillName: 'Planificación',
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 120,
        evaluationMethod: 'activity_log',
        criteria: [C('Cumplí la prioridad principal al menos 5 días', 3), C('Usé mi sistema de prioridades', 2), C('Escribí qué mantengo y qué ajusto', 2)],
        evidenceRequirements: [ev('text', 'Balance de la semana', 200), logOf(S, 'Registro del último día')],
      },
    ],
    assumptions: [],
    notes: [],
    examFallback: selfCheckExamDraft(S, 'productividad', 'Planificación'),
  };
}

function genericPlan({ p, minutes }: Ctx): Built {
  const learning = /\b(aprender|estudiar|entender|conocer)\b/.test(normalizeText(p.text));
  const main: SkillId = p.skills.find((s) => s !== 'strategy') ?? (learning ? 'intelligence' : 'strategy');
  const days = p.days ?? DEFAULT_DAYS.generic;
  const topic = truncate(p.title, 60);
  return {
    skillIds: main === 'strategy' ? ['strategy'] : [main, 'strategy'],
    days,
    summary: `Plan general de ~${horizonText(days)} para «${topic}»: define el objetivo con precisión, investiga cómo se logra, avanza ${minutes} min al día, revisa cada semana, alcanza un primer hito visible y demuestra el resultado.`,
    phases: [
      { title: 'Claridad', description: 'Qué quieres exactamente y cómo se consigue.' },
      { title: 'Constancia', description: 'Avance diario y revisión semanal.' },
      { title: 'Primer hito', description: 'Un resultado visible a mitad de camino.' },
      { title: 'Resultado', description: 'Demuestra lo que lograste.' },
    ],
    quests: [
      {
        key: 'define',
        phase: 0,
        title: 'Define tu objetivo con precisión',
        description: 'Escribe cómo sabrás que lo lograste (algo medible), por qué te importa, qué obstáculos esperas y cuál es el primer paso.',
        objective: 'Convertir una intención en un objetivo concreto y medible.',
        skillId: 'strategy',
        subSkillName: 'Planificación',
        category: 'main',
        difficulty: 'E',
        estimatedMinutes: 30,
        evaluationMethod: 'deliverable',
        criteria: [C('Definí un resultado medible', 3), C('Expliqué por qué me importa', 1), C('Identifiqué obstáculos y el primer paso', 2)],
        evidenceRequirements: [ev('text', 'Tu objetivo definido', 250)],
      },
      {
        key: 'research',
        phase: 0,
        title: 'Investiga cómo se logra',
        description: 'Busca 3 fuentes fiables o personas que lo hayan conseguido. Anota qué hicieron y qué errores evitar.',
        objective: 'Aprender de quienes ya lo lograron.',
        skillId: main,
        category: 'side',
        difficulty: 'E',
        estimatedMinutes: 60,
        evaluationMethod: 'research',
        criteria: [C('Consulté 3 fuentes o personas', 2), C('Resumí qué hicieron', 2), C('Anoté errores a evitar', 2)],
        evidenceRequirements: [ev('text', 'Resumen de tu investigación con fuentes', 250)],
      },
      {
        key: 'daily',
        phase: 1,
        title: `Avance diario (${minutes} min)`,
        description: 'Dedica tiempo cada día a tu objetivo y anota qué hiciste y qué aprendiste.',
        objective: `Avanzar al menos ${minutes} minutos al día.`,
        skillId: main,
        category: 'daily',
        difficulty: 'E',
        estimatedMinutes: minutes,
        recurrence: 'daily',
        evaluationMethod: 'activity_log',
        criteria: [C(`Trabajé al menos ${minutes} minutos en el objetivo`, 2), C('Anoté un avance o aprendizaje', 1)],
        evidenceRequirements: [logOf(main, 'Registro del día')],
      },
      {
        key: 'weekly',
        phase: 1,
        title: 'Revisión semanal del objetivo',
        description: 'Qué avanzaste, qué te frenó y qué harás distinto la próxima semana.',
        objective: 'Ajustar el rumbo cada semana.',
        skillId: 'strategy',
        subSkillName: 'Planificación',
        category: 'weekly',
        difficulty: 'D',
        estimatedMinutes: 20,
        recurrence: 'weekly',
        evaluationMethod: 'reading_reflection',
        criteria: [C('Revisé mis avances de la semana', 2), C('Identifiqué qué me frenó', 2), C('Definí un ajuste concreto', 2)],
        evidenceRequirements: [ev('text', 'Tu revisión semanal', 150)],
      },
      {
        key: 'milestone',
        phase: 2,
        title: 'Alcanza un primer hito visible',
        description: 'Define un resultado intermedio que se pueda ver o medir y consíguelo.',
        objective: 'Demostrar un avance real a mitad de camino.',
        skillId: main,
        category: 'side',
        difficulty: 'C',
        estimatedMinutes: 120,
        evaluationMethod: 'deliverable',
        criteria: [C('Definí el hito antes de empezar', 1), C('Lo alcancé', 3), C('Expliqué qué aprendí en el camino', 2)],
        evidenceRequirements: [ev('any', 'Prueba del hito (enlace, imagen o registro)'), ev('text', 'Qué lograste y qué aprendiste', 150)],
      },
      {
        key: 'boss',
        phase: 3,
        title: 'Demuestra el resultado',
        description: 'Muestra que alcanzaste tu objetivo según el resultado medible que definiste al inicio.',
        objective: 'Cumplir el resultado medible que definiste.',
        skillId: main,
        category: 'boss',
        difficulty: 'B',
        estimatedMinutes: 180,
        evaluationMethod: 'project',
        criteria: [C('Cumplí el resultado medible definido', 3), C('Comparé con mi punto de partida', 2), C('Definí el siguiente paso', 1, false)],
        evidenceRequirements: [ev('any', 'Prueba del resultado (enlace, imagen o registro)'), ev('text', 'Balance final', 250)],
      },
    ],
    assumptions: ['No reconocí un ámbito concreto, así que el plan es general. Cuanto más concreto seas (qué, cuánto y para cuándo), mejor será el plan.'],
    notes: [],
    examFallback: selfCheckExamDraft(main, topic),
  };
}

const BUILDERS: Record<TemplateKey, (ctx: Ctx) => Built> = {
  language: languagePlan,
  programming: programmingPlan,
  finance: financePlan,
  fitness: fitnessPlan,
  speaking: speakingPlan,
  wellbeing: wellbeingPlan,
  reading: readingPlan,
  culture: culturePlan,
  productivity: productivityPlan,
  generic: genericPlan,
};

/* ------------------------------------------------------------------ */
/* Construcción del plan                                               */
/* ------------------------------------------------------------------ */

export function buildPlan(params: PlanParams): GoalPlan {
  const minutes = params.minutes ?? Math.min(180, round5(DEFAULT_MINUTES[params.template] * (1 + 0.25 * params.shift)));
  const built = BUILDERS[params.template]({ p: params, minutes });
  const assumptions = [...built.assumptions];
  if (!params.minutes) assumptions.push(`Supuse ${minutes} minutos al día. Dime cuánto tiempo tienes («solo tengo 15 minutos»).`);
  if (!params.days && params.template !== 'language') assumptions.push(`Plazo de referencia: ~${horizonText(built.days)}. Es una guía, no una penalización; cámbialo con «en 6 meses».`);

  let quests = built.quests.filter((q) => !q.key || !params.removed.includes(q.key));
  if (params.exam === 'no') quests = quests.filter((q) => q.category !== 'exam');
  if (params.exam === 'yes' && !quests.some((q) => q.category === 'exam')) quests.push({ ...built.examFallback, key: 'exam', phase: 2 });
  if (quests.length === 0) quests = built.quests.filter((q) => q.category === 'boss');

  quests = quests
    .map((q) => {
      const difficulty = q.category === 'exam' ? q.difficulty : shiftRank(q.difficulty, params.shift);
      const shifted = ensureEvidence({ ...q, difficulty });
      const deadlineDays = deadlineFor(shifted, built.days);
      const out: PlanQuest = { ...shifted };
      delete out.deadlineDays;
      if (deadlineDays) out.deadlineDays = deadlineDays;
      return out;
    })
    .sort((a, b) => (a.phase ?? 0) - (b.phase ?? 0));

  return {
    goal: {
      title: truncate(params.title, 120),
      description: params.text.slice(0, 1000),
      skillIds: unique([...built.skillIds, ...quests.map((q) => q.skillId)]).slice(0, 8),
      subSkills: uniqueSubSkills(quests).slice(0, 8),
      targetDays: Math.min(730, Math.max(7, built.days)),
    },
    summary: built.summary.slice(0, 800),
    phases: built.phases,
    quests: quests.slice(0, 12),
    assumptions: assumptions.slice(0, 6),
    notes: built.notes.slice(0, 6),
    meta: toMeta(params),
  };
}

/** Plan a partir del texto del jugador (atajo de parse + build). */
export function planFromText(text: string): GoalPlan {
  return buildPlan(parseGoalRequest(text));
}

const unique = <T>(items: T[]) => [...new Set(items)];

function uniqueSubSkills(quests: PlanQuest[]): Array<{ skillId: SkillId; name: string }> {
  const seen = new Set<string>();
  const out: Array<{ skillId: SkillId; name: string }> = [];
  for (const q of quests) {
    if (!q.subSkillName) continue;
    const id = `${q.skillId}:${normalizeText(q.subSkillName)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ skillId: q.skillId, name: q.subSkillName });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Ajustes del plan                                                    */
/* ------------------------------------------------------------------ */

export const REVISION_HELP =
  'No entendí qué cambiar. En modo local puedo: hacerlo más fácil o más difícil, quitar una misión («quita la misión 3», «sin examen»), usar menos misiones, cambiar los minutos al día («solo tengo 15 minutos»), el plazo («en 6 meses»), el nivel de idioma («tengo B1, quiero C1») o el idioma. También puedes aceptar el plan y editar cada misión después.';

interface RevisionRequest {
  shift?: number;
  removeIndexes: number[];
  removeCategories: QuestCategory[];
  fewer: boolean;
  more: boolean;
  minutes?: number;
  minutesFactor?: number;
  days?: number;
  daysFactor?: number;
  current?: Cefr;
  target?: Cefr;
  exam?: 'yes' | 'no';
  language?: string;
  focus?: string;
}

/** Entiende una petición de ajuste («más fácil», «quita la 3», «solo 15 minutos»…). */
export function parseRevision(instruction: string, plan: GoalPlan, template?: TemplateKey): RevisionRequest {
  const n = normalizeText(instruction);
  const req: RevisionRequest = { removeIndexes: [], removeCategories: [], fewer: false, more: false };

  if (/\b(mas (facil|sencill[oa]|liger[oa]|suave|relajad[oa]|tranquil[oa])|menos (dificil|intens[oa]|exigente|pesad[oa])|baja(r)? la dificultad|bajale)\b/.test(n)) req.shift = -1;
  else if (/\b(mas (dificil|exigente|intens[oa]|retador[a]?|desafiante|dur[oa])|sube(r)? la dificultad|subele|mas reto)\b/.test(n)) req.shift = 1;

  const removal = /\b(quita|quitar|quitale|elimina|eliminar|borra|borrar|saca|sacar|sin)\b(.*)$/.exec(n);
  if (removal) {
    const clause = removal[2] ?? '';
    for (const m of clause.matchAll(/\b(\d{1,2})\b(?!\s*(min|minutos|h|horas|meses|semanas|dias|anos?)\b)/g)) {
      const index = Number(m[1]) - 1;
      if (index >= 0 && index < plan.quests.length) req.removeIndexes.push(index);
    }
    if (/\bultima\b/.test(clause)) req.removeIndexes.push(plan.quests.length - 1);
    if (/\b(diaria|diario|diarias)\b/.test(clause)) req.removeCategories.push('daily');
    if (/\b(semanal|semanales)\b/.test(clause)) req.removeCategories.push('weekly');
    if (/\b(jefe|boss|final|simulacro)\b/.test(clause)) req.removeCategories.push('boss');
    if (/\b(examen|examenes|evaluacion)\b/.test(clause)) req.exam = 'no';
  }
  if (/\b(no quiero (el |un |ningun )?examen|sin examen|sin evaluacion final)\b/.test(n)) req.exam = 'no';
  else if (/\b(con examen|(agrega|anade|incluye|pon|ponme|quiero|anademe|agregame)( un| el)? examen)\b/.test(n)) req.exam = 'yes';

  if (/\b(menos misiones|menos tareas|plan mas corto|mas corto|mas simple|mas sencillo el plan)\b/.test(n)) req.fewer = true;
  if (/\b(mas misiones|devuelve|recupera|vuelve a poner|restaura)\b/.test(n)) req.more = true;

  const perDay = /\b(al dia|diario|diaria|por dia|cada dia)\b/.test(n);
  const minutes = detectMinutesPerDay(instruction);
  if (minutes) req.minutes = minutes;
  else if (/\b(poco tiempo|menos minutos)\b/.test(n) || (perDay && /\bmenos tiempo\b/.test(n))) req.minutesFactor = 2 / 3;
  else if (/\bmas minutos\b/.test(n) || (perDay && /\bmas tiempo\b/.test(n))) req.minutesFactor = 1.5;

  const days = detectHorizonDays(instruction);
  if (days) req.days = days;
  else if (!perDay && /\b(mas plazo|sin prisa|con calma|mas despacio|mas lento|mas tiempo)\b/.test(n)) req.daysFactor = 1.5;
  else if (!perDay && /\b(menos plazo|mas rapido|cuanto antes|menos tiempo)\b/.test(n)) req.daysFactor = 0.75;

  const cefr = detectCefr(instruction);
  // «tengo B1» sin meta: solo cambia el nivel actual.
  if (cefr.current) req.current = cefr.current;
  if (cefr.target) req.target = cefr.target;

  const lang = detectLanguage(instruction);
  if (lang) req.language = lang.key;

  if (template) {
    const detected = detectTemplate(instruction);
    if (detected.focus && detected.template === template) req.focus = detected.focus;
    else if (template === 'speaking' && hasPhrase(n, 'hablar en publico')) req.focus = 'public';
  }
  return req;
}

/** Ajusta un plan siguiendo la instrucción del jugador. Nunca inventa: si no entiende, lo dice. */
export function revisePlanLocally(plan: GoalPlan, instruction: string): PlanRevision {
  const params = plan.meta ? paramsFromMeta(plan.meta, plan.goal.description) : null;
  return params ? reviseLocalPlan(plan, params, instruction) : reviseExternalPlan(plan, instruction);
}

function reviseLocalPlan(plan: GoalPlan, params: PlanParams, instruction: string): PlanRevision {
  const req = parseRevision(instruction, plan, params.template);
  const next: PlanParams = { ...params, removed: [...params.removed] };
  const changes: string[] = [];
  const limits: string[] = [];

  if (req.shift) {
    const shift = Math.min(2, Math.max(-2, params.shift + req.shift));
    if (shift === params.shift) limits.push(req.shift < 0 ? 'la dificultad ya está al mínimo' : 'la dificultad ya está al máximo');
    else {
      next.shift = shift;
      changes.push(req.shift < 0 ? 'bajé la dificultad' : 'subí la dificultad');
    }
  }

  const removeKeys = new Set<string>();
  for (const i of req.removeIndexes) {
    const key = plan.quests[i]?.key;
    if (key) removeKeys.add(key);
  }
  for (const q of plan.quests) if (q.key && req.removeCategories.includes(q.category)) removeKeys.add(q.key);
  if (req.fewer) for (const q of plan.quests) if (q.key && (q.phase ?? 0) >= 2 && (q.category === 'side' || q.category === 'special')) removeKeys.add(q.key);
  if (removeKeys.size) {
    const remaining = plan.quests.filter((q) => !q.key || !removeKeys.has(q.key));
    if (remaining.length === 0) limits.push('no puedo quitar todas las misiones');
    else {
      const titles = plan.quests.filter((q) => q.key && removeKeys.has(q.key)).map((q) => `«${truncate(q.title, 50)}»`);
      next.removed = unique([...next.removed, ...removeKeys]);
      changes.push(`quité ${titles.join(', ')}`);
    }
  } else if (req.fewer) limits.push('el plan ya tiene las misiones mínimas');

  if (req.more) {
    if (params.removed.length) {
      next.removed = [];
      changes.push('recuperé las misiones que habías quitado');
    } else if (!plan.quests.some((q) => q.category === 'exam')) {
      next.exam = 'yes';
      changes.push('añadí un examen');
    } else limits.push('el plan ya incluye todas las misiones de la plantilla; puedes crear misiones propias desde QUESTS');
  }

  if (req.exam === 'no' && plan.quests.some((q) => q.category === 'exam')) {
    next.exam = 'no';
    if (!changes.some((c) => c.includes('xamen'))) changes.push('quité el examen');
  } else if (req.exam === 'yes' && !plan.quests.some((q) => q.category === 'exam')) {
    next.exam = 'yes';
    changes.push('añadí un examen');
  }

  if (req.minutes && req.minutes !== params.minutes) {
    next.minutes = req.minutes;
    changes.push(`${req.minutes} min al día`);
  } else if (req.minutesFactor) {
    const base = params.minutes ?? DEFAULT_MINUTES[params.template];
    next.minutes = Math.min(180, round5(base * req.minutesFactor));
    changes.push(`${next.minutes} min al día`);
  }

  if (req.days && req.days !== params.days) {
    next.days = req.days;
    changes.push(`plazo de ~${horizonText(req.days)}`);
  } else if (req.daysFactor) {
    next.days = Math.min(730, Math.max(7, Math.round((plan.goal.targetDays ?? 90) * req.daysFactor)));
    changes.push(`plazo de ~${horizonText(next.days)}`);
  }

  if (params.template === 'language') {
    if (req.language && req.language !== params.language) {
      next.language = req.language;
      changes.push(`ahora es para ${languageByKey(req.language)?.name ?? 'otro idioma'}`);
    }
    if (req.current || req.target) {
      if (req.current) next.current = req.current;
      if (req.target) next.target = req.target;
      if (next.current && next.target && CEFR.indexOf(next.target) <= CEFR.indexOf(next.current)) next.target = undefined;
      changes.push(`nivel ${next.current ?? '?'} → ${next.target ?? 'siguiente nivel'}`);
      // El plazo por defecto depende de los niveles: se recalcula salvo que el jugador lo fijara.
    }
  } else if (req.current || req.target || req.language) {
    limits.push('los niveles e idiomas solo aplican a planes de idiomas');
  }

  if (req.focus && req.focus !== params.focus) {
    next.focus = req.focus;
    changes.push('cambié el enfoque');
  }

  if (!changes.length) {
    return { understood: false, note: limits.length ? `No cambié nada: ${limits.join('; ')}.` : REVISION_HELP };
  }
  const note = `Ajusté el plan: ${changes.join(', ')}.${limits.length ? ` Ten en cuenta que ${limits.join('; ')}.` : ''}`;
  return { understood: true, plan: buildPlan(next), note: note.slice(0, 800) };
}

/** Planes que no vienen de una plantilla local (p. ej. de la IA): ajustes directos sobre las misiones. */
function reviseExternalPlan(plan: GoalPlan, instruction: string): PlanRevision {
  const req = parseRevision(instruction, plan);
  const changes: string[] = [];
  const limits: string[] = [];
  let quests = [...plan.quests];
  let targetDays = plan.goal.targetDays;

  if (req.shift) {
    quests = quests.map((q) => (q.category === 'exam' ? q : ensureEvidence({ ...q, difficulty: shiftRank(q.difficulty, req.shift!) })));
    changes.push(req.shift < 0 ? 'bajé la dificultad' : 'subí la dificultad');
  }

  const remove = new Set<number>(req.removeIndexes);
  quests.forEach((q, i) => {
    if (req.removeCategories.includes(q.category) || (req.exam === 'no' && q.category === 'exam')) remove.add(i);
  });
  if (req.fewer) quests.forEach((q, i) => (q.category === 'side' || q.category === 'special') && remove.add(i));
  if (remove.size) {
    const remaining = quests.filter((_, i) => !remove.has(i));
    if (remaining.length) {
      changes.push(`quité ${remove.size === 1 ? 'una misión' : `${remove.size} misiones`}`);
      quests = remaining;
    } else limits.push('no puedo quitar todas las misiones');
  }

  if (req.exam === 'yes' && !quests.some((q) => q.category === 'exam') && quests.length < 12) {
    const main = plan.goal.skillIds[0] ?? quests[0]!.skillId;
    quests.push({ ...selfCheckExamDraft(main, plan.goal.title), phase: 2 });
    changes.push('añadí un examen de autoevaluación');
  }

  const newMinutes = req.minutes;
  if (newMinutes || req.minutesFactor) {
    let touched = false;
    quests = quests.map((q) => {
      if (q.recurrence !== 'daily') return q;
      touched = true;
      return { ...q, estimatedMinutes: Math.min(180, newMinutes ?? round5(q.estimatedMinutes * req.minutesFactor!)) };
    });
    if (touched) changes.push(newMinutes ? `${newMinutes} min en las misiones diarias` : 'ajusté los minutos de las misiones diarias');
    else limits.push('el plan no tiene misiones diarias a las que cambiar los minutos');
  }

  const days = req.days ?? (req.daysFactor ? Math.round((targetDays ?? 90) * req.daysFactor) : undefined);
  if (days) {
    const old = targetDays ?? 90;
    targetDays = Math.min(730, Math.max(7, days));
    quests = quests.map((q) => (q.deadlineDays ? { ...q, deadlineDays: Math.min(365, Math.max(1, Math.round((q.deadlineDays * targetDays!) / old))) } : q));
    changes.push(`plazo de ~${horizonText(targetDays)}`);
  }

  if (req.current || req.target || req.language || req.focus) {
    limits.push('cambiar el idioma, el nivel o el enfoque requiere regenerar el plan con el proveedor de IA');
  }

  if (!changes.length) {
    return { understood: false, note: limits.length ? `No cambié nada: ${limits.join('; ')}.` : REVISION_HELP };
  }
  const note = `Ajusté el plan en modo local: ${changes.join(', ')}.${limits.length ? ` Además: ${limits.join('; ')}.` : ''}`;
  return { understood: true, plan: { ...plan, goal: { ...plan.goal, targetDays }, quests }, note: note.slice(0, 800) };
}
