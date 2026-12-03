import bcrypt from 'bcryptjs';
import type { App } from '../http';
import { z } from 'zod';
import { normalizePhone, type LoginResponse, type UserDTO } from '@efoot/engine';
import { getUser, rateLimit, requireUser, signSession, type AuthUser } from '../auth';
import { one, pool, tx } from '../db';
import { env } from '../env';
import { badRequest, forbidden } from '../errors';

async function toUserDTO(u: AuthUser): Promise<UserDTO> {
  const org = await one<{ n: number }>(pool, 'select count(*)::int as n from competitions where organizer_id = $1', [u.id]);
  return { id: u.id, phone: u.phone, pseudo: u.pseudo, hasPin: u.hasPin, pinOk: u.pinOk, isOrganizer: (org?.n ?? 0) > 0, isAdmin: u.isAdmin };
}

const pinSchema = z.string().regex(/^\d{4,6}$/, 'Le code doit contenir 4 à 6 chiffres');
const pinUntil = () => Date.now() + env.pinSessionHours * 3600_000;

export async function authRoutes(app: App) {
  /**
   * login(phone) : crée ou retrouve le compte, relie les participations du numéro, ouvre la session.
   * Pas de code SMS : lecture seule tant que le PIN organisateur n'est pas saisi.
   */
  app.post('/api/auth/login', async (req): Promise<LoginResponse> => {
    rateLimit(`login:${req.ip}`, 10, 60_000);
    const body = z
      .object({ phone: z.string().min(4).max(32), pseudo: z.string().trim().min(2).max(30).optional(), country: z.string().length(2).optional() })
      .parse(req.body);
    const phone = normalizePhone(body.phone, (body.country as any) ?? env.defaultCountry);
    if (!phone) throw badRequest('Numéro invalide. Vérifiez l’indicatif du pays.');

    return tx(async (c) => {
      let user = await one<{ id: string; pseudo: string; pin_hash: string | null; is_admin: boolean; blocked_at: string | null }>(
        c,
        'select id, pseudo, pin_hash, is_admin, blocked_at from users where phone = $1 and deleted_at is null',
        [phone],
      );
      if (user?.blocked_at) throw forbidden('Ce compte a été bloqué. Contacte l’administrateur de l’application.', 'account_blocked');
      if (!user) {
        // Numéro inscrit par un organisateur : on reprend le nom saisi par lui
        const invited = await one<{ display_name: string }>(c, 'select display_name from participants where phone = $1 order by created_at limit 1', [phone]);
        const pseudo = body.pseudo ?? invited?.display_name;
        if (!pseudo) return { needPseudo: true };
        user = await one(c, 'insert into users(phone, pseudo) values ($1, $2) returning id, pseudo, pin_hash, is_admin, blocked_at', [phone, pseudo]);
      }
      await c.query('update participants set user_id = $1 where phone = $2 and user_id is null', [user!.id, phone]);
      const token = await signSession(user!.id);
      const dto = await toUserDTO({ id: user!.id, pseudo: user!.pseudo, phone, hasPin: !!user!.pin_hash, pinOk: false, isAdmin: !!user!.is_admin });
      return { token, user: dto };
    });
  });

  app.get('/api/me', async (req) => {
    const u = await requireUser(req);
    return toUserDTO(u);
  });

  app.patch('/api/me', async (req) => {
    const u = await requireUser(req);
    const body = z.object({ pseudo: z.string().trim().min(2).max(30) }).parse(req.body);
    await pool.query('update users set pseudo = $2 where id = $1', [u.id, body.pseudo]);
    return toUserDTO({ ...u, pseudo: body.pseudo });
  });

  /** Création ou changement du code organisateur. */
  app.post('/api/auth/pin', async (req) => {
    const u = await requireUser(req);
    rateLimit(`pin:${u.id}`, 5, 10 * 60_000);
    const body = z.object({ pin: pinSchema, currentPin: z.string().optional() }).parse(req.body);
    if (u.hasPin && !u.pinOk) {
      const row = await one<{ pin_hash: string }>(pool, 'select pin_hash from users where id = $1', [u.id]);
      if (!body.currentPin || !(await bcrypt.compare(body.currentPin, row!.pin_hash))) throw forbidden('Code actuel incorrect', 'pin_invalid');
    }
    await pool.query('update users set pin_hash = $2 where id = $1', [u.id, await bcrypt.hash(body.pin, 10)]);
    const until = pinUntil();
    return { token: await signSession(u.id, until), user: await toUserDTO({ ...u, hasPin: true, pinOk: true }) };
  });

  /** Déverrouillage des actions d'organisateur. */
  app.post('/api/auth/pin/verify', async (req) => {
    const u = await requireUser(req);
    rateLimit(`pin:${u.id}`, 5, 10 * 60_000);
    const body = z.object({ pin: z.string() }).parse(req.body);
    const row = await one<{ pin_hash: string | null }>(pool, 'select pin_hash from users where id = $1', [u.id]);
    if (!row?.pin_hash) throw badRequest('Aucun code défini', 'pin_setup_required');
    if (!(await bcrypt.compare(body.pin, row.pin_hash))) throw forbidden('Code incorrect', 'pin_invalid');
    return { token: await signSession(u.id, pinUntil()), user: await toUserDTO({ ...u, pinOk: true }) };
  });

  /** Verrouille de nouveau (le jeton redevient en lecture seule). */
  app.post('/api/auth/pin/lock', async (req) => {
    const u = await requireUser(req);
    return { token: await signSession(u.id), user: await toUserDTO({ ...u, pinOk: false }) };
  });

  /** RGPD : suppression du compte, les résultats restent sous « Joueur supprimé ». */
  app.delete('/api/me', async (req) => {
    const u = await requireUser(req);
    await tx(async (c) => {
      await c.query("update participants set display_name = 'Joueur supprimé', phone = null, user_id = null where user_id = $1", [u.id]);
      await c.query('delete from push_subscriptions where user_id = $1', [u.id]);
      await c.query('delete from notifications where user_id = $1', [u.id]);
      await c.query("update users set phone = null, pseudo = 'Joueur supprimé', pin_hash = null, deleted_at = now() where id = $1", [u.id]);
    });
    return { ok: true };
  });

  app.get('/api/auth/status', async (req) => ({ user: (await getUser(req)) ? true : false }));
}
