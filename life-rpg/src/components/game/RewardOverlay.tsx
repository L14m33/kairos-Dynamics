import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  CircleCheck,
  Crown,
  Gem,
  Sparkles,
  Swords,
  TrendingUp,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { ACHIEVEMENTS_BY_ID } from '@/domain/achievements';
import { PROGRESSION, SUBSKILL_TIER_NAMES } from '@/domain/progression';
import { RANK_INFO } from '@/domain/ranks';
import { SKILLS } from '@/domain/skills';
import type { RewardEvent } from '@/services/events';
import { dismissRewardBatch, useRewardQueue } from '@/state/rewardBus';
import { useSound } from '@/hooks/useCelebrate';
import { formatNumber, formatXpGain } from '@/lib/format';
import { RankEmblem } from './RankEmblem';
import { SkillBadge } from './SkillBadge';
import { ACHIEVEMENT_ICONS } from './achievementIcons';

/** Muestra, de una en una, las celebraciones encoladas (misión completada, subida de nivel, logros…). */
export function RewardOverlay() {
  const queue = useRewardQueue();
  const current = queue[0];
  return createPortal(
    <AnimatePresence mode="wait">{current ? <RewardDialog key={current.id} events={current.events} remaining={queue.length - 1} /> : null}</AnimatePresence>,
    document.body,
  );
}

const PRIORITY: RewardEvent['type'][] = [
  'rank_up',
  'player_level_up',
  'skill_level_up',
  'quest_completed',
  'awakening',
  'subskill_tier_up',
  'achievement',
  'rank_trial_available',
  'xp',
];

function pickHeadline(events: RewardEvent[]): RewardEvent {
  for (const type of PRIORITY) {
    const found = events.find((e) => e.type === type);
    if (found) return found;
  }
  return events[0]!;
}

interface Headline {
  banner: string;
  title: string;
  subtitle?: string;
  visual: { kind: 'icon'; icon: LucideIcon } | { kind: 'rank'; rank: RewardEvent & { type: 'rank_up' } } | { kind: 'skill'; skillId: keyof typeof SKILLS };
}

function describeHeadline(e: RewardEvent): Headline {
  switch (e.type) {
    case 'rank_up':
      return { banner: 'RANK UP', title: `Rango ${e.rank} · ${RANK_INFO[e.rank].title}`, subtitle: RANK_INFO[e.rank].description, visual: { kind: 'rank', rank: e } };
    case 'player_level_up':
      return {
        banner: 'LEVEL UP',
        title: `Nivel ${e.to}`,
        subtitle: `Tu nivel general aumentó. +${(e.to - e.from) * PROGRESSION.skillPointsPerPlayerLevel} Skill Points para invertir.`,
        visual: { kind: 'icon', icon: ArrowUpRight },
      };
    case 'skill_level_up':
      return {
        banner: 'SKILL LEVEL UP',
        title: `${SKILLS[e.skillId].name} · Nv ${e.to}`,
        subtitle: `${SKILLS[e.skillId].label} evolucionó. +${(e.to - e.from) * PROGRESSION.skillPointsPerSkillLevel} Skill Point${e.to - e.from > 1 ? 's' : ''}.`,
        visual: { kind: 'skill', skillId: e.skillId },
      };
    case 'quest_completed':
      return { banner: 'QUEST COMPLETED', title: e.questTitle, subtitle: `Evaluación superada con ${Math.round(e.score)} / 100.`, visual: { kind: 'icon', icon: CircleCheck } };
    case 'awakening':
      return { banner: 'AWAKENING COMPLETE', title: `Bienvenido, ${e.name}`, subtitle: 'THE SYSTEM te reconoce como jugador. Tu historia empieza ahora.', visual: { kind: 'icon', icon: Sparkles } };
    case 'subskill_tier_up':
      return {
        banner: 'SUB-SKILL TIER UP',
        title: e.subSkillName,
        subtitle: `Tier ${SUBSKILL_TIER_NAMES[e.tier] ?? e.tier} en ${SKILLS[e.skillId].name}.`,
        visual: { kind: 'icon', icon: Gem },
      };
    case 'achievement': {
      const def = ACHIEVEMENTS_BY_ID.get(e.achievementId);
      return {
        banner: 'ACHIEVEMENT UNLOCKED',
        title: def?.name ?? e.achievementId,
        subtitle: def?.description,
        visual: { kind: 'icon', icon: def ? ACHIEVEMENT_ICONS[def.icon] : Sparkles },
      };
    }
    case 'rank_trial_available':
      return {
        banner: 'RANK TRIAL AVAILABLE',
        title: `Prueba de Rango ${e.rank}`,
        subtitle: 'Cumpliste los hitos. La prueba ya está en tu tablero de misiones.',
        visual: { kind: 'icon', icon: Swords },
      };
    case 'xp':
      return { banner: 'EXPERIENCE ACQUIRED', title: formatXpGain(e.amount), subtitle: `${SKILLS[e.skillId].name} · ${e.reason}`, visual: { kind: 'icon', icon: Zap } };
  }
}

