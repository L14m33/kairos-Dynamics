/**
 * Subhabilidades: crear, editar, eliminar y subir de tier invirtiendo Skill Points.
 */
import { db } from '@/db/db';
import { nextTierRequirement } from '@/domain/progression';
import { SubSkillSchema, type SkillId, type SubSkill } from '@/domain/schemas';
import { nowIso } from '@/lib/dates';
import { uid } from '@/lib/ids';
import { normalizeText } from '@/lib/text';
import type { RewardEvent } from './events';
import { loadProgressSnapshot } from './progressService';
import { withRewards } from './rewardFlow';

/** Máximo de subhabilidades propias (no semilla) por skill. */
export const MAX_CUSTOM_SUBSKILLS = 12;

/** Error con mensaje pensado para mostrarse al jugador. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserFacingError';
  }
}

const sameName = (a: string, b: string) => normalizeText(a) === normalizeText(b);

export interface SubSkillInput {
  skillId: SkillId;
  name: string;
  description?: string;
}

export async function addSubSkill(input: SubSkillInput, origin: 'user' | 'system' = 'user'): Promise<SubSkill> {
  const now = nowIso();
  const record = SubSkillSchema.parse({
    id: uid(),
    skillId: input.skillId,
    name: input.name,
    description: input.description?.trim() ? input.description.trim() : undefined,
    tier: 0,
    origin,
    createdAt: now,
    updatedAt: now,
  });
  return db.transaction('rw', db.subSkills, async () => {
    const siblings = await db.subSkills.where('skillId').equals(input.skillId).toArray();
    const dup = siblings.find((s) => sameName(s.name, record.name));
    if (dup) throw new UserFacingError(`Ya existe la subhabilidad «${dup.name}» en esta skill.`);
    if (siblings.filter((s) => s.origin !== 'seed').length >= MAX_CUSTOM_SUBSKILLS) {
      throw new UserFacingError(`Puedes crear hasta ${MAX_CUSTOM_SUBSKILLS} subhabilidades propias por skill.`);
    }
    await db.subSkills.add(record);
    return record;
  });
}

/** Devuelve la subhabilidad con ese nombre o la crea (la usa THE SYSTEM al planificar objetivos). */
export async function findOrCreateSubSkill(input: SubSkillInput, origin: 'user' | 'system' = 'system'): Promise<SubSkill> {
  const siblings = await db.subSkills.where('skillId').equals(input.skillId).toArray();
  const existing = siblings.find((s) => sameName(s.name, input.name));
  return existing ?? addSubSkill(input, origin);
}

export async function updateSubSkill(id: string, patch: { name: string; description?: string }): Promise<SubSkill> {
  return db.transaction('rw', db.subSkills, async () => {
    const current = await db.subSkills.get(id);
    if (!current) throw new UserFacingError('La subhabilidad ya no existe.');
    if (current.origin === 'seed') throw new UserFacingError('Las subhabilidades base no se pueden renombrar.');
    const next = SubSkillSchema.parse({
      ...current,
      name: patch.name,
      description: patch.description?.trim() ? patch.description.trim() : undefined,
      updatedAt: nowIso(),
    });
    const siblings = await db.subSkills.where('skillId').equals(current.skillId).toArray();
    const dup = siblings.find((s) => s.id !== id && sameName(s.name, next.name));
    if (dup) throw new UserFacingError(`Ya existe la subhabilidad «${dup.name}» en esta skill.`);
    await db.subSkills.put(next);
    return next;
  });
}

/** Solo se elimina una subhabilidad propia sin progreso, registros ni misiones: nunca se borra progreso. */
export async function deleteSubSkill(id: string): Promise<void> {
  await db.transaction('rw', [db.subSkills, db.xpTransactions, db.dailyLogs, db.quests, db.goals], async () => {
    const sub = await db.subSkills.get(id);
    if (!sub) return;
    if (sub.origin === 'seed') throw new UserFacingError('Las subhabilidades base no se pueden eliminar.');
    const [xp, logs, quests] = await Promise.all([
      db.xpTransactions.filter((t) => t.subSkillId === id).count(),
      db.dailyLogs.filter((l) => l.subSkillId === id).count(),
      db.quests.filter((q) => q.subSkillId === id).count(),
    ]);
    if (sub.tier > 0 || xp > 0 || logs > 0 || quests > 0) {
      throw new UserFacingError('No se puede eliminar: ya tiene progreso, registros o misiones asociadas. Puedes renombrarla.');
    }
    const goals = await db.goals.filter((g) => g.subSkillIds.includes(id)).toArray();
    for (const g of goals) {
      await db.goals.put({ ...g, subSkillIds: g.subSkillIds.filter((s) => s !== id), updatedAt: nowIso() });
    }
    await db.subSkills.delete(id);
  });
}

/**
 * Sube una subhabilidad al siguiente tier. Requiere la XP ganada en esa
 * subhabilidad y Skill Points disponibles. Todo se comprueba dentro de una
 * transacción para que dos toques rápidos no gasten los puntos dos veces.
 */
export async function upgradeSubSkill(subSkillId: string): Promise<RewardEvent[]> {
  const { events } = await withRewards(async () => {
    const result = await db.transaction(
      'rw',
      [db.subSkills, db.xpTransactions, db.achievements, db.settings, db.quests],
      async () => {
        const sub = await db.subSkills.get(subSkillId);
        if (!sub) throw new UserFacingError('La subhabilidad ya no existe.');
        const req = nextTierRequirement(sub.tier);
        if (!req) throw new UserFacingError('Esta subhabilidad ya alcanzó el tier Maestro.');
        const snapshot = await loadProgressSnapshot();
        const xp = snapshot.skills[sub.skillId].subSkills.find((s) => s.subSkill.id === sub.id)?.xp ?? 0;
        if (xp < req.xp) throw new UserFacingError(`Necesitas ${req.xp} XP en esta subhabilidad (tienes ${xp}).`);
        if (snapshot.skillPoints.available < req.cost) {
          throw new UserFacingError(`Necesitas ${req.cost} Skill Point${req.cost > 1 ? 's' : ''} (tienes ${snapshot.skillPoints.available}).`);
        }
        const next: SubSkill = { ...sub, tier: sub.tier + 1, updatedAt: nowIso() };
        await db.subSkills.put(next);
        return next;
      },
    );
    return {
      result,
      events: [{ type: 'subskill_tier_up', skillId: result.skillId, subSkillName: result.name, tier: result.tier } satisfies RewardEvent],
    };
  });
  return events;
}
