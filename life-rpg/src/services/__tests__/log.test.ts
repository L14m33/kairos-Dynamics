import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllTables, db } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import { deleteLog, saveLog, type LogInput } from '@/services/logService';
import { addDays, toLocalDateKey } from '@/lib/dates';

const today = toLocalDateKey();
const yesterday = addDays(today, -1);

function input(over: Partial<LogInput> = {}): LogInput {
  return {
    skillId: 'intelligence',
    date: today,
    activity: 'Ecuaciones cuadráticas',
    durationMin: 45,
    learning: 'Entendí cómo usar el discriminante para saber cuántas soluciones hay.',
    reflection: 'Me ayudó hacer los ejercicios a mano antes de usar la calculadora.',
    fields: { resource: 'Khan Academy', difficulties: '' },
    customFields: [],
    evidence: [],
    ...over,
  };
}

beforeEach(async () => {
  await clearAllTables();
  await ensureBaseData();
});

describe('diario: XP con aprendizaje demostrado', () => {
  it('otorga 10 XP una vez por skill y día, y registra la transacción completa', async () => {
    const r = await saveLog(input());
    expect(r.decision).toMatchObject({ eligible: true, amount: 10 });
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'xp', skillId: 'intelligence', amount: 10 }));
    const [tx] = await db.xpTransactions.toArray();
    expect(tx).toMatchObject({ dedupeKey: `log:intelligence:${today}`, sourceType: 'daily_log', logId: r.log.id, skillId: 'intelligence', amount: 10 });
    expect(tx!.reason).toContain('Ecuaciones cuadráticas');
    // Los campos vacíos no se guardan.
    expect(r.log.fields).toEqual({ resource: 'Khan Academy' });

    const second = await saveLog(input({ activity: 'Funciones', learning: 'Las funciones lineales tienen una pendiente constante entre puntos.' }));
    expect(second.decision.code).toBe('already_rewarded_day');
    expect(await db.dailyLogs.count()).toBe(2);
    expect(await db.xpTransactions.count()).toBe(1);

    const other = await saveLog(input({ skillId: 'culture', activity: 'Historia de Roma' }));
    expect(other.decision.eligible).toBe(true);
    expect(await db.xpTransactions.count()).toBe(2);
  });

  it('no da XP sin aprendizaje, a registros antiguos ni a aprendizajes repetidos, pero los guarda', async () => {
    const empty = await saveLog(input({ learning: 'Bien', reflection: '' }));
    expect(empty.decision.code).toBe('not_enough_learning');

    const old = await saveLog(input({ date: addDays(today, -3) }));
    expect(old.decision.code).toBe('too_old');

    const base = await saveLog(input({ skillId: 'strategy', date: yesterday, activity: 'Plan semanal', learning: 'Planificar el lunes reduce las decisiones improvisadas durante la semana.', reflection: '' }));
    expect(base.decision.eligible).toBe(true);
    const copy = await saveLog(input({ skillId: 'strategy', date: today, activity: 'Plan semanal', learning: 'Planificar el lunes reduce las decisiones improvisadas durante la semana.', reflection: '' }));
    expect(copy.decision.code).toBe('repetitive');

    expect(await db.dailyLogs.count()).toBe(4);
    expect((await db.xpTransactions.toArray()).map((t) => t.skillId)).toEqual(['strategy']);
  });

  it('rechaza fechas futuras', async () => {
    await expect(saveLog(input({ date: addDays(today, 1) }))).rejects.toThrow(/futuro/);
  });

  it('editar un registro premiado no vuelve a otorgar XP, ni cambiando la fecha', async () => {
    const first = await saveLog(input());
    const edited = await saveLog(input({ date: yesterday, learning: 'Ahora sé derivar la fórmula general completando el cuadrado.' }), first.log.id);
    expect(edited.decision.code).toBe('already_rewarded_log');
    expect(await db.xpTransactions.count()).toBe(1);
    expect((await db.dailyLogs.get(first.log.id))?.date).toBe(yesterday);
  });

  it('un registro sin XP la gana al completarlo después con aprendizaje real', async () => {
    const first = await saveLog(input({ learning: '', reflection: '' }));
    expect(first.decision.eligible).toBe(false);
    const completed = await saveLog(input(), first.log.id);
    expect(completed.decision.eligible).toBe(true);
    expect(await db.xpTransactions.count()).toBe(1);
  });

  it('eliminar conserva la XP y no permite volver a cobrar ese día', async () => {
    const first = await saveLog(input());
    await deleteLog(first.log.id);
    expect(await db.dailyLogs.count()).toBe(0);
    expect(await db.xpTransactions.count()).toBe(1);
    const again = await saveLog(input({ activity: 'Repaso', learning: 'Repasé la factorización por agrupación de términos comunes.' }));
    expect(again.decision.code).toBe('already_rewarded_day');
  });
});

