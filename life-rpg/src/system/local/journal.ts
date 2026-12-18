/**
 * Análisis de los diarios de todas las skills con reglas locales: reúne los
 * patrones de SYSTEM INSIGHTS de cada skill en una sola lectura. No es IA.
 */
import { buildSkillInsights } from '@/domain/insights';
import type { QuestDraft } from '@/domain/questDraft';
import { SKILL_IDS, type DailyLog, type SubSkill } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { diffDays } from '@/lib/dates';
import type { JournalAnalysis } from '../contract';

const TONE_ORDER = { attention: 0, positive: 1, neutral: 2 } as const;

export function analyzeJournalsLocally(input: { logs: DailyLog[]; subSkills: SubSkill[]; today: string; windowDays?: number }): JournalAnalysis {
  const windowDays = input.windowDays ?? 30;
  const recent = input.logs.filter((l) => {
    const d = diffDays(input.today, l.date);
    return d >= 0 && d < windowDays;
  });
  if (!recent.length) {
    return {
      analyzed: 0,
      findings: [{ tone: 'neutral', text: `No hay registros en los últimos ${windowDays} días. Escribe uno en el diario de cualquier skill y vuelve a pedir el análisis.` }],
      questions: [],
      drafts: [],
    };
  }

  const findings: JournalAnalysis['findings'] = [];
  const questions: string[] = [];
  const drafts: QuestDraft[] = [];
  for (const id of SKILL_IDS) {
    const logs = recent.filter((l) => l.skillId === id);
    if (!logs.length) continue;
    const skill = SKILLS[id];
    const insights = buildSkillInsights({ skill, logs, subSkills: input.subSkills.filter((s) => s.skillId === id), today: input.today });
    for (const p of insights.patterns) if (p.id !== 'empty' && p.id !== 'duration') findings.push({ skillId: id, tone: p.tone, text: `${skill.name}: ${p.text}` });
    if (insights.questions[0]) questions.push(insights.questions[0]);
    if (insights.suggestions[0]) drafts.push(insights.suggestions[0]);
  }

  const silent = SKILL_IDS.filter((id) => !recent.some((l) => l.skillId === id));
  if (silent.length && silent.length < SKILL_IDS.length) {
    findings.push({
      tone: 'neutral',
      text: `Sin registros en ${windowDays} días: ${silent.map((id) => SKILLS[id].name).join(', ')}. No pasa nada: el progreso no se pierde, pero una sesión breve las reactiva.`,
    });
  }

  findings.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
  return { analyzed: recent.length, findings: findings.slice(0, 20), questions: questions.slice(0, 6), drafts: drafts.slice(0, 4) };
}
