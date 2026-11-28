import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { RealtimeChannel, RealtimeClient } from '@supabase/realtime-js';
import { API_BASE, tokenStore } from './api';

/**
 * Temps réel : canal par compétition affichée + canal de l'utilisateur.
 * À chaque événement, les données concernées sont rafraîchies (aucune donnée ne transite par le canal).
 * - Production : Supabase Realtime (broadcast), chargé à la demande pour ne pas alourdir le premier affichage.
 * - Développement : flux SSE de l'API Node locale.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const useSupabase = !!(SUPABASE_URL && SUPABASE_KEY);

type RealtimeEvent = { type: 'competition'; competitionId: string } | { type: 'notification'; userId: string };

function makeHandler(qc: QueryClient) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const handle = (e: RealtimeEvent) => {
    if (e.type === 'notification') {
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['home'] });
      return;
    }
    // regroupe les rafales d'événements
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'notifications' });
    }, 150);
  };
  return { handle, stop: () => timer && clearTimeout(timer) };
}

/** Identifiant de l'utilisateur lu dans le jeton de session (sans vérification : sert seulement à choisir le canal). */
function userIdFromToken(token: string | null): string | null {
  try {
    const payload = JSON.parse(atob(token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

let clientPromise: Promise<RealtimeClient> | null = null;
function getClient(): Promise<RealtimeClient> {
  clientPromise ??= import('@supabase/realtime-js').then(
    ({ RealtimeClient }) => new RealtimeClient(`${SUPABASE_URL!.replace(/\/$/, '')}/realtime/v1`, { params: { apikey: SUPABASE_KEY! } }),
  );
  return clientPromise;
}

export function useRealtime(competitionIds: string[]) {
  const qc = useQueryClient();
  const key = competitionIds.slice().sort().join(',');
  useEffect(() => {
    const token = tokenStore.get();
    if (!key && !token) return;
    const { handle, stop } = makeHandler(qc);

    if (useSupabase) {
      let cancelled = false;
      const channels: RealtimeChannel[] = [];
      const topics = [...(key ? key.split(',').map((id) => `competition:${id}`) : [])];
      const uid = userIdFromToken(token);
      if (uid) topics.push(`user:${uid}`);
      getClient()
        .then((client) => {
          if (cancelled) return;
          for (const topic of topics) {
            const ch = client.channel(topic);
            ch.on('broadcast', { event: 'competition' }, (m) => handle(m.payload as RealtimeEvent));
            ch.on('broadcast', { event: 'notification' }, (m) => handle(m.payload as RealtimeEvent));
            ch.subscribe();
            channels.push(ch);
          }
        })
        .catch(() => {
          /* temps réel indisponible : les données se rafraîchissent quand même au retour sur l'écran */
        });
      return () => {
        cancelled = true;
        stop();
        getClient().then((client) => channels.forEach((ch) => client.removeChannel(ch)));
      };
    }

    if (typeof EventSource === 'undefined') return;
    const params = new URLSearchParams();
    if (key) params.set('competitions', key);
    if (token) params.set('token', token);
    const es = new EventSource(`${API_BASE}/api/events?${params}`);
    es.onmessage = (ev) => {
      try {
        handle(JSON.parse(ev.data));
      } catch {
        /* ignore */
      }
    };
    return () => {
      stop();
      es.close();
    };
  }, [key, qc]);
}
