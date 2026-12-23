/**
 * Global celebration queue (Tier 1 micro-bursts & Tier 2 milestone sheets),
 * backed by Zustand so any repository, sync flow, or screen can trigger celebrations.
 */
import { create } from 'zustand';

import type { CelebrationEvent } from '@/domain/celebrations';

export interface ConfettiBurst {
  id: number;
  intensity: 'micro' | 'milestone';
}

export interface MicroCelebration {
  id: number;
  event: CelebrationEvent;
}

export interface SheetCelebration {
  id: number;
  events: CelebrationEvent[];
}

interface CelebrationState {
  micro: MicroCelebration | null;
  sheet: SheetCelebration | null;
  burst: ConfettiBurst | null;
  enqueue: (events: CelebrationEvent[]) => void;
  dismissMicro: (id?: number) => void;
  dismissSheet: () => void;
  clearBurst: (id: number) => void;
}

let nextId = 1;

export const useCelebrationStore = create<CelebrationState>((set) => ({
  micro: null,
  sheet: null,
  burst: null,
  enqueue: (incoming) => {
    if (incoming.length === 0) return;
    const milestones = incoming.filter((e) => e.tier === 'milestone');
    const micros = incoming.filter((e) => e.tier === 'micro');

    set((state) => {
      if (milestones.length > 0) {
        const existing = state.sheet?.events ?? [];
        const existingKeys = new Set(existing.map((e) => e.dedupeKey));
        const merged = [...existing, ...milestones.filter((e) => !existingKeys.has(e.dedupeKey))];
        const id = nextId++;
        return {
          micro: null,
          sheet: { id, events: merged },
          burst: { id, intensity: 'milestone' },
        };
      }

      const topMicro = micros[0];
      if (!topMicro) return state;
      const id = nextId++;
      return {
        ...state,
        micro: { id, event: topMicro },
        burst: { id, intensity: 'micro' },
      };
    });
  },
  dismissMicro: (id) =>
    set((state) => {
      if (!state.micro) return state;
      if (id !== undefined && state.micro.id !== id) return state;
      return { micro: null };
    }),
  dismissSheet: () => set({ sheet: null }),
  clearBurst: (id) =>
    set((state) => (state.burst?.id === id ? { burst: null } : state)),
}));

export function showCelebrations(events: CelebrationEvent[]): void {
  useCelebrationStore.getState().enqueue(events);
}