function EventRow({ event }: { event: RewardEvent }) {
  let icon: LucideIcon = Sparkles;
  let main = '';
  let detail: string | undefined;
  switch (event.type) {
    case 'xp':
      icon = Zap;
      main = `${formatXpGain(event.amount)} · ${SKILLS[event.skillId].name}`;
      detail = event.reason;
      break;
    case 'skill_level_up':
      icon = TrendingUp;
      main = `${SKILLS[event.skillId].name}: nivel ${event.from} → ${event.to}`;
      break;
    case 'player_level_up':
      icon = ArrowUpRight;
      main = `Nivel general ${event.from} → ${event.to}`;
      detail = `+${(event.to - event.from) * PROGRESSION.skillPointsPerPlayerLevel} Skill Points`;
      break;
    case 'achievement': {
      const def = ACHIEVEMENTS_BY_ID.get(event.achievementId);
      icon = def ? ACHIEVEMENT_ICONS[def.icon] : Sparkles;
      main = `Logro: ${def?.name ?? event.achievementId}`;
      detail = def ? `${def.description}${def.skillPoints ? ` · +${def.skillPoints} SP` : ''}` : undefined;
      break;
    }
    case 'subskill_tier_up':
      icon = Gem;
      main = `${event.subSkillName}: tier ${SUBSKILL_TIER_NAMES[event.tier] ?? event.tier}`;
      break;
    case 'rank_trial_available':
      icon = Swords;
      main = `Prueba de Rango ${event.rank} disponible`;
      break;
    case 'rank_up':
      icon = Crown;
      main = `Rango ${event.rank} · ${RANK_INFO[event.rank].title}`;
      break;
    case 'quest_completed':
      icon = CircleCheck;
      main = `Misión completada: ${event.questTitle}`;
      break;
    case 'awakening':
      icon = Sparkles;
      main = 'Despertar completado';
      break;
  }
  const Icon = icon;
  return (
    <li className="flex items-start gap-3 py-2">
      <Icon size={18} className="mt-0.5 shrink-0 text-aether-300" aria-hidden />
      <div className="min-w-0">
        <p className="text-[0.9375rem] font-semibold text-ink-50">{main}</p>
        {detail ? <p className="text-sm text-ink-400">{detail}</p> : null}
      </div>
    </li>
  );
}

type TrialEvent = Extract<RewardEvent, { type: 'rank_trial_available' }>;

