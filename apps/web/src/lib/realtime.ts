import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { tokenStore } from './api';

/**
 * Temps réel : un flux SSE par écran, sur les compétitions affichées + le canal utilisateur.
 * À chaque événement, les données concernées sont rafraîchies.
 * Avec Supabase : supabase.channel(`competition:${id}`).
 */
export function useRealtime(competitionIds: string[]) {
  const qc = useQueryClient();
  const key = competitionIds.slice().sort().join(',');
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const token = tokenStore.get();
    const params = new URLSearchParams();
    if (key) params.set('competitions', key);
    if (token) params.set('token', token);
    if (!key && !token) return;
    const es = new EventSource(`/api/events?${params}`);
    let timer: ReturnType<typeof setTimeout> | null = null;
    es.onmessage = (ev) => {
      try {
        const e = JSON.parse(ev.data);
        if (e.type === 'notification') {
          qc.invalidateQueries({ queryKey: ['notifications'] });
          qc.invalidateQueries({ queryKey: ['home'] });
          return;
        }
      } catch {
        return;
      }
      // regroupe les rafales d'événements
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'notifications' });
      }, 150);
    };
    return () => {
      if (timer) clearTimeout(timer);
      es.close();
    };
  }, [key, qc]);
}
