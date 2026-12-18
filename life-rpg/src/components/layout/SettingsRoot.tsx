import { useEffect, type ReactNode } from 'react';
import { MotionConfig } from 'framer-motion';
import { useReduceMotion, useSettings } from '@/hooks/useData';
import { ParticleField } from './ParticleField';

/** Aplica las preferencias visuales del jugador a toda la app. */
export function SettingsRoot({ children }: { children: ReactNode }) {
  const settings = useSettings();
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    const html = document.documentElement;
    html.dataset.textScale = settings.textScale;
    html.dataset.motion = settings.motion;
  }, [settings.textScale, settings.motion]);

  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'never'}>
      <div className="app-backdrop" aria-hidden />
      <ParticleField enabled={settings.particles && !reduceMotion} />
      {children}
    </MotionConfig>
  );
}
