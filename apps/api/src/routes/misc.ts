import type { App, Req } from '../http';
import { z } from 'zod';
import type { NotificationDTO } from '@efoot/engine';
import { getUser, rateLimit, requirePinUser, requireUser } from '../auth';
import { one, pool, q } from '../db';
import { runCron } from '../cron';
import { env, onSupabase } from '../env';
import { badRequest, forbidden, HttpError } from '../errors';
import { getVapidPublicKey } from '../notify';
import { getAccess, loadCompetition } from '../services/competition';

const MAX_UPLOAD = 5 * 1024 * 1024;

export async function miscRoutes(app: App) {
  app.get('/api/notifications', async (req): Promise<NotificationDTO[]> => {
    const u = await requireUser(req);
    const rows = await q<any>(pool, 'select * from notifications where user_id = $1 order by created_at desc limit 50', [u.id]);
    return rows.map((r) => ({ id: r.id, type: r.type, title: r.title, body: r.body, url: r.url, readAt: r.read_at, createdAt: r.created_at }));
  });

  app.post('/api/notifications/read', async (req) => {
    const u = await requireUser(req);
    await pool.query('update notifications set read_at = now() where user_id = $1 and read_at is null', [u.id]);
    return { ok: true };
  });

  app.get('/api/push/key', async () => ({ publicKey: await getVapidPublicKey() }));

  app.post('/api/push/subscribe', async (req) => {
    const u = await requireUser(req);
    const body = z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }).parse(req.body);
    await pool.query(
      `insert into push_subscriptions(user_id, endpoint, p256dh, auth) values ($1,$2,$3,$4)
       on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
      [u.id, body.endpoint, body.keys.p256dh, body.keys.auth],
    );
    return { ok: true };
  });

  app.post('/api/push/unsubscribe', async (req) => {
    const u = await requireUser(req);
    const body = z.object({ endpoint: z.string() }).parse(req.body);
    await pool.query('delete from push_subscriptions where user_id = $1 and endpoint = $2', [u.id, body.endpoint]);
    return { ok: true };
  });

  /** Images (logo, capture justificative) : data URL, 5 Mo max. Supabase Storage (bucket public `uploads`) ou disque en local. */
  app.post('/api/uploads', async (req) => {
    const u = await requirePinUser(req);
    rateLimit(`upload:${u.id}`, 30, 60_000);
    const body = z.object({ dataUrl: z.string().max(8 * 1024 * 1024) }).parse(req.body);
    const m = body.dataUrl.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
    if (!m) throw badRequest('Image PNG, JPEG ou WebP attendue');
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.length > MAX_UPLOAD) throw badRequest('Image trop lourde (5 Mo maximum)');
    const name = `${crypto.randomUUID()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;

    if (onSupabase) {
      const res = await fetch(`${env.supabaseUrl}/storage/v1/object/uploads/${name}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.supabaseServiceKey}`,
          apikey: env.supabaseServiceKey,
          'content-type': `image/${m[1]}`,
          'cache-control': 'max-age=2592000',
        },
        body: bytes,
      });
      if (!res.ok) {
        console.error('storage upload', res.status, await res.text().catch(() => ''));
        throw new HttpError(502, 'Envoi de l’image impossible, réessayez.');
      }
      return { url: `${env.supabaseUrl}/storage/v1/object/public/uploads/${name}` };
    }

    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    await fs.mkdir(env.uploadDir, { recursive: true });
    await fs.writeFile(path.join(env.uploadDir, name), bytes);
    return { url: `/uploads/${name}` };
  });

  /** Tâches planifiées : appelée chaque minute par pg_cron (Supabase). */
  app.post('/api/cron', async (req) => {
    if (!env.cronSecret || req.headers['x-cron-secret'] !== env.cronSecret) throw forbidden('Accès refusé');
    // Bail en base (compatible avec le pooler Supabase) : deux exécutions ne se chevauchent jamais,
    // et un bail abandonné expire seul au bout de 2 minutes.
    const got = await one(
      pool,
      `insert into app_config(key, value) values ('cron_lock', jsonb_build_object('until', now() + interval '2 minutes'))
       on conflict (key) do update set value = excluded.value
       where (app_config.value->>'until')::timestamptz < now()
       returning key`,
    );
    if (!got) return { ok: true, skipped: true };
    try {
      await runCron();
    } finally {
      await pool.query("update app_config set value = jsonb_build_object('until', now()) where key = 'cron_lock'");
    }
    return { ok: true };
  });

  app.get('/api/health', async () => {
    await pool.query('select 1');
    return { ok: true, time: new Date().toISOString() };
  });
}

/**
 * Développement (SSE) : canaux auxquels la requête a droit.
 * Sur Supabase, le client s'abonne directement aux canaux Realtime (les messages ne contiennent aucune donnée).
 */
export async function realtimeChannels(req: Req): Promise<string[]> {
  const user = await getUser(req);
  const ids = String(req.query.competitions ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
  const channels: string[] = [];
  for (const id of ids) {
    try {
      const comp = await loadCompetition(pool, id);
      const a = await getAccess(pool, comp, user);
      if (a.canRead || a.isOwner) channels.push(`competition:${comp.id}`);
    } catch {
      /* ignore */
    }
  }
  if (user) channels.push(`user:${user.id}`);
  return channels;
}
