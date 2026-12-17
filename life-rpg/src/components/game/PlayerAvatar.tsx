import type { Avatar } from '@/domain/schemas';
import { SIGIL_ICONS } from '@/components/icons';
import { cn } from '@/lib/cn';

const SIZES = {
  sm: { box: 'size-10', icon: 18 },
  md: { box: 'size-14', icon: 24 },
  lg: { box: 'size-20', icon: 34 },
  xl: { box: 'size-28', icon: 48 },
} as const;

/** Degradado del avatar: los tonos cálidos (oro) giran hacia el naranja para no verse verdosos. */
export function avatarGradient(hue: number, angle = 160): string {
  const second = hue < 90 ? hue - 18 : (hue + 40) % 360;
  return `linear-gradient(${angle}deg, hsl(${hue} 92% 64%), hsl(${second} 82% 42%))`;
}

interface PlayerAvatarProps {
  avatar: Avatar;
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}

/** Avatar hexagonal: sigilo luminoso o la imagen que subió el jugador. */
export function PlayerAvatar({ avatar, name, size = 'md', className }: PlayerAvatarProps) {
  const Icon = SIGIL_ICONS[avatar.sigil];
  const s = SIZES[size];
  const hue = avatar.hue;
  return (
    <span
      role="img"
      aria-label={`Avatar de ${name}`}
      className={cn('relative inline-grid shrink-0 place-items-center', s.box, className)}
      style={{ filter: `drop-shadow(0 0 12px hsl(${hue} 95% 60% / 0.45))` }}
    >
      <span
        aria-hidden
        className="hex-clip-v absolute inset-0"
        style={{ background: avatarGradient(hue) }}
      />
      <span
        aria-hidden
        className="hex-clip-v absolute inset-[2px] grid place-items-center overflow-hidden"
        style={{ background: `radial-gradient(circle at 50% 30%, hsl(${hue} 70% 24%), hsl(${hue} 60% 9%))` }}
      >
        {avatar.imageDataUrl ? (
          <img src={avatar.imageDataUrl} alt="" className="size-full object-cover" draggable={false} />
        ) : (
          <Icon size={s.icon} className="text-white" style={{ filter: `drop-shadow(0 0 6px hsl(${hue} 100% 70%))` }} aria-hidden />
        )}
      </span>
    </span>
  );
}
