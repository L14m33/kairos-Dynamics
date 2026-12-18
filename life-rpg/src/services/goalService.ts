/**
 * Objetivos del jugador: lo que quiere lograr. Las misiones vinculadas son el
 * camino para lograrlo; el progreso del objetivo se deriva de ellas.
 */
import { db } from '@/db/db';
import { GoalSchema, type Goal, type Origin, type Quest, type SkillId } from '@/domain/schemas';
import { nowIso, toLocalDateKey } from '@/lib/dates';
import { UserFacingError } from '@/lib/errors';
import { uid } from '@/lib/ids';

export interface GoalInput {
  title: string;
  description: string;
  skillIds: SkillId[];
  subSkillIds?: string[];
  targetDate?: string;
  plan?: Goal['plan'];
}

const clean = (v?: string) => (v && v.trim() ? v.trim() : undefined);

function parseGoal(candidate: unknown): Goal {
  const parsed = GoalSchema.safeParse(candidate);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const labels: Record<string, string> = { title: 'Objetivo', description: 'Descripción', skillIds: 'Skills', targetDate: 'Fecha objetivo' };
  const field = issue ? labels[String(issue.path[0])] : undefined;
  throw new UserFacingError(`${field ? `${field}: ` : ''}${issue?.message ?? 'Datos inválidos.'}`);
}

async function checkSubSkills(skillIds: SkillId[], subSkillIds: string[]): Promise<void> {
  if (!subSkillIds.length) return;
  const subs = await db.subSkills.bulkGet(subSkillIds);
  if (subs.some((s) => !s || !skillIds.includes(s.skillId))) throw new UserFacingError('Alguna subhabilidad elegida no pertenece a las skills del objetivo.');
}

export async function createGoal(input: GoalInput, origin: Origin = 'manual'): Promise<Goal> {
  const targetDate = clean(input.targetDate);
  if (targetDate && targetDate < toLocalDateKey()) throw new UserFacingError('La fecha objetivo no puede estar en el pasado.');
  const now = nowIso();
  const goal = parseGoal({
    id: uid(),
    title: input.title,
    description: input.description ?? '',
    skillIds: [...new Set(input.skillIds)],
    subSkillIds: [...new Set(input.subSkillIds ?? [])],
    targetDate,
    status: 'active',
    origin,
    plan: input.plan,
    createdAt: now,
    updatedAt: now,
  });
  await db.transaction('rw', [db.goals, db.subSkills], async () => {
    await checkSubSkills(goal.skillIds, goal.subSkillIds);
    await db.goals.add(goal);
  });
  return goal;
}

export async function updateGoal(id: string, input: GoalInput): Promise<Goal> {
  return db.transaction('rw', [db.goals, db.subSkills], async () => {
    const current = await db.goals.get(id);
    if (!current) throw new UserFacingError('El objetivo ya no existe.');
    const targetDate = clean(input.targetDate);
    if (targetDate && targetDate !== current.targetDate && targetDate < toLocalDateKey()) throw new UserFacingError('La fecha objetivo no puede estar en el pasado.');
    const next = parseGoal({
      ...current,
      title: input.title,
      description: input.description ?? '',
      skillIds: [...new Set(input.skillIds)],
      subSkillIds: [...new Set(input.subSkillIds ?? [])],
      targetDate,
      plan: input.plan ?? current.plan,
      updatedAt: nowIso(),
    });
    await checkSubSkills(next.skillIds, next.subSkillIds);
    await db.goals.put(next);
    return next;
  });
}

export async function setGoalStatus(id: string, status: Goal['status']): Promise<Goal> {
  return db.transaction('rw', db.goals, async () => {
    const current = await db.goals.get(id);
    if (!current) throw new UserFacingError('El objetivo ya no existe.');
    const next = { ...current, status, updatedAt: nowIso() };
    await db.goals.put(next);
    return next;
  });
}

export interface GoalProgress {
  /** Misiones que cuentan (no rechazadas ni archivadas sin completar). */
  total: number;
  completed: number;
  active: number;
  available: number;
  /** 0–1 */
  ratio: number;
}

/**
 * Progreso de un objetivo según sus misiones. `everCompleted` incluye las
 * recurrentes que se completaron en algún ciclo.
 */
export function goalProgress(quests: Quest[], everCompleted: Set<string>): GoalProgress {
  const done = (q: Quest) => q.status === 'completed' || everCompleted.has(q.id);
  const counted = quests.filter((q) => q.status !== 'rejected' && (q.status !== 'archived' || done(q)));
  const completed = counted.filter(done).length;
  const active = counted.filter((q) => !done(q) && (q.status === 'accepted' || q.status === 'in_progress' || q.status === 'submitted')).length;
  const available = counted.filter((q) => q.status === 'available').length;
  return { total: counted.length, completed, active, available, ratio: counted.length ? completed / counted.length : 0 };
}
