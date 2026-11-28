import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { env } from './env';
import { HttpError } from './errors';
import { migrate } from './migrate';
import { initPush } from './notify';
import { startCron } from './cron';
import { authRoutes } from './routes/auth';
import { competitionRoutes } from './routes/competitions';
import { matchRoutes } from './routes/matches';
import { meRoutes } from './routes/me';
import { miscRoutes } from './routes/misc';

async function main() {
  await migrate();
  await initPush();

  const app = Fastify({
    logger: { level: env.isProd ? 'info' : 'warn' },
    bodyLimit: 8 * 1024 * 1024,
    trustProxy: true,
  });

  await app.register(cors, { origin: true });

  // Corps JSON vide accepté (POST sans paramètre)
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const text = String(body ?? '').trim();
    if (!text) return done(null, {});
    try {
      done(null, JSON.parse(text));
    } catch {
      const err = new Error('JSON invalide') as Error & { statusCode: number };
      err.statusCode = 400;
      done(err, undefined);
    }
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message, code: err.code });
    if (err instanceof ZodError) {
      return reply.status(400).send({ error: err.issues.map((i) => (i.path.length ? `${i.path.join('.')} : ${i.message}` : i.message)).join(' ; '), code: 'validation' });
    }
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: e.message });
    console.error(err);
    return reply.status(500).send({ error: 'Erreur serveur' });
  });

  await app.register(authRoutes);
  await app.register(competitionRoutes);
  await app.register(matchRoutes);
  await app.register(meRoutes);
  await app.register(miscRoutes);

  fs.mkdirSync(env.uploadDir, { recursive: true });
  await app.register(fastifyStatic, { root: env.uploadDir, prefix: '/uploads/', decorateReply: false, maxAge: '30d', immutable: true });

  // Production : l'API sert aussi la PWA compilée
  if (env.serveWeb && fs.existsSync(env.webDist)) {
    await app.register(fastifyStatic, { root: env.webDist, prefix: '/', decorateReply: true, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.status(404).send({ error: 'Introuvable' });
      return reply.type('text/html').send(fs.createReadStream(path.join(env.webDist, 'index.html')));
    });
  }

  if (env.cronEnabled) startCron();

  await app.listen({ port: env.port, host: '0.0.0.0' });
  console.log(`✔ API eFoot Cup sur http://localhost:${env.port}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
