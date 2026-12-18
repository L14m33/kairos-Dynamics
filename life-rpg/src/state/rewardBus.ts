/**
 * Cola de celebraciones (overlay de recompensas). Los servicios devuelven
 * eventos y la UI los encola aquí; RewardOverlay los muestra uno a uno.
 */
import { useSyncExternalStore } from 'react';
import type { RewardEvent } from '@/services/events';

export interface RewardBatch {
  id: number;
  events: RewardEvent[];
}

let queue: RewardBatch[] = [];
let counter = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function showRewards(events: RewardEvent[]): void {
  if (events.length === 0) return;
  counter += 1;
  queue = [...queue, { id: counter, events }];
  emit();
}

export function dismissRewardBatch(): void {
  queue = queue.slice(1);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRewardQueue(): RewardBatch[] {
  return useSyncExternalStore(subscribe, () => queue, () => queue);
}
