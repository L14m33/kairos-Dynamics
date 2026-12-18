/**
 * Base de datos local (IndexedDB a través de Dexie).
 *
 * Reglas de diseño:
 * - XPTransaction es la única fuente de verdad de la experiencia. Niveles, XP por
 *   skill, Skill Points y rango se DERIVAN (domain/progress.ts); no se guardan.
 * - `dedupeKey` es un índice único: una recompensa con la misma clave no puede
 *   insertarse dos veces, ni siquiera por una condición de carrera.
 * - Las definiciones fijas (skills, logros) viven en código; aquí solo se guarda
 *   lo que cambia por jugador.
 */
import Dexie, { type EntityTable } from 'dexie';
import type {
  AchievementUnlock,
  DailyLog,
  Evaluation,
  Evidence,
  Goal,
  Player,
  Quest,
  SkillState,
  SubSkill,
  SystemMessage,
  UserSettings,
  XPTransaction,
} from '@/domain/schemas';

export const DB_NAME = 'life-rpg';
export const DB_SCHEMA_VERSION = 1;

export class LifeRpgDB extends Dexie {
  players!: EntityTable<Player, 'id'>;
  skills!: EntityTable<SkillState, 'id'>;
  subSkills!: EntityTable<SubSkill, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  quests!: EntityTable<Quest, 'id'>;
  dailyLogs!: EntityTable<DailyLog, 'id'>;
  evidence!: EntityTable<Evidence, 'id'>;
  evaluations!: EntityTable<Evaluation, 'id'>;
  xpTransactions!: EntityTable<XPTransaction, 'id'>;
  achievements!: EntityTable<AchievementUnlock, 'id'>;
  systemMessages!: EntityTable<SystemMessage, 'id'>;
  settings!: EntityTable<UserSettings, 'id'>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(DB_SCHEMA_VERSION).stores({
      players: 'id',
      skills: 'id',
      subSkills: 'id, skillId',
      goals: 'id, status, createdAt',
      quests: 'id, status, category, skillId, goalId, createdAt, deadline, rankTrial',
      dailyLogs: 'id, skillId, date, [skillId+date], questId, createdAt',
      evidence: 'id, questId, logId, linkedLogId, fingerprint, createdAt',
      evaluations: 'id, questId, createdAt',
      xpTransactions: 'id, &dedupeKey, skillId, sourceType, sourceId, questId, createdAt',
      achievements: 'id, unlockedAt',
      systemMessages: 'id, createdAt, kind',
      settings: 'id',
    });
  }
}

export const db = new LifeRpgDB();

/** Todas las tablas, en el orden en que se exportan e importan. */
export const TABLE_NAMES = [
  'players',
  'settings',
  'skills',
  'subSkills',
  'goals',
  'quests',
  'dailyLogs',
  'evidence',
  'evaluations',
  'xpTransactions',
  'achievements',
  'systemMessages',
] as const;
export type TableName = (typeof TABLE_NAMES)[number];

export function allTables() {
  return TABLE_NAMES.map((name) => db.table(name));
}

/** Borra el contenido de todas las tablas (usado al reiniciar o importar). */
export async function clearAllTables(): Promise<void> {
  await db.transaction('rw', allTables(), async () => {
    await Promise.all(allTables().map((t) => t.clear()));
  });
}
