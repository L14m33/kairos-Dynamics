/**
 * Comprensión local del texto del jugador: reglas y palabras clave, sin IA.
 * Detecta la intención, las skills y parámetros concretos (nivel de idioma,
 * minutos disponibles, plazo). Lo que no entiende lo dice; no adivina.
 */
import { SKILL_IDS, type SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { normalizeText } from '@/lib/text';

export type Intent =
  | { type: 'greeting' }
  | { type: 'help' }
  | { type: 'weekly_report' }
  | { type: 'skill_gaps' }
  | { type: 'journal_analysis' }
  | { type: 'goals_list' }
  | { type: 'resources'; skillId?: SkillId; topic?: string }
  | { type: 'exam'; skillId?: SkillId; topic: string }
  | { type: 'challenge'; skillId?: SkillId }
  | { type: 'revise' }
  | { type: 'goal' }
  | { type: 'unknown' };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** ¿Aparece la frase como palabra(s) completa(s) en un texto ya normalizado? */
export function hasPhrase(normalized: string, phrase: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${escape(phrase)}($|[^a-z0-9])`).test(normalized);
}

const matchesAny = (normalized: string, phrases: readonly string[]) => phrases.some((p) => hasPhrase(normalized, p));

/** Skills mencionadas, de la más a la menos clara. */
export function detectSkills(text: string): SkillId[] {
  const n = normalizeText(text);
  const scores = SKILL_IDS.map((id) => {
    let score = 0;
    for (const k of SKILLS[id].keywords) if (hasPhrase(n, k)) score += k.includes(' ') ? 2 : 1;
    if (hasPhrase(n, SKILLS[id].name.toLowerCase()) || hasPhrase(n, normalizeText(SKILLS[id].label))) score += 3;
    return { id, score };
  });
  return scores
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || SKILL_IDS.indexOf(a.id) - SKILL_IDS.indexOf(b.id))
    .map((s) => s.id);
}

/* ------------------------------------------------------------------ */
/* Intención                                                           */
/* ------------------------------------------------------------------ */

const GREETINGS = ['hola', 'buenas', 'hey', 'saludos', 'buenos dias', 'buenas tardes', 'buenas noches', 'que tal'];
const HELP = ['ayuda', 'help', 'que puedes hacer', 'que sabes hacer', 'como funcionas', 'como funciona', 'comandos', 'opciones', 'que haces'];
const REVISION_MARKERS = [
  'mas facil', 'mas sencillo', 'mas sencilla', 'menos dificil', 'mas ligero', 'mas suave', 'mas dificil', 'mas exigente', 'mas intenso',
  'menos intenso', 'mas reto', 'menos misiones', 'mas misiones', 'mas tiempo', 'menos tiempo', 'quita', 'elimina', 'borra', 'saca', 'sin examen',
  'con examen', 'agrega un examen', 'anade un examen', 'incluye un examen', 'tengo', 'mi nivel', 'solo tengo', 'solo puedo', 'dispongo',
  'cambia', 'hazlo', 'hazla', 'ajusta', 'baja la dificultad', 'sube la dificultad', 'mejor en', 'prefiero',
];
const GOAL_MARKERS = [
  'quiero', 'quisiera', 'me gustaria', 'mi meta', 'mi objetivo', 'mi proposito', 'necesito', 'deseo', 'planeo', 'pienso', 'voy a',
  'aprender', 'mejorar', 'lograr', 'alcanzar', 'conseguir', 'dominar', 'ser capaz', 'dejar de', 'empezar a', 'volverme', 'convertirme',
  'ponerme en forma', 'entrenar para', 'prepararme',
];

export function understand(text: string, options: { pendingPlan: boolean; pendingTemplate?: string }): Intent {
  const n = normalizeText(text);
  if (!n) return { type: 'unknown' };
  const words = n.split(' ').length;

  if (words <= 4 && matchesAny(n, GREETINGS)) return { type: 'greeting' };
  if (matchesAny(n, HELP)) return { type: 'help' };

  if (
    (/\b(informe|reporte|resumen|balance)\b/.test(n) && /\bseman\w*/.test(n)) ||
    /\bcomo (me fue|me va|voy|vamos)\b.*\bsemana\b/.test(n) ||
    /\bprogreso semanal\b/.test(n)
  ) {
    return { type: 'weekly_report' };
  }

  if (
    /\b(descuid|olvid|abandon|debil|rezagad|atrasad|menos entrenad|menos trabajad)\w*/.test(n) ||
    /\ben que (debo|deberia|puedo|tengo que) (enfocarme|mejorar|trabajar|centrarme)\b/.test(n) ||
    /\bque (skills?|habilidad\w*|areas?|estadisticas?) (debo|deberia|tengo que|me falta)/.test(n)
  ) {
    return { type: 'skill_gaps' };
  }

  if (/\b(analiza\w*|revisa\w*|patrones|resume\w*)\b/.test(n) && /\b(diario|diarios|registro|registros|bitacora|apuntes)\b/.test(n)) {
    return { type: 'journal_analysis' };
  }

  if (/\b(mis|ver|lista de|cuales son mis) (objetivos|metas)\b/.test(n) && !/\b(quiero|mi objetivo es|mi meta es)\b/.test(n)) {
    return { type: 'goals_list' };
  }

  const skill = detectSkills(text)[0];

  if (/\b(examen\w*|evaluame|evaluacion|ponme a prueba|prueba de conocimiento\w*|test|quiz|cuestionario|preguntas sobre)\b/.test(n) && !/\bquiero (aprobar|pasar|preparar)\b/.test(n)) {
    return { type: 'exam', skillId: skill, topic: topicAfter(text, ['sobre', 'de', 'del', 'acerca de']) ?? text };
  }

  if (/\b(desafio\w*|reto|retos|challenge|ejercicio practico|mision practica)\b/.test(n)) {
    return { type: 'challenge', skillId: skill };
  }

  if (
    /\b(recursos?|fuentes?|materiales?|recomienda\w*|recomiendas|recomendacion\w*|donde (puedo )?(aprender|estudiar|practicar))\b/.test(n) ||
    /\bque (libros?|cursos?|apps?|aplicaciones|paginas?|canales?) (me )?(recomiendas|sirven|uso|leo|veo)\b/.test(n)
  ) {
    return { type: 'resources', skillId: skill, topic: topicAfter(text, ['sobre', 'de', 'para', 'del']) };
  }

  const revision = matchesAny(n, REVISION_MARKERS) || /\b(a1|a2|b1|b2|c1|c2)\b/.test(n) || /\d+\s*(min|minutos|h|horas)\b/.test(n) || /\ben \d+ (meses|semanas)\b/.test(n);
  const goalLike = matchesAny(n, GOAL_MARKERS);
  if (options.pendingPlan && revision) {
    // Un objetivo nuevo de otro ámbito no es un ajuste del plan pendiente.
    const other = detectTemplate(text).template;
    const newGoal = goalLike && words > 4 && other !== 'generic' && other !== options.pendingTemplate;
    if (!newGoal) return { type: 'revise' };
  }
  if (goalLike || (skill && words >= 3)) return { type: 'goal' };
  return { type: 'unknown' };
}

/** Texto que sigue a la primera preposición dada («examen de historia» → «historia»). */
function topicAfter(text: string, preps: string[]): string | undefined {
  for (const p of preps) {
    const m = new RegExp(`\\b${p}\\s+(.{3,80})$`, 'i').exec(text.trim());
    if (m?.[1]) return m[1].replace(/[?.!¡¿]+$/g, '').trim();
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Parámetros de un objetivo                                           */
/* ------------------------------------------------------------------ */

export const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Cefr = (typeof CEFR)[number];

export interface LanguageInfo {
  key: string;
  /** «inglés» */
  name: string;
  /** «de inglés» / «en inglés» se construyen con name. */
  sample?: string;
}

const LANGUAGES: Array<LanguageInfo & { words: string[] }> = [
  { key: 'en', name: 'inglés', words: ['ingles', 'english'] },
  { key: 'fr', name: 'francés', words: ['frances', 'french'] },
  { key: 'de', name: 'alemán', words: ['aleman', 'german'] },
  { key: 'it', name: 'italiano', words: ['italiano'] },
  { key: 'pt', name: 'portugués', words: ['portugues'] },
  { key: 'ja', name: 'japonés', words: ['japones'] },
  { key: 'zh', name: 'chino', words: ['chino', 'mandarin'] },
  { key: 'ko', name: 'coreano', words: ['coreano'] },
  { key: 'ru', name: 'ruso', words: ['ruso'] },
  { key: 'ar', name: 'árabe', words: ['arabe'] },
  { key: 'ca', name: 'catalán', words: ['catalan'] },
  { key: 'eu', name: 'euskera', words: ['euskera'] },
  { key: 'la', name: 'latín', words: ['latin'] },
  { key: 'sign', name: 'lengua de señas', words: ['lengua de senas', 'lenguaje de senas'] },
];

export function detectLanguage(text: string): LanguageInfo | undefined {
  const n = normalizeText(text);
  const hit = LANGUAGES.find((l) => l.words.some((w) => hasPhrase(n, w)));
  return hit ? { key: hit.key, name: hit.name } : undefined;
}

export function languageByKey(key: string): LanguageInfo | undefined {
  const hit = LANGUAGES.find((l) => l.key === key);
  return hit ? { key: hit.key, name: hit.name } : undefined;
}

/** Niveles MCER: el «actual» se reconoce por «tengo/soy/estoy en/desde…»; el resto se toma como meta. */
export function detectCefr(text: string): { current?: Cefr; target?: Cefr } {
  const n = normalizeText(text);
  const found: Array<{ level: Cefr; index: number }> = [];
  for (const m of n.matchAll(/\b(a1|a2|b1|b2|c1|c2)\b/g)) found.push({ level: m[1]!.toUpperCase() as Cefr, index: m.index ?? 0 });
  if (!found.length) return /\b(fluido|fluidez|bilingue)\b/.test(n) ? { target: 'C1' } : {};
  let current: Cefr | undefined;
  let target: Cefr | undefined;
  for (const f of found) {
    const before = n.slice(Math.max(0, f.index - 28), f.index);
    if (/\b(tengo|soy|estoy|actual|actualmente|desde|parto de|mi nivel( es)?|nivel actual)\b/.test(before) && !current) current = f.level;
    else target = f.level;
  }
  if (current && target && CEFR.indexOf(target) <= CEFR.indexOf(current)) target = undefined;
  return { current, target };
}

/** Minutos al día disponibles («30 minutos al día», «1 hora diaria», «3 horas a la semana»). */
export function detectMinutesPerDay(text: string): number | undefined {
  const n = normalizeText(text);
  const perWeek = /\b(\d{1,2})\s*(h|hora|horas)\s*(a la|por|cada|por la|semanales|a las)\s*semana/.exec(n) ?? /\b(\d{1,2})\s*horas? semanales\b/.exec(n);
  if (perWeek) return clampMinutes(Math.round((Number(perWeek[1]) * 60) / 7 / 5) * 5);
  const hours = /\b(una|1|2|dos)\s*(h|hora|horas)\b/.exec(n);
  const minutes = /\b(\d{1,3})\s*(min|mins|minutos)\b/.exec(n);
  if (minutes) return clampMinutes(Number(minutes[1]));
  if (/\bmedia hora\b/.test(n)) return 30;
  if (hours) return clampMinutes((hours[1] === 'una' || hours[1] === '1' ? 1 : 2) * 60);
  return undefined;
}

const clampMinutes = (m: number) => Math.min(180, Math.max(5, Math.round(m / 5) * 5));

/** Plazo en días («en 3 meses», «6 semanas», «en un año»). */
export function detectHorizonDays(text: string): number | undefined {
  const n = normalizeText(text);
  const m = /\b(\d{1,2})\s*(mes|meses|semana|semanas)\b/.exec(n);
  if (m) return Math.min(730, Math.max(7, Number(m[1]) * (m[2]!.startsWith('mes') ? 30 : 7)));
  if (/\b(un|en un|1) ano\b/.test(n)) return 365;
  if (/\bmedio ano\b/.test(n)) return 182;
  return undefined;
}

/** Objetivos de peso o calorías: la app no los convierte en metas (se reencuadran como hábitos). */
export function mentionsWeightGoal(text: string): boolean {
  const n = normalizeText(text);
  return /\b(bajar|perder|reducir|quemar)\b.{0,20}\b(peso|kilos|kg|grasa|calorias)\b/.test(n) || /\b(adelgazar|dieta|calorias|subir de peso)\b/.test(n);
}

/** «Quiero mejorar mi inglés y alcanzar B2.» → «Mejorar mi inglés y alcanzar B2» */
export function goalTitleFrom(text: string): string {
  let t = text.trim().replace(/\s+/g, ' ').replace(/[.!¡¿?]+$/g, '');
  t = t.replace(/^(yo\s+)?(quiero|quisiera|me gustar[ií]a|necesito|deseo|planeo|pienso|voy a|mi (meta|objetivo|prop[oó]sito) (es|ser[aá]))\s+/i, '');
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length > 110) t = `${t.slice(0, 107).replace(/\s+\S*$/, '')}…`;
  return t.length >= 3 ? t : 'Nuevo objetivo';
}

/* ------------------------------------------------------------------ */
/* Plantilla de plan                                                   */
/* ------------------------------------------------------------------ */

export const TEMPLATES = ['language', 'programming', 'finance', 'fitness', 'speaking', 'wellbeing', 'reading', 'culture', 'productivity', 'generic'] as const;
export type TemplateKey = (typeof TEMPLATES)[number];

const TEMPLATE_WORDS: Record<Exclude<TemplateKey, 'generic'>, string[]> = {
  language: ['idioma', 'idiomas', 'lengua extranjera', 'hablar ingles', 'b1', 'b2', 'c1', 'c2', 'toefl', 'ielts', 'cambridge', 'dele', 'delf'],
  programming: [
    'programar', 'programacion', 'codigo', 'python', 'javascript', 'typescript', 'java', 'react', 'desarrollo web', 'pagina web', 'app', 'aplicacion',
    'software', 'git', 'sql', 'backend', 'frontend', 'videojuegos', 'html', 'css', 'inteligencia artificial', 'machine learning', 'analisis de datos',
    'ciencia de datos', 'excel', 'automatizar', 'automatizacion', 'ciberseguridad', 'arduino', 'robotica',
  ],
  finance: [
    'dinero', 'ahorrar', 'ahorro', 'presupuesto', 'deuda', 'deudas', 'invertir', 'inversion', 'inversiones', 'finanzas', 'gastos', 'fondo de emergencia',
    'jubilacion', 'tarjeta de credito', 'negocio', 'emprender', 'emprendimiento', 'ventas', 'clientes', 'ingresos', 'freelance',
  ],
  fitness: [
    'correr', 'running', 'trotar', 'caminar', 'gimnasio', 'gym', 'fuerza', 'pesas', 'calistenia', 'yoga', 'nadar', 'natacion', 'bici', 'ciclismo',
    'deporte', 'ejercicio', 'entrenar', 'maraton', '5k', '10k', 'km', 'flexibilidad', 'estiramientos', 'movilidad', 'en forma', 'condicion fisica',
    'salud fisica', 'peso', 'adelgazar', 'kilos', 'musculo', 'dominadas', 'flexiones',
  ],
  speaking: [
    'hablar en publico', 'oratoria', 'presentacion', 'presentaciones', 'timidez', 'timido', 'timida', 'conversar', 'conversaciones', 'networking',
    'amigos', 'hacer amigos', 'comunicacion', 'comunicarme', 'negociar', 'liderazgo', 'entrevistas', 'socializar', 'conocer gente',
  ],
  wellbeing: [
    'ansiedad', 'estres', 'emociones', 'emocional', 'meditar', 'meditacion', 'mindfulness', 'autoestima', 'calma', 'paciencia', 'gratitud',
    'bienestar', 'salud mental', 'enojo', 'ira', 'tristeza', 'journaling', 'relajarme', 'confianza en mi',
  ],
  reading: ['leer', 'lectura', 'libros', 'libro', 'novela', 'novelas', 'literatura', 'poesia', 'lector'],
  culture: [
    'historia', 'arte', 'musica', 'cine', 'filosofia', 'museo', 'museos', 'cultura', 'cultura general', 'geografia', 'ciencia', 'mitologia',
    'documentales', 'pintura', 'instrumento', 'guitarra', 'piano', 'astronomia',
  ],
  productivity: [
    'productividad', 'productivo', 'productiva', 'habitos', 'habito', 'organizar', 'organizarme', 'organizacion', 'procrastinar', 'procrastinacion',
    'rutina', 'planificar', 'planificacion', 'gestion del tiempo', 'mi tiempo', 'prioridades', 'disciplina', 'agenda', 'concentracion', 'enfoque',
  ],
};

const FOCUS_WORDS: Partial<Record<TemplateKey, Array<[string, string[]]>>> = {
  fitness: [
    ['running', ['correr', 'running', 'trotar', 'maraton', '5k', '10k', 'km', 'carrera']],
    ['strength', ['fuerza', 'pesas', 'gimnasio', 'gym', 'musculo', 'calistenia', 'dominadas', 'flexiones']],
    ['mobility', ['flexibilidad', 'estiramientos', 'yoga', 'movilidad']],
  ],
  finance: [
    ['debt', ['deuda', 'deudas', 'tarjeta de credito', 'prestamo', 'credito']],
    ['investing', ['invertir', 'inversion', 'inversiones', 'bolsa', 'acciones', 'jubilacion']],
    ['business', ['negocio', 'emprender', 'emprendimiento', 'ventas', 'clientes', 'freelance']],
    ['savings', ['ahorrar', 'ahorro', 'fondo de emergencia']],
  ],
  programming: [
    ['python', ['python']],
    ['javascript', ['javascript', 'typescript', 'react']],
    ['web', ['desarrollo web', 'pagina web', 'html', 'css', 'frontend', 'backend']],
    ['data', ['analisis de datos', 'ciencia de datos', 'sql', 'excel', 'datos']],
    ['ai', ['inteligencia artificial', 'machine learning', 'ia']],
    ['automation', ['automatizar', 'automatizacion']],
  ],
  speaking: [['public', ['hablar en publico', 'oratoria', 'presentacion', 'presentaciones', 'entrevistas', 'timidez', 'timido', 'timida']]],
  wellbeing: [
    ['stress', ['ansiedad', 'estres', 'calma', 'relajarme', 'enojo', 'ira']],
    ['selfesteem', ['autoestima', 'confianza en mi']],
  ],
  culture: [
    ['historia', ['historia']],
    ['arte', ['arte', 'pintura', 'museo', 'museos']],
    ['musica', ['musica', 'instrumento', 'guitarra', 'piano']],
    ['cine', ['cine']],
    ['filosofia', ['filosofia']],
    ['ciencia', ['ciencia', 'astronomia']],
    ['geografia', ['geografia']],
  ],
};

/** Plantilla que mejor encaja con el objetivo y su enfoque concreto. */
export function detectTemplate(text: string): { template: TemplateKey; focus?: string } {
  const n = normalizeText(text);
  let best: { template: TemplateKey; score: number } = { template: 'generic', score: 0 };
  for (const key of TEMPLATES) {
    if (key === 'generic') continue;
    let score = TEMPLATE_WORDS[key].reduce((acc, w) => acc + (hasPhrase(n, w) ? (w.includes(' ') ? 2 : 1) : 0), 0);
    if (key === 'language' && detectLanguage(text)) score += 3;
    if (score > best.score) best = { template: key, score };
  }
  const focus = FOCUS_WORDS[best.template]?.find(([, words]) => words.some((w) => hasPhrase(n, w)))?.[0];
  return { template: best.template, focus };
}