function RewardDialog({ events, remaining }: { events: RewardEvent[]; remaining: number }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const trial = events.find((e): e is TrialEvent => e.type === 'rank_trial_available');
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const headlineEvent = pickHeadline(events);
  const headline = describeHeadline(headlineEvent);
  const others = events.filter((e) => e !== headlineEvent);
  const totalXp = events.reduce((sum, e) => (e.type === 'xp' ? sum + e.amount : sum), 0);
  const big = events.some((e) => e.type === 'rank_up' || e.type === 'player_level_up' || e.type === 'skill_level_up');

  useEffect(() => {
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    buttonRef.current?.focus({ preventScroll: true });
    soundRef.current(big ? 'levelUp' : 'reward');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissRewardBatch();
      } else if (e.key === 'Tab') {
        // Trampa de foco: el Tab recorre solo los botones del diálogo.
        e.preventDefault();
        const buttons = Array.from(panelRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
        if (!buttons.length) return;
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.shiftKey ? (index <= 0 ? buttons.length - 1 : index - 1) : (index + 1) % buttons.length;
        buttons[next]?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      root?.removeAttribute('inert');
    };
  }, [big]);

  const visual = headline.visual;
  const VisualIcon = visual.kind === 'icon' ? visual.icon : null;

  return (
    <motion.div
      className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reward-title"
      aria-describedby={headline.subtitle ? 'reward-subtitle' : undefined}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="absolute inset-0 bg-void-950/85 backdrop-blur-md" aria-hidden onClick={dismissRewardBatch} />
      <motion.div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 size-[36rem] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: 'radial-gradient(circle, rgb(63 216 255 / 0.22), rgb(139 92 246 / 0.12) 40%, transparent 68%)' }}
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.div
        ref={panelRef}
        className="holo holo-system hud-corners relative w-full max-w-md px-6 pb-6 pt-7 text-center"
        initial={{ scale: 0.92, y: 16, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        exit={{ scale: 0.96, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      >
        <p className="system-banner text-sm">[ {headline.banner} ]</p>

        <motion.div
          className="mx-auto mt-5 grid place-items-center"
          initial={{ scale: 0.5, rotate: -8, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ delay: 0.12, type: 'spring', stiffness: 260, damping: 16 }}
        >
          {visual.kind === 'rank' ? (
            <RankEmblem rank={visual.rank.rank} size="lg" />
          ) : visual.kind === 'skill' ? (
            <SkillBadge skillId={visual.skillId} size="lg" />
          ) : VisualIcon ? (
            <span className="relative grid size-20 place-items-center" style={{ filter: 'drop-shadow(0 0 16px rgb(63 216 255 / 0.65))' }}>
              <span className="hex-clip-v absolute inset-0 bg-gradient-to-b from-aether-400 to-mystic-500" />
              <span className="hex-clip-v absolute inset-[2px] bg-gradient-to-b from-void-700 to-void-900" />
              <VisualIcon size={34} className="relative text-aether-300" aria-hidden />
            </span>
          ) : null}
        </motion.div>

        <h2 id="reward-title" className="mt-4 font-hud text-xl font-semibold uppercase tracking-[0.06em] text-ink-50 text-glow">
          {headline.title}
        </h2>
        {headline.subtitle ? (
          <p id="reward-subtitle" className="mt-2 text-[0.9375rem] text-ink-300">
            {headline.subtitle}
          </p>
        ) : null}

        {totalXp > 0 && headlineEvent.type !== 'xp' ? (
          <motion.p
            className="mt-4 text-4xl font-bold text-aether-300 drop-shadow-[0_0_14px_rgb(63_216_255/0.6)]"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
          >
            +{formatNumber(totalXp)} <span className="text-xl font-semibold">XP</span>
          </motion.p>
        ) : null}

        {others.length ? (
          <ul className="mt-4 divide-y divide-arcane-400/10 border-y border-arcane-400/10 text-left">
            {others.map((e, i) => (
              <EventRow key={i} event={e} />
            ))}
          </ul>
        ) : null}

        <button ref={buttonRef} type="button" className="btn btn-primary btn-block btn-lg mt-6" onClick={dismissRewardBatch}>
          {remaining > 0 ? 'Siguiente' : 'Continuar'}
        </button>
        {trial ? (
          <button
            type="button"
            className="btn btn-secondary btn-block mt-3"
            onClick={() => {
              dismissRewardBatch();
              navigate(`/quests/${trial.questId}`);
            }}
          >
            <Swords size={18} aria-hidden />
            Ver la prueba
          </button>
        ) : null}
      </motion.div>
    </motion.div>
  );
}
