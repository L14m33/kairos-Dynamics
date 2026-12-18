/**
 * Exámenes en modo local.
 *
 * 1. Bancos verificados: preguntas escritas y revisadas a mano, con una sola
 *    respuesta correcta inequívoca. NO son generadas por IA.
 * 2. Repaso de tus registros: preguntas abiertas construidas con lo que tú
 *    mismo escribiste en el diario (los puntos clave son tus aprendizajes).
 *
 * Sobre cualquier otro tema, THE SYSTEM lo dice en lugar de inventar preguntas.
 */
import type { DraftQuestion, QuestDraft } from '@/domain/questDraft';
import type { DailyLog, Rank, SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { diffDays, formatDay } from '@/lib/dates';
import { normalizeText, truncate } from '@/lib/text';
import { hasPhrase } from './understand';

export interface ExamBank {
  id: string;
  title: string;
  description: string;
  skillId: SkillId;
  subSkillName?: string;
  difficulty: Rank;
  minutes: number;
  /** Palabras (normalizadas) que lo identifican en una petición. */
  keywords: string[];
  questions: DraftQuestion[];
}

const mc = (prompt: string, options: string[], correctIndex: number, points = 1): DraftQuestion => ({ type: 'multiple_choice', prompt, options, correctIndex, points });
const tf = (prompt: string, correct: boolean, points = 1): DraftQuestion => ({ type: 'true_false', prompt, correct, points });
const openQ = (prompt: string, keyPoints: string[], points = 3): DraftQuestion => ({ type: 'open', prompt, keyPoints, points });

export const EXAM_BANKS: ExamBank[] = [
  {
    id: 'english-b1b2',
    title: 'Examen de gramática inglesa (B1–B2)',
    description: 'Estructuras clave de nivel intermedio: condicionales, tiempos perfectos, voz pasiva y cuantificadores.',
    skillId: 'intelligence',
    subSkillName: 'Idiomas',
    difficulty: 'D',
    minutes: 15,
    keywords: ['ingles', 'english', 'gramatica inglesa', 'grammar', 'b1', 'b2'],
    questions: [
      mc('If I ___ more free time, I would learn to play the guitar.', ['have', 'had', 'will have', 'having'], 1),
      mc('She has lived in this city ___ 2015.', ['for', 'since', 'during', 'from'], 1),
      mc('By the time we arrived at the cinema, the film ___.', ['started', 'has started', 'had started', 'starts'], 2),
      mc("I'm really looking forward to ___ you next week.", ['see', 'seeing', 'saw', 'have seen'], 1),
      mc('The report ___ by the manager yesterday.', ['was written', 'wrote', 'has written', 'is writing'], 0),
      mc("There isn't ___ milk left in the fridge.", ['some', 'any', 'many', 'a few'], 1),
      mc('If it rains tomorrow, we ___ stay at home.', ['will', 'would', 'would have', 'had'], 0),
      mc('This is the ___ book I have ever read.', ['more interesting', 'most interesting', 'interestingest', 'much interesting'], 1),
      tf('"Advice" is an uncountable noun in English.', true),
      tf('"Actually" means "currently" in English.', false),
      openQ('Write three sentences about last weekend using the past simple.', [
        'Uses the past simple correctly in all three sentences',
        'Includes at least one irregular verb (went, saw, ate…)',
        'Each sentence has a clear subject and verb',
      ]),
    ],
  },
  {
    id: 'finance-basics',
    title: 'Examen de finanzas personales básicas',
    description: 'Interés compuesto, inflación, fondo de emergencia, diversificación y presupuesto.',
    skillId: 'finance',
    subSkillName: 'Finanzas personales',
    difficulty: 'E',
    minutes: 15,
    keywords: ['finanzas', 'financiero', 'financiera', 'dinero', 'ahorro', 'ahorrar', 'interes', 'inflacion', 'presupuesto', 'inversion', 'invertir'],
    questions: [
      mc('Si inviertes 1000 con un interés compuesto del 10 % anual, sin aportes ni comisiones, ¿cuánto tendrás tras 2 años?', ['1200', '1210', '1100', '1221'], 1),
      tf('La inflación reduce el poder adquisitivo del dinero que guardas sin rendimiento.', true),
      mc('¿Qué es un fondo de emergencia?', ['Ahorro disponible para imprevistos', 'Una inversión de alto riesgo', 'Un préstamo bancario', 'Un seguro de vida'], 0),
      tf('Diversificar significa poner todo tu dinero en una sola inversión.', false),
      mc('Con ingresos de 2000 al mes y la regla 50/30/20, ¿cuánto destinarías a ahorro o deudas?', ['200', '400', '600', '1000'], 1),
      mc('¿Cuál de estos suele ser un gasto fijo?', ['La renta o hipoteca', 'Una cena fuera', 'Un regalo', 'Una entrada de cine'], 0),
      openQ('Explica la diferencia entre un gasto fijo y uno variable, con un ejemplo de cada uno.', [
        'Un gasto fijo se repite con un monto similar cada periodo',
        'Un gasto variable cambia según lo que consumes',
        'Da un ejemplo correcto de cada tipo',
      ]),
    ],
  },
  {
    id: 'programming-basics',
    title: 'Examen de fundamentos de programación',
    description: 'Conceptos que comparten casi todos los lenguajes: variables, condiciones, bucles, funciones y control de versiones.',
    skillId: 'technology',
    subSkillName: 'Programación',
    difficulty: 'E',
    minutes: 15,
    keywords: ['programacion', 'programar', 'codigo', 'python', 'javascript', 'typescript', 'java', 'algoritmos', 'software', 'desarrollo'],
    questions: [
      mc('¿Qué estructura repite un bloque de código mientras se cumpla una condición?', ['while', 'if', 'return', 'import'], 0),
      mc('En este pseudocódigo: x = 3; x = x + 2; imprimir(x). ¿Qué se imprime?', ['3', '5', '2', '32'], 1),
      tf('En Python, JavaScript y Java, el primer elemento de una lista o arreglo tiene índice 0.', true),
      tf('Una función puede recibir parámetros y devolver un valor.', true),
      mc('¿Para qué sirve Git?', ['Control de versiones del código', 'Diseñar interfaces', 'Alojar dominios web', 'Comprimir imágenes'], 0),
      mc('¿Qué devuelve la condición (5 > 3) and (2 > 4)?', ['Verdadero', 'Falso', 'Un error', '5'], 1),
      openQ('Explica con tus palabras qué es una variable.', [
        'Es un nombre que guarda un valor',
        'Su valor puede cambiar mientras el programa se ejecuta',
        'El valor tiene un tipo (número, texto…)',
      ]),
    ],
  },
  {
    id: 'history-culture',
    title: 'Examen de historia y cultura general',
    description: 'Hitos de la historia, el arte y la literatura que conviene conocer.',
    skillId: 'culture',
    subSkillName: 'Historia',
    difficulty: 'E',
    minutes: 10,
    keywords: ['historia', 'cultura', 'cultura general', 'arte', 'literatura', 'historico'],
    questions: [
      mc('¿En qué año comenzó la Revolución francesa?', ['1776', '1789', '1812', '1848'], 1),
      mc('¿Quién pintó «La noche estrellada»?', ['Vincent van Gogh', 'Claude Monet', 'Pablo Picasso', 'Salvador Dalí'], 0),
      tf('La imprenta de tipos móviles de Gutenberg se desarrolló en el siglo XV.', true),
      mc('¿Qué civilización construyó Machu Picchu?', ['Inca', 'Maya', 'Mexica', 'Olmeca'], 0),
      tf('«Don Quijote de la Mancha» fue escrito por Lope de Vega.', false),
      openQ('¿Por qué fue tan importante la imprenta para la difusión del conocimiento?', [
        'Abarató y aceleró la producción de libros',
        'Más personas pudieron acceder a los textos',
        'Facilitó la difusión de ideas (ciencia, religión, política)',
      ]),
    ],
  },
];

export const BANKS_BY_ID = new Map(EXAM_BANKS.map((b) => [b.id, b]));

/** Banco verificado que corresponde a un tema o skill, si existe. */
export function findBank(topic: string, skillId?: SkillId): ExamBank | undefined {
  const n = normalizeText(topic);
  const byTopic = EXAM_BANKS.map((b) => ({ b, score: b.keywords.filter((k) => hasPhrase(n, k)).length })).sort((a, b) => b.score - a.score)[0];
  if (byTopic && byTopic.score > 0) return byTopic.b;
  return skillId ? EXAM_BANKS.find((b) => b.skillId === skillId) : undefined;
}

export function bankExamDraft(bank: ExamBank, options: { deadlineDays?: number } = {}): QuestDraft {
  return {
    title: bank.title,
    description: `${bank.description} Responde sin consultar fuentes: las preguntas cerradas se corrigen solas y la abierta la revisas tú con sus puntos clave.`,
    objective: 'Obtener al menos 70/100 respondiendo sin ayuda.',
    skillId: bank.skillId,
    subSkillName: bank.subSkillName,
    category: 'exam',
    difficulty: bank.difficulty,
    estimatedMinutes: bank.minutes,
    deadlineDays: options.deadlineDays ?? 14,
    evaluationMethod: 'exam',
    criteria: [{ text: 'Respondí todas las preguntas sin buscar las respuestas', weight: 1, required: true }],
    evidenceRequirements: [],
    assessment: { questions: bank.questions, note: 'Banco de preguntas local verificado (no generado por IA).' },
    passThreshold: 70,
  };
}

/**
 * Examen de repaso con tus propios aprendizajes: «explica sin mirar tus notas».
 * Usa registros de hace al menos 2 días (repaso espaciado) con un aprendizaje desarrollado.
 */
export function recallExamDraft(skillId: SkillId, logs: DailyLog[], today: string): QuestDraft | null {
  const candidates = logs
    .filter((l) => l.skillId === skillId && (l.learning ?? '').trim().length >= 30)
    .sort((a, b) => b.date.localeCompare(a.date));
  const spaced = candidates.filter((l) => diffDays(today, l.date) >= 2);
  const chosen = (spaced.length >= 2 ? spaced : candidates).slice(0, 4);
  if (chosen.length < 2) return null;
  const skill = SKILLS[skillId];
  const questions: DraftQuestion[] = chosen.map((l) =>
    openQ(`Sin mirar tus notas: ¿qué aprendiste en «${truncate(l.activity, 80)}» (${formatDay(l.date)})?`, keyPointsFrom(l.learning!), 3),
  );
  return {
    title: `Repaso de ${skill.name}: lo que ya aprendiste`,
    description: 'Preguntas construidas con tus propios registros del diario. Recordar sin mirar consolida lo aprendido mucho mejor que releer.',
    objective: 'Explicar de memoria lo aprendido en tus sesiones recientes.',
    skillId,
    category: 'exam',
    difficulty: 'E',
    estimatedMinutes: Math.max(10, chosen.length * 5),
    deadlineDays: 7,
    evaluationMethod: 'exam',
    criteria: [{ text: 'Respondí de memoria, sin consultar mis notas', weight: 1, required: true }],
    evidenceRequirements: [],
    assessment: { questions, note: 'Preguntas generadas en tu dispositivo a partir de tus registros (no es IA). Los puntos clave son tus propios aprendizajes.' },
    passThreshold: 70,
  };
}

/** Divide un aprendizaje en 1–3 ideas para usarlas como puntos clave. */
function keyPointsFrom(learning: string): string[] {
  const parts = learning
    .split(/[.;!?]\s+|\n+/)
    .map((p) => p.replace(/[.;]+$/, '').trim())
    .filter((p) => p.length >= 8);
  const points = (parts.length ? parts : [learning.trim()]).slice(0, 3).map((p) => truncate(p, 190));
  return points.length ? points : [truncate(learning.trim(), 190)];
}

/**
 * Autoevaluación genérica: tres preguntas abiertas que sirven para cualquier
 * tema («explica, aplica, detecta tus lagunas»). No pretende ser un examen del
 * contenido: el jugador valora sus respuestas con los puntos clave.
 */
export function selfCheckExamDraft(skillId: SkillId, topic: string, subSkillName?: string): QuestDraft {
  const t = truncate(topic.trim() || SKILLS[skillId].label, 70);
  return {
    title: `Autoevaluación: ${t}`,
    description:
      'Tres preguntas abiertas para comprobar si puedes explicar y aplicar lo aprendido sin mirar tus notas. Al revisarlas, compara cada respuesta con sus puntos clave con honestidad.',
    objective: 'Explicar y aplicar lo aprendido sin consultar fuentes.',
    skillId,
    subSkillName,
    category: 'exam',
    difficulty: 'D',
    estimatedMinutes: 20,
    deadlineDays: 14,
    evaluationMethod: 'open_questions',
    criteria: [{ text: 'Respondí sin consultar notas ni fuentes', weight: 1, required: true }],
    evidenceRequirements: [],
    assessment: {
      questions: [
        openQ(`Explica con tus palabras las 3 ideas más importantes que has aprendido sobre ${t}.`, ['Nombra tres ideas concretas', 'Las explica sin copiar definiciones']),
        openQ('Describe una situación real en la que aplicaste (o aplicarías) lo aprendido y qué resultado obtuviste o esperas.', ['El ejemplo es concreto y propio', 'Explica el resultado o lo que espera lograr']),
        openQ('¿Qué parte todavía no dominas y cómo la vas a practicar esta semana?', ['Identifica una laguna concreta', 'Propone una acción específica y medible']),
      ],
      note: 'Preguntas de autoevaluación genéricas (modo local, no generadas por IA): tú valoras tus respuestas con los puntos clave.',
    },
    passThreshold: 70,
  };
}
