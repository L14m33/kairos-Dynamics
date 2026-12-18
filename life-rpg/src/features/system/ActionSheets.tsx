import { useState } from 'react';
import { BadgeCheck, BookOpenCheck, Send } from 'lucide-react';
import { SKILL_LIST } from '@/domain/skills';
import type { SkillId } from '@/domain/schemas';
import { cn } from '@/lib/cn';
import type { SystemAction } from '@/services/systemService';
import { EXAM_BANKS } from '@/system/local/exams';
import { SkillBadge } from '@/components/game/SkillBadge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';

type Run = (action: SystemAction, label: string) => void;

/** Rejilla de skills para elegir una (con opción «automática» si se indica). */
function SkillGrid({ value, onChange, autoLabel }: { value: SkillId | 'auto'; onChange: (v: SkillId | 'auto') => void; autoLabel?: string }) {
  return (
    <div role="radiogroup" aria-label="Skill" className="grid grid-cols-2 gap-2">
      {autoLabel ? (
        <button
          type="button"
          role="radio"
          aria-checked={value === 'auto'}
          onClick={() => onChange('auto')}
          className={cn(
            'col-span-2 min-h-11 rounded-xl border px-3 text-sm font-semibold transition-colors',
            value === 'auto' ? 'border-aether-400/70 bg-aether-400/12 text-ink-50' : 'border-arcane-400/20 bg-void-900/50 text-ink-300',
          )}
        >
          {autoLabel}
        </button>
      ) : null}
      {SKILL_LIST.map((s) => (
        <button
          key={s.id}
          type="button"
          role="radio"
          aria-checked={value === s.id}
          onClick={() => onChange(s.id)}
          className={cn(
            'flex min-h-11 items-center gap-2 rounded-xl border px-2 text-left transition-colors',
            value === s.id ? 'border-aether-400/70 bg-aether-400/12 text-ink-50' : 'border-arcane-400/20 bg-void-900/50 text-ink-300',
          )}
        >
          <SkillBadge skillId={s.id} size="xs" />
          <span className="truncate font-hud text-xs font-semibold tracking-[0.04em]">{s.name}</span>
        </button>
      ))}
    </div>
  );
}

export function ExamSheet({ open, onClose, onRun, mode }: { open: boolean; onClose: () => void; onRun: Run; mode: 'local' | 'remote' }) {
  const [skill, setSkill] = useState<SkillId | 'auto'>('intelligence');
  const [topic, setTopic] = useState('');
  const skillName = skill === 'auto' ? '' : SKILL_LIST.find((s) => s.id === skill)?.name ?? '';
  return (
    <Sheet open={open} onClose={onClose} title="Crear examen" description="Un examen es una misión: su XP se gana al aprobar la evaluación." size="lg">
      <div className="space-y-5">
        <section>
          <h3 className="hud-label mb-2 flex items-center gap-1.5">
            <BadgeCheck size={14} aria-hidden className="text-success-400" /> Bancos verificados
          </h3>
          <ul className="space-y-2">
            {EXAM_BANKS.map((bank) => (
              <li key={bank.id} className="flex items-center gap-3 rounded-xl border border-arcane-400/15 bg-void-900/45 p-2.5">
                <SkillBadge skillId={bank.skillId} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-snug text-ink-50">{bank.title}</p>
                  <p className="text-xs text-ink-400">
                    {bank.questions.length} preguntas · {bank.minutes} min · dificultad {bank.difficulty}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => onRun({ type: 'exam', topic: bank.title, bankId: bank.id }, `Examen: ${bank.title}`)}>
                  Preparar
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-400">Preguntas escritas y revisadas a mano, con una sola respuesta correcta. No son generadas por IA.</p>
        </section>

        <section>
          <h3 className="hud-label mb-2 flex items-center gap-1.5">
            <BookOpenCheck size={14} aria-hidden className="text-aether-400" /> Repaso de tus registros
          </h3>
          <p className="mb-2 text-sm text-ink-300">Preguntas abiertas construidas con lo que tú escribiste en el diario de la skill. Necesita al menos 2 registros con aprendizaje.</p>
          <SkillGrid value={skill} onChange={setSkill} />
          <Button
            className="mt-3"
            variant="primary"
            disabled={skill === 'auto'}
            onClick={() => skill !== 'auto' && onRun({ type: 'exam', topic: `Repaso de ${skillName}`, skillId: skill, recall: true }, `Repaso de ${skillName}`)}
          >
            Crear repaso de {skillName}
          </Button>
        </section>

        <section>
          <h3 className="hud-label mb-2">Otro tema</h3>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (topic.trim()) onRun({ type: 'exam', topic: topic.trim() }, `Examen sobre ${topic.trim()}`);
            }}
          >
            <TextField
              label="Tema del examen"
              value={topic}
              maxLength={120}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Ej.: la Revolución francesa"
              className="flex-1"
              help={mode === 'local' ? 'En modo local solo hay bancos verificados y repasos: THE SYSTEM no inventa preguntas.' : 'El proveedor de IA propondrá las preguntas; revísalas antes de aceptar.'}
            />
            <Button type="submit" variant="secondary" icon={Send} aria-label="Pedir examen" disabled={!topic.trim()} className="mb-[1.6rem]" />
          </form>
        </section>
      </div>
    </Sheet>
  );
}

export function SkillActionSheet({
  open,
  onClose,
  onRun,
  kind,
}: {
  open: boolean;
  onClose: () => void;
  onRun: Run;
  kind: 'challenge' | 'resources';
}) {
  const [skill, setSkill] = useState<SkillId | 'auto'>('auto');
  const [topic, setTopic] = useState('');
  const name = skill === 'auto' ? null : SKILL_LIST.find((s) => s.id === skill)?.name;
  const submit = () => {
    const skillId = skill === 'auto' ? undefined : skill;
    if (kind === 'challenge') onRun({ type: 'challenge', skillId }, name ? `Desafío práctico de ${name}` : 'Desafío práctico');
    else onRun({ type: 'resources', skillId, topic: topic.trim() || undefined }, `Recursos${name ? ` de ${name}` : ''}${topic.trim() ? ` sobre ${topic.trim()}` : ''}`);
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={kind === 'challenge' ? 'Desafío práctico' : 'Recursos para aprender'}
      description={kind === 'challenge' ? 'Retos que se demuestran con evidencia, no con un clic.' : 'Cursos, libros, herramientas y comunidades.'}
      footer={
        <Button block variant="primary" onClick={submit}>
          {kind === 'challenge' ? 'Proponer desafíos' : 'Ver recursos'}
        </Button>
      }
    >
      <div className="space-y-4">
        <SkillGrid value={skill} onChange={setSkill} autoLabel={kind === 'challenge' ? 'La skill que más lo necesita' : 'Una selección de todas las skills'} />
        {kind === 'resources' ? (
          <TextField label="Tema (opcional)" value={topic} maxLength={80} onChange={(e) => setTopic(e.target.value)} placeholder="Ej.: inglés, Python, ahorro" />
        ) : null}
      </div>
    </Sheet>
  );
}
