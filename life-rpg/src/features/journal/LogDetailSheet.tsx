import { useState } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ExternalLink, Pencil, ScrollText, Sparkles, Trash2 } from 'lucide-react';
import { db } from '@/db/db';
import type { DailyLog, Evidence, Quest, SubSkill } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { deleteLog, fieldLabel } from '@/services/logService';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { SkillBadge } from '@/components/game/SkillBadge';
import { errorMessage } from '@/lib/errors';
import { formatLongDate, formatMinutes } from '@/lib/dates';

interface LogDetail {
  log: DailyLog;
  evidence: Evidence[];
  xp: number;
  subSkill?: SubSkill;
  quest?: Quest;
  usedAsEvidence: boolean;
}

interface LogDetailSheetProps {
  /** Registro a mostrar; null cierra la hoja. */
  logId: string | null;
  onClose: () => void;
  onEdit: (log: DailyLog) => void;
}

/** Detalle completo de un registro del diario, con editar y eliminar. */
export function LogDetailSheet({ logId, onClose, onEdit }: LogDetailSheetProps) {
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Se conserva el último registro mostrado para que la hoja no se vacíe durante la animación de cierre.
  const [shownId, setShownId] = useState(logId);
  if (logId && logId !== shownId) setShownId(logId);

  const data = useLiveQuery(async (): Promise<LogDetail | null> => {
    if (!shownId) return null;
    const log = await db.dailyLogs.get(shownId);
    if (!log) return null;
    const [evidence, txs, subSkill, quest, linked] = await Promise.all([
      db.evidence.where('logId').equals(log.id).toArray(),
      db.xpTransactions.where('sourceId').equals(log.id).toArray(),
      log.subSkillId ? db.subSkills.get(log.subSkillId) : Promise.resolve(undefined),
      log.questId ? db.quests.get(log.questId) : Promise.resolve(undefined),
      db.evidence.where('linkedLogId').equals(log.id).count(),
    ]);
    const xp = txs.filter((t) => t.sourceType === 'daily_log').reduce((s, t) => s + t.amount, 0);
    return { log, evidence, xp, subSkill, quest, usedAsEvidence: linked > 0 };
  }, [shownId]);
  const [snapshot, setSnapshot] = useState<LogDetail | null>(null);
  if (data && data !== snapshot) setSnapshot(data);
  const detail = data ?? (snapshot?.log.id === shownId ? snapshot : null);
  const open = logId !== null;

  const remove = async () => {
    if (!detail) return;
    try {
      await deleteLog(detail.log.id);
      toast.push({ tone: 'success', title: 'Registro eliminado', message: detail.xp ? 'La XP que otorgó se conserva en tu historial.' : undefined });
      onClose();
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo eliminar', message: errorMessage(e) });
    }
  };

  const log = detail?.log;
  const skill = log ? SKILLS[log.skillId] : undefined;
  const journal = skill?.journal;

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        size="lg"
        title={log?.activity ?? 'Registro'}
        description={log && skill ? `${formatLongDate(log.date)} · ${skill.name}` : undefined}
        footer={
          log ? (
            <div className="flex gap-3">
              <Button
                variant="ghost"
                icon={Trash2}
                onClick={() => setConfirmDelete(true)}
                disabled={detail?.usedAsEvidence}
                aria-label="Eliminar registro"
                title={detail?.usedAsEvidence ? 'Este registro es evidencia de una misión' : 'Eliminar registro'}
              />
              <Button variant="primary" block icon={Pencil} onClick={() => onEdit(log)}>
                Editar
              </Button>
            </div>
          ) : undefined
        }
      >
        {data === null && !detail ? (
          <p className="text-sm text-ink-300">Este registro ya no existe.</p>
        ) : !detail || !log || !skill || !journal ? null : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <SkillBadge skillId={log.skillId} size="sm" />
              {log.durationMin ? <span className="badge text-ink-300">{formatMinutes(log.durationMin)}</span> : null}
              {detail.subSkill ? <span className="badge text-ink-300">{detail.subSkill.name}</span> : null}
              {detail.xp > 0 ? (
                <span className="badge text-aether-300">
                  <Sparkles size={12} aria-hidden /> +{detail.xp} XP
                </span>
              ) : (
                <span className="badge text-ink-400">Sin XP</span>
              )}
            </div>

            {detail.quest ? (
              <Link to={`/quests/${detail.quest.id}`} className="flex items-center gap-2 text-sm font-semibold text-arcane-300 hover:text-arcane-200">
                <ScrollText size={16} aria-hidden /> Misión: {detail.quest.title}
              </Link>
            ) : null}

            <dl className="space-y-3.5">
              <Entry label={journal.descriptionLabel} value={log.description} />
              <Entry label={journal.learningLabel} value={log.learning} />
              <Entry label={journal.reflectionLabel} value={log.reflection} />
              {Object.entries(log.fields).map(([key, value]) => (
                <Entry key={key} label={fieldLabel(log.skillId, key)} value={value} />
              ))}
              {log.customFields.map((f, i) => (
                <Entry key={`${f.label}-${i}`} label={f.label} value={f.value} />
              ))}
            </dl>

            {detail.evidence.length > 0 ? (
              <section aria-label="Evidencias">
                <h3 className="hud-label mb-2">Evidencias</h3>
                <ul className="space-y-2">
                  {detail.evidence.map((e) => (
                    <li key={e.id} className="rounded-xl border border-arcane-400/20 bg-void-900/60 p-3">
                      {e.kind === 'text' ? <p className="whitespace-pre-line text-sm text-ink-100">{e.text}</p> : null}
                      {e.kind === 'link' && e.url ? (
                        <a
                          href={e.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 break-all text-sm font-semibold text-arcane-300 hover:text-arcane-200"
                        >
                          <ExternalLink size={16} className="shrink-0" aria-hidden />
                          {e.url}
                          <span className="sr-only"> (se abre en otra pestaña)</span>
                        </a>
                      ) : null}
                      {e.kind === 'image' && e.imageDataUrl ? (
                        <img src={e.imageDataUrl} alt={e.caption ?? 'Imagen de evidencia'} className="max-h-80 w-full rounded-lg object-contain" />
                      ) : null}
                      {e.caption ? <p className="mt-1.5 text-xs text-ink-400">{e.caption}</p> : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {detail.usedAsEvidence ? (
              <p className="text-xs text-ink-400">Este registro es evidencia de una misión: puedes editarlo, pero no eliminarlo.</p>
            ) : null}
          </div>
        )}
      </Sheet>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
        tone="danger"
        title="Eliminar registro"
        confirmLabel="Eliminar"
        message={
          <p>
            Se eliminarán el registro y sus evidencias. {detail?.xp ? 'La XP que otorgó se conserva: nunca pierdes progreso ganado.' : ''}
          </p>
        }
      />
    </>
  );
}

function Entry({ label, value }: { label: string; value?: string }) {
  if (!value?.trim()) return null;
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-400">{label}</dt>
      <dd className="mt-1 whitespace-pre-line text-[0.9375rem] leading-relaxed text-ink-100">{value}</dd>
    </div>
  );
}
