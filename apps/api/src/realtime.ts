import { EventEmitter } from 'node:events';

/**
 * Bus temps réel en mémoire, diffusé aux clients par SSE.
 * Avec Supabase : remplacé par Supabase Realtime (canal par compétition, canal par utilisateur).
 */
export const bus = new EventEmitter();
bus.setMaxListeners(0);

export type RealtimeEvent =
  | { type: 'competition'; competitionId: string; reason: string }
  | { type: 'notification'; userId: string };

export function emitCompetition(competitionId: string, reason: string): void {
  bus.emit(`competition:${competitionId}`, { type: 'competition', competitionId, reason } satisfies RealtimeEvent);
}

export function emitUser(userId: string): void {
  bus.emit(`user:${userId}`, { type: 'notification', userId } satisfies RealtimeEvent);
}
