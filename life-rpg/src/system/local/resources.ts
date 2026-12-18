/**
 * Recursos recomendados en modo local: una lista curada a mano, no generada.
 * Los enlaces apuntan a sitios conocidos y estables, pero pueden cambiar: la
 * interfaz pide verificar su vigencia.
 */
import type { SkillId } from '@/domain/schemas';
import { normalizeText } from '@/lib/text';
import type { Resource } from '../contract';
import { hasPhrase } from './understand';

type Curated = Resource & { skillId: SkillId; tags: string[] };

export const CURATED_RESOURCES: Curated[] = [
  // INTELLIGENCE
  { skillId: 'intelligence', kind: 'curso', title: 'Khan Academy', url: 'https://es.khanacademy.org', description: 'Matemáticas, ciencias y más, con ejercicios y explicaciones en español.', free: true, tags: ['matematicas', 'ciencia', 'fisica', 'quimica', 'estudiar', 'finanzas'] },
  { skillId: 'intelligence', kind: 'curso', title: 'Coursera', url: 'https://www.coursera.org', description: 'Cursos de universidades; muchos se pueden auditar gratis (sin certificado).', tags: ['curso', 'universidad', 'estudiar'] },
  { skillId: 'intelligence', kind: 'herramienta', title: 'Anki', url: 'https://apps.ankiweb.net', description: 'Tarjetas de memoria con repetición espaciada: ideal para vocabulario y datos.', tags: ['memoria', 'memorizar', 'vocabulario', 'idiomas', 'ingles'] },
  { skillId: 'intelligence', kind: 'guia', title: 'Técnica Feynman', description: 'Explica un concepto como si se lo enseñaras a alguien de 12 años; donde te trabes, está lo que aún no entiendes.', free: true, tags: ['estudiar', 'aprender', 'comprension'] },
  // Idiomas
  { skillId: 'intelligence', kind: 'curso', title: 'BBC Learning English', url: 'https://www.bbc.co.uk/learningenglish', description: 'Lecciones, audios y gramática de inglés por niveles.', free: true, tags: ['ingles', 'english', 'idiomas'] },
  { skillId: 'intelligence', kind: 'curso', title: 'British Council · LearnEnglish', url: 'https://learnenglish.britishcouncil.org', description: 'Gramática, vocabulario y comprensión de inglés con ejercicios por nivel MCER.', free: true, tags: ['ingles', 'english', 'idiomas', 'b1', 'b2'] },
  { skillId: 'intelligence', kind: 'guia', title: 'Cambridge English', url: 'https://www.cambridgeenglish.org', description: 'Información y exámenes de muestra de los títulos oficiales de inglés (B1, B2, C1…).', free: true, tags: ['ingles', 'english', 'examen', 'b2', 'c1', 'certificacion'] },
  { skillId: 'intelligence', kind: 'herramienta', title: 'Duolingo', url: 'https://www.duolingo.com', description: 'Práctica breve y diaria de muchos idiomas; útil para crear el hábito.', free: true, tags: ['idiomas', 'ingles', 'frances', 'aleman', 'italiano', 'portugues', 'japones', 'coreano', 'chino'] },
  { skillId: 'intelligence', kind: 'comunidad', title: 'Tandem', url: 'https://www.tandem.net', description: 'Intercambio de idiomas con hablantes nativos para practicar conversación.', tags: ['idiomas', 'conversacion', 'ingles', 'frances', 'aleman', 'italiano', 'portugues', 'japones'] },
  // PHYSICAL
  { skillId: 'physical', kind: 'guia', title: 'OMS · Actividad física', url: 'https://www.who.int/es/news-room/fact-sheets/detail/physical-activity', description: 'Recomendaciones oficiales de actividad física por edad.', free: true, tags: ['ejercicio', 'salud', 'caminar', 'deporte'] },
  { skillId: 'physical', kind: 'guia', title: 'NHS · Ejercicio (en inglés)', url: 'https://www.nhs.uk/live-well/exercise/', description: 'Guías de ejercicio del sistema de salud británico, incluido el plan «Couch to 5K» para empezar a correr.', free: true, tags: ['correr', 'running', '5k', 'ejercicio', 'fuerza'] },
  { skillId: 'physical', kind: 'herramienta', title: 'Darebee', url: 'https://darebee.com', description: 'Cientos de rutinas y programas de ejercicio sin equipo, gratuitos.', free: true, tags: ['fuerza', 'calistenia', 'rutina', 'ejercicio', 'en casa'] },
  // FINANCE
  { skillId: 'finance', kind: 'guia', title: 'Finanzas para todos', url: 'https://www.finanzasparatodos.es', description: 'Educación financiera del Banco de España y la CNMV: presupuesto, ahorro, deudas e inversión.', free: true, tags: ['finanzas', 'ahorro', 'presupuesto', 'deudas', 'inversion'] },
  { skillId: 'finance', kind: 'guia', title: 'CONDUSEF (México)', url: 'https://www.gob.mx/condusef', description: 'Información y herramientas oficiales de educación financiera y protección al usuario.', free: true, tags: ['finanzas', 'credito', 'deudas', 'ahorro', 'mexico'] },
  { skillId: 'finance', kind: 'guia', title: 'Investopedia (en inglés)', url: 'https://www.investopedia.com', description: 'Diccionario y guías de conceptos financieros y de inversión.', free: true, tags: ['inversion', 'invertir', 'bolsa', 'acciones', 'finanzas'] },
  // TECHNOLOGY
  { skillId: 'technology', kind: 'curso', title: 'freeCodeCamp en español', url: 'https://www.freecodecamp.org/espanol/', description: 'Currículo gratuito de programación web, Python y datos, con proyectos.', free: true, tags: ['programar', 'programacion', 'web', 'javascript', 'python'] },
  { skillId: 'technology', kind: 'guia', title: 'MDN Web Docs', url: 'https://developer.mozilla.org/es/', description: 'La referencia de HTML, CSS y JavaScript, con guías para empezar.', free: true, tags: ['web', 'javascript', 'html', 'css'] },
  { skillId: 'technology', kind: 'curso', title: 'CS50 (Harvard)', url: 'https://cs50.harvard.edu', description: 'Introducción a las ciencias de la computación, gratuita y muy completa (en inglés).', free: true, tags: ['programacion', 'programar', 'algoritmos', 'python'] },
  { skillId: 'technology', kind: 'guia', title: 'Tutorial oficial de Python', url: 'https://docs.python.org/es/3/tutorial/', description: 'El tutorial de la documentación oficial, traducido al español.', free: true, tags: ['python', 'programar', 'programacion'] },
  { skillId: 'technology', kind: 'curso', title: 'Kaggle Learn', url: 'https://www.kaggle.com/learn', description: 'Microcursos prácticos de análisis de datos, SQL y machine learning.', free: true, tags: ['datos', 'analisis de datos', 'machine learning', 'ia', 'inteligencia artificial', 'sql'] },
  // SOCIAL
  { skillId: 'social', kind: 'comunidad', title: 'Toastmasters International', url: 'https://www.toastmasters.org', description: 'Clubes para practicar oratoria con retroalimentación, presenciales y en línea.', tags: ['oratoria', 'hablar en publico', 'presentaciones'] },
  { skillId: 'social', kind: 'video', title: 'TED Talks', url: 'https://www.ted.com/talks', description: 'Charlas para analizar cómo estructuran y transmiten sus ideas buenos oradores.', free: true, tags: ['oratoria', 'presentaciones', 'comunicacion'] },
  { skillId: 'social', kind: 'comunidad', title: 'Meetup', url: 'https://www.meetup.com', description: 'Grupos locales por intereses: una forma sencilla de conocer gente nueva.', tags: ['amigos', 'networking', 'conocer gente', 'social'] },
  // EMOTIONAL
  { skillId: 'emotional', kind: 'guia', title: 'OMS · Salud mental', url: 'https://www.who.int/es/health-topics/mental-health', description: 'Información fiable sobre salud mental y cuándo pedir ayuda profesional.', free: true, tags: ['ansiedad', 'estres', 'salud mental', 'bienestar'] },
  { skillId: 'emotional', kind: 'guia', title: 'Greater Good Science Center', url: 'https://greatergood.berkeley.edu', description: 'Prácticas con respaldo científico sobre gratitud, empatía y bienestar (en inglés).', free: true, tags: ['gratitud', 'bienestar', 'felicidad', 'emociones'] },
  { skillId: 'emotional', kind: 'practica', title: 'Respiración cuadrada', description: 'Inhala 4 s, sostén 4 s, exhala 4 s y sostén 4 s. Repite 4 ciclos cuando notes tensión.', free: true, tags: ['ansiedad', 'estres', 'calma', 'respiracion'] },
  // CULTURE
  { skillId: 'culture', kind: 'libro', title: 'Proyecto Gutenberg', url: 'https://www.gutenberg.org', description: 'Miles de libros clásicos de dominio público, gratis.', free: true, tags: ['leer', 'libros', 'literatura', 'clasicos'] },
  { skillId: 'culture', kind: 'libro', title: 'Biblioteca Virtual Miguel de Cervantes', url: 'https://www.cervantesvirtual.com', description: 'Literatura e historia en español, de acceso libre.', free: true, tags: ['leer', 'libros', 'literatura', 'historia'] },
  { skillId: 'culture', kind: 'guia', title: 'Google Arts & Culture', url: 'https://artsandculture.google.com', description: 'Museos, obras y exposiciones de todo el mundo para explorar en línea.', free: true, tags: ['arte', 'museo', 'historia', 'cultura'] },
  { skillId: 'culture', kind: 'video', title: 'Crash Course', url: 'https://www.youtube.com/@crashcourse', description: 'Series breves de historia, ciencia y literatura (en inglés).', free: true, tags: ['historia', 'ciencia', 'literatura', 'cultura general'] },
  // STRATEGY
  { skillId: 'strategy', kind: 'herramienta', title: 'Lichess', url: 'https://lichess.org', description: 'Ajedrez gratuito con ejercicios tácticos para entrenar el pensamiento estratégico.', free: true, tags: ['ajedrez', 'estrategia', 'decisiones'] },
  { skillId: 'strategy', kind: 'guia', title: 'Matriz de Eisenhower', description: 'Clasifica tus tareas en urgente/importante para decidir qué hacer, planificar, delegar o eliminar.', free: true, tags: ['prioridades', 'productividad', 'tiempo', 'organizacion'] },
  { skillId: 'strategy', kind: 'practica', title: 'Revisión semanal', description: 'Una vez por semana: vacía pendientes, revisa tus proyectos y elige las 3 prioridades de la semana siguiente.', free: true, tags: ['planificar', 'productividad', 'habitos', 'organizacion'] },
];

/** Recursos para una skill y/o un tema. Sin filtros, devuelve una selección de todas las skills. */
export function findResources(request: { skillId?: SkillId; topic?: string }, limit = 6): Resource[] {
  const topic = request.topic ? normalizeText(request.topic) : '';
  const scored = CURATED_RESOURCES.map((r) => {
    let score = 0;
    if (request.skillId && r.skillId === request.skillId) score += 2;
    if (topic) score += r.tags.filter((t) => hasPhrase(topic, t)).length * 3;
    return { r, score };
  });
  const relevant = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  const chosen = relevant.length ? relevant.map((s) => s.r) : pickAcrossSkills();
  return chosen.slice(0, limit).map(({ tags: _tags, ...resource }) => resource);
}

function pickAcrossSkills(): Curated[] {
  const seen = new Set<SkillId>();
  return CURATED_RESOURCES.filter((r) => (seen.has(r.skillId) ? false : (seen.add(r.skillId), true)));
}
