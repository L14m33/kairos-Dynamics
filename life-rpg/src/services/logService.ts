/**
 * Diario por skill: crear, editar y eliminar registros, con sus evidencias
 * opcionales y la XP del diario según las reglas anti-farming.
 */
import { db } from '@/db/db';
import { evidenceFingerprint } from '@/domain/evidence';
import { assessLogReward, learningText, logRewardKey, type LogRewardContext, type LogRewardDecision } from '@/domain/logRules';
import { PROGRESSION } from '@/domain/progression';
import {
  DailyLogSchema,
  EvidenceSchema,
  type CustomFieldDef,
  type CustomFieldValue,
  type DailyLog,
  type Evidence,
  type SkillId,
} from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { nowIso, toLocalDateKey } from '@/lib/dates';
import { UserFacingError } from '@/lib/errors';
import { uid } from '@/lib/ids';
import { normalizeText, truncate } from '@/lib/text';
import type { RewardEvent } from './events';
import { withRewards } from './rewardFlow';
import { awardXp, isRewardGranted } from './xpService';

export interface EvidenceDraft {
  /** Id de una evidencia ya guardada (al editar). */
  id?: string;
  kind: 'text' | 'link' | 'image';
  text?: string;
  url?: string;
  imageDataUrl?: string;
  caption?: string;
}

export interface LogInput {
  skillId: SkillId;
  subSkillId?: string;
  date: string;
  activity: string;
  durationMin?: number;
  description?: string;
  learning?: string;
  reflection?: string;
  fields: Record<string, string>;
  customFields: CustomFieldValue[];
  questId?: string;
  evidence: EvidenceDraft[];
  /**
   * Si se indica, se convierte en la plantilla de campos personalizados de la
   * skill: los próximos registros empezarán con estos campos (vacíos).
   */
  customFieldTemplate?: Array<{ label: string; multiline: boolean }>;
}

export interface SaveLogResult {
  log: DailyLog;
  decision: LogRewardDecision;
  events: RewardEvent[];
}

export const MAX_EVIDENCE_PER_LOG = 4;
export const MAX_CUSTOM_FIELDS_PER_LOG = 12;
const MAX_TEMPLATE_FIELDS = 20;

const clean = (v?: string) => (v && v.trim() ? v.trim() : undefined);

/** Contexto para decidir si un registro otorga XP (también lo usa la vista previa del formulario). */
export async function loadLogRewardContext(skillId: SkillId, date: string, excludeLogId?: string): Promise<LogRewardContext> {
  const [rewardedForDay, logTx, sameSkill] = await Promise.all([
    isRewardGranted(logRewardKey(skillId, date)),
    excludeLogId ? db.xpTransactions.where('sourceId').equals(excludeLogId).toArray() : Promise.resolve([]),
    db.dailyLogs.where('skillId').equals(skillId).toArray(),
  ]);
  const recentTexts = sameSkill
    .filter((l) => l.id !== excludeLogId)
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))
    .slice(0, PROGRESSION.logNoveltyWindow)
    .map(learningText)
    .filter(Boolean);
  return {
    today: toLocalDateKey(),
    rewardedForDay,
    rewardedForLog: logTx.some((t) => t.sourceType === 'daily_log'),
    recentTexts,
  };
}

function buildEvidence(drafts: EvidenceDraft[], logId: string, now: string): Evidence[] {
  return drafts.map((d) =>
    EvidenceSchema.parse({
      id: d.id ?? uid(),
      logId,
      kind: d.kind,
      text: d.kind === 'text' ? clean(d.text) : undefined,
      url: d.kind === 'link' ? clean(d.url) : undefined,
      imageDataUrl: d.kind === 'image' ? d.imageDataUrl : undefined,
      caption: clean(d.caption),
      fingerprint: evidenceFingerprint({ kind: d.kind, text: d.text, url: d.url, imageDataUrl: d.imageDataUrl }),
      createdAt: now,
    }),
  );
}

/** Nueva plantilla: conserva id y nombre original de los campos que ya existían (sin distinguir mayúsculas ni acentos). */
export function buildCustomFieldTemplate(existing: CustomFieldDef[], wanted: Array<{ label: string; multiline: boolean }>): CustomFieldDef[] {
  const out: CustomFieldDef[] = [];
  for (const w of wanted) {
    const label = w.label.trim().slice(0, 40);
    const key = normalizeText(label);
    if (!key || out.some((f) => normalizeText(f.label) === key)) continue;
    const prev = existing.find((f) => normalizeText(f.label) === key);
    out.push(prev ? { ...prev, multiline: w.multiline } : { id: uid(), label, multiline: w.multiline });
  }
  return out.slice(0, MAX_TEMPLATE_FIELDS);
}