describe('diario: evidencias y campos personalizados', () => {
  it('guarda evidencias con huella y las elimina junto con el registro', async () => {
    const r = await saveLog(
      input({
        evidence: [
          { kind: 'text', text: 'Resolví 10 ejercicios del capítulo 4' },
          { kind: 'link', url: 'https://es.khanacademy.org/math/algebra?utm_source=x' },
        ],
      }),
    );
    const ev = await db.evidence.where('logId').equals(r.log.id).toArray();
    expect(ev).toHaveLength(2);
    expect(ev.every((e) => e.fingerprint.length > 0)).toBe(true);
    await deleteLog(r.log.id);
    expect(await db.evidence.count()).toBe(0);
  });

  it('rechaza enlaces inseguros', async () => {
    await expect(saveLog(input({ evidence: [{ kind: 'link', url: 'javascript:alert(1)' }] }))).rejects.toThrow();
  });

  it('al editar conserva, quita y añade evidencias', async () => {
    const r = await saveLog(input({ evidence: [{ kind: 'text', text: 'Primera nota' }, { kind: 'text', text: 'Segunda nota' }] }));
    const [keep] = await db.evidence.where('logId').equals(r.log.id).sortBy('text');
    await saveLog(input({ evidence: [{ id: keep!.id, kind: 'text', text: keep!.text }, { kind: 'text', text: 'Tercera nota' }] }), r.log.id);
    const texts = (await db.evidence.where('logId').equals(r.log.id).toArray()).map((e) => e.text).sort();
    expect(texts).toEqual(['Primera nota', 'Tercera nota']);
  });

  it('guarda la plantilla de campos personalizados de la skill, sin duplicados, y permite vaciarla', async () => {
    await saveLog(
      input({
        customFields: [{ label: 'Estado de ánimo', value: 'Motivado' }],
        customFieldTemplate: [
          { label: 'Estado de ánimo', multiline: false },
          { label: 'Lugar', multiline: false },
          { label: 'lugar', multiline: false },
        ],
      }),
    );
    let state = await db.skills.get('intelligence');
    expect(state?.customFields.map((f) => f.label)).toEqual(['Estado de ánimo', 'Lugar']);
    const firstId = state!.customFields[0]!.id;

    // Sin plantilla, no se toca.
    await saveLog(input({ customFields: [{ label: 'Otro', value: 'x' }] }));
    state = await db.skills.get('intelligence');
    expect(state?.customFields).toHaveLength(2);

    // Reemplazo: conserva el id y el nombre original de los que ya existían.
    await saveLog(input({ customFieldTemplate: [{ label: 'estado de animo', multiline: true }] }));
    state = await db.skills.get('intelligence');
    expect(state?.customFields).toEqual([{ id: firstId, label: 'Estado de ánimo', multiline: true }]);

    await saveLog(input({ customFieldTemplate: [] }));
    expect((await db.skills.get('intelligence'))?.customFields).toEqual([]);
  });

  it('no guarda campos personalizados vacíos ni sin nombre', async () => {
    const r = await saveLog(input({ customFields: [{ label: 'Lugar', value: '  ' }, { label: ' ', value: 'algo' }, { label: 'Clima', value: 'Soleado' }] }));
    expect(r.log.customFields).toEqual([{ label: 'Clima', value: 'Soleado' }]);
  });

  it('no permite eliminar un registro usado como evidencia de una misión', async () => {
    const r = await saveLog(input());
    await db.evidence.add({ id: 'ev-quest', questId: 'q1', kind: 'log', linkedLogId: r.log.id, fingerprint: 'log:x', createdAt: new Date().toISOString() });
    await expect(deleteLog(r.log.id)).rejects.toThrow(/evidencia de una misión/);
  });
});
