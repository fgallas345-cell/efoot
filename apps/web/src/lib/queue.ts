/**
 * File d'attente hors ligne des résultats saisis par l'organisateur (IndexedDB).
 * Envoyée automatiquement au retour du réseau.
 */
import { get, set } from 'idb-keyval';
import type { ResultInput } from '@efoot/engine';
import { Api, ApiError } from './api';

export interface PendingResult {
  id: string;
  matchId: string;
  label: string;
  input: ResultInput;
  createdAt: string;
  error?: string;
}

const KEY = 'pending-results';
const listeners = new Set<(n: PendingResult[]) => void>();

export async function getPending(): Promise<PendingResult[]> {
  try {
    return (await get<PendingResult[]>(KEY)) ?? [];
  } catch {
    return [];
  }
}

async function save(list: PendingResult[]) {
  try {
    await set(KEY, list);
  } catch {
    /* IndexedDB indisponible */
  }
  listeners.forEach((l) => l(list));
}

export function onPendingChange(l: (n: PendingResult[]) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export async function enqueueResult(matchId: string, label: string, input: ResultInput) {
  const list = (await getPending()).filter((p) => p.matchId !== matchId);
  list.push({ id: crypto.randomUUID(), matchId, label, input, createdAt: new Date().toISOString() });
  await save(list);
}

export function isNetworkError(e: unknown): boolean {
  return e instanceof TypeError || (e instanceof Error && /network|fetch/i.test(e.message) && !(e instanceof ApiError));
}

/** Saisie avec repli hors ligne. Retourne 'queued' si mise en file. */
export async function submitResult(matchId: string, label: string, input: ResultInput): Promise<'sent' | 'queued'> {
  if (!navigator.onLine) {
    await enqueueResult(matchId, label, input);
    return 'queued';
  }
  try {
    await Api.enterResult(matchId, input);
    return 'sent';
  } catch (e) {
    if (isNetworkError(e)) {
      await enqueueResult(matchId, label, input);
      return 'queued';
    }
    throw e;
  }
}

let flushing = false;
export async function flushPending(): Promise<number> {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  try {
    const list = await getPending();
    const remaining: PendingResult[] = [];
    for (const p of list) {
      try {
        await Api.enterResult(p.matchId, p.input);
        sent++;
      } catch (e) {
        if (isNetworkError(e)) remaining.push(p);
        else remaining.push({ ...p, error: (e as Error).message });
      }
    }
    await save(remaining);
  } finally {
    flushing = false;
  }
  return sent;
}

export async function discardPending(id: string) {
  await save((await getPending()).filter((p) => p.id !== id));
}
