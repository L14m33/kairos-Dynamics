import { CircleCheck, CircleHelp, History, MessageCircleQuestionMark, NotebookPen, Sparkles } from 'lucide-react';
import { promptOfTheDay } from '@/domain/insights';
import { PROGRESSION } from '@/domain/progression';
import type { SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { Panel } from '@/components/ui/Panel';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LogCard } from '@/features/journal/LogCard';
import type { SkillJournal } from '@/features/journal/useJournal';
import { toLocalDateKey } from '@/lib/dates';

interface SkillJournalTabProps {
  skillId: SkillId;
  journal: SkillJournal;
  onNew: (prompt?: string) => void;
  onOpen: (logId: string) => void;
  onShowHistory: () => void;
}

const RECENT = 5;

/** B. DAILY LOG: registrar la actividad de hoy y ver los registros recientes. */
export function SkillJournalTab({ skillId, journal, onNew, onOpen, onShowHistory }: SkillJournalTabProps) {
  const skill = SKILLS[skillId];
  const today = toLocalDateKey();
  const todayCount = journal.logs.filter((l) => l.date === today).length;
  const prompt = promptOfTheDay(skill, today);
  const subNames = new Map(journal.subSkills.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-4">
      <Panel variant="system" corners title="[ DAILY LOG ]" icon={NotebookPen}>
        <div className="flex gap-3">
          {journal.rewardedToday ? (
            <CircleCheck size={22} className="mt-0.5 shrink-0 text-success-400" aria-hidden />
          ) : (
            <Sparkles size={22} className="mt-0.5 shrink-0 text-aether-300" aria-hidden />
          )}
          <div>
            <p className="font-semibold text-ink-50">
              {journal.rewardedToday ? `XP del diario de hoy obtenida en ${skill.name}` : `+${PROGRESSION.logXp} XP disponibles hoy en ${skill.name}`}
            </p>
            <p className="mt-0.5 text-sm text-ink-300">
              {journal.rewardedToday
                ? 'Puedes seguir registrando: todo cuenta para tu historial y tus análisis.'
                : 'Registra lo que hiciste y explica qué aprendiste para ganarlos.'}
            </p>
            {todayCount > 0 ? (
              <p className="mt-1 text-xs text-ink-400">
                Hoy: {todayCount} registro{todayCount === 1 ? '' : 's'}
              </p>
            ) : null}
          </div>
        </div>
        <Button variant="primary" size="lg" block icon={NotebookPen} className="mt-4" onClick={() => onNew()}>
          Registrar actividad
        </Button>
      </Panel>

      <Panel title="Pregunta del día" icon={MessageCircleQuestionMark}>
        <p className="text-[0.9375rem] leading-relaxed text-ink-100">{prompt}</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => onNew(prompt)}>
          Responder en el diario
        </Button>
      </Panel>

      <Panel
        title="Registros recientes"
        icon={History}
        action={
          journal.logs.length > 0 ? (
            <button type="button" onClick={onShowHistory} className="text-sm font-semibold text-arcane-300 hover:text-arcane-200">
              Ver historial ({journal.logs.length})
            </button>
          ) : undefined
        }
      >
        {journal.logs.length === 0 ? (
          <EmptyState icon={NotebookPen} title="Tu diario está vacío">
            Cada registro describe qué hiciste, qué aprendiste y qué reflexionaste. THE SYSTEM lo usa para analizar tu progreso en {skill.name}.
          </EmptyState>
        ) : (
          <ul className="space-y-2.5">
            {journal.logs.slice(0, RECENT).map((log) => (
              <li key={log.id}>
                <LogCard
                  log={log}
                  xp={journal.xpByLog.get(log.id) ?? 0}
                  evidence={journal.evidenceByLog.get(log.id) ?? 0}
                  subSkillName={log.subSkillId ? subNames.get(log.subSkillId) : undefined}
                  onOpen={() => onOpen(log.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <details className="holo-flat group p-4">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-ink-100 [&::-webkit-details-marker]:hidden">
          <CircleHelp size={18} className="text-arcane-300" aria-hidden />
          ¿Cómo se gana XP en el diario?
        </summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-300">
          <li>
            +{PROGRESSION.logXp} XP por skill y por día, como máximo. Puedes registrar más veces: todo queda en tu historial.
          </li>
          <li>
            Debes explicar qué aprendiste o reflexionaste (al menos {PROGRESSION.logMinLearningChars} caracteres entre ambos campos).
          </li>
          <li>Solo los registros de hoy o de ayer otorgan XP.</li>
          <li>Repetir casi el mismo texto de un registro reciente no otorga XP.</li>
          <li>Editar o eliminar un registro nunca te quita la XP ganada, ni la vuelve a otorgar.</li>
          <li>La XP grande llega al completar misiones evaluadas con evidencia.</li>
        </ul>
      </details>
    </div>
  );
}
