import { z } from 'zod';
import type { AdminAuditDTO, AdminCompetitionDTO, AdminStatsDTO, AdminUserDTO, MatchDTO } from '@efoot/engine';
import { requireAdmin } from '../auth';
import { one, pool, q, tx } from '../db';
import { badRequest, notFound } from '../errors';
import type { App } from '../http';
import { emitCompetition } from '../realtime';
import { audit } from '../services/competition';
import { MATCH_SELECT, toMatch, type MatchRow } from '../services/mappers';

/**
 * Back-office (administrateur déverrouillé par son code) :
 * vue d'ensemble, utilisateurs, compétitions, résultats, journal ; blocage et suspension.
 * Toutes les actions sont inscrites dans le journal (audit_logs).
 */

const USER_SELECT = `
  select u.id, u.pseudo, u.phone, u.created_at, u.is_admin, u.pin_hash is not null as has_pin,
         u.deleted_at is not null as deleted, u.blocked_at, u.blocked_reason,
         (select count(*)::int from competitions c where c.organizer_id = u.id) as organized,
         (select count(distinct p.competition_id)::int from participants p where p.user_id = u.id) as playing
  from users u`;

const COMP_SELECT = `
  select c.id, c.slug, c.name, c.season, c.format, c.status, c.visibility, c.organizer_id, c.created_at,
         c.blocked_at, c.blocked_reason, u.pseudo as organizer_pseudo, u.phone as organizer_phone,
         (select count(*)::int from participants p where p.competition_id = c.id) as participants_count,
         (select count(*)::int from matches m where m.competition_id = c.id and m.status in ('played','forfeit')) as matches_played,
         (select count(*)::int from matches m where m.competition_id = c.id and m.status <> 'cancelled') as matches_total
  from competitions c join users u on u.id = c.organizer_id`;

const toUser = (r: any): AdminUserDTO => ({
  id: r.id,
  pseudo: r.pseudo,
  phone: r.phone,
  createdAt: r.created_at,
  isAdmin: r.is_admin,
  hasPin: r.has_pin,
  deleted: r.deleted,
  blockedAt: r.blocked_at,
  blockedReason: r.blocked_reason,
  organized: r.organized,
  playing: r.playing,
});

const toComp = (r: any): AdminCompetitionDTO => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  season: r.season,
  format: r.format,
  status: r.status,
  visibility: r.visibility,
  organizerId: r.organizer_id,
  organizerPseudo: r.organizer_pseudo,
  organizerPhone: r.organizer_phone,
  participantsCount: r.participants_count,
  matchesPlayed: r.matches_played,
  matchesTotal: r.matches_total,
  createdAt: r.created_at,
  blockedAt: r.blocked_at,
  blockedReason: r.blocked_reason,
});

