/**
 * Copias de seguridad en JSON: exportar todo el progreso y restaurarlo (en este
 * u otro dispositivo).
 *
 * La importación trata el archivo como datos NO confiables:
 * - cada registro se valida con los mismos esquemas Zod que usa la app (enlaces
 *   solo http(s), imágenes solo PNG/JPEG/WebP, fechas válidas…);
 * - se comprueba la integridad (un jugador, ids únicos, recompensas de XP sin
 *   duplicar) ANTES de tocar la base de datos;
 * - los datos se reemplazan en una sola transacción: o se importa todo o nada;
 * - THE SYSTEM vuelve a modo local: un archivo no puede redirigir tus diarios a
 *   un servidor sin que lo actives tú.
 */
import { z } from 'zod';
import { allTables, clearAllTables, db, DB_SCHEMA_VERSION, TABLE_NAMES, type TableName } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import {
  AchievementUnlockSchema,
  DailyLogSchema,
  EvaluationSchema,
  EvidenceSchema,
  GoalSchema,
  IsoDateTimeSchema,
  PlayerSchema,
  QuestSchema,
  SkillStateSchema,
  SubSkillSchema,
  SystemMessageSchema,
  UserSettingsSchema,
  XPTransactionSchema,
} from '@/domain/schemas';
import { nowIso, toLocalDateKey } from '@/lib/dates';
import { checkEndpoint } from '@/system/remoteProvider';

export const BACKUP_FORMAT = 'life-rpg.backup';
export const BACKUP_VERSION = 1;
/** Límite del archivo: las imágenes de evidencia van incrustadas. */
export const MAX_BACKUP_CHARS = 80 * 1024 * 1024;

const TABLE_SCHEMAS = {
  players: PlayerSchema,
  settings: UserSettingsSchema,
  skills: SkillStateSchema,
  subSkills: SubSkillSchema,
  goals: GoalSchema,
  quests: QuestSchema,
  dailyLogs: DailyLogSchema,
  evidence: EvidenceSchema,
  evaluations: EvaluationSchema,
  xpTransactions: XPTransactionSchema,
  achievements: AchievementUnlockSchema,
  systemMessages: SystemMessageSchema,
} satisfies Record<TableName, z.ZodType>;

export type BackupData = { [K in TableName]: Array<z.output<(typeof TABLE_SCHEMAS)[K]>> };

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  dbVersion: number;
  data: BackupData;
}

export interface BackupSummary {
  playerName: string;
  exportedAt: string;
  totalXp: number;
  counts: Record<TableName, number>;
  /** La copia tenía THE SYSTEM conectado a un proxy: se importa en modo local. */
  remoteDisabled: boolean;
}

export type ParseBackupResult = { ok: true; backup: BackupFile; summary: BackupSummary } | { ok: false; error: string };

export const TABLE_LABELS: Record<TableName, string> = {
  players: 'jugador',
  settings: 'ajustes',
  skills: 'skills',
  subSkills: 'subhabilidades',
  goals: 'objetivos',
  quests: 'misiones',
  dailyLogs: 'registros del diario',
  evidence: 'evidencias',
  evaluations: 'evaluaciones',
  xpTransactions: 'recompensas de XP',
  achievements: 'logros',
  systemMessages: 'mensajes de THE SYSTEM',
};

const EnvelopeSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number().int().min(1),
  exportedAt: IsoDateTimeSchema,
  dbVersion: z.number().int().min(1).optional(),
  data: z.record(z.string(), z.unknown()),
});

/** Lee todas las tablas en una sola transacción (instantánea coherente). */
export async function createBackup(): Promise<BackupFile> {
  const data = await db.transaction('r', allTables(), async () => {
    const entries = await Promise.all(TABLE_NAMES.map(async (name) => [name, await db.table(name).toArray()] as const));
    return Object.fromEntries(entries) as BackupData;
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: nowIso(), dbVersion: DB_SCHEMA_VERSION, data };
}

export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup);
}

export function backupFileName(date: string = toLocalDateKey()): string {
  return `life-rpg-copia-${date}.json`;
}

const fail = (error: string): ParseBackupResult => ({ ok: false, error });

