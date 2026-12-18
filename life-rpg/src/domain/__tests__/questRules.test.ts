import { describe, expect, it } from 'vitest';
import {
  canDo,
  canResubmit,
  cycleKeyFor,
  evaluationFeedback,
  gradeAnswer,
  missingRequirements,
  questDesignProblems,
  questRewardKey,
  repetitionFactor,
  requirementStates,
  scoreEvaluation,
} from '@/domain/questRules';
import type { Evidence, Quest, Question } from '@/domain/schemas';

const NOW = '2026-12-17T10:00:00.000Z';

function evidence(over: Partial<Evidence>): Evidence {
  return { id: 'e', kind: 'text', fingerprint: 'f', createdAt: NOW, ...over };
}

const criteria: Quest['criteria'] = [
  { id: 'c1', text: 'Explica el concepto', weight: 3, required: true },
  { id: 'c2', text: 'Incluye un ejemplo propio', weight: 1, required: false },
];

describe('ciclo de vida', () => {
  it('solo permite las transiciones definidas', () => {
    expect(canDo({ status: 'available' }, 'accept')).toBe(true);
    expect(canDo({ status: 'accepted' }, 'accept')).toBe(false);
    expect(canDo({ status: 'in_progress' }, 'submit')).toBe(true);
    expect(canDo({ status: 'available' }, 'submit')).toBe(false);
    expect(canDo({ status: 'submitted' }, 'archive')).toBe(false);
    expect(canDo({ status: 'completed' }, 'reject')).toBe(false);
    expect(canDo({ status: 'rejected' }, 'reconsider')).toBe(true);
    expect(canDo({ status: 'archived' }, 'unarchive')).toBe(true);
  });

  it('calcula ciclos diarios y semanas ISO', () => {
    expect(cycleKeyFor('none', '2026-12-17')).toBeUndefined();
    expect(cycleKeyFor('daily', '2026-12-17')).toBe('2026-12-17');
    expect(cycleKeyFor('weekly', '2025-12-29')).toBe('2026-W01');
    expect(cycleKeyFor('weekly', '2026-01-04')).toBe('2026-W01');
    expect(cycleKeyFor('weekly', '2025-12-28')).toBe('2025-W52');
  });

  it('usa una clave de recompensa por misión o por ciclo', () => {
    expect(questRewardKey({ id: 'q1' })).toBe('quest:q1');
    expect(questRewardKey({ id: 'q1', cycleKey: '2026-W51' })).toBe('quest:q1:2026-W51');
  });
});

describe('evidencias', () => {
  const quest = {
    evidenceRequirements: [
      { id: 'r1', kind: 'text' as const, description: 'Resumen', minChars: 50 },
      { id: 'r2', kind: 'any' as const, description: 'Prueba del trabajo' },
      { id: 'r3', kind: 'link' as const, description: 'Repositorio' },
    ],
  };

  it('evalúa cada requisito con el tipo y la longitud mínima', () => {
    const states = requirementStates(quest, [
      evidence({ id: 'a', requirementId: 'r1', text: 'Muy corto' }),
      evidence({ id: 'b', requirementId: 'r2', kind: 'link', url: 'https://ejemplo.org' }),
      evidence({ id: 'c', requirementId: 'r3', kind: 'image', imageDataUrl: 'data:image/png;base64,AAAA' }),
    ]);
    expect(states.map((s) => s.satisfied)).toEqual([false, true, false]);
    expect(missingRequirements(quest, [evidence({ requirementId: 'r1', text: 'x'.repeat(50) })]).map((r) => r.id)).toEqual(['r2', 'r3']);
  });

  it('exige evidencia suficiente según la dificultad', () => {
    expect(questDesignProblems({ evidenceRequirements: [], assessment: undefined, difficulty: 'E', criteria })).toHaveLength(1);
    expect(questDesignProblems({ evidenceRequirements: quest.evidenceRequirements.slice(0, 1), difficulty: 'B', criteria })[0]).toContain('al menos 2');
    const question: Question = { id: 'q', type: 'true_false', prompt: '¿Correcto?', points: 1, correct: true };
    expect(questDesignProblems({ evidenceRequirements: quest.evidenceRequirements.slice(0, 1), assessment: { questions: [question] }, difficulty: 'B', criteria })).toEqual([]);
  });
});

describe('repetición', () => {
  it('reduce la XP al repetir casi la misma misión, sin contar los ciclos de la propia misión', () => {
    const quest = { id: 'q1', title: 'Leer veinte páginas de novela', skillId: 'culture' as const };
    expect(repetitionFactor(quest, [{ ...quest }])).toEqual({ factor: 1, repeats: 0 });
    const twin = { id: 'q2', title: 'Leer veinte páginas de novela', skillId: 'culture' as const };
    expect(repetitionFactor(quest, [twin])).toEqual({ factor: 0.5, repeats: 1 });
    expect(repetitionFactor(quest, [twin, { ...twin, id: 'q3' }, { ...twin, id: 'q4' }]).factor).toBe(0.25);
    expect(repetitionFactor(quest, [{ ...twin, skillId: 'intelligence' }]).factor).toBe(1);
    expect(repetitionFactor(quest, [{ ...twin, title: 'Analizar un cuadro barroco' }]).factor).toBe(1);
  });
});

