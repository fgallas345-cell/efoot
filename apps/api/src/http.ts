import { ZodError } from 'zod';
import { HttpError } from './errors';

/**
 * Mini-routeur sur les objets Web standard (Request → Response), commun à Node (développement)
 * et aux Edge Functions Supabase (Deno). Les routes gardent la forme `app.get(path, async (req) => data)`.
 */

export interface Req {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  params: Record<string, string>;
  query: Record<string, string>;
  body: any;
  ip: string;
}

type Handler = (req: Req) => unknown | Promise<unknown>;
interface Route {
  method: string;
  parts: string[];
  handler: Handler;
}

export interface App {
  get(path: string, h: Handler): void;
  post(path: string, h: Handler): void;
  put(path: string, h: Handler): void;
  patch(path: string, h: Handler): void;
  delete(path: string, h: Handler): void;
}

const MAX_BODY = 8 * 1024 * 1024;

export function corsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin ?? '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey, x-cron-secret',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(status: number, data: unknown, origin: string | null): Response {
  return new Response(data === undefined ? null : JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...corsHeaders(origin) },
  });
}

/** Chemin de route à partir de « /api/… », quel que soit le préfixe (ex. /functions/v1/api/…). */
export function apiPath(pathname: string): string {
  const i = pathname.indexOf('/api/');
  if (i >= 0) return pathname.slice(i);
  return pathname.endsWith('/api') ? '/api' : pathname;
}

export function createApp() {
  const routes: Route[] = [];
  const add = (method: string) => (path: string, handler: Handler) => routes.push({ method, parts: path.split('/').filter(Boolean), handler });
  const app: App = { get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE') };

  const match = (method: string, path: string): { route: Route; params: Record<string, string> } | null => {
    const parts = path.split('/').filter(Boolean);
    for (const route of routes) {
      if (route.method !== method || route.parts.length !== parts.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < parts.length; i++) {
        const p = route.parts[i];
        if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(parts[i]);
        else if (p !== parts[i]) {
          ok = false;
          break;
        }
      }
      if (ok) return { route, params };
    }
    return null;
  };

  async function handle(request: Request, ip = ''): Promise<Response> {
    const origin = request.headers.get('origin');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
    const url = new URL(request.url);
    const path = apiPath(url.pathname);
    const found = match(request.method, path);
    if (!found) return json(404, { error: 'Introuvable', code: 'not_found' }, origin);

    try {
      let body: any = {};
      if (request.method !== 'GET' && request.method !== 'DELETE') {
        const text = await request.text();
        if (text.length > MAX_BODY) throw new HttpError(413, 'Requête trop volumineuse');
        if (text.trim()) {
          try {
            body = JSON.parse(text);
          } catch {
            throw new HttpError(400, 'JSON invalide');
          }
        }
      }
      const headers: Record<string, string> = {};
      request.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
      const forwarded = headers['x-forwarded-for']?.split(',')[0]?.trim();
      const req: Req = {
        method: request.method,
        path,
        headers,
        params: found.params,
        query: Object.fromEntries(url.searchParams),
        body,
        ip: headers['cf-connecting-ip'] ?? forwarded ?? ip ?? '',
      };
      const data = await found.route.handler(req);
      return json(200, data ?? {}, origin);
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: err.message, code: err.code }, origin);
      if (err instanceof ZodError) {
        return json(400, { error: err.issues.map((i) => (i.path.length ? `${i.path.join('.')} : ${i.message}` : i.message)).join(' ; '), code: 'validation' }, origin);
      }
      console.error(err);
      return json(500, { error: 'Erreur serveur' }, origin);
    }
  }

  return { app, handle };
}
