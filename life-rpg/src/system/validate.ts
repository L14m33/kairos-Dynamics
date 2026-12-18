/**
 * Última barrera antes de usar lo que propone un proveedor (local o IA):
 * esquema + reglas de diseño de misiones de la app. Lo que no pasa se descarta
 * y se cuenta, nunca se «arregla» en silencio con datos inventados.
 */
import { QuestDraftSchema, type QuestDraft } from '@/domain/questDraft';
import { questDesignProblems } from '@/domain/questRules';
import type { SkillId } from '@/domain/schemas';
import { normalizeText } from '@/lib/text';
import { GoalPlanSchema, type GoalPlan } from './contract';

export function sanitizeDrafts(raw: readonly unknown[]): { drafts: QuestDraft[]; rejected: number } {
  const drafts: QuestDraft[] = [];
  let rejected = 0;
  for (const item of raw) {
    const parsed = QuestDraftSchema.safeParse(item);
    if (parsed.success && questDesignProblems(parsed.data).length === 0) drafts.push(parsed.data);
    else rejected += 1;
  }
  return { drafts, rejected };
}

export function sanitizePlan(raw: unknown): { plan: GoalPlan | null; rejected: number; error?: string } {
  const parsed = GoalPlanSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { plan: null, rejected: 0, error: issue ? `${issue.path.join('.') || 'plan'}: ${issue.message}` : 'plan inválido' };
  }
  const plan = parsed.data;
  const quests = plan.quests.filter((q) => questDesignProblems(q).length === 0);
  const rejected = plan.quests.length - quests.length;
  if (!quests.length) return { plan: null, rejected, error: 'ninguna misión del plan cumple las reglas de evidencia' };

  // Las skills del objetivo deben cubrir las de sus misiones (máximo 8).
  const skillIds: SkillId[] = [...new Set<SkillId>([...plan.goal.skillIds, ...quests.map((q) => q.skillId)])].slice(0, 8);
  const seen = new Set<string>();
  const subSkills = plan.goal.subSkills.filter((s) => {
    const key = `${s.skillId}:${normalizeText(s.name)}`;
    if (!skillIds.includes(s.skillId) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { plan: { ...plan, goal: { ...plan.goal, skillIds, subSkills }, quests }, rejected };
}
