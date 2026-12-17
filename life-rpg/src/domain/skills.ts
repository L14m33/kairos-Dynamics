/**
 * Definición fija de las 8 estadísticas principales.
 *
 * Aquí viven los textos que no cambian por usuario: nombre, descripción,
 * subhabilidades iniciales, campos guiados del diario, preguntas de reflexión
 * y palabras clave que usa el planificador local de THE SYSTEM.
 * Los iconos se asignan en la capa de UI (components/skillIcons.tsx).
 */
import { SKILL_IDS, type SkillId } from './schemas';

export interface JournalFieldDef {
  key: string;
  label: string;
  placeholder?: string;
  helper?: string;
  multiline?: boolean;
}

export interface JournalConfig {
  activityLabel: string;
  activityPlaceholder: string;
  durationLabel: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  learningLabel: string;
  learningPlaceholder: string;
  reflectionLabel: string;
  reflectionPlaceholder: string;
  /** Campos guiados propios de esta skill. */
  fields: JournalFieldDef[];
  /** Nota visible en el formulario (p. ej. límites de PHYSICAL). */
  note?: string;
}

export interface SkillDef {
  id: SkillId;
  /** Nombre de juego, en mayúsculas. */
  name: string;
  /** Nombre en español. */
  label: string;
  /** Matiz de color (HSL) dentro de la paleta azul–violeta. */
  hue: number;
  tagline: string;
  description: string;
  subSkills: string[];
  journal: JournalConfig;
  reflectionPrompts: string[];
  /** Palabras clave normalizadas (sin acentos, minúsculas) para detectar la skill en un objetivo. */
  keywords: string[];
}

const commonReflection = {
  reflectionLabel: 'Reflexión personal',
  reflectionPlaceholder: '¿Qué te dejó esta actividad? ¿Qué harías distinto?',
};

