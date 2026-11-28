/**
 * Serveur de développement (Node) : mêmes routes que l'Edge Function Supabase,
 * plus ce que Supabase fournit en production : temps réel (SSE), images sur disque, tâches planifiées.
 */
import { API_ROOT } from './load-env';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { buildApi } from './app';
import { startCron } from './cron';
import { env } from './env';
import { apiPath, corsHeaders, type Req } from './http';
import { migrate } from './migrate';
import { subscribe, type RealtimeEvent } from './realtime';
import { realtimeChannels } from './routes/misc';

const uploadDir = env.uploadDir || path.join(API_ROOT, 'uploads');
env.uploadDir = uploadDir;

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

async function main() {
  await migrate();
  fs.mkdirSync(uploadDir, { recursive: true });
  const handle = buildApi();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const ip = req.socket.remoteAddress ?? '';

      // Images envoyées (en production : Supabase Storage)
      if (req.method === 'GET' && url.pathname.startsWith('/uploads/')) {
        const file = path.join(uploadDir, path.basename(url.pathname));
        if (!fs.existsSync(file)) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=2592000, immutable' });
        fs.createReadStream(file).pipe(res);
        return;
      }

      // Temps réel (en production : Supabase Realtime)
      if (req.method === 'GET' && apiPath(url.pathname) === '/api/events') {
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers[k] = v;
        const r: Req = { method: 'GET', path: '/api/events', headers, params: {}, query: Object.fromEntries(url.searchParams), body: {}, ip };
        const channels = await realtimeChannels(r);
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
          ...corsHeaders(req.headers.origin ?? null),
        });
        res.write('retry: 3000\n\n');
        const send = (e: RealtimeEvent) => res.write(`data: ${JSON.stringify(e)}\n\n`);
        const offs = channels.map((ch) => subscribe(ch, send));
        const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
        req.on('close', () => {
          clearInterval(ping);
          offs.forEach((off) => off());
        });
        return;
      }

      // API
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      const request = new Request(url, { method: req.method, headers, body: body && req.method !== 'GET' && req.method !== 'HEAD' ? body : undefined });
      const response = await handle(request, ip);
      const out: Record<string, string> = {};
      response.headers.forEach((v, k) => (out[k] = v));
      res.writeHead(response.status, out);
      if (response.body) Readable.fromWeb(response.body as any).pipe(res);
      else res.end();
    } catch (e) {
      console.error(e);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erreur serveur' }));
    }
  });

  if (env.cronEnabled) startCron();
  server.listen(env.port, '0.0.0.0', () => console.log(`✔ API eFoot Cup sur http://localhost:${env.port}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
