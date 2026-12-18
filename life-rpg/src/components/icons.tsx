import type { SVGProps } from 'react';
import {
  Brain,
  ChessKnight,
  Coins,
  Cpu,
  Crown,
  Dumbbell,
  Eye,
  Flame,
  HeartHandshake,
  Landmark,
  Moon,
  Star,
  Swords,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Sigil, SkillId } from '@/domain/schemas';

export const SKILL_ICONS: Record<SkillId, LucideIcon> = {
  intelligence: Brain,
  physical: Dumbbell,
  finance: Coins,
  technology: Cpu,
  social: Users,
  emotional: HeartHandshake,
  culture: Landmark,
  strategy: ChessKnight,
};

export const SIGIL_ICONS: Record<Sigil, LucideIcon> = {
  flame: Flame,
  crown: Crown,
  eye: Eye,
  moon: Moon,
  star: Star,
  sword: Swords,
};

export const SIGIL_LABELS: Record<Sigil, string> = {
  flame: 'Llama',
  crown: 'Corona',
  eye: 'Ojo',
  moon: 'Luna',
  star: 'Estrella',
  sword: 'Espadas',
};

/** Emblema original de THE SYSTEM: un ojo que despierta dentro de un hexágono. */
export function SystemSigil({ size = 24, strokeWidth = 2, ...rest }: SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d="M24 3 42 13.5v21L24 45 6 34.5v-21Z" />
      <path d="M11.5 24c4.6-7.2 20.4-7.2 25 0-4.6 7.2-20.4 7.2-25 0Z" />
      <circle cx="24" cy="24" r="4" fill="currentColor" stroke="none" />
      <path d="M24 8.5v3.5M24 36v3.5" />
    </svg>
  );
}
