/**
 * Otorgamiento de XP. Toda recompensa pasa por aquí y queda registrada como
 * XPTransaction con origen, misión, skill, cantidad, fecha y motivo.
 */
import { db } from '@/db/db';
import { XPTransactionSchema, type SkillId, type XPTransaction } from '@/domain/schemas';
import { nowIso } from '@/lib/dates';
import { uid } from '@/lib/ids';

export interface AwardInput {
  /** Clave única de la recompensa, p. ej. «quest:<id>» o «log:<skill>:<fecha>». */
  dedupeKey: string;
  sourceType: XPTransaction['sourceType'];
  sourceId: string;
  questId?: string;
  logId?: string;
  evaluationId?: string;
  skillId: SkillId;
  subSkillId?: string;
  amount: number;
  reason: string;
}

export interface AwardResult {
  awarded: boolean;
  duplicate: boolean;
  transaction?: XPTransaction;
}

export async function isRewardGranted(dedupeKey: string): Promise<boolean> {
  return (await db.xpTransactions.where('dedupeKey').equals(dedupeKey).count()) > 0;
}

/**
 * Registra una recompensa. Si la clave ya existe no hace nada (duplicate = true).
 * La comprobación previa evita el caso normal; el índice único `&dedupeKey`
 * garantiza que ni una condición de carrera pueda duplicarla.
 */
export async function awardXp(input: AwardInput): Promise<AwardResult> {
  const amount = Math.round(input.amount);
  if (amount <= 0) return { awarded: false, duplicate: false };
  const tx = XPTransactionSchema.parse({ id: uid(), ...input, amount, createdAt: nowIso() });
  return db.transaction('rw', db.xpTransactions, async () => {
    if (await isRewardGranted(tx.dedupeKey)) return { awarded: false, duplicate: true };
    try {
      await db.xpTransactions.add(tx);
    } catch (error) {
      if (error instanceof Error && error.name === 'ConstraintError') return { awarded: false, duplicate: true };
      throw error;
    }
    return { awarded: true, duplicate: false, transaction: tx };
  });
}
