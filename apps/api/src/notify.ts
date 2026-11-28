import webpush from 'web-push';
import { one, pool, q } from './db';
import { env } from './env';
import { emitUser } from './realtime';

/**
 * Notifications : enregistrées en base (affichées dans l'app) et envoyées en Web Push.
 * Les clés VAPID sont générées au premier démarrage et conservées en base.
 */

let vapidPublicKey: string | null = null;
let initPromise: Promise<void> | null = null;

/** Initialisation paresseuse (une fois par instance, Node ou Edge Function). */
export function initPush(): Promise<void> {
  initPromise ??= loadKeys().catch((e) => {
    initPromise = null;
    console.warn('web push disabled', (e as Error).message);
  });
  return initPromise;
}

async function loadKeys(): Promise<void> {
  let keys = env.vapidPublicKey && env.vapidPrivateKey ? { publicKey: env.vapidPublicKey, privateKey: env.vapidPrivateKey } : null;
  if (!keys) {
    const row = await one<{ value: { publicKey: string; privateKey: string } }>(pool, "select value from app_config where key = 'vapid'");
    keys = row?.value ?? null;
  }
  if (!keys) {
    keys = webpush.generateVAPIDKeys();
    await pool.query("insert into app_config(key, value) values ('vapid', $1) on conflict (key) do nothing", [JSON.stringify(keys)]);
  }
  webpush.setVapidDetails(env.vapidSubject, keys.publicKey, keys.privateKey);
  vapidPublicKey = keys.publicKey;
}

export async function getVapidPublicKey(): Promise<string | null> {
  await initPush();
  return vapidPublicKey;
}

export interface NotificationInput {
  type: string;
  title: string;
  body?: string;
  url?: string | null;
}

export async function notify(userIds: (string | null | undefined)[], n: NotificationInput): Promise<void> {
  const ids = Array.from(new Set(userIds.filter((x): x is string => !!x)));
  if (!ids.length) return;
  await pool.query(
    `insert into notifications(user_id, type, title, body, url)
     select unnest($1::uuid[]), $2, $3, $4, $5`,
    [ids, n.type, n.title, n.body ?? '', n.url ?? null],
  );
  await Promise.all(ids.map(emitUser));
  await initPush();
  if (!vapidPublicKey) return;
  const subs = await q<{ id: string; endpoint: string; p256dh: string; auth: string }>(
    pool,
    'select id, endpoint, p256dh, auth from push_subscriptions where user_id = any($1::uuid[])',
    [ids],
  );
  const payload = JSON.stringify({ title: n.title, body: n.body ?? '', url: n.url ?? '/', tag: n.type });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) {
          await pool.query('delete from push_subscriptions where id = $1', [s.id]);
        } else {
          console.warn('push failed', e?.statusCode ?? e?.message);
        }
      }
    }),
  );
}

/** Utilisateurs reliés aux participants d'une compétition. */
export async function participantUserIds(competitionId: string, participantIds?: (string | null)[]): Promise<string[]> {
  const rows = participantIds
    ? await q<{ user_id: string }>(pool, 'select user_id from participants where competition_id = $1 and id = any($2::uuid[]) and user_id is not null', [
        competitionId,
        participantIds.filter(Boolean),
      ])
    : await q<{ user_id: string }>(pool, 'select user_id from participants where competition_id = $1 and user_id is not null', [competitionId]);
  return rows.map((r) => r.user_id);
}
