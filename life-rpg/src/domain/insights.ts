/**
 * SYSTEM INSIGHTS de una skill, generados con reglas locales y deterministas
 * a partir de los registros del jugador. No es IA: la interfaz lo indica.
 */
import { diffDays } from '@/lib/dates';
import { capitalize, normalizeText, tokenize, truncate } from '@/lib/text';
import type { QuestDraft } from './questDraft';
import type { DailyLog, SubSkill } from './schemas';
import type { SkillDef } from './skills';

export interface InsightPattern {
  id: string;
  tone: 'positive' | 'neutral' | 'attention';
  text: string;
}

export interface SkillInsights {
  analyzed: number;
  learnings: Array<{ logId: string; date: string; activity: string; text: string }>;
  questions: string[];
  patterns: InsightPattern[];
  topics: string[];
  suggestions: QuestDraft[];
}

/** Campos guiados donde el jugador anota obstáculos o cosas por mejorar. */
const STRUGGLE_KEYS = ['difficulties', 'improve', 'problem'];

const sortRecent = (a: DailyLog, b: DailyLog) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date));

/** Palabras que más se repiten en las actividades y aprendizajes recientes. */
export function recurringTopics(logs: DailyLog[], limit = 3): string[] {
  const counts = new Map<string, { count: number; label: string }>();
  for (const log of logs) {
    const seen = new Set<string>();
    for (const raw of `${log.activity} ${log.learning ?? ''}`.split(/[^\p{L}\p{N}+#]+/u)) {
      const key = normalizeText(raw);
      if (!key || seen.has(key) || !tokenize(raw).length) continue;
      seen.add(key);
      const entry = counts.get(key) ?? { count: 0, label: raw.toLowerCase() };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .filter((c) => c.count >= 2)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es'))
    .slice(0, limit)
    .map((c) => c.label);
}

/** Días desde una fecha fija (exacto, sin efectos del horario de verano). */
const dayNumber = (date: string) => Math.max(0, diffDays(date, '2000-01-01'));

/** Pregunta de reflexión del día para una skill (rota a diario). */
export function promptOfTheDay(skill: SkillDef, today: string): string {
  return skill.reflectionPrompts[dayNumber(today) % skill.reflectionPrompts.length] ?? '';
}

export function buildSkillInsights(input: { skill: SkillDef; logs: DailyLog[]; subSkills: SubSkill[]; today: string }): SkillInsights {
  const { skill, today } = input;
  const logs = [...input.logs].sort(sortRecent);
  const recent = logs.slice(0, 20);
  const patterns: InsightPattern[] = [];

  const learnings = logs
    .filter((l) => (l.learning ?? '').trim().length >= 10)
    .slice(0, 4)
    .map((l) => ({ logId: l.id, date: l.date, activity: l.activity, text: truncate(l.learning!.trim(), 220) }));

  const topics = recurringTopics(recent);
  const activeDays14 = new Set(logs.filter((l) => diffDays(today, l.date) >= 0 && diffDays(today, l.date) < 14).map((l) => l.date)).size;
  const last = logs[0];
  const daysSinceLast = last ? diffDays(today, last.date) : null;

  if (!last) {
    patterns.push({
      id: 'empty',
      tone: 'neutral',
      text: `Aún no hay registros en ${skill.name}. Tu primer registro activará el análisis de THE SYSTEM.`,
    });
  } else {
    if (activeDays14 >= 5) {
      patterns.push({ id: 'consistency', tone: 'positive', text: `Constancia sólida: registraste actividad en ${activeDays14} de los últimos 14 días.` });
    } else if (activeDays14 >= 2) {
      patterns.push({ id: 'consistency', tone: 'neutral', text: `Registraste actividad en ${activeDays14} de los últimos 14 días. Dos o tres sesiones breves por semana consolidan más que una sesión larga.` });
    } else if (daysSinceLast !== null && daysSinceLast >= 7) {
      patterns.push({
        id: 'pause',
        tone: 'attention',
        text: `Han pasado ${daysSinceLast} días desde tu último registro. Descansar no te quita progreso; retomar con una sesión corta de 15 minutos es suficiente.`,
      });
    }

    const withDuration = logs.filter((l) => l.durationMin && diffDays(today, l.date) < 30);
    if (withDuration.length >= 2) {
      const avg = Math.round(withDuration.reduce((s, l) => s + (l.durationMin ?? 0), 0) / withDuration.length);
      patterns.push({ id: 'duration', tone: 'neutral', text: `Tus sesiones recientes duran en promedio ${avg} minutos.` });
    }

    const counts = new Map<string, number>();
    for (const l of logs) if (l.subSkillId) counts.set(l.subSkillId, (counts.get(l.subSkillId) ?? 0) + 1);
    const ranked = input.subSkills.filter((s) => counts.has(s.id)).sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
    const untrained = input.subSkills.filter((s) => !counts.has(s.id));
    if (ranked[0]) {
      patterns.push({
        id: 'focus',
        tone: 'positive',
        text: `Tu subhabilidad más entrenada es «${ranked[0].name}» (${counts.get(ranked[0].id)} registro${counts.get(ranked[0].id) === 1 ? '' : 's'}).`,
      });
    }
    if (untrained.length && untrained.length < input.subSkills.length) {
      patterns.push({
        id: 'gaps',
        tone: 'attention',
        text: `Sin entrenamiento registrado: ${untrained.slice(0, 3).map((s) => `«${s.name}»`).join(', ')}.`,
      });
    }
    if (topics.length) {
      patterns.push({ id: 'topics', tone: 'neutral', text: `Temas recurrentes: ${topics.join(', ')}.` });
    }
    const reflective = recent.filter((l) => (l.reflection ?? '').trim().length >= 40).length;
    if (recent.length >= 3 && reflective / recent.length < 0.4) {
      patterns.push({
        id: 'reflection',
        tone: 'attention',
        text: `Solo ${reflective} de tus últimos ${recent.length} registros incluyen una reflexión desarrollada. Escribir qué harías distinto multiplica lo que aprendes.`,
      });
    }
  }

  const questions: string[] = [];
  const struggle = recent.map((l) => STRUGGLE_KEYS.map((k) => l.fields[k]?.trim()).find(Boolean)).find(Boolean);
  if (struggle) questions.push(`¿Qué recurso, persona o método podría ayudarte con «${truncate(struggle, 70)}»?`);
  if (last) questions.push(`¿Cómo aplicarías lo trabajado en «${truncate(last.activity, 60)}» en una situación real esta semana?`);
  const start = dayNumber(today);
  for (let i = 0; questions.length < 4 && i < skill.reflectionPrompts.length; i++) {
    const prompt = skill.reflectionPrompts[(start + i) % skill.reflectionPrompts.length]!;
    if (!questions.includes(prompt)) questions.push(prompt);
  }

  return {
    analyzed: logs.length,
    learnings,
    questions,
    patterns,
    topics,
    suggestions: suggestQuests({ skill, subSkills: input.subSkills, logs, topics, activeDays14 }),
  };
}

function suggestQuests({
  skill,
  subSkills,
  logs,
  topics,
  activeDays14,
}: {
  skill: SkillDef;
  subSkills: SubSkill[];
  logs: DailyLog[];
  topics: string[];
  activeDays14: number;
}): QuestDraft[] {
  const out: QuestDraft[] = [];
  const trained = new Set(logs.map((l) => l.subSkillId).filter(Boolean));
  const untrained = subSkills.find((s) => !trained.has(s.id));

  if (untrained) {
    out.push({
      title: `Primer paso en ${untrained.name}`,
      description: `THE SYSTEM detectó que «${untrained.name}» todavía no tiene entrenamiento registrado en ${skill.name}. Dedica una sesión enfocada a explorarla.`,
      objective: `Completar una sesión de 30 minutos de ${untrained.name} y registrar lo aprendido.`,
      skillId: skill.id,
      subSkillName: untrained.name,
      category: 'side',
      difficulty: 'E',
      estimatedMinutes: 30,
      deadlineDays: 7,
      evaluationMethod: 'activity_log',
      criteria: [
        { text: 'Dediqué al menos 30 minutos a la sesión', weight: 2, required: true },
        { text: 'Registré con mis palabras qué aprendí', weight: 3, required: true },
        { text: 'Identifiqué un siguiente paso concreto', weight: 1, required: false },
      ],
      evidenceRequirements: [{ kind: 'log', description: `Sesión dedicada a ${untrained.name}` }],
    });
  }

  if (topics[0]) {
    out.push({
      title: `Profundiza: ${capitalize(topics[0])}`,
      description: `«${topics[0]}» aparece una y otra vez en tus registros. Convierte esa curiosidad en conocimiento sólido investigando una fuente nueva.`,
      objective: `Investigar «${topics[0]}» en una fuente nueva y explicarlo con tus palabras.`,
      skillId: skill.id,
      category: 'side',
      difficulty: 'D',
      estimatedMinutes: 60,
      deadlineDays: 7,
      evaluationMethod: 'reading_reflection',
      criteria: [
        { text: 'Consulté al menos una fuente que no había usado', weight: 2, required: true },
        { text: 'Escribí un resumen con mis propias palabras', weight: 3, required: true },
        { text: 'Formulé una pregunta abierta para seguir investigando', weight: 1, required: false },
      ],
      evidenceRequirements: [
        { kind: 'text', description: 'Resumen de lo investigado', minChars: 400 },
        { kind: 'link', description: 'Enlace a la fuente consultada' },
      ],
    });
  }

  if (activeDays14 < 4) {
    out.push({
      title: `Constancia en ${skill.name}`,
      description: 'Tres sesiones breves en días distintos construyen el hábito mejor que una sesión larga.',
      objective: `Registrar 3 sesiones de ${skill.name} en días distintos durante la semana.`,
      skillId: skill.id,
      category: 'weekly',
      difficulty: 'D',
      estimatedMinutes: 90,
      deadlineDays: 7,
      evaluationMethod: 'activity_log',
      criteria: [
        { text: 'Registré 3 sesiones en días distintos', weight: 3, required: true },
        { text: 'Cada registro incluye aprendizaje y reflexión', weight: 2, required: true },
      ],
      evidenceRequirements: [
        { kind: 'log', description: 'Sesión 1' },
        { kind: 'log', description: 'Sesión 2' },
        { kind: 'log', description: 'Sesión 3' },
      ],
    });
  } else {
    out.push({
      title: `Desafío práctico de ${skill.name}`,
      description: 'Tu constancia es buena. Es momento de demostrar lo aprendido en una situación práctica.',
      objective: `Aplicar lo aprendido en ${skill.name} a un caso real y documentar el resultado.`,
      skillId: skill.id,
      category: 'special',
      difficulty: 'C',
      estimatedMinutes: 90,
      deadlineDays: 10,
      evaluationMethod: 'practical',
      criteria: [
        { text: 'Elegí un caso real y concreto', weight: 2, required: true },
        { text: 'Apliqué al menos dos cosas aprendidas en mis registros', weight: 3, required: true },
        { text: 'Documenté el resultado y qué mejoraría', weight: 2, required: true },
      ],
      evidenceRequirements: [
        { kind: 'text', description: 'Descripción del caso, lo aplicado y el resultado', minChars: 400 },
        { kind: 'any', description: 'Evidencia del resultado (enlace, imagen o registro)' },
      ],
    });
  }
  return out.slice(0, 3);
}
