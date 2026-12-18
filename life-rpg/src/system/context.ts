/**
 * Contexto del jugador para THE SYSTEM. Con un proveedor remoto viaja a TU
 * proxy, así que es deliberadamente acotado: niveles, actividad reciente,
 * títulos de objetivos y misiones y extractos breves de los diarios. Nunca
 * evidencias, imágenes, reflexiones completas ni ajustes de la app.
 */
import Dexie from 'dexie';
import { db } from '@/db/db';
import { SKILL_IDS } from '@/domain/schemas';
import { addDays, parseLocalDate, toLocalDateKey } from '@/lib/dates';
import { truncate } from '@/lib/text';
import { loadProgressSnapshot } from '@/services/progressService';
import type { SystemContext } from './contract';

const OPEN_STATUSES = ['available', 'accepted', 'in_progress', 'submitted'] as const;

export async function buildSystemContext(today: string = toLocalDateKey()): Promise<SystemContext> {
  const since = addDays(today, -13);
  const sinceIso = parseLocalDate(since).toISOString();
  const [player, progress, goals, quests, logs14, tx14, recent, lastLogs] = await Promise.all([
    db.players.get('player'),
    loadProgressSnapshot(),
    db.goals.orderBy('createdAt').reverse().limit(20).toArray(),
    db.quests.where('status').anyOf([...OPEN_STATUSES]).toArray(),
    db.dailyLogs.where('date').aboveOrEqual(since).toArray(),
    db.xpTransactions.where('createdAt').aboveOrEqual(sinceIso).toArray(),
    db.dailyLogs.orderBy('date').reverse().limit(10).toArray(),
    Promise.all(SKILL_IDS.map((id) => db.dailyLogs.where('[skillId+date]').between([id, Dexie.minKey], [id, Dexie.maxKey]).last())),
  ]);

  return {
    today,
    player: { name: player?.name ?? 'Jugador', level: progress.player.level, rank: progress.rank, totalXp: progress.totalXp },
    pace: progress.pace,
    skills: SKILL_IDS.map((id, i) => ({
      id,
      level: progress.skills[id].level.level,
      xp: progress.skills[id].xp,
      xp14: tx14.filter((t) => t.skillId === id).reduce((s, t) => s + t.amount, 0),
      logs14: logs14.filter((l) => l.skillId === id).length,
      lastLogDate: lastLogs[i]?.date,
      subSkills: progress.skills[id].subSkills.map((s) => s.subSkill.name),
    })),
    goals: goals.map((g) => ({ title: g.title, skillIds: g.skillIds, status: g.status })),
    quests: quests
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 30)
      .map((q) => ({ title: q.title, skillId: q.skillId, category: q.category, difficulty: q.difficulty, status: q.status })),
    recentLogs: recent.map((l) => ({
      skillId: l.skillId,
      date: l.date,
      activity: l.activity,
      learning: l.learning?.trim() ? truncate(l.learning.trim(), 200) : undefined,
    })),
  };
}
