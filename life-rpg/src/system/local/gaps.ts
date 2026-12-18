/**
 * Skills poco entrenadas: se detectan con datos reales (XP y registros de los
 * últimos 14 días y nivel frente a la media), nunca con suposiciones.
 */
import type { QuestDraft } from '@/domain/questDraft';
import { SKILL_IDS, type SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { diffDays } from '@/lib/dates';
import type { SystemContext } from '../contract';

export interface SkillGap {
  skillId: SkillId;
  level: number;
  xp14: number;
  logs14: number;
  daysSince: number | null;
  reason: string;
}

/** Hasta `limit` skills que más necesitan atención, de la más a la menos urgente. */
export function computeSkillGaps(ctx: SystemContext, limit = 3): SkillGap[] {
  const avg = ctx.skills.reduce((s, k) => s + k.level, 0) / Math.max(1, ctx.skills.length);
  const gaps: Array<SkillGap & { score: number }> = [];
  for (const id of SKILL_IDS) {
    const s = ctx.skills.find((k) => k.id === id);
    if (!s) continue;
    const daysSince = s.lastLogDate ? diffDays(ctx.today, s.lastLogDate) : null;
    const idle = s.xp14 === 0 && s.logs14 === 0;
    const behind = s.level <= avg - 2;
    if (!idle && !behind) continue;
    const reason = idle
      ? s.xp === 0 && daysSince === null
        ? 'Aún no la has entrenado.'
        : `Sin actividad en los últimos 14 días${daysSince !== null ? ` (último registro hace ${daysSince} días)` : ''}.`
      : `Nivel ${s.level}, por debajo de tu media (${avg.toFixed(1)}).`;
    // Primero lo inactivo; dentro de eso, lo de menor nivel y menos XP.
    gaps.push({ skillId: id, level: s.level, xp14: s.xp14, logs14: s.logs14, daysSince, reason, score: (idle ? 0 : 1000) + s.level * 10 + s.xp14 / 100 });
  }
  return gaps
    .sort((a, b) => a.score - b.score || SKILL_IDS.indexOf(a.skillId) - SKILL_IDS.indexOf(b.skillId))
    .slice(0, limit)
    .map(({ score: _score, ...gap }) => gap);
}

/** Misión breve para volver a entrenar una skill descuidada. */
export function starterDraft(skillId: SkillId): QuestDraft {
  const skill = SKILLS[skillId];
  const sub = skill.subSkills[0];
  return {
    title: `Retoma ${skill.name}: sesión de 20 minutos`,
    description: `Una sesión corta y sin presión para reactivar ${skill.name} (${skill.label}). Elige algo concreto${sub ? `, por ejemplo de «${sub}»` : ''}, y registra qué hiciste y qué aprendiste.`,
    objective: `Completar una sesión de 20 minutos de ${skill.label.toLowerCase()} y registrarla con lo aprendido.`,
    skillId,
    subSkillName: sub,
    category: 'side',
    difficulty: 'E',
    estimatedMinutes: 20,
    deadlineDays: 7,
    evaluationMethod: 'activity_log',
    criteria: [
      { text: 'Dediqué al menos 20 minutos', weight: 2, required: true },
      { text: 'Registré qué hice y qué aprendí', weight: 3, required: true },
      { text: 'Anoté un siguiente paso', weight: 1, required: false },
    ],
    evidenceRequirements: [{ kind: 'log', description: `Registro de la sesión en el diario de ${skill.name}` }],
  };
}