/** Crea o edita un registro. Al editar, la skill no cambia (la XP ya otorgada pertenece a esa skill). */
export async function saveLog(input: LogInput, existingId?: string): Promise<SaveLogResult> {
  const today = toLocalDateKey();
  if (input.date > today) throw new UserFacingError('La fecha no puede estar en el futuro.');
  if (input.evidence.length > MAX_EVIDENCE_PER_LOG) throw new UserFacingError(`Puedes adjuntar hasta ${MAX_EVIDENCE_PER_LOG} evidencias por registro.`);

  const { result, events } = await withRewards(async () => {
    const out = await db.transaction('rw', [db.dailyLogs, db.evidence, db.skills, db.xpTransactions], async () => {
      const now = nowIso();
      const current = existingId ? await db.dailyLogs.get(existingId) : undefined;
      if (existingId && !current) throw new UserFacingError('El registro ya no existe.');
      const skillId = current?.skillId ?? input.skillId;
      const fields = Object.fromEntries(
        Object.entries(input.fields)
          .map(([k, v]) => [k, v.trim()] as const)
          .filter(([, v]) => v.length > 0),
      );
      const customFields = input.customFields
        .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
        .filter((f) => f.label && f.value);

      const log = DailyLogSchema.parse({
        id: current?.id ?? uid(),
        skillId,
        subSkillId: clean(input.subSkillId),
        date: input.date,
        activity: input.activity,
        durationMin: input.durationMin,
        description: clean(input.description),
        learning: clean(input.learning),
        reflection: clean(input.reflection),
        fields,
        customFields,
        questId: current?.questId ?? input.questId,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      });
      await db.dailyLogs.put(log);

      // Evidencias: se conservan las que siguen en el formulario, se borran las quitadas y se añaden las nuevas.
      const kept = new Set(input.evidence.map((e) => e.id).filter(Boolean));
      const previous = await db.evidence.where('logId').equals(log.id).toArray();
      const removed = previous.filter((e) => !kept.has(e.id)).map((e) => e.id);
      if (removed.length) await db.evidence.bulkDelete(removed);
      const fresh = buildEvidence(
        input.evidence.filter((e) => !e.id),
        log.id,
        now,
      );
      if (fresh.length) await db.evidence.bulkAdd(fresh);

      if (input.customFieldTemplate) {
        const state = await db.skills.get(skillId);
        if (state) await db.skills.put({ ...state, customFields: buildCustomFieldTemplate(state.customFields, input.customFieldTemplate), updatedAt: now });
      }

      const decision = assessLogReward(log, await loadLogRewardContext(skillId, log.date, log.id));
      const rewardEvents: RewardEvent[] = [];
      if (decision.eligible) {
        const reason = truncate(`Registro de diario: «${log.activity}»`, 300);
        const award = await awardXp({
          dedupeKey: logRewardKey(skillId, log.date),
          sourceType: 'daily_log',
          sourceId: log.id,
          logId: log.id,
          skillId,
          subSkillId: log.subSkillId,
          amount: decision.amount,
          reason,
        });
        if (award.awarded) rewardEvents.push({ type: 'xp', skillId, amount: decision.amount, reason: `Registro: ${truncate(log.activity, 60)}` });
        else return { log, decision: { ...decision, eligible: false, amount: 0, code: 'already_rewarded_day' as const, message: 'Ya ganaste la XP del diario de esta skill para ese día.' }, rewardEvents };
      }
      return { log, decision, rewardEvents };
    });
    return { result: { log: out.log, decision: out.decision }, events: out.rewardEvents };
  });
  return { ...result, events };
}

/**
 * Elimina un registro y sus evidencias. La XP que otorgó se conserva en el
 * historial (nunca se quita XP) y la recompensa de ese día no se puede volver
 * a cobrar. No se puede eliminar un registro usado como evidencia de una misión.
 */
export async function deleteLog(id: string): Promise<void> {
  await db.transaction('rw', [db.dailyLogs, db.evidence], async () => {
    const usedAsEvidence = await db.evidence.where('linkedLogId').equals(id).count();
    if (usedAsEvidence > 0) throw new UserFacingError('Este registro es evidencia de una misión y no se puede eliminar.');
    await db.evidence.where('logId').equals(id).delete();
    await db.dailyLogs.delete(id);
  });
}

/** Etiqueta legible de un campo guiado de la skill. */
export function fieldLabel(skillId: SkillId, key: string): string {
  return SKILLS[skillId].journal.fields.find((f) => f.key === key)?.label ?? key;
}
