import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, ArrowRight, Cpu, HardDrive, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import type { Avatar } from '@/domain/schemas';
import { usePlayer, useReduceMotion } from '@/hooks/useData';
import { awakenPlayer } from '@/services/playerService';
import { showRewards } from '@/state/rewardBus';
import { Button } from '@/components/ui/Button';
import { Switch, TextField } from '@/components/ui/Field';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { useToast } from '@/components/ui/Toast';
import { AvatarPicker } from '@/components/game/AvatarPicker';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { SystemSigil } from '@/components/icons';
import { ImportBackupSheet } from '@/features/backup/ImportBackupSheet';

const BOOT_LINES = [
  '> Escaneando entorno…',
  '> Potencial latente detectado.',
  '> Buscando un portador compatible…',
  '> Portador encontrado.',
];

const IdentitySchema = z.object({
  name: z.string().trim().min(1, 'Escribe tu nombre de jugador').max(32, 'Máximo 32 caracteres'),
  title: z.string().trim().max(48, 'Máximo 48 caracteres'),
});
type IdentityValues = z.infer<typeof IdentitySchema>;

type Step = 'boot' | 'identity' | 'system';

/** Primer uso: el despertar. Crea al jugador en tres pasos. */
export default function AwakeningPage() {
  const player = usePlayer();
  if (player === undefined) return <LoadingScreen />;
  if (player) return <Navigate to="/" replace />;
  return <AwakeningFlow />;
}

function AwakeningFlow() {
  const navigate = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState<Step>('boot');
  const [avatar, setAvatar] = useState<Avatar>({ sigil: 'eye', hue: 222 });
  const [sound, setSound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const form = useForm<IdentityValues>({
    resolver: zodResolver(IdentitySchema),
    defaultValues: { name: '', title: '' },
    mode: 'onTouched',
  });
  const name = form.watch('name');

  const awaken = async () => {
    const valid = await form.trigger();
    if (!valid) {
      setStep('identity');
      return;
    }
    setBusy(true);
    try {
      const values = IdentitySchema.parse(form.getValues());
      const events = await awakenPlayer({ name: values.name, title: values.title, avatar, soundEnabled: sound });
      navigate('/', { replace: true });
      showRewards(events);
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo completar el despertar', message: e instanceof Error ? e.message : String(e) });
      setBusy(false);
    }
  };

  return (
    <main className="page relative z-10 flex min-h-dvh flex-col pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <AnimatePresence mode="wait" initial={false}>
        {step === 'boot' ? (
          <Fade key="boot">
            <BootStep onAccept={() => setStep('identity')} onRestore={() => setRestoring(true)} />
          </Fade>
        ) : step === 'identity' ? (
          <Fade key="identity">
            <StepHeader index={1} title="Identidad del jugador" subtitle="Así te reconocerá THE SYSTEM." />
            <form
              className="space-y-5"
              noValidate
              onSubmit={form.handleSubmit(() => setStep('system'))}
            >
              <div className="holo space-y-4 p-4">
                <TextField
                  label="Nombre de jugador"
                  required
                  autoComplete="nickname"
                  maxLength={32}
                  placeholder="Ej.: Kai"
                  error={form.formState.errors.name?.message}
                  {...form.register('name')}
                  data-autofocus
                />
                <TextField
                  label="Título (opcional)"
                  maxLength={48}
                  placeholder="Ej.: Aprendiz de estratega"
                  help="Un título que te represente. Puedes cambiarlo después."
                  error={form.formState.errors.title?.message}
                  {...form.register('title')}
                />
              </div>
              <div className="holo p-4">
                <AvatarPicker value={avatar} onChange={setAvatar} name={name} />
              </div>
              <div className="flex gap-3">
                <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep('boot')} aria-label="Volver">
                  Atrás
                </Button>
                <Button type="submit" variant="primary" block iconRight={ArrowRight}>
                  Continuar
                </Button>
              </div>
            </form>
          </Fade>
        ) : (
          <Fade key="system">
            <StepHeader index={2} title="Protocolo de THE SYSTEM" subtitle="Antes de despertar, conoce cómo funciona." />
            <div className="holo holo-system hud-corners mb-4 flex items-center gap-4 p-4">
              <PlayerAvatar avatar={avatar} name={name} size="lg" />
              <div className="min-w-0">
                <p className="system-banner text-xs">[ PLAYER REGISTERED ]</p>
                <p className="mt-1 truncate font-hud text-xl font-semibold uppercase tracking-[0.06em] text-ink-50">{name}</p>
                {form.getValues('title') ? <p className="truncate text-sm text-ink-300">{form.getValues('title')}</p> : null}
                <p className="mt-1 text-sm text-ink-400">Nivel 1 · Rango E</p>
              </div>
            </div>
            <ul className="space-y-3">
              <InfoRow icon={Cpu} title="THE SYSTEM opera en MODO LOCAL">
                No hay inteligencia artificial conectada. Sus respuestas se generan con reglas dentro de este dispositivo y siempre se
                indica su origen. Más adelante puedes conectar un proveedor de IA mediante tu propio servidor; la app nunca guarda claves
                de API.
              </InfoRow>
              <InfoRow icon={ShieldCheck} title="La XP se gana con evidencia">
                Completar una misión exige entregar evidencia y superar una evaluación. Tus registros diarios también suman, pero solo
                cuando demuestran aprendizaje. Nunca perderás XP por descansar.
              </InfoRow>
              <InfoRow icon={HardDrive} title="Tus datos viven en este dispositivo">
                Todo se guarda localmente. Desde PROFILE puedes exportar una copia de seguridad en JSON e importarla en otro dispositivo.
              </InfoRow>
            </ul>
            <div className="holo mt-4 p-4">
              <Switch
                checked={sound}
                onChange={setSound}
                label="Activar sonidos"
                description="Efectos breves al completar misiones y subir de nivel. Puedes cambiarlo después."
              />
            </div>
            <div className="mt-6 flex gap-3">
              <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep('identity')} disabled={busy}>
                Atrás
              </Button>
              <Button variant="primary" size="lg" block icon={Sparkles} loading={busy} onClick={() => void awaken()}>
                Despertar
              </Button>
            </div>
          </Fade>
        )}
      </AnimatePresence>
      <ImportBackupSheet open={restoring} onClose={() => setRestoring(false)} replacing={false} />
    </main>
  );
}

