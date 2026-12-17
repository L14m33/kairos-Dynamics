/** Utilidades de texto: normalización, similitud y huellas. */

const STOPWORDS = new Set(
  (
    'que con para por los las del una uno unos unas como mas pero sus este esta estos estas ese esa eso fue ser son era hay muy sin sobre entre cuando donde ' +
    'tambien porque desde hasta todo toda todos todas tengo tiene hice hizo hacer algo nada cada otro otra mis tus nos les ya asi aqui alli hoy dia ' +
    'the and for with that this from have was were are you your not but all can out into about'
  ).split(' '),
);

/** Minúsculas, sin acentos y con espacios simples. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Palabras significativas (≥ 3 letras, sin palabras vacías). */
export function tokenize(input: string): string[] {
  return normalizeText(input)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

/** Similitud de Jaccard entre dos textos (0 = distintos, 1 = iguales). */
export function similarity(a: string, b: string): number {
  const sa = new Set(tokenize(a));
  const sb = new Set(tokenize(b));
  if (sa.size === 0 && sb.size === 0) return 1;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** Hash rápido no criptográfico (cyrb53) en hexadecimal: sirve como huella de contenido. */
export function hashString(input: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(16).padStart(14, '0');
}

export function wordCount(input: string): number {
  const t = input.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Recorta en el último espacio antes del límite para no partir palabras. */
export function truncate(input: string, max: number): string {
  if (input.length <= max) return input;
  const cut = input.slice(0, Math.max(0, max - 1));
  const lastSpace = cut.search(/\s\S*$/);
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s.,;:¡!¿?-]+$/, '')}…`;
}

/** Primera letra en mayúscula. */
export function capitalize(input: string): string {
  return input ? input.charAt(0).toUpperCase() + input.slice(1) : input;
}
