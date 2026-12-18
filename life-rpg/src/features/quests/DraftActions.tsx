import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ExternalLink, Pencil, Plus } from 'lucide-react';
import { db } from '@/db/db';
import type { QuestDraft } from '@/domain/questDraft';
import type { Origin } from '@/domain/schemas';
import { errorMessage } from '@/lib/errors';
import { normalizeText } from '@/lib/text';
import { createQuestFromDraft } from '@/services/questService';
import { Button, ButtonLink } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

/** Títulos (normalizados) de las misiones vigentes → id, para no duplicar sugerencias ya añadidas. */
export function useOpenQuestIndex(): Map<string, string> | undefined {
  return useLiveQuery(async () => {
    const quests = await db.quests.toArray();
    return new Map(quests.filter((q) => q.status !== 'archived' && q.status !== 'rejected').map((q) => [normalizeText(q.title), q.id]));
  }, []);
}

interface DraftActionsProps {
  draft: QuestDraft;
  origin: Extract<Origin, 'system_local' | 'system_ai'>;
  /** Id de una misión vigente con el mismo título, si ya existe. */
  existing?: string;
}

/** Añade una propuesta al tablero (validada por esquema y reglas de evidencia) o la abre en el editor para personalizarla. */
export function DraftActions({ draft, origin, existing }: DraftActionsProps) {
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (existing) {
    return (
      <ButtonLink to={`/quests/${existing}`} size="sm" variant="secondary" icon={ExternalLink}>
        Ya está en tu tablero
      </ButtonLink>
    );
  }
  const add = async () => {
    setBusy(true);
    try {
      const { quest } = await createQuestFromDraft(draft, { origin, announce: true });
      toast.push({ tone: 'system', title: '[ QUEST GENERATED ]', message: `«${quest.title}» está disponible en tu tablero.` });
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo añadir la misión', message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button size="sm" variant="primary" icon={Plus} loading={busy} onClick={add}>
        Añadir al tablero
      </Button>
      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => navigate('/quests/new', { state: { draft } })}>
        Personalizar
      </Button>
    </>
  );
}