function Fade({ children }: { children: ReactNode }) {
  return (
    <motion.div
      className="flex flex-1 flex-col"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

function StepHeader({ index, title, subtitle }: { index: number; title: string; subtitle: string }) {
  return (
    <header className="mb-5 mt-4">
      <p className="system-banner text-xs">[ AWAKENING · PASO {index} DE 2 ]</p>
      <h1 className="mt-1 font-hud text-2xl font-semibold uppercase tracking-[0.08em] text-ink-50 text-glow">{title}</h1>
      <p className="mt-1 text-sm text-ink-300">{subtitle}</p>
    </header>
  );
}

function InfoRow({ icon: Icon, title, children }: { icon: typeof Cpu; title: string; children: ReactNode }) {
  return (
    <li className="holo-flat flex gap-3 p-4">
      <Icon size={20} className="mt-0.5 shrink-0 text-aether-400" aria-hidden />
      <div>
        <p className="font-semibold text-ink-50">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-300">{children}</p>
      </div>
    </li>
  );
}

function BootStep({ onAccept, onRestore }: { onAccept: () => void; onRestore: () => void }) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(reduce ? BOOT_LINES.length : 0);
  const done = shown >= BOOT_LINES.length;

  useEffect(() => {
    if (done) return;
    const t = window.setTimeout(() => setShown((n) => n + 1), shown === 0 ? 500 : 520);
    return () => window.clearTimeout(t);
  }, [shown, done]);

  return (
    <div className="flex flex-1 flex-col justify-center py-8">
      <div className="mx-auto flex w-full max-w-md flex-col items-center text-center">
        <SystemSigil size={64} strokeWidth={1.6} className="animate-pulse-glow text-aether-400 drop-shadow-[0_0_18px_rgb(63_216_255/0.8)]" aria-hidden />
        {/* Mientras se muestra la secuencia de arranque, el título visual está oculto: los lectores de pantalla tienen este. */}
        {done ? null : <h1 className="sr-only">LIFE RPG · The Awakening</h1>}
        <p className="system-banner mt-5 text-sm">[ SYSTEM INITIALIZATION ]</p>
        <div className="mt-4 min-h-[6.5rem] w-full text-left font-hud text-sm text-arcane-200" aria-live="polite">
          {BOOT_LINES.slice(0, shown).map((line, i) => (
            <motion.p key={line} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className={i === shown - 1 && !done ? 'kbd-cursor' : undefined}>
              {line}
            </motion.p>
          ))}
        </div>
        <motion.div
          className="mt-4 w-full"
          initial={false}
          animate={{ opacity: done ? 1 : 0, y: done ? 0 : 10 }}
          transition={{ duration: 0.4 }}
          aria-hidden={!done}
        >
          <h1 className="title-display text-5xl leading-tight sm:text-6xl">LIFE RPG</h1>
          <p className="mt-1 font-display text-lg font-semibold tracking-[0.32em] text-mystic-300">THE AWAKENING</p>
          <p className="mx-auto mt-5 max-w-sm text-[0.95rem] leading-relaxed text-ink-200">
            Tu desarrollo personal se convertirá en un juego de rol. Tus objetivos serán misiones, tus avances serán experiencia y
            cada logro tendrá que demostrarse.
          </p>
          <Button variant="primary" size="lg" block className="mt-7" onClick={onAccept} disabled={!done} tabIndex={done ? 0 : -1}>
            Aceptar el despertar
          </Button>
          <Button variant="ghost" block icon={Upload} className="mt-2" onClick={onRestore} disabled={!done} tabIndex={done ? 0 : -1}>
            Restaurar una copia de seguridad
          </Button>
        </motion.div>
      </div>
    </div>
  );
}
