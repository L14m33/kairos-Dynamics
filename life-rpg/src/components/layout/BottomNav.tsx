import { NavLink } from 'react-router';
import { Hexagon, House, ScrollText, UserRound, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { SystemSigil } from '@/components/icons';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const LEFT: NavItem[] = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/quests', label: 'Quests', icon: ScrollText },
];
const RIGHT: NavItem[] = [
  { to: '/skills', label: 'Skills', icon: Hexagon },
  { to: '/profile', label: 'Profile', icon: UserRound },
];

function Item({ to, label, icon: Icon, end }: NavItem) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'group relative flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 pt-1.5 transition-colors',
          isActive ? 'text-ink-50' : 'text-ink-400 hover:text-ink-200',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            aria-hidden
            className={cn(
              'absolute top-0 h-0.5 w-8 rounded-full bg-aether-400 shadow-[0_0_10px_rgb(63_216_255/0.9)] transition-opacity',
              isActive ? 'opacity-100' : 'opacity-0',
            )}
          />
          <Icon size={22} aria-hidden className={cn('transition-all', isActive && 'text-aether-300 drop-shadow-[0_0_8px_rgb(63_216_255/0.75)]')} />
          <span className="whitespace-nowrap font-hud text-[0.6875rem] font-semibold uppercase tracking-[0.08em] min-[360px]:text-[0.75rem]">{label}</span>
        </>
      )}
    </NavLink>
  );
}

/** Navegación principal: cinco secciones, con THE SYSTEM como núcleo central. */
export function BottomNav({ systemUnread }: { systemUnread: boolean }) {
  return (
    <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-40">
      <div className="mx-auto max-w-2xl px-2 pb-[env(safe-area-inset-bottom)]">
        <div className="relative flex items-end rounded-t-2xl border border-b-0 border-arcane-400/20 bg-void-900/88 px-1 shadow-[0_-12px_40px_-18px_rgb(30_80_255/0.6)] backdrop-blur-xl">
          <div className="pointer-events-none absolute inset-x-10 -top-px h-px bg-gradient-to-r from-transparent via-aether-400/70 to-transparent" aria-hidden />
          {LEFT.map((item) => (
            <Item key={item.to} {...item} />
          ))}
          <NavLink
            to="/system"
            aria-label={systemUnread ? 'The System (mensajes nuevos)' : 'The System'}
            className="group relative -mt-7 flex flex-[1.3] flex-col items-center justify-end gap-1 pb-1.5"
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    'hex-clip-v relative grid size-[60px] place-items-center bg-gradient-to-br transition-all',
                    isActive ? 'from-aether-400 via-arcane-500 to-mystic-500' : 'from-arcane-600 via-arcane-700 to-mystic-700',
                  )}
                >
                  <span className="hex-clip-v absolute inset-[2px] grid place-items-center bg-void-900/80">
                    <SystemSigil size={30} className={cn(isActive ? 'text-aether-300' : 'text-arcane-300', 'drop-shadow-[0_0_8px_rgb(63_216_255/0.8)]')} />
                  </span>
                </span>
                {systemUnread ? (
                  <span className="absolute right-[calc(50%-34px)] top-1 size-3 rounded-full bg-aether-400 shadow-[0_0_10px_rgb(63_216_255)] animate-pulse-glow" aria-hidden />
                ) : null}
                <span className={cn('whitespace-nowrap font-hud text-[0.6875rem] font-semibold uppercase tracking-[0.08em] min-[360px]:text-[0.75rem]', isActive ? 'text-ink-50' : 'text-ink-400')}>
                  The System
                </span>
              </>
            )}
          </NavLink>
          {RIGHT.map((item) => (
            <Item key={item.to} {...item} />
          ))}
        </div>
      </div>
    </nav>
  );
}
