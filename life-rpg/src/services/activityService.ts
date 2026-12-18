/** Resumen de actividad reciente para HOME y el perfil. */
import { db } from '@/db/db';
import { ACHIEVEMENTS_BY_ID } from '@/domain/achievements';
import type { SkillId } from '@/domain/schemas';

export type ActivityItem =
  | { kind: 'log'; id: string; at: string; skillId: SkillId; title: string; xp: number }
  | { kind: 'evaluation'; id: string; at: string; skillId?: SkillId; title: string; xp: number; score: number; passed: boolean; questId: string }
  | { kind: 'achievement'; id: string; at: string; title: string };

export async function loadRecentActivity(limit = 6): Promise<ActivityItem[]> {
  const [logs, evaluations, unlocks] = await Promise.all([
    db.dailyLogs.orderBy('createdAt').reverse().limit(limit).toArray(),
    db.evaluations.orderBy('createdAt').reverse().limit(limit).toArray(),
    db.achievements.orderBy('unlockedAt').reverse().limit(limit).toArray(),
  ]);
  const [logTx, quests] = await Promise.all([
    logs.length ? db.xpTransactions.where('sourceId').anyOf(logs.map((l) => l.id)).toArray() : Promise.resolve([]),
    evaluations.length ? db.quests.bulkGet(evaluations.map((e) => e.questId)) : Promise.resolve([]),
  ]);
  const xpByLog = new Map<string, number>();
  for (const t of logTx) if (t.sourceType === 'daily_log') xpByLog.set(t.sourceId, (xpByLog.get(t.sourceId) ?? 0) + t.amount);

  const items: ActivityItem[] = [
    ...logs.map<ActivityItem>((l) => ({ kind: 'log', id: l.id, at: l.createdAt, skillId: l.skillId, title: l.activity, xp: xpByLog.get(l.id) ?? 0 })),
    ...evaluations.map<ActivityItem>((e, i) => {
      const q = quests[i];
      return {
        kind: 'evaluation',
        id: e.id,
        at: e.createdAt,
        skillId: q?.skillId,
        title: q?.title ?? 'Misión eliminada',
        xp: e.xpGranted,
        score: e.score,
        passed: e.passed,
        questId: e.questId,
      };
    }),
    ...unlocks.map<ActivityItem>((a) => ({ kind: 'achievement', id: a.id, at: a.unlockedAt, title: ACHIEVEMENTS_BY_ID.get(a.id)?.name ?? a.id })),
  ];
  return items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, limit);
}
