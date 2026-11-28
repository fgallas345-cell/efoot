import jwt from 'jsonwebtoken';
import type { FastifyRequest } from 'fastify';
import { env } from './env';
import { one, pool } from './db';
import { forbidden, tooMany, unauthorized } from './errors';

/**
 * Session : JWT signé, valable 90 jours.
 * `pin_until` : déverrouillage organisateur (PIN) valable quelques heures.
 * Avec Supabase, ce rôle sera tenu par une Edge Function `login` qui émet un JWT Supabase.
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

export function signSession(userId: string, pinUntil?: number): string {
  const claims: SessionClaims = { sub: userId };
  if (pinUntil) claims.pin_until = pinUntil;
  return jwt.sign(claims, env.jwtSecret, { expiresIn: `${env.sessionDays}d` });
}

export function verifyToken(token: string): SessionClaims | null {
  try {
    return jwt.verify(token, env.jwtSecret) as SessionClaims;
  } catch {
    return null;
  }
}

function tokenFrom(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7);
  const qtok = (req.query as Record<string, string> | undefined)?.token;
  return qtok ?? null;
}

export async function getUser(req: FastifyRequest): Promise<AuthUser | null> {
  const cached = (req as any)._user as AuthUser | null | undefined;
  if (cached !== undefined) return cached;
  const token = tokenFrom(req);
  const claims = token ? verifyToken(token) : null;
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

export async function requireUser(req: FastifyRequest): Promise<AuthUser> {
  const u = await getUser(req);
  if (!u) throw unauthorized();
  return u;
}

/** Utilisateur déverrouillé par son PIN : obligatoire pour toute écriture d'organisateur. */
export async function requirePinUser(req: FastifyRequest): Promise<AuthUser> {
  const u = await requireUser(req);
  if (!u.hasPin) throw forbidden('Créez votre code organisateur pour continuer', 'pin_setup_required');
  if (!u.pinOk) throw forbidden('Saisissez votre code organisateur', 'pin_required');
  return u;
}

/** Limitation simple en mémoire (fenêtre glissante). */
const buckets = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number): void {
  const now = Date.now();
  const list = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    buckets.set(key, list);
    throw tooMany();
  }
  list.push(now);
  buckets.set(key, list);
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) if (v.every((t) => now - t > 15 * 60_000)) buckets.delete(k);
}, 5 * 60_000).unref();