const listQuery = z.object({
  q: z.string().trim().max(60).optional(),
  filter: z.string().max(20).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
const PAGE = 50;
const like = (s?: string) => (s ? `%${s.replace(/[\\%_]/g, (m) => '\\' + m)}%` : null);
const reasonBody = z.object({ reason: z.string().trim().max(200).optional() });

export async function adminRoutes(app: App) {
  // ---------------------------------------------------------------- Vue d'ensemble
  app.get('/api/admin/stats', async (req): Promise<AdminStatsDTO> => {
    await requireAdmin(req);
    const [users, comps, matches, recentUsers, recentComps] = await Promise.all([
      one<any>(
        pool,
        `select count(*) filter (where deleted_at is null)::int as total,
                count(*) filter (where blocked_at is not null and deleted_at is null)::int as blocked,
                count(*) filter (where created_at > now() - interval '7 days' and deleted_at is null)::int as last7d,
                count(*) filter (where is_admin)::int as admins
         from users`,
      ),
      one<any>(
        pool,
        `select count(*)::int as total,
                count(*) filter (where status = 'draft')::int as draft,
                count(*) filter (where status = 'published')::int as published,
                count(*) filter (where status in ('finished','archived'))::int as finished,
                count(*) filter (where blocked_at is not null)::int as blocked
         from competitions`,
      ),
      one<any>(
        pool,
        `select count(*) filter (where status in ('played','forfeit'))::int as played,
                count(*) filter (where status in ('scheduled','postponed') and scheduled_at > now())::int as upcoming,
                count(*) filter (where status = 'awaiting_result')::int as awaiting
         from matches`,
      ),
      q<any>(pool, `${USER_SELECT} where u.deleted_at is null order by u.created_at desc limit 5`),
      q<any>(pool, `${COMP_SELECT} order by c.created_at desc limit 5`),
    ]);
    return {
      users: users!,
      competitions: comps!,
      matches: matches!,
      recentUsers: recentUsers.map(toUser),
      recentCompetitions: recentComps.map(toComp),
    };
  });

  // ---------------------------------------------------------------- Utilisateurs
  app.get('/api/admin/users', async (req): Promise<AdminUserDTO[]> => {
    await requireAdmin(req);
    const p = listQuery.parse(req.query);
    const where = ['u.deleted_at is null'];
    if (p.filter === 'blocked') where.push('u.blocked_at is not null');
    if (p.filter === 'admins') where.push('u.is_admin');
    if (p.filter === 'organizers') where.push('exists (select 1 from competitions c where c.organizer_id = u.id)');
    if (p.q) where.push(`(u.pseudo ilike $3 or u.phone ilike $3)`);
    const rows = await q<any>(
      pool,
      `${USER_SELECT} where ${where.join(' and ')} order by u.created_at desc limit $1 offset $2`,
      p.q ? [PAGE, p.offset, like(p.q)] : [PAGE, p.offset],
    );
    return rows.map(toUser);
  });

  app.post('/api/admin/users/:id/block', async (req) => {
    const admin = await requireAdmin(req);
    const id = (req.params as any).id as string;
    if (id === admin.id) throw badRequest('Tu ne peux pas bloquer ton propre compte.');
    const { reason } = reasonBody.parse(req.body);
    return tx(async (c) => {
      const u = await one<any>(c, 'update users set blocked_at = now(), blocked_reason = $2 where id = $1 and deleted_at is null returning id, pseudo', [id, reason || null]);
      if (!u) throw notFound('Utilisateur introuvable');
      // ses abonnements push ne doivent plus rien recevoir
      await c.query('delete from push_subscriptions where user_id = $1', [id]);
      await audit(c, null, admin.id, 'user', id, 'admin_block_user', null, { pseudo: u.pseudo, reason: reason || null });
      return { ok: true };
    });
  });

  app.post('/api/admin/users/:id/unblock', async (req) => {
    const admin = await requireAdmin(req);
    const id = (req.params as any).id as string;
    return tx(async (c) => {
      const u = await one<any>(c, 'update users set blocked_at = null, blocked_reason = null where id = $1 returning id, pseudo', [id]);
      if (!u) throw notFound('Utilisateur introuvable');
      await audit(c, null, admin.id, 'user', id, 'admin_unblock_user', null, { pseudo: u.pseudo });
      return { ok: true };
    });
  });

  /** Code organisateur oublié : l'utilisateur en créera un nouveau à sa prochaine action. */
  app.post('/api/admin/users/:id/reset-pin', async (req) => {
    const admin = await requireAdmin(req);
    const id = (req.params as any).id as string;
    return tx(async (c) => {
      const u = await one<any>(c, 'update users set pin_hash = null where id = $1 returning id, pseudo', [id]);
      if (!u) throw notFound('Utilisateur introuvable');
      await audit(c, null, admin.id, 'user', id, 'admin_reset_pin', null, { pseudo: u.pseudo });
      return { ok: true };
    });
  });

  app.post('/api/admin/users/:id/role', async (req) => {
    const admin = await requireAdmin(req);
    const id = (req.params as any).id as string;
    const { isAdmin } = z.object({ isAdmin: z.boolean() }).parse(req.body);
    if (id === admin.id && !isAdmin) throw badRequest('Tu ne peux pas retirer tes propres droits d’administrateur.');
    return tx(async (c) => {
      const u = await one<any>(c, 'update users set is_admin = $2 where id = $1 and deleted_at is null returning id, pseudo', [id, isAdmin]);
      if (!u) throw notFound('Utilisateur introuvable');
      await audit(c, null, admin.id, 'user', id, isAdmin ? 'admin_grant' : 'admin_revoke', null, { pseudo: u.pseudo });
      return { ok: true };
    });
  });

  // ---------------------------------------------------------------- Compétitions
  app.get('/api/admin/competitions', async (req): Promise<AdminCompetitionDTO[]> => {
    await requireAdmin(req);
    const p = listQuery.parse(req.query);
    const where = ['true'];
    if (p.filter === 'blocked') where.push('c.blocked_at is not null');
    if (p.filter === 'draft') where.push(`c.status = 'draft'`);
    if (p.filter === 'published') where.push(`c.status = 'published'`);
    if (p.filter === 'finished') where.push(`c.status in ('finished','archived')`);
    if (p.q) where.push(`(c.name ilike $3 or u.pseudo ilike $3 or u.phone ilike $3)`);
    const rows = await q<any>(
      pool,
      `${COMP_SELECT} where ${where.join(' and ')} order by c.created_at desc limit $1 offset $2`,
      p.q ? [PAGE, p.offset, like(p.q)] : [PAGE, p.offset],
    );
    return rows.map(toComp);
  });

  app.post('/api/admin/competitions/:id/block', async (req) => {
    const admin = await requireAdmin(req);
    const id = (req.params as any).id as string;
    const { reason } = reasonBody.parse(req.body);
    return tx(async (c, after) => {
      const r = await one<any>(c, 'update competitions set blocked_at = now(), blocked_reason = $2 where id = $1 returning id, name', [id, reason || null]);
      if (!r) throw notFound('Compétition introuvable');
      await audit(c, id, admin.id, 'competition', id, 'admin_block_competition', null, { name: r.name, reason: reason || null });
      after(() => emitCompetition(id, 'blocked'));
      return { ok: true };
    });
  });

  app.post('/api/admin/competitions/:id/unblock', async (req) => {
    const admin = await requireAdmin(req);
    const id = (req.params as any).id as string;
    return tx(async (c, after) => {
      const r = await one<any>(c, 'update competitions set blocked_at = null, blocked_reason = null where id = $1 returning id, name', [id]);
      if (!r) throw notFound('Compétition introuvable');
      await audit(c, id, admin.id, 'competition', id, 'admin_unblock_competition', null, { name: r.name });
      after(() => emitCompetition(id, 'unblocked'));
      return { ok: true };
    });
  });

  /** Suppression définitive (participants, matchs, journal de la compétition compris). */
  app.delete('/api/admin/competitions/:id', async (req) => {
    const admin = await requireAdmin(req);
    const id = (req.params as any).id as string;
    return tx(async (c) => {
      const r = await one<any>(
        c,
        `select c.name, c.status, u.pseudo as organizer from competitions c join users u on u.id = c.organizer_id where c.id = $1`,
        [id],
      );
      if (!r) throw notFound('Compétition introuvable');
      await c.query('delete from competitions where id = $1', [id]);
      // trace conservée hors de la compétition supprimée
      await audit(c, null, admin.id, 'competition', id, 'admin_delete_competition', { name: r.name, status: r.status, organizer: r.organizer }, null);
      return { ok: true };
    });
  });

  // ---------------------------------------------------------------- Résultats
  app.get('/api/admin/matches', async (req): Promise<MatchDTO[]> => {
    await requireAdmin(req);
    const p = listQuery.parse(req.query);
    const where =
      p.filter === 'awaiting'
        ? `m.status = 'awaiting_result'`
        : p.filter === 'upcoming'
          ? `m.status in ('scheduled','postponed') and m.scheduled_at > now()`
          : `m.status in ('played','forfeit')`;
    const order = p.filter === 'upcoming' ? 'm.scheduled_at asc' : 'coalesce(m.entered_at, m.scheduled_at) desc nulls last';
    const params: unknown[] = [PAGE, p.offset];
    let search = '';
    if (p.q) {
      params.push(like(p.q));
      search = ` and (c.name ilike $3 or hp.display_name ilike $3 or ap.display_name ilike $3)`;
    }
    const rows = await q<MatchRow>(pool, `${MATCH_SELECT} where ${where}${search} order by ${order} limit $1 offset $2`, params);
    return rows.map(toMatch);
  });

  // ---------------------------------------------------------------- Journal
  app.get('/api/admin/audit', async (req): Promise<AdminAuditDTO[]> => {
    await requireAdmin(req);
    const p = listQuery.parse(req.query);
    const adminOnly = p.filter === 'admin' ? `where a.action like 'admin_%'` : '';
    const rows = await q<any>(
      pool,
      `select a.id, a.created_at, a.entity, a.entity_id, a.action, u.pseudo as actor_pseudo, c.name as competition_name, c.slug as competition_slug,
              coalesce(a.after->>'name', a.before->>'name', a.after->>'pseudo') as label
       from audit_logs a
       left join users u on u.id = a.actor_id
       left join competitions c on c.id = a.competition_id
       ${adminOnly}
       order by a.created_at desc limit $1 offset $2`,
      [PAGE, p.offset],
    );
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      actorPseudo: r.actor_pseudo,
      target: r.competition_name ?? r.label ?? null,
      competitionSlug: r.competition_slug,
      entity: r.entity,
      entityId: r.entity_id,
      action: r.action,
    }));
  });
}
