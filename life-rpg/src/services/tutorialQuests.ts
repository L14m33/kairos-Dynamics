/**
 * Misiones de iniciación que THE SYSTEM deja en el tablero al despertar.
 * Enseñan los tres caminos de evaluación: texto con rúbrica, registro del
 * diario y examen corregido automáticamente. Contenido local verificado.
 */
import { db } from '@/db/db';
import { createQuest, type QuestInput } from './questService';

export const TUTORIAL_QUESTS: Array<{ id: string; input: QuestInput }> = [
  {
    id: 'tutorial-first-step',
    input: {
      title: 'El primer paso',
      description:
        'Antes de avanzar, define hacia dónde vas. Escribe un objetivo concreto para los próximos 30 días, por qué te importa y cuál será tu primer paso. ' +
        'Después evalúa tu entrega con la rúbrica.',
      objective: 'Definir por escrito un objetivo concreto a 30 días, su motivo y un primer paso.',
      skillId: 'strategy',
      category: 'side',
      difficulty: 'E',
      estimatedMinutes: 15,
      evaluationMethod: 'reading_reflection',
      criteria: [
        { id: 'tfs-c1', text: 'El objetivo es concreto y se puede comprobar si se cumplió', weight: 3, required: true },
        { id: 'tfs-c2', text: 'Explica por qué ese objetivo es importante para mí', weight: 2, required: true },
        { id: 'tfs-c3', text: 'Define un primer paso que puedo hacer esta semana', weight: 2, required: false },
      ],
      evidenceRequirements: [
        { id: 'tfs-r1', kind: 'text', description: 'Tu objetivo, por qué te importa y tu primer paso', minChars: 150 },
      ],
      passThreshold: 70,
      recurrence: 'none',
    },
  },
  {
    id: 'tutorial-first-log',
    input: {
      title: 'Diario del aventurero',
      description:
        'Estudia algo que te interese durante al menos 20 minutos y regístralo en el diario de INTELLIGENCE: qué estudiaste, qué aprendiste y una reflexión. ' +
        'Luego vincula ese registro como evidencia de la misión.',
      objective: 'Registrar en el diario una sesión de estudio con un aprendizaje concreto.',
      skillId: 'intelligence',
      category: 'side',
      difficulty: 'E',
      estimatedMinutes: 20,
      evaluationMethod: 'activity_log',
      criteria: [
        { id: 'tfl-c1', text: 'El registro describe con detalle qué estudié', weight: 2, required: true },
        { id: 'tfl-c2', text: 'Explica con mis palabras al menos un concepto aprendido', weight: 3, required: true },
        { id: 'tfl-c3', text: 'Incluye una reflexión sobre cómo estudié', weight: 1, required: false },
      ],
      evidenceRequirements: [{ id: 'tfl-r1', kind: 'log', description: 'Un registro del diario de INTELLIGENCE hecho tras aceptar la misión' }],
      passThreshold: 70,
      recurrence: 'none',
    },
  },
  {
    id: 'tutorial-first-exam',
    input: {
      title: 'Prueba de conocimiento general',
      description:
        'Cinco preguntas de cultura general para conocer el sistema de evaluación: las preguntas cerradas se corrigen solas y en la abierta compruebas tú los puntos clave.',
      objective: 'Responder la prueba y obtener al menos 70/100.',
      skillId: 'culture',
      category: 'exam',
      difficulty: 'E',
      estimatedMinutes: 10,
      evaluationMethod: 'exam',
      criteria: [{ id: 'tfe-c1', text: 'Respondí todas las preguntas sin buscar las respuestas', weight: 1, required: true }],
      evidenceRequirements: [],
      assessment: {
        note: 'Banco de preguntas local verificado (no generado por IA).',
        questions: [
          {
            id: 'tfe-q1',
            type: 'multiple_choice',
            prompt: '¿En qué año llegó el ser humano a la Luna por primera vez?',
            points: 1,
            options: ['1965', '1969', '1972', '1975'],
            correctIndex: 1,
          },
          {
            id: 'tfe-q2',
            type: 'multiple_choice',
            prompt: '¿Cuál es el planeta más grande del sistema solar?',
            points: 1,
            options: ['Saturno', 'Neptuno', 'Júpiter', 'Tierra'],
            correctIndex: 2,
          },
          { id: 'tfe-q3', type: 'true_false', prompt: 'Al nivel del mar, el agua pura hierve a 100 °C.', points: 1, correct: true },
          { id: 'tfe-q4', type: 'true_false', prompt: 'La Gran Muralla China se puede ver a simple vista desde la Luna.', points: 1, correct: false },
          {
            id: 'tfe-q5',
            type: 'open',
            prompt: '¿Por qué existen las estaciones del año?',
            points: 3,
            keyPoints: [
              'El eje de rotación de la Tierra está inclinado',
              'Cambia el ángulo con que llega la luz del Sol y las horas de luz',
              'No se debe a la distancia entre la Tierra y el Sol',
            ],
          },
        ],
      },
      passThreshold: 70,
      recurrence: 'none',
    },
  },
];

/** Crea las misiones de iniciación que falten (idempotente). */
export async function seedTutorialQuests(): Promise<number> {
  let created = 0;
  for (const { id, input } of TUTORIAL_QUESTS) {
    if (await db.quests.get(id)) continue;
    await createQuest(input, { origin: 'system_local', id });
    created += 1;
  }
  return created;
}
