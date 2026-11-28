import { SignJWT, jwtVerify } from 'jose';
import type { Req } from './http';
import { env } from './env';
import { one, pool } from './db';
import { forbidden, tooMany, unauthorized } from './errors';

/**
 * Session : JWT signé, valable 90 jours.
 * `pin_until` : déverrouillage organisateur (PIN) valable quelques heures.
 * Le jeton est propre à l'app (pas Supabase Auth) : l'Edge Function est déployée sans vérification
 * JWT par Supabase (`verify_jwt = false`) et vérifie elle-même ce jeton.
 */
export interface SessionClaims {
  sub: string;
  pin_until?: number;
}

export interface AuthUser {
  id: string;
  pseudo: string;
  phone: string | null;
  hasPin: boolean;
  pinOk: boolean;
}

const key = () => new TextEncoder().encode(env.jwtSecret);

export async function signSession(userId: string, pinUntil?: number): Promise<string> {
  const claims: Record<string, unknown> = {};
  if (pinUntil) claims.pin_until = pinUntil;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${env.sessionDays}d`)
    .sign(key());
}

export async function verifyToken(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    return payload.sub ? { sub: payload.sub, pin_until: payload.pin_until as number | undefined } : null;
  } catch {
    return null;
  }
}

function tokenFrom(req: Req): string | null {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7);
  const qtok = (req.query as Record<string, string> | undefined)?.token;
  return qtok ?? null;
}

export async function getUser(req: Req): Promise<AuthUser | null> {
  const cached = (req as any)._user as AuthUser | null | undefined;
  if (cached !== undefined) return cached;
  const token = tokenFrom(req);
  const claims = token ? await verifyToken(token) : null;
  let user: AuthUser | null = null;
  if (claims) {
    const row = await one<{ id: string; pseudo: string; phone: string | null; pin_hash: string | null }>(
      pool,
      'select id, pseudo, phone, pin_hash from users where id = $1 and deleted_at is null',
      [claims.sub],
    );
    if (row) {
      user = {
        id: row.id,
        pseudo: row.pseudo,
        phone: row.phone,
        hasPin: !!row.pin_hash,
        pinOk: !!row.pin_hash && !!claims.pin_until && claims.pin_until > Date.now(),
      };
    }
  }
  (req as any)._user = user;
  return user;
}

export async function requireUser(req: Req): Promise<AuthUser> {
  const u = await getUser(req);
  if (!u) throw unauthorized();
  return u;
}

/** Utilisateur déverrouillé par son PIN : obligatoire pour toute écriture d'organisateur. */
export async function requirePinUser(req: Req): Promise<AuthUser> {
  const u = await requireUser(req);
  if (!u.hasPin) throw forbidden('Créez votre code organisateur pour continuer', 'pin_setup_required');
  if (!u.pinOk) throw forbidden('Saisissez votre code organisateur', 'pin_required');
  return u;
}

/**
 * Limitation simple en mémoire (fenêtre glissante), par instance.
 * Sur Supabase chaque instance de l'Edge Function a sa propre mémoire : la limite reste dissuasive.
 */
const buckets = new Map<string, number[]>();
let lastSweep = 0;
export function rateLimit(key: string, max: number, windowMs: number): void {
  const now = Date.now();
  if (now - lastSweep > 5 * 60_000) {
    lastSweep = now;
    for (const [k, v] of buckets) if (v.every((t) => now - t > 15 * 60_000)) buckets.delete(k);
  }
  const list = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    buckets.set(key, list);
    throw tooMany();
  }
  list.push(now);
  buckets.set(key, list);
}