/** Valida un archivo de copia sin escribir nada. */
export function parseBackup(text: string): ParseBackupResult {
  if (text.length > MAX_BACKUP_CHARS) return fail('El archivo es demasiado grande para ser una copia de LIFE RPG.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail('El archivo no es un JSON válido.');
  }
  const envelope = EnvelopeSchema.safeParse(raw);
  if (!envelope.success) return fail('El archivo no es una copia de seguridad de LIFE RPG.');
  const { version, exportedAt, data: rawData } = envelope.data;
  if (version > BACKUP_VERSION) return fail('La copia se creó con una versión más reciente de LIFE RPG. Actualiza la app e inténtalo de nuevo.');
  const unknown = Object.keys(rawData).filter((key) => !(TABLE_NAMES as readonly string[]).includes(key));
  if (unknown.length) return fail(`La copia contiene secciones desconocidas: ${unknown.join(', ')}.`);

  const data = {} as Record<TableName, unknown[]>;
  for (const name of TABLE_NAMES) {
    const rows = rawData[name] ?? [];
    if (!Array.isArray(rows)) return fail(`La sección «${TABLE_LABELS[name]}» no es una lista.`);
    const parsed: unknown[] = [];
    for (let i = 0; i < rows.length; i++) {
      const result = TABLE_SCHEMAS[name].safeParse(rows[i]);
      if (!result.success) {
        const issue = result.error.issues[0];
        const field = issue?.path.length ? ` (campo «${issue.path.join('.')}»)` : '';
        return fail(`El registro ${i + 1} de ${TABLE_LABELS[name]} no es válido${field}: ${issue?.message ?? 'formato incorrecto'}.`);
      }
      parsed.push(result.data);
    }
    data[name] = parsed;
  }
  const typed = data as BackupData;

  if (typed.players.length !== 1) return fail('La copia debe contener exactamente un jugador.');
  if (typed.settings.length > 1) return fail('La copia contiene ajustes repetidos.');
  for (const name of TABLE_NAMES) {
    const ids = new Set<string>();
    for (const row of typed[name] as Array<{ id: string }>) {
      if (ids.has(row.id)) return fail(`Hay registros repetidos en ${TABLE_LABELS[name]} (id «${row.id}»).`);
      ids.add(row.id);
    }
  }
  const rewardKeys = new Set<string>();
  for (const tx of typed.xpTransactions) {
    if (rewardKeys.has(tx.dedupeKey)) return fail('La copia contiene una recompensa de XP duplicada: no es coherente.');
    rewardKeys.add(tx.dedupeKey);
  }

  // THE SYSTEM vuelve a modo local; un endpoint inválido se descarta.
  let remoteDisabled = false;
  typed.settings = typed.settings.map((s) => {
    remoteDisabled ||= s.system.mode === 'remote';
    const endpoint = s.system.endpoint && checkEndpoint(s.system.endpoint).ok ? s.system.endpoint : undefined;
    return { ...s, system: { ...s.system, mode: 'local', endpoint } };
  });

  const counts = Object.fromEntries(TABLE_NAMES.map((name) => [name, typed[name].length])) as Record<TableName, number>;
  return {
    ok: true,
    backup: { format: BACKUP_FORMAT, version, exportedAt, dbVersion: envelope.data.dbVersion ?? DB_SCHEMA_VERSION, data: typed },
    summary: {
      playerName: typed.players[0]!.name,
      exportedAt,
      totalXp: typed.xpTransactions.reduce((sum, tx) => sum + tx.amount, 0),
      counts,
      remoteDisabled,
    },
  };
}

/** Reemplaza TODOS los datos por los de la copia, en una sola transacción. */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  await db.transaction('rw', allTables(), async () => {
    await Promise.all(allTables().map((table) => table.clear()));
    for (const name of TABLE_NAMES) {
      const rows = backup.data[name];
      if (rows.length) await db.table(name).bulkAdd(rows);
    }
  });
  // Completa lo que una copia antigua pudiera no traer (skills o subhabilidades nuevas).
  await ensureBaseData();
}

/** Borra todo el progreso y deja la base lista para un nuevo despertar. */
export async function resetAllData(): Promise<void> {
  await clearAllTables();
  await ensureBaseData();
}
