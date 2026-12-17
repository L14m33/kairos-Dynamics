import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { isoToLocalDateKey } from '@/lib/dates';

export interface PlayerStats {
  /** Evaluaciones aprobadas (una misión recurrente cuenta en cada ciclo). */
  completedQuests: number;
  /** Exámenes y BOSS CHALLENGES superados. */
  bossOrExamPassed: number;
  activeDays: number;
  logs: number;
}

/** Contadores del jugador derivados de evaluaciones y registros (en vivo). */
export function usePlayerStats(): PlayerStats | undefined {
  return useLiveQuery(async () => {
    const [evaluations, logs, quests] = await Promise.all([db.evaluations.toArray(), db.dailyLogs.toArray(), db.quests.toArray()]);
    const categoryById = new Map(quests.map((q) => [q.id, q.category]));
    const days = new Set<string>();
    let completed = 0;
    let bossOrExam = 0;
    for (const e of evaluations) {
      if (!e.passed) continue;
      completed += 1;
      const category = categoryById.get(e.questId);
      if (category === 'boss' || category === 'exam') bossOrExam += 1;
      days.add(isoToLocalDateKey(e.createdAt));
    }
    for (const l of logs) days.add(l.date);
    return { completedQuests: completed, bossOrExamPassed: bossOrExam, activeDays: days.size, logs: logs.length };
  }, []);
}