export const SKILLS: Record<SkillId, SkillDef> = {
  intelligence: {
    id: 'intelligence',
    name: 'INTELLIGENCE',
    label: 'Inteligencia',
    hue: 214,
    tagline: 'Pensamiento crítico, matemáticas, memoria e investigación.',
    description:
      'Mide tu capacidad para aprender, razonar y recordar. Crece cuando estudias con intención, resuelves problemas y conviertes información en conocimiento propio.',
    subSkills: ['Pensamiento crítico', 'Matemáticas', 'Memoria', 'Investigación'],
    journal: {
      activityLabel: 'Tema estudiado',
      activityPlaceholder: 'Ej.: Ecuaciones cuadráticas',
      durationLabel: 'Tiempo de estudio (min)',
      descriptionLabel: 'Descripción',
      descriptionPlaceholder: '¿Cómo estudiaste? Ejercicios, lectura, apuntes…',
      learningLabel: 'Conceptos aprendidos',
      learningPlaceholder: 'Explica con tus palabras lo que ahora entiendes.',
      ...commonReflection,
      fields: [
        { key: 'resource', label: 'Libro, artículo o recurso', placeholder: 'Ej.: Khan Academy, capítulo 3' },
        {
          key: 'difficulties',
          label: 'Dificultades encontradas',
          placeholder: '¿Qué te costó? ¿Dónde te atoraste?',
          multiline: true,
        },
      ],
    },
    reflectionPrompts: [
      '¿Podrías explicar lo que estudiaste a alguien de 12 años?',
      '¿Qué pregunta te quedó sin responder y cómo la investigarás?',
      '¿Qué conecta este tema con algo que ya sabías?',
      '¿Qué método de estudio te funcionó mejor hoy y por qué?',
    ],
    keywords: [
      'estudiar', 'estudio', 'aprender', 'matematicas', 'mates', 'algebra', 'calculo', 'fisica', 'quimica',
      'memoria', 'memorizar', 'logica', 'razonamiento', 'pensamiento critico', 'investigar', 'investigacion',
      'universidad', 'examen', 'escuela', 'curso', 'leer mas', 'concentracion', 'idioma', 'idiomas', 'ingles',
      'frances', 'aleman', 'italiano', 'portugues', 'japones', 'chino', 'coreano', 'english', 'vocabulario',
      'gramatica', 'b1', 'b2', 'c1', 'c2', 'toefl', 'ielts',
    ],
  },
  physical: {
    id: 'physical',
    name: 'PHYSICAL',
    label: 'Físico',
    hue: 192,
    tagline: 'Fuerza, resistencia, movilidad y coordinación.',
    description:
      'Representa tu cuerpo en movimiento: fuerza, resistencia, movilidad y coordinación. Crece con actividad física constante y con escuchar cómo te sientes, no con castigarte.',
    subSkills: ['Fuerza', 'Resistencia', 'Movilidad', 'Coordinación'],
    journal: {
      activityLabel: 'Actividad o deporte',
      activityPlaceholder: 'Ej.: Caminata, fútbol, rutina de fuerza',
      durationLabel: 'Duración aproximada (min)',
      descriptionLabel: 'Descripción',
      descriptionPlaceholder: '¿Dónde, con quién, cómo fue la sesión?',
      learningLabel: 'Aprendizaje o resultado',
      learningPlaceholder: 'Ej.: Mejoré la técnica de sentadilla.',
      ...commonReflection,
      fields: [
        {
          key: 'exercises',
          label: 'Ejercicios realizados',
          placeholder: 'Ej.: 3 series de sentadillas, estiramientos…',
          multiline: true,
        },
        {
          key: 'restAndFood',
          label: 'Alimentación y descanso (opcional)',
          placeholder: 'Notas descriptivas: cómo dormiste, cómo comiste.',
          helper: 'Solo notas descriptivas. LIFE RPG no registra calorías, peso ni metas restrictivas.',
          multiline: true,
        },
        { key: 'feeling', label: '¿Cómo te sentiste?', placeholder: 'Con energía, cansado, adolorido…', multiline: true },
      ],
      note: 'Escucha a tu cuerpo. Descansar también es progreso: nunca perderás XP por días sin actividad.',
    },
    reflectionPrompts: [
      '¿Qué señal te dio tu cuerpo hoy y cómo respondiste?',
      '¿Qué actividad física disfrutas lo suficiente como para repetirla?',
      '¿Cómo influyó tu descanso en tu energía?',
    ],
    keywords: [
      'correr', 'running', 'caminar', 'gimnasio', 'gym', 'fuerza', 'resistencia', 'movilidad', 'flexibilidad',
      'yoga', 'nadar', 'natacion', 'bici', 'bicicleta', 'ciclismo', 'futbol', 'basquet', 'deporte', 'ejercicio',
      'entrenar', 'entrenamiento', 'maraton', 'km', 'pesas', 'calistenia', 'estiramientos', 'coordinacion',
      'baile', 'bailar', 'artes marciales', 'boxeo', 'salud fisica', 'condicion fisica',
    ],
  },
  finance: {
    id: 'finance',
    name: 'FINANCE',
    label: 'Finanzas',
    hue: 168,
    tagline: 'Finanzas personales, presupuestos, ahorro, ventas y negocios.',
    description:
      'Refleja cómo gestionas recursos: presupuestar, ahorrar, entender el dinero y generar valor con ventas o negocios.',
    subSkills: ['Finanzas personales', 'Presupuestos', 'Ahorro', 'Ventas', 'Negocios'],
    journal: {
      activityLabel: 'Presupuesto o ejercicio realizado',
      activityPlaceholder: 'Ej.: Armé mi presupuesto mensual',
      durationLabel: 'Tiempo dedicado (min)',
      descriptionLabel: 'Descripción',
      descriptionPlaceholder: '¿Qué hiciste exactamente?',
      learningLabel: 'Concepto financiero aprendido',
      learningPlaceholder: 'Ej.: Diferencia entre gasto fijo y variable.',
      reflectionLabel: 'Reflexión sobre el aprendizaje',
      reflectionPlaceholder: '¿Cómo cambia esto tus decisiones con el dinero?',
      fields: [
        {
          key: 'business',
          label: 'Actividad de ventas o negocio',
          placeholder: 'Ej.: Ofrecí mi servicio a 3 clientes potenciales.',
          multiline: true,
        },
      ],
    },
    reflectionPrompts: [
      '¿Qué decisión de dinero de esta semana repetirías y cuál no?',
      '¿Qué concepto financiero te gustaría dominar en un mes?',
      '¿Qué valor podrías ofrecer a otros a cambio de ingresos?',
    ],
    keywords: [
      'dinero', 'ahorrar', 'ahorro', 'presupuesto', 'presupuestos', 'deuda', 'deudas', 'invertir', 'inversion',
      'inversiones', 'finanzas', 'financiero', 'negocio', 'negocios', 'emprender', 'emprendimiento', 'vender',
      'ventas', 'clientes', 'ingresos', 'gastos', 'bolsa', 'acciones', 'ganar dinero', 'freelance',
    ],
  },
  technology: {
    id: 'technology',
    name: 'TECHNOLOGY',
    label: 'Tecnología',
    hue: 202,
    tagline: 'Inteligencia artificial, programación, automatización y análisis de datos.',
    description:
      'Mide tu dominio de herramientas digitales: programar, automatizar tareas, analizar datos y usar la inteligencia artificial con criterio.',
    subSkills: ['Inteligencia artificial', 'Programación', 'Automatización', 'Análisis de datos'],
    journal: {
      activityLabel: 'Proyecto o problema trabajado',
      activityPlaceholder: 'Ej.: Script para ordenar mis archivos',
      durationLabel: 'Tiempo dedicado (min)',
      descriptionLabel: 'Descripción',
      descriptionPlaceholder: '¿Qué hiciste y cómo lo abordaste?',
      learningLabel: 'Resultado',
      learningPlaceholder: '¿Qué funcionó? ¿Qué quedó listo?',
      ...commonReflection,
      fields: [
        { key: 'tool', label: 'Herramienta utilizada', placeholder: 'Ej.: Python, Excel, VS Code' },
        { key: 'topic', label: 'Tema aprendido', placeholder: 'Ej.: Bucles for, tablas dinámicas' },
        { key: 'nextStep', label: 'Próximo paso', placeholder: '¿Qué harás en la siguiente sesión?' },
      ],
    },
    reflectionPrompts: [
      '¿Qué error te enseñó más hoy?',
      '¿Qué tarea repetitiva podrías automatizar esta semana?',
      '¿Podrías construir algo pequeño con lo que aprendiste?',
    ],
    keywords: [
      'programar', 'programacion', 'codigo', 'python', 'javascript', 'typescript', 'java', 'react', 'web', 'app',
      'aplicacion', 'software', 'ia', 'inteligencia artificial', 'machine learning', 'datos', 'sql', 'excel',
      'automatizar', 'automatizacion', 'computadora', 'tecnologia', 'robotica', 'arduino', 'ciberseguridad',
      'desarrollo', 'git', 'analisis de datos',
    ],
  },
  social: {
    id: 'social',
    name: 'SOCIAL',
    label: 'Social',
    hue: 236,
    tagline: 'Comunicación, oratoria, negociación y relaciones interpersonales.',
    description:
      'Representa cómo te conectas con otras personas: comunicar ideas, hablar en público, negociar y cuidar tus relaciones.',
    subSkills: ['Comunicación', 'Oratoria', 'Negociación', 'Relaciones interpersonales'],
    journal: {
      activityLabel: 'Actividad social',
      activityPlaceholder: 'Ej.: Presenté mi proyecto en clase',
      durationLabel: 'Tiempo dedicado (min)',
      descriptionLabel: 'Situación de comunicación',
      descriptionPlaceholder: '¿Con quién, dónde y qué estaba en juego?',
      learningLabel: 'Aprendizaje o resultado',
      learningPlaceholder: '¿Qué resultado tuvo la interacción?',
      ...commonReflection,
      fields: [
        { key: 'practiced', label: 'Habilidad practicada', placeholder: 'Ej.: Escucha activa, contacto visual' },
        { key: 'wentWell', label: 'Qué salió bien', placeholder: 'Algo concreto que hiciste bien.', multiline: true },
        { key: 'improve', label: 'Qué podría mejorar', placeholder: 'Un ajuste para la próxima vez.', multiline: true },
      ],
    },
    reflectionPrompts: [
      '¿Escuchaste para entender o para responder?',
      '¿Qué conversación pendiente podrías iniciar esta semana?',
      '¿Cómo se sintió la otra persona después de hablar contigo?',
    ],
    keywords: [
      'hablar en publico', 'oratoria', 'presentacion', 'presentaciones', 'comunicacion', 'comunicar', 'negociar',
      'negociacion', 'amigos', 'amistad', 'relaciones', 'networking', 'contactos', 'conversar', 'conversacion',
      'timidez', 'timido', 'liderazgo', 'equipo', 'debate', 'persuasion', 'escucha',
    ],
  },
  emotional: {
    id: 'emotional',
    name: 'EMOTIONAL',
    label: 'Emocional',
    hue: 284,
    tagline: 'Autoconocimiento, regulación emocional, resiliencia y reflexión.',
    description:
      'Mide tu relación contigo: reconocer lo que sientes, responder en lugar de reaccionar, recuperarte de los golpes y aprender de tu experiencia.',
    subSkills: ['Autoconocimiento', 'Regulación emocional', 'Resiliencia', 'Reflexión'],
    journal: {
      activityLabel: 'Actividad o momento',
      activityPlaceholder: 'Ej.: Escritura reflexiva, conversación difícil',
      durationLabel: 'Tiempo dedicado (min)',
      descriptionLabel: 'Situación relevante',
      descriptionPlaceholder: '¿Qué pasó?',
      learningLabel: 'Qué aprendiste',
      learningPlaceholder: 'Lo que descubriste de ti en esta situación.',
      ...commonReflection,
      fields: [
        {
          key: 'state',
          label: 'Estado emocional (en tus palabras)',
          placeholder: 'Describe cómo te sentías, sin juzgarte.',
          multiline: true,
        },
        { key: 'response', label: 'Cómo respondiste', placeholder: '¿Qué hiciste con esa emoción?', multiline: true },
      ],
      note: 'Este diario es para observarte, no para evaluarte. Si atraviesas un momento muy difícil, busca apoyo de una persona de confianza o de un profesional.',
    },
    reflectionPrompts: [
      '¿Qué emoción se repitió esta semana y qué la provoca?',
      '¿Qué necesitabas en ese momento y cómo podrías dártelo?',
      '¿De qué situación difícil te recuperaste mejor de lo que esperabas?',
    ],
    keywords: [
      'ansiedad', 'estres', 'emociones', 'emocional', 'meditar', 'meditacion', 'autoestima', 'calma', 'paciencia',
      'resiliencia', 'gratitud', 'diario', 'journaling', 'autoconocimiento', 'mindfulness', 'enojo', 'tristeza',
      'felicidad', 'bienestar', 'salud mental', 'confianza', 'disciplina emocional',
    ],
  },
  culture: {
    id: 'culture',
    name: 'CULTURE',
    label: 'Cultura',
    hue: 258,
    tagline: 'Historia, ciencia, economía, política, literatura y cultura general.',
    description:
      'Representa tu comprensión del mundo: historia, ciencia, economía, política, literatura y todo lo que amplía tu perspectiva.',
    subSkills: ['Historia', 'Ciencia', 'Economía', 'Política', 'Literatura', 'Cultura general'],
    journal: {
      activityLabel: 'Tema investigado',
      activityPlaceholder: 'Ej.: La Revolución Industrial',
      durationLabel: 'Tiempo dedicado (min)',
      descriptionLabel: 'Descripción',
      descriptionPlaceholder: '¿Cómo lo investigaste?',
      learningLabel: 'Datos o conceptos aprendidos',
      learningPlaceholder: 'Lo más importante que descubriste.',
      ...commonReflection,
      fields: [{ key: 'source', label: 'Fuente consultada', placeholder: 'Libro, documental, artículo, museo…' }],
    },
    reflectionPrompts: [
      '¿Qué perspectiva distinta a la tuya encontraste?',
      '¿Cómo se relaciona este tema con el presente?',
      '¿Qué fuente usarías para contrastar lo que leíste?',
    ],
    keywords: [
      'historia', 'ciencia', 'economia', 'politica', 'literatura', 'libros', 'leer', 'lectura', 'novela', 'arte',
      'filosofia', 'cultura', 'cultura general', 'museo', 'documental', 'geografia', 'musica', 'cine', 'poesia',
      'mitologia', 'sociedad', 'noticias', 'tradiciones',
    ],
  },
  strategy: {
    id: 'strategy',
    name: 'STRATEGY',
    label: 'Estrategia',
    hue: 246,
    tagline: 'Planificación, toma de decisiones y resolución de problemas.',
    description:
      'Mide cómo diriges tu propia vida: planificar, decidir con criterio, resolver problemas y ajustar el rumbo con información.',
    subSkills: ['Planificación', 'Toma de decisiones', 'Resolución de problemas'],
    journal: {
      activityLabel: 'Objetivo trabajado',
      activityPlaceholder: 'Ej.: Planificar la semana de exámenes',
      durationLabel: 'Tiempo dedicado (min)',
      descriptionLabel: 'Descripción',
      descriptionPlaceholder: 'Contexto del objetivo.',
      learningLabel: 'Resultado y aprendizaje',
      learningPlaceholder: '¿Qué salió y qué aprendiste del proceso?',
      ...commonReflection,
      fields: [
        { key: 'decision', label: 'Decisión tomada', placeholder: '¿Qué decidiste y con qué criterio?', multiline: true },
        { key: 'problem', label: 'Problema resuelto', placeholder: '¿Qué obstáculo superaste?', multiline: true },
        { key: 'plan', label: 'Plan elaborado', placeholder: 'Pasos, fechas, prioridades…', multiline: true },
      ],
    },
    reflectionPrompts: [
      '¿Qué información te faltó para decidir mejor?',
      '¿Qué harías si tuvieras la mitad del tiempo?',
      '¿Qué prioridad dejaste de lado y por qué?',
    ],
    keywords: [
      'planificar', 'planificacion', 'plan', 'organizar', 'organizacion', 'productividad', 'habitos', 'decisiones',
      'decidir', 'metas', 'estrategia', 'ajedrez', 'proyecto', 'gestion del tiempo', 'tiempo', 'prioridades',
      'resolver problemas', 'objetivos', 'rutina', 'procrastinar', 'procrastinacion', 'agenda',
    ],
  },
};

export const SKILL_LIST: SkillDef[] = SKILL_IDS.map((id) => SKILLS[id]);

export function getSkill(id: SkillId): SkillDef {
  return SKILLS[id];
}

export function isSkillId(value: string | undefined | null): value is SkillId {
  return !!value && (SKILL_IDS as readonly string[]).includes(value);
}
