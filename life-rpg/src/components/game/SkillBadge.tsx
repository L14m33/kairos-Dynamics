import type { SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { SKILL_ICONS } from '@/components/icons';
import { cn } from '@/lib/cn';

const SIZES = {
  xs: { box: 'size-6 rounded-md', icon: 14 },
  sm: { box: 'size-9 rounded-lg', icon: 18 },
  md: { box: 'size-11 rounded-xl', icon: 22 },
  lg: { box: 'size-16 rounded-2xl', icon: 32 },
} as const;

/** Icono de una skill teñido con su matiz. Decorativo: el nombre siempre aparece junto a él. */
export function SkillBadge({ skillId, size = 'md', className }: { skillId: SkillId; size?: keyof typeof SIZES; className?: string }) {
  const Icon = SKILL_ICONS[skillId];
  const hue = SKILLS[skillId].hue;
  const s = SIZES[size];
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center border', s.box, className)}
      style={{
        borderColor: `hsl(${hue} 90% 68% / 0.35)`,
        background: `linear-gradient(145deg, hsl(${hue} 80% 50% / 0.24), hsl(${hue} 70% 28% / 0.12))`,
        color: `hsl(${hue} 95% 78%)`,
        boxShadow: `0 0 18px -6px hsl(${hue} 95% 60% / 0.7)`,
      }}
    >
      <Icon size={s.icon} />
    </span>
  );
}
