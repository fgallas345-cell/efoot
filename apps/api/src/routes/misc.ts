import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { NotificationDTO } from '@efoot/engine';
import { getUser, rateLimit, requirePinUser, requireUser } from '../auth';
import { pool, q } from '../db';
import { env } from '../env';
import { badRequest } from '../errors';
import { getVapidPublicKey } from '../notify';
import { bus, type RealtimeEvent } from '../realtime';
import { getAccess, loadCompetition } from '../services/competition';

const MAX_UPLOAD = 5 * 1024 * 1024;

export async function miscRoutes(app: FastifyInstance) {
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

  app.get('/api/push/key', async () => ({ publicKey: getVapidPublicKey() }));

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

  /** Images (logo, capture justificative) : data URL, 5 Mo max. Avec Supabase : Storage. */
  app.post('/api/uploads', async (req) => {
    const u = await requirePinUser(req);
    rateLimit(`upload:${u.id}`, 30, 60_000);
    const body = z.object({ dataUrl: z.string().max(8 * 1024 * 1024) }).parse(req.body);
    const m = body.dataUrl.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
    if (!m) throw badRequest('Image PNG, JPEG ou WebP attendue');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_UPLOAD) throw badRequest('Image trop lourde (5 Mo maximum)');
    await fs.mkdir(env.uploadDir, { recursive: true });
    const name = `${crypto.randomUUID()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    await fs.writeFile(path.join(env.uploadDir, name), buf);
    return { url: `/uploads/${name}` };
  });

  /**
   * Temps réel (SSE) : canal par compétition + canal utilisateur.
   * Le client rafraîchit les données concernées à chaque événement.
   */
  app.get('/api/events', async (req, reply) => {
    const user = await getUser(req);
    const ids = String((req.query as any).competitions ?? '')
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

    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': req.headers.origin ?? '*',
    });
    res.write(`retry: 3000\n\n`);
    const send = (e: RealtimeEvent) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    for (const ch of channels) bus.on(ch, send);
    const ping = setInterval(() => res.write(`: ping\n\n`), 25_000);
    req.raw.on('close', () => {
      clearInterval(ping);
      for (const ch of channels) bus.off(ch, send);
    });
  });

  app.get('/api/health', async () => {
    await pool.query('select 1');
    return { ok: true, time: new Date().toISOString() };
  });
}
