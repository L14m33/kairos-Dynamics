import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpenText,
  CalendarRange,
  ChevronUp,
  CircleHelp,
  Cpu,
  Flag,
  GraduationCap,
  Library,
  PlugZap,
  ScanSearch,
  SendHorizontal,
  Settings2,
  Swords,
  Target,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { db } from '@/db/db';
import { useReduceMotion, useSettings } from '@/hooks/useData';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { markSystemSeen } from '@/services/settingsService';
import { MAX_SYSTEM_INPUT, runSystemAction, sendSystemMessage, type SystemAction } from '@/services/systemService';
import { checkEndpoint } from '@/system/remoteProvider';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { useToast } from '@/components/ui/Toast';
import { ExamSheet, SkillActionSheet } from './ActionSheets';
import { MessageItem } from './MessageItem';

const PAGE_SIZE = 30;
/** Tiempo durante el que el canal sigue pegado al final tras un mensaje nuevo (las tarjetas cargan datos y crecen). */
const STICK_MS = 1500;
const MAX_TEXTAREA_PX = 128;

type SheetKind = 'exam' | 'challenge' | 'resources' | null;

interface Shortcut {
  label: string;
  icon: LucideIcon;
  run: () => void;
}

export default function SystemPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const reduceMotion = useReduceMotion();
  const mode = settings.system.mode;
  const remoteProblem = mode === 'remote' ? checkEndpoint(settings.system.endpoint ?? '') : null;

  const [limit, setLimit] = useState(PAGE_SIZE);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetKind>(null);

  const feed = useLiveQuery(async () => {
    const [total, newest] = await Promise.all([db.systemMessages.count(), db.systemMessages.orderBy('createdAt').reverse().limit(limit).toArray()]);
    return { total, items: newest.reverse() };
  }, [limit]);

  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickUntil = useRef(0);
  const anchor = useRef<{ height: number; y: number } | null>(null);
  const lastId = feed?.items.at(-1)?.id;

  const scrollToBottom = useCallback((behavior: ScrollBehavior) => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
  }, []);

  // Mensaje nuevo (o primera carga): bajar al final y marcar el canal como leído.
  const seenFirst = useRef(false);
  useEffect(() => {
    if (!lastId) return;
    stickUntil.current = Date.now() + STICK_MS;
    scrollToBottom(seenFirst.current && !reduceMotion ? 'smooth' : 'auto');
    seenFirst.current = true;
    void markSystemSeen();
  }, [lastId, reduceMotion, scrollToBottom]);

  // Las tarjetas cargan datos después de pintarse: seguir pegado al final un momento.
  const ready = !!feed;
  useEffect(() => {
    const el = feedRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!anchor.current && Date.now() < stickUntil.current) scrollToBottom('auto');
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready, scrollToBottom]);

  // «Ver anteriores»: conservar la posición de lectura al insertar mensajes arriba.
  const count = feed?.items.length ?? 0;
  useLayoutEffect(() => {
    const saved = anchor.current;
    if (!saved) return;
    anchor.current = null;
    window.scrollTo(0, saved.y + (document.documentElement.scrollHeight - saved.height));
  }, [count]);

  const loadOlder = () => {
    anchor.current = { height: document.documentElement.scrollHeight, y: window.scrollY };
    setLimit((n) => n + PAGE_SIZE);
  };

  const resizeInput = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_PX)}px`;
  };

  useLayoutEffect(resizeInput, [input]);

  const fillComposer = useCallback((text: string) => {
    setInput(text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  }, []);

  const execute = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (e) {
      toast.push({ tone: 'error', title: 'THE SYSTEM no pudo responder', message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    void execute(() => sendSystemMessage(text));
  };

  const runAction = (action: SystemAction, label: string) => {
    setSheet(null);
    if (busy) return;
    void execute(() => runSystemAction(action, label));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const openSettings = () => navigate('/profile', { state: { focus: 'system' } });

  const shortcuts: Shortcut[] = [
    { label: 'Nuevo objetivo', icon: Target, run: () => fillComposer('Quiero ') },
    { label: 'Informe semanal', icon: CalendarRange, run: () => runAction({ type: 'weekly_report' }, 'Informe semanal') },
    { label: 'Skills descuidadas', icon: ScanSearch, run: () => runAction({ type: 'skill_gaps' }, '¿Qué skills tengo descuidadas?') },
    { label: 'Analizar diarios', icon: BookOpenText, run: () => runAction({ type: 'journal_analysis' }, 'Analiza mis diarios') },
    { label: 'Desafío práctico', icon: Swords, run: () => setSheet('challenge') },
    { label: 'Crear examen', icon: GraduationCap, run: () => setSheet('exam') },
    { label: 'Recursos', icon: Library, run: () => setSheet('resources') },
    { label: 'Mis objetivos', icon: Flag, run: () => runAction({ type: 'goals_list' }, 'Mis objetivos') },
    { label: 'Ayuda', icon: CircleHelp, run: () => runAction({ type: 'help' }, 'Ayuda: ¿qué puedes hacer?') },
  ];

  return (
    <div className="page pb-[calc(env(safe-area-inset-bottom)+15rem)]">
      <PageHeader
        kicker="[ SYSTEM ONLINE ]"
        title="The System"
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon={mode === 'local' ? Cpu : PlugZap}
            onClick={openSettings}
            className={mode === 'local' ? 'text-warn-300' : 'text-success-300'}
            aria-label={mode === 'local' ? 'Modo local. Configurar THE SYSTEM' : 'IA remota. Configurar THE SYSTEM'}
          >
            {mode === 'local' ? 'Modo local' : 'IA remota'}
          </Button>
        }
      />

      {mode === 'local' ? (
        <aside className="holo-flat mb-5 flex gap-3 p-3.5" aria-label="THE SYSTEM en modo local">
          <Cpu size={20} className="mt-0.5 shrink-0 text-warn-300" aria-hidden />
          <div className="min-w-0 flex-1 text-sm leading-relaxed text-ink-300">
            <p className="font-hud font-semibold uppercase tracking-[0.06em] text-warn-300">Modo local · sin proveedor de IA</p>
            <p className="mt-1">
              Respondo con reglas y plantillas incluidas en la app: planes para tus objetivos, exámenes de bancos verificados, informes, análisis de diarios y
              skills descuidadas. No converso libremente y nunca presento estas respuestas como IA.
            </p>
            <Button size="sm" variant="ghost" icon={Settings2} className="-ml-2 mt-1.5" onClick={openSettings}>
              Conectar un proxy de IA
            </Button>
          </div>
        </aside>
      ) : remoteProblem && !remoteProblem.ok ? (
        <aside className="holo-flat mb-5 flex gap-3 p-3.5" aria-label="Configuración remota no válida">
          <TriangleAlert size={20} className="mt-0.5 shrink-0 text-warn-300" aria-hidden />
          <div className="min-w-0 flex-1 text-sm text-ink-300">
            <p className="font-semibold text-warn-300">El proxy configurado no es válido: {remoteProblem.error}</p>
            <p className="mt-1">Mientras tanto respondo en modo local.</p>
            <Button size="sm" variant="ghost" icon={Settings2} className="-ml-2 mt-1.5" onClick={openSettings}>
              Revisar configuración
            </Button>
          </div>
        </aside>
      ) : null}

      {!feed ? (
        <InlineLoading />
      ) : (
        <div ref={feedRef}>
          {feed.total > feed.items.length ? (
            <div className="mb-4 flex justify-center">
              <Button size="sm" variant="ghost" icon={ChevronUp} onClick={loadOlder}>
                Ver mensajes anteriores
              </Button>
            </div>
          ) : null}
          <div role="log" aria-label="Canal de THE SYSTEM" aria-busy={busy || undefined}>
            {feed.items.length === 0 ? (
              <p className="holo-flat p-4 text-sm text-ink-300">El canal está vacío. Escribe un objetivo («Quiero…») o usa un acceso rápido.</p>
            ) : (
              <ol className="space-y-3">
                {feed.items.map((message) => (
                  <MessageItem key={message.id} message={message} onExample={fillComposer} />
                ))}
              </ol>
            )}
          </div>
          {busy ? (
            <p className="mt-3 px-1 font-hud text-sm tracking-[0.12em] text-aether-300" role="status">
              <span className="kbd-cursor">[ PROCESANDO ]</span>
            </p>
          ) : null}
        </div>
      )}

      <ExamSheet open={sheet === 'exam'} onClose={() => setSheet(null)} onRun={runAction} mode={mode} />
      <SkillActionSheet open={sheet === 'challenge'} onClose={() => setSheet(null)} onRun={runAction} kind="challenge" />
      <SkillActionSheet open={sheet === 'resources'} onClose={() => setSheet(null)} onRun={runAction} kind="resources" />

      {/* Compositor fijo sobre la barra de navegación (el hexágono central sobresale ~28 px). */}
      <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+60px)] z-30">
        <div className="mx-auto max-w-2xl px-2">
          <div className="rounded-t-2xl border border-b-0 border-arcane-400/20 bg-void-900/92 px-3 pb-10 pt-2.5 shadow-[0_-16px_40px_-20px_rgb(30_80_255/0.55)] backdrop-blur-xl">
            <div className="scroll-x -mx-3 flex gap-2 px-3 pb-2.5" role="toolbar" aria-label="Accesos rápidos de THE SYSTEM">
              {shortcuts.map(({ label, icon: Icon, run }) => (
                <button key={label} type="button" className="chip shrink-0 whitespace-nowrap" onClick={run} disabled={busy && label !== 'Nuevo objetivo'}>
                  <Icon size={15} aria-hidden className="text-aether-300" />
                  {label}
                </button>
              ))}
            </div>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <label htmlFor="system-input" className="sr-only">
                Mensaje para THE SYSTEM
              </label>
              <textarea
                id="system-input"
                ref={inputRef}
                rows={1}
                value={input}
                maxLength={MAX_SYSTEM_INPUT}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                enterKeyHint="send"
                placeholder={mode === 'local' ? 'Describe un objetivo o pide algo (modo local)' : 'Escribe a THE SYSTEM…'}
                className={cn('field-input min-h-0 flex-1 resize-none py-2.5 leading-snug', 'h-11 max-h-32')}
              />
              <Button type="submit" variant="primary" icon={SendHorizontal} aria-label="Enviar" disabled={!input.trim() || busy} loading={busy} />
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
