import { useState } from 'react';
import { Gem, Lock, Pencil, Plus, Sparkles } from 'lucide-react';
import type { ProgressSnapshot, SubSkillProgress } from '@/domain/progress';
import { SUBSKILL_TIER_NAMES } from '@/domain/progression';
import type { SkillId, SubSkill } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { upgradeSubSkill } from '@/services/subSkillService';
import { useCelebrate } from '@/hooks/useCelebrate';
import { Panel } from '@/components/ui/Panel';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/cn';
import { SubSkillSheet } from './SubSkillSheet';

export function SkillStatusTab({ skillId, progress }: { skillId: SkillId; progress: ProgressSnapshot }) {
  const skill = SKILLS[skillId];
  const p = progress.skills[skillId];
  const [sheet, setSheet] = useState<{ open: boolean; subSkill?: SubSkill }>({ open: false });

  return (
    <div className="space-y-4">
      <Panel title="Descripción" headingLevel={2}>
        <p className="text-[0.9375rem] leading-relaxed text-ink-200">{skill.description}</p>
      </Panel>

      <Panel
        title="Subhabilidades"
        icon={Sparkles}
        action={
          <span className="badge text-mystic-300" title="Skill Points disponibles">
            <Gem size={12} aria-hidden /> {progress.skillPoints.available} SP
          </span>
        }
      >
        <p className="mb-3 text-sm text-ink-400">
          Elige una subhabilidad al registrar actividades o crear misiones para acumular XP en ella. Con suficiente XP, invierte Skill
          Points para subir su tier.
        </p>
        <ul className="space-y-2.5">
          {p.subSkills.map((sp) => (
            <SubSkillRow key={sp.subSkill.id} sp={sp} available={progress.skillPoints.available} onEdit={() => setSheet({ open: true, subSkill: sp.subSkill })} />
          ))}
        </ul>
        <Button variant="secondary" size="sm" icon={Plus} className="mt-3" onClick={() => setSheet({ open: true })}>
          Añadir subhabilidad
        </Button>
      </Panel>

      <SubSkillSheet open={sheet.open} onClose={() => setSheet((prev) => ({ ...prev, open: false }))} skillId={skillId} subSkill={sheet.subSkill} />
    </div>
  );
}

function TierPips({ tier }: { tier: number }) {
  return (
    <span className="flex gap-1" aria-hidden>
      {[1, 2, 3, 4].map((t) => (
        <span
          key={t}
          className={cn(
            'h-2.5 w-2.5 rotate-45 rounded-[2px] border',
            t <= tier ? 'border-aether-300 bg-aether-400 shadow-[0_0_8px_rgb(63_216_255/0.8)]' : 'border-ink-500/60 bg-transparent',
          )}
        />
      ))}
    </span>
  );
}

function SubSkillRow({ sp, available, onEdit }: { sp: SubSkillProgress; available: number; onEdit: () => void }) {
  const toast = useToast();
  const celebrate = useCelebrate();
  const [busy, setBusy] = useState(false);
  const { subSkill, xp, next } = sp;
  const enoughPoints = !!next && available >= next.cost;
  const canUpgrade = sp.xpReady && enoughPoints;
  const upgradeText = canUpgrade && next ? `Subir a ${SUBSKILL_TIER_NAMES[subSkill.tier + 1]}` : !sp.xpReady ? 'Falta XP' : 'Faltan SP';

  const upgrade = async () => {
    setBusy(true);
    try {
      celebrate(await upgradeSubSkill(subSkill.id));
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo subir el tier', message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="holo-flat p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold text-ink-50">
            <span className="truncate">{subSkill.name}</span>
            {subSkill.origin !== 'seed' ? (
              <span className="badge text-ink-400">{subSkill.origin === 'system' ? 'System' : 'Propia'}</span>
            ) : null}
          </p>
          <p className="mt-1 flex items-center gap-2 text-sm text-ink-300">
            <TierPips tier={subSkill.tier} />
            <span>
              Tier {subSkill.tier} · {SUBSKILL_TIER_NAMES[subSkill.tier]}
            </span>
          </p>
          {subSkill.description ? <p className="mt-1 text-sm text-ink-400">{subSkill.description}</p> : null}
        </div>
        {subSkill.origin !== 'seed' ? (
          <Button variant="ghost" size="sm" icon={Pencil} onClick={onEdit} aria-label={`Editar ${subSkill.name}`} />
        ) : null}
      </div>
      {next ? (
        <div className="mt-2.5">
          <ProgressBar
            size="xs"
            value={Math.min(xp, next.xp)}
            max={next.xp}
            label={`XP de ${subSkill.name} para el tier ${SUBSKILL_TIER_NAMES[subSkill.tier + 1]}`}
            valueText={`${xp} de ${next.xp} XP`}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-400">
              {formatNumber(Math.min(xp, next.xp))} / {formatNumber(next.xp)} XP · cuesta {next.cost} SP
            </p>
            <Button
              size="sm"
              variant={canUpgrade ? 'primary' : 'secondary'}
              icon={canUpgrade ? Gem : Lock}
              disabled={!canUpgrade}
              loading={busy}
              onClick={() => void upgrade()}
              aria-label={`${upgradeText}: ${subSkill.name}`}
            >
              {upgradeText}
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs font-semibold text-gold-300">Dominio máximo alcanzado.</p>
      )}
    </li>
  );
}
