import { env, onSupabase } from './env';

/**
 * Événements temps réel : « cette compétition a changé », « tu as une notification ».
 * Les clients rechargent alors les données concernées (aucune donnée sensible n'est diffusée).
 * - Supabase : Realtime broadcast (canaux `competition:<id>` et `user:<id>`).
 * - Développement : bus en mémoire relayé en SSE par le serveur Node.
 */

export type RealtimeEvent =
  | { type: 'competition'; competitionId: string; reason: string }
  | { type: 'notification'; userId: string };

type Listener = (e: RealtimeEvent) => void;
const listeners = new Map<string, Set<Listener>>();

/** Développement : abonnement au bus mémoire (utilisé par la route SSE du serveur Node). */
export function subscribe(topic: string, fn: Listener): () => void {
  if (!listeners.has(topic)) listeners.set(topic, new Set());
  listeners.get(topic)!.add(fn);
  return () => listeners.get(topic)?.delete(fn);
}

async function publish(topic: string, event: RealtimeEvent): Promise<void> {
  if (!onSupabase) {
    listeners.get(topic)?.forEach((fn) => fn(event));
    return;
  }
  try {
    const res = await fetch(`${env.supabaseUrl}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: env.supabaseServiceKey, authorization: `Bearer ${env.supabaseServiceKey}` },
      body: JSON.stringify({ messages: [{ topic, event: event.type, payload: event, private: false }] }),
    });
    if (!res.ok) console.warn('realtime broadcast', res.status, await res.text().catch(() => ''));
  } catch (e) {
    console.warn('realtime broadcast failed', (e as Error).message);
  }
}

export function emitCompetition(competitionId: string, reason: string): Promise<void> {
  return publish(`competition:${competitionId}`, { type: 'competition', competitionId, reason });
}

export function emitUser(userId: string): Promise<void> {
  return publish(`user:${userId}`, { type: 'notification', userId });
}
