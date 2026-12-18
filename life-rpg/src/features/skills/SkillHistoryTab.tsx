import { useMemo, useState } from 'react';
import { NotebookPen, SearchX } from 'lucide-react';
import type { DailyLog, SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SelectField, TextField } from '@/components/ui/Field';
import { LogCard } from '@/features/journal/LogCard';
import type { SkillJournal } from '@/features/journal/useJournal';
import { parseLocalDate } from '@/lib/dates';
import { capitalize, normalizeText } from '@/lib/text';

interface SkillHistoryTabProps {
  skillId: SkillId;
  journal: SkillJournal;
  onNew: () => void;
  onOpen: (logId: string) => void;
}

const PAGE = 20;
const monthFmt = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' });

function searchableText(log: DailyLog): string {
  return normalizeText(
    [log.activity, log.description, log.learning, log.reflection, ...Object.values(log.fields), ...log.customFields.map((f) => `${f.label} ${f.value}`)]
      .filter(Boolean)
      .join(' '),
  );
}

/** C. HISTORY: todos los registros por fecha, con búsqueda y filtro por subhabilidad. */
export function SkillHistoryTab({ skillId, journal, onNew, onOpen }: SkillHistoryTabProps) {
  const [query, setQuery] = useState('');
  const [subFilter, setSubFilter] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const subNames = useMemo(() => new Map(journal.subSkills.map((s) => [s.id, s.name])), [journal.subSkills]);
  const index = useMemo(() => new Map(journal.logs.map((l) => [l.id, searchableText(l)])), [journal.logs]);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return journal.logs.filter((log) => {
      if (subFilter === 'none' && log.subSkillId && subNames.has(log.subSkillId)) return false;
      if (subFilter !== 'all' && subFilter !== 'none' && log.subSkillId !== subFilter) return false;
      return !q || (index.get(log.id) ?? '').includes(q);
    });
  }, [journal.logs, query, subFilter, subNames, index]);

  const groups = useMemo(() => {
    const out: Array<{ key: string; label: string; logs: DailyLog[] }> = [];
    for (const log of filtered.slice(0, limit)) {
      const key = log.date.slice(0, 7);
      let group = out.at(-1);
      if (!group || group.key !== key) {
        group = { key, label: capitalize(monthFmt.format(parseLocalDate(log.date))), logs: [] };
        out.push(group);
      }
      group.logs.push(log);
    }
    return out;
  }, [filtered, limit]);

  if (journal.logs.length === 0) {
    return (
      <EmptyState
        icon={NotebookPen}
        title="Sin historial todavía"
        action={
          <Button variant="primary" icon={NotebookPen} onClick={onNew}>
            Registrar actividad
          </Button>
        }
      >
        Aquí aparecerán todos tus registros de {SKILLS[skillId].name}, ordenados por fecha.
      </EmptyState>
    );
  }

  const filtering = query.trim() !== '' || subFilter !== 'all';
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <TextField
          label="Buscar"
          type="search"
          placeholder="Tema, aprendizaje, recurso…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          autoComplete="off"
        />
        <SelectField
          label="Subhabilidad"
          value={subFilter}
          onChange={(e) => {
            setSubFilter(e.target.value);
            setLimit(PAGE);
          }}
          options={[
            { value: 'all', label: 'Todas' },
            ...journal.subSkills.map((s) => ({ value: s.id, label: s.name })),
            { value: 'none', label: 'Sin subhabilidad' },
          ]}
        />
      </div>

      <p className="text-sm text-ink-400" aria-live="polite">
        {filtered.length} registro{filtered.length === 1 ? '' : 's'}
        {filtering ? ` de ${journal.logs.length}` : ''}
      </p>

      {filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Sin resultados"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setQuery('');
                setSubFilter('all');
              }}
            >
              Limpiar filtros
            </Button>
          }
        >
          Ningún registro coincide con la búsqueda.
        </EmptyState>
      ) : (
        groups.map((group) => (
          <section key={group.key} aria-labelledby={`month-${group.key}`}>
            <h2 id={`month-${group.key}`} className="hud-label mb-2">
              {group.label}
            </h2>
            <ul className="space-y-2.5">
              {group.logs.map((log) => (
                <li key={log.id}>
                  <LogCard
                    log={log}
                    xp={journal.xpByLog.get(log.id) ?? 0}
                    evidence={journal.evidenceByLog.get(log.id) ?? 0}
                    subSkillName={log.subSkillId ? subNames.get(log.subSkillId) : undefined}
                    onOpen={() => onOpen(log.id)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {filtered.length > limit ? (
        <Button variant="secondary" block onClick={() => setLimit((n) => n + PAGE)}>
          Mostrar más ({filtered.length - limit} restantes)
        </Button>
      ) : null}
    </div>
  );
}