describe('corrección de preguntas', () => {
  const mc: Question = { id: 'mc', type: 'multiple_choice', prompt: '¿Año?', points: 2, options: ['1965', '1969'], correctIndex: 1 };
  const tf: Question = { id: 'tf', type: 'true_false', prompt: '¿Cierto?', points: 1, correct: false };
  const open: Question = { id: 'op', type: 'open', prompt: 'Explica', points: 3, keyPoints: ['uno', 'dos', 'tres'] };

  it('corrige opción múltiple y verdadero/falso, y trata lo no respondido como error', () => {
    expect(gradeAnswer(mc, { questionId: 'mc', response: 1 })).toMatchObject({ earned: 2, correct: true });
    expect(gradeAnswer(mc, { questionId: 'mc', response: 0 })).toMatchObject({ earned: 0, correct: false });
    expect(gradeAnswer(mc, undefined)).toMatchObject({ response: -1, earned: 0, correct: false });
    expect(gradeAnswer(tf, { questionId: 'tf', response: false })).toMatchObject({ earned: 1, correct: true });
    expect(gradeAnswer(tf, undefined)).toMatchObject({ response: '', earned: 0, correct: false });
  });

  it('las abiertas puntúan por puntos clave solo si la respuesta tiene contenido real', () => {
    expect(gradeAnswer(open, { questionId: 'op', response: 'corta', keyPointsCovered: [0, 1, 2] })).toMatchObject({ earned: 0, keyPointsCovered: [] });
    const long = 'Una explicación completa con mis propias palabras.';
    expect(gradeAnswer(open, { questionId: 'op', response: long, keyPointsCovered: [2, 0, 0, 7] })).toMatchObject({ earned: 2, keyPointsCovered: [0, 2] });
  });
});

describe('evaluación', () => {
  const quest = { criteria, passThreshold: 70, assessment: undefined };

  it('pondera la rúbrica y exige los criterios obligatorios', () => {
    const ok = scoreEvaluation(quest, { criteria: [{ criterionId: 'c1', level: 'met' }, { criterionId: 'c2', level: 'partial' }], answers: [] });
    expect(ok).toMatchObject({ rubricScore: 88, score: 88, passed: true });
    // 3 × 0.5 + 1 × 1 = 2.5 / 4 → 63; además el obligatorio no se cumplió.
    const bad = scoreEvaluation(quest, { criteria: [{ criterionId: 'c1', level: 'partial' }, { criterionId: 'c2', level: 'met' }], answers: [] });
    expect(bad).toMatchObject({ score: 63, passed: false });
    expect(bad.failedRequired.map((c) => c.id)).toEqual(['c1']);
    // Un criterio sin valorar cuenta como no cumplido.
    expect(scoreEvaluation(quest, { criteria: [], answers: [] })).toMatchObject({ score: 0, passed: false });
  });

  it('con preguntas combina examen (70 %) y rúbrica (30 %)', () => {
    const exam = {
      ...quest,
      criteria: [{ id: 'c1', text: 'Responde con honestidad', weight: 1, required: false }],
      assessment: {
        questions: [
          { id: 'a', type: 'true_false', prompt: 'Uno', points: 1, correct: true },
          { id: 'b', type: 'true_false', prompt: 'Dos', points: 1, correct: true },
        ] satisfies Question[],
      },
    };
    const r = scoreEvaluation(exam, {
      criteria: [{ criterionId: 'c1', level: 'met' }],
      answers: [
        { questionId: 'a', response: true },
        { questionId: 'b', response: false },
      ],
    });
    expect(r).toMatchObject({ examScore: 50, rubricScore: 100, score: 65, passed: false });
    const feedback = evaluationFeedback(exam, r, new Map([['c1', 'met']]));
    expect(feedback).toContain('no superada');
    expect(feedback).toContain('1 de 2 puntos');
  });

  it('para reintentar exige evidencia distinta de la evaluada o, con examen, esperar el repaso', () => {
    const failedAt = '2026-12-17T08:00:00.000Z';
    const plain = { assessment: undefined };
    expect(canResubmit(plain, undefined, []).allowed).toBe(true);
    const failed = { createdAt: failedAt, evidenceFingerprints: ['f-old'] };
    // Quitar y volver a añadir la misma evidencia (misma huella, fecha nueva) no cuenta.
    expect(canResubmit(plain, failed, [evidence({ fingerprint: 'f-old', createdAt: '2026-12-17T09:00:00.000Z' })]).allowed).toBe(false);
    expect(canResubmit(plain, failed, [evidence({ fingerprint: 'f-old' }), evidence({ fingerprint: 'f-new' })]).allowed).toBe(true);
    // Evaluaciones antiguas sin huellas: se usa la fecha.
    expect(canResubmit(plain, { createdAt: failedAt }, [evidence({ createdAt: '2026-12-17T07:00:00.000Z' })]).allowed).toBe(false);
    expect(canResubmit(plain, { createdAt: failedAt }, [evidence({ createdAt: '2026-12-17T09:00:00.000Z' })]).allowed).toBe(true);

    const withExam = { assessment: { questions: [{ id: 'a', type: 'true_false' as const, prompt: 'Uno', points: 1, correct: true }] } };
    const early = canResubmit(withExam, failed, [], new Date('2026-12-17T12:00:00.000Z'));
    expect(early.allowed).toBe(false);
    expect(early.retryAt).toBe('2026-12-17T20:00:00.000Z');
    expect(canResubmit(withExam, failed, [], new Date('2026-12-17T20:00:00.000Z')).allowed).toBe(true);
  });
});
