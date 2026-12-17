/** Huellas de evidencia: una misma evidencia no puede otorgar XP dos veces. */
import { hashString, normalizeText } from '@/lib/text';
import type { EvidenceKind } from './schemas';

export interface EvidenceContent {
  kind: EvidenceKind;
  text?: string;
  url?: string;
  imageDataUrl?: string;
  linkedLogId?: string;
}

/** Normaliza un enlace: sin fragmento, sin parámetros de seguimiento y sin barra final. */
export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(key)) u.searchParams.delete(key);
    const path = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function evidenceFingerprint(e: EvidenceContent): string {
  let content: string;
  switch (e.kind) {
    case 'text':
      content = normalizeText(e.text ?? '');
      break;
    case 'link':
      content = normalizeUrl(e.url ?? '');
      break;
    case 'image':
      content = e.imageDataUrl ?? '';
      break;
    case 'log':
      content = e.linkedLogId ?? '';
      break;
  }
  return `${e.kind}:${hashString(content)}`;
}
