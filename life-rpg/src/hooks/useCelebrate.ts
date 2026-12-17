import { useCallback } from 'react';
import { useToast } from '@/components/ui/Toast';
import { SKILLS } from '@/domain/skills';
import { formatXpGain } from '@/lib/format';
import { playSound, type SoundName } from '@/lib/sound';
import type { RewardEvent } from '@/services/events';
import { showRewards } from '@/state/rewardBus';
import { useSettings } from './useData';

/** Reproduce un sonido solo si el jugador activó los sonidos. */
export function useSound(): (name: SoundName) => void {
  const settings = useSettings();
  return useCallback(
    (name: SoundName) => {
      if (settings.sound.enabled) playSound(name, settings.sound.volume);
    },
    [settings.sound.enabled, settings.sound.volume],
  );
}

/**
 * Celebra recompensas: los hitos (misiones, subidas de nivel, logros) abren el
 * overlay; la XP suelta de un registro se anuncia con un aviso discreto.
 */
export function useCelebrate(): (events: RewardEvent[]) => void {
  const toast = useToast();
  const sound = useSound();
  return useCallback(
    (events: RewardEvent[]) => {
      if (events.length === 0) return;
      if (events.some((e) => e.type !== 'xp')) {
        showRewards(events);
        return;
      }
      const xp = events.filter((e): e is Extract<RewardEvent, { type: 'xp' }> => e.type === 'xp');
      const total = xp.reduce((sum, e) => sum + e.amount, 0);
      toast.push({
        tone: 'system',
        title: '[ EXPERIENCE ACQUIRED ]',
        message: `${formatXpGain(total)} · ${[...new Set(xp.map((e) => SKILLS[e.skillId].name))].join(', ')}`,
      });
      sound('notify');
    },
    [toast, sound],
  );
}
