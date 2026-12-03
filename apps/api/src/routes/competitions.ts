import type { App } from '../http';
import { z } from 'zod';
import {
  competitionStats,
  FORMATS,
  mergeSettings,
  normalizePhone,
  playerStats,
  readSettings,
  settingsSchema,
  toSlug,
  type AuditDTO,
  type CompetitionDetailDTO,
  type CompetitionDTO,
  type CompetitionStatsDTO,
  type Plan,
} from '@efoot/engine';
import { getUser, requirePinUser, requireUser } from '../auth';
import { one, pool, q, tx } from '../db';
import { env } from '../env';
import { badRequest, notFound } from '../errors';
import { emitCompetition } from '../realtime';
import {
  assertOrganizer,
  assertReadable,
  audit,
  bracketsFor,
  closeCompetition,
  generateDraw,
  loadCompetition,
  loadData,
  publishDraw,
  standingsFor,
  undoLast,
  withdrawParticipant,
} from '../services/competition';
import { MATCH_SELECT, readableBy, toCompetition, toMatch, toParticipant, toPhase, toStandingMatch, type CompRow, type MatchRow, type ParticipantRow } from '../services/mappers';

const infoSchema = z.object({
  name: z.string().trim().min(2).max(60),
  season: z.string().trim().max(30).nullable().optional(),
  visibility: z.enum(['private', 'public']).optional(),
  format: z.enum(FORMATS).optional(),
  logoUrl: z.string().max(300).nullable().optional(),
});

const participantSchema = z.object({
  id: z.string().uuid().optional(),
  displayName: z.string().trim().min(1).max(40),
  phone: z.string().trim().max(32).nullable().optional(),
  seed: z.number().int().min(1).max(128).nullable().optional(),
});

async function uniqueSlug(name: string): Promise<string> {
  const base = toSlug(name) || 'competition';
  for (let i = 0; i < 20; i++) {
    const slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
    const exists = await one(pool, 'select 1 from competitions where slug = $1', [slug]);
    if (!exists) return slug;
  }
  throw new Error('slug');
}

export async function competitionRoutes(app: App) {
  /** Mes compétitions : organisées + celles où je joue. */
  app.get('/api/competitions/mine', async (req) => {
    const u = await requireUser(req);
    const rows = await q<CompRow & { my_participant_id: string | null }>(
      pool,
      `select c.*, u.pseudo as organizer_pseudo,
              (select count(*)::int from participants p where p.competition_id = c.id) as participants_count,
              (select p.id from participants p where p.competition_id = c.id and p.user_id = $1 limit 1) as my_participant_id
       from competitions c join users u on u.id = c.organizer_id
       where c.organizer_id = $1
          or (c.status <> 'draft' and c.blocked_at is null and exists (select 1 from participants p where p.competition_id = c.id and p.user_id = $1))
       order by case c.status when 'published' then 0 when 'draft' then 1 else 2 end, c.created_at desc`,
      [u.id],
    );
    return rows.map((r): CompetitionDTO => ({ ...toCompetition(r), isOrganizer: r.organizer_id === u.id, myParticipantId: r.my_participant_id }));
  });

  /** Archives : compétitions terminées visibles, avec palmarès. */
  app.get('/api/archives', async (req) => {
    const u = await requireUser(req);
    const rows = await q<CompRow>(
      pool,
      `select c.*, u.pseudo as organizer_pseudo from competitions c join users u on u.id = c.organizer_id
       where c.status in ('finished','archived') and ${readableBy('$1')} order by c.finished_at desc nulls last`,
      [u.id],
    );
    const awards = await q<{ competition_id: string; participant_id: string; type: string; label: string; display_name: string }>(
      pool,
      `select a.*, p.display_name from awards a join participants p on p.id = a.participant_id where a.competition_id = any($1::uuid[])`,
      [rows.map((r) => r.id)],
    );
    return rows.map((r) => ({
      ...toCompetition(r),
      awards: awards.filter((a) => a.competition_id === r.id).map((a) => ({ participantId: a.participant_id, type: a.type, label: a.label, displayName: a.display_name })),
    }));
  });

  /** createCompetition(infos, format) : brouillon. */
  app.post('/api/competitions', async (req) => {
    const u = await requirePinUser(req);
    const body = infoSchema.extend({ format: z.enum(FORMATS) }).parse(req.body);
    const slug = await uniqueSlug(body.name);
    const settings = mergeSettings({ startDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10) });
    const row = await one<CompRow>(
      pool,
      `insert into competitions(organizer_id, name, slug, season, visibility, format, logo_url, settings)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [u.id, body.name, slug, body.season ?? null, body.visibility ?? 'private', body.format, body.logoUrl ?? null, JSON.stringify(settings)],
    );
    await audit(pool, row!.id, u.id, 'competition', row!.id, 'create', null, body);
    return toCompetition(row!);
  });

  app.get('/api/competitions/:id', async (req): Promise<CompetitionDetailDTO> => {
    const user = await getUser(req);
    const comp = await loadCompetition(pool, (req.params as any).id);
    const access = await assertReadable(pool, comp, user);
    const data = await loadData(pool, comp);
    const [adjustments, awards] = await Promise.all([
      q(pool, 'select * from point_adjustments where competition_id = $1 order by created_at', [comp.id]),
      q(pool, 'select a.*, p.display_name from awards a join participants p on p.id = a.participant_id where a.competition_id = $1', [comp.id]),
    ]);
    return {
      ...toCompetition(comp),
      participants: data.participants.map((p) => toParticipant(p, access.isOwner)),
      phases: data.phases.map(toPhase),
      isOrganizer: access.isOwner,
      myParticipantId: access.participantId,
      preview: access.isOwner ? (comp.draw_preview as Plan | null) : null,
      adjustments: adjustments.map((a: any) => ({ id: a.id, participantId: a.participant_id, points: a.points, reason: a.reason, createdAt: a.created_at })),
      awards: awards.map((a: any) => ({ participantId: a.participant_id, type: a.type, label: a.label, displayName: a.display_name })),
      consent: comp.consent,
      canClose: comp.status === 'published' && data.phases.length > 0 && data.phases.every((p) => p.status === 'done'),
    };
  });

  /** Infos, format, visibilité, règles et horaires. */
  app.patch('/api/competitions/:id', async (req) => {
    const u = await requirePinUser(req);
    const body = infoSchema
      .partial()
      .extend({ settings: z.record(z.any()).optional(), consent: z.boolean().optional() })
      .parse(req.body);
    return tx(async (c, after) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      const draft = comp.status === 'draft';
      if (!draft && body.format && body.format !== comp.format) throw badRequest('Le format ne peut plus changer après la publication.');
      let settings = readSettings(comp.settings);
      if (body.settings) {
        const merged = mergeSettings({ ...settings, ...body.settings });
        const parsed = settingsSchema.safeParse(merged);
        if (!parsed.success) throw badRequest(parsed.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`).join(' ; '));
        if (!draft) {
          // Après publication : seuls les paramètres sans effet sur la structure du tirage
          const locked = ['leagueLegs', 'knockoutLegs', 'finalLegs', 'thirdPlace', 'groupSize', 'qualifiersPerGroup', 'playoffQualifiers'] as const;
          for (const k of locked) {
            if (JSON.stringify(parsed.data[k]) !== JSON.stringify(settings[k])) throw badRequest('Ce paramètre ne peut plus être modifié après la publication.');
          }
        }
        settings = parsed.data;
      }
      const row = await one<CompRow>(
        c,
        `update competitions set name = coalesce($2, name), season = $3, visibility = coalesce($4, visibility),
           format = coalesce($5, format), logo_url = $6, settings = $7, consent = coalesce($8, consent),
           draw_preview = case when $9 then null else draw_preview end
         where id = $1 returning *`,
        [
          comp.id,
          body.name ?? null,
          body.season !== undefined ? body.season : comp.season,
          body.visibility ?? null,
          body.format ?? null,
          body.logoUrl !== undefined ? body.logoUrl : comp.logo_url,
          JSON.stringify(settings),
          body.consent ?? null,
          draft && (!!body.settings || !!body.format),
        ],
      );
      await audit(c, comp.id, u.id, 'competition', comp.id, 'update', null, body);
      after(() => emitCompetition(comp.id, 'settings'));
      return toCompetition(row!);
    });
  });

  app.delete('/api/competitions/:id', async (req) => {
    const u = await requirePinUser(req);
    const comp = await loadCompetition(pool, (req.params as any).id);
    assertOrganizer(comp, u);
    if (comp.status !== 'draft') throw badRequest('Seul un brouillon peut être supprimé.');
    await pool.query('delete from competitions where id = $1', [comp.id]);
    return { ok: true };
  });

  /** setParticipants(list) : remplace la liste (brouillon uniquement). */
  app.put('/api/competitions/:id/participants', async (req) => {
    const u = await requirePinUser(req);
    const body = z.object({ participants: z.array(participantSchema).max(128), country: z.string().length(2).optional() }).parse(req.body);
    return tx(async (c) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      if (comp.status !== 'draft') throw badRequest('Après publication, utilisez « Remplacer » ou « Retirer ».');
      const errors: string[] = [];
      const seen = new Set<string>();
      const names = new Set<string>();
      const list = body.participants.map((p, i) => {
        let phone: string | null = null;
        if (p.phone) {
          phone = normalizePhone(p.phone, (body.country as any) ?? env.defaultCountry);
          if (!phone) errors.push(`Ligne ${i + 1} (${p.displayName}) : numéro invalide`);
          else if (seen.has(phone)) errors.push(`Ligne ${i + 1} (${p.displayName}) : numéro en double`);
          else seen.add(phone);
        }
        const key = p.displayName.toLowerCase();
        if (names.has(key)) errors.push(`Ligne ${i + 1} : nom « ${p.displayName} » en double`);
        names.add(key);
        return { ...p, phone, position: i };
      });
      if (errors.length) throw badRequest(errors.join('\n'), 'invalid_participants');
      const existing = await q<ParticipantRow>(c, 'select * from participants where competition_id = $1', [comp.id]);
      const keep = new Set(list.filter((p) => p.id).map((p) => p.id));
      const toDelete = existing.filter((p) => !keep.has(p.id)).map((p) => p.id);
      if (toDelete.length) await c.query('delete from participants where id = any($1::uuid[])', [toDelete]);
      for (const p of list) {
        const linked = p.phone ? await one<{ id: string }>(c, 'select id from users where phone = $1 and deleted_at is null', [p.phone]) : null;
        if (p.id && existing.some((e) => e.id === p.id)) {
          await c.query('update participants set display_name = $2, phone = $3, seed = $4, position = $5, user_id = $6 where id = $1', [
            p.id,
            p.displayName,
            p.phone,
            p.seed ?? null,
            p.position,
            linked?.id ?? null,
          ]);
        } else {
          await c.query('insert into participants(competition_id, display_name, phone, seed, position, user_id) values ($1,$2,$3,$4,$5,$6)', [
            comp.id,
            p.displayName,
            p.phone,
            p.seed ?? null,
            p.position,
            linked?.id ?? null,
          ]);
        }
      }
      await c.query('update competitions set draw_preview = null where id = $1', [comp.id]);
      await audit(c, comp.id, u.id, 'competition', comp.id, 'set_participants', null, { count: list.length });
      const rows = await q<ParticipantRow>(c, 'select * from participants where competition_id = $1 order by position', [comp.id]);
      return rows.map((r) => toParticipant(r, true));
    });
  });

  /** Remplacer un joueur (le remplaçant reprend ses résultats) ou corriger son nom/numéro. */
  app.patch('/api/competitions/:id/participants/:pid', async (req) => {
    const u = await requirePinUser(req);
    const body = z.object({ displayName: z.string().trim().min(1).max(40), phone: z.string().trim().max(32).nullable().optional(), country: z.string().length(2).optional() }).parse(req.body);
    return tx(async (c, after) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      const p = await one<ParticipantRow>(c, 'select * from participants where id = $1 and competition_id = $2', [(req.params as any).pid, comp.id]);
      if (!p) throw notFound('Participant introuvable');
      let phone: string | null = null;
      if (body.phone) {
        phone = normalizePhone(body.phone, (body.country as any) ?? env.defaultCountry);
        if (!phone) throw badRequest('Numéro invalide');
        const dup = await one(c, 'select 1 from participants where competition_id = $1 and phone = $2 and id <> $3', [comp.id, phone, p.id]);
        if (dup) throw badRequest('Ce numéro est déjà inscrit dans la compétition.');
      }
      const linked = phone ? await one<{ id: string }>(c, 'select id from users where phone = $1 and deleted_at is null', [phone]) : null;
      await c.query("update participants set display_name = $2, phone = $3, user_id = $4, status = case when status = 'withdrawn' then 'active' else status end where id = $1", [
        p.id,
        body.displayName,
        phone,
        linked?.id ?? null,
      ]);
      await audit(c, comp.id, u.id, 'participant', p.id, 'replace', { displayName: p.display_name }, { displayName: body.displayName });
      after(() => emitCompetition(comp.id, 'participant'));
      return { ok: true };
    });
  });

  app.post('/api/competitions/:id/participants/:pid/withdraw', async (req) => {
    const u = await requirePinUser(req);
    const force = !!(req.body as any)?.force;
    return tx(async (c, after) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      if (comp.status !== 'published') throw badRequest('La compétition n’est pas en cours.');
      return withdrawParticipant(c, comp, (req.params as any).pid, u, force, after);
    });
  });

  /** generateDraw() : tirage + calendrier en aperçu. */
  app.post('/api/competitions/:id/draw', async (req) => {
    const u = await requirePinUser(req);
    const body = z.object({ seed: z.string().max(64).optional() }).parse(req.body ?? {});
    return tx(async (c) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      return generateDraw(c, comp, body.seed);
    });
  });

  /** publishDraw() : enregistre, verrouille et notifie. */
  app.post('/api/competitions/:id/publish', async (req) => {
    const u = await requirePinUser(req);
    return tx(async (c, after) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      await publishDraw(c, comp, u, after);
      return { ok: true };
    });
  });

  app.post('/api/competitions/:id/close', async (req) => {
    const u = await requirePinUser(req);
    const force = !!(req.body as any)?.force;
    return tx(async (c, after) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      await closeCompetition(c, comp, u, force, after);
      return { ok: true };
    });
  });

  /** Dupliquer pour la saison suivante : mêmes joueurs, mêmes règles. */
  app.post('/api/competitions/:id/duplicate', async (req) => {
    const u = await requirePinUser(req);
    const body = z.object({ name: z.string().trim().min(2).max(60).optional(), season: z.string().max(30).nullable().optional() }).parse(req.body ?? {});
    return tx(async (c) => {
      const comp = await loadCompetition(c, (req.params as any).id);
      assertOrganizer(comp, u);
      const name = body.name ?? comp.name;
      const row = await one<CompRow>(
        c,
        `insert into competitions(organizer_id, name, slug, season, visibility, format, logo_url, settings, consent)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
        [u.id, name, await uniqueSlug(name), body.season ?? null, comp.visibility, comp.format, comp.logo_url, JSON.stringify(comp.settings), comp.consent],
      );
      await c.query(
        `insert into participants(competition_id, display_name, phone, seed, position, user_id)
         select $2, display_name, phone, seed, position, user_id from participants where competition_id = $1 and status <> 'withdrawn' and display_name <> 'Joueur supprimé'`,
        [comp.id, row!.id],
      );
      return toCompetition(row!);
    });
  });

  app.post('/api/competitions/:id/adjustments', async (req) => {
    const u = await requirePinUser(req);
    const body = z.object({ participantId: z.string().uuid(), points: z.number().int().min(-100).max(100), reason: z.string().trim().max(120) }).parse(req.body);
    return tx(async (c, after) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      const row = await one(c, 'insert into point_adjustments(competition_id, participant_id, points, reason) values ($1,$2,$3,$4) returning id', [
        comp.id,
        body.participantId,
        body.points,
        body.reason,
      ]);
      await audit(c, comp.id, u.id, 'adjustment', row.id, 'create', null, body);
      after(() => emitCompetition(comp.id, 'adjustment'));
      return { ok: true };
    });
  });

  app.delete('/api/competitions/:id/adjustments/:aid', async (req) => {
    const u = await requirePinUser(req);
    return tx(async (c, after) => {
      const comp = await loadCompetition(c, (req.params as any).id, true);
      assertOrganizer(comp, u);
      const before = await one(c, 'delete from point_adjustments where id = $1 and competition_id = $2 returning *', [(req.params as any).aid, comp.id]);
      await audit(c, comp.id, u.id, 'adjustment', (req.params as any).aid, 'delete', before, null);
      after(() => emitCompetition(comp.id, 'adjustment'));
      return { ok: true };
    });
  });

  /** Annuler la dernière modification de résultat de la compétition. */
  app.post('/api/competitions/:id/undo', async (req) => {
    const u = await requirePinUser(req);
    const force = !!(req.body as any)?.force;
    return tx(async (c, after) => {
      const comp = await loadCompetition(c, (req.params as any).id);
      assertOrganizer(comp, u);
      return undoLast(c, { competitionId: comp.id }, u, force, after);
    });
  });

  // ------------------------------------------------------------ lectures

  app.get('/api/competitions/:id/matches', async (req) => {
    const user = await getUser(req);
    const comp = await loadCompetition(pool, (req.params as any).id);
    await assertReadable(pool, comp, user);
    const rows = await q<MatchRow>(pool, `${MATCH_SELECT} where m.competition_id = $1 order by m.scheduled_at nulls last, m.round, m.tie, m.leg`, [comp.id]);
    return rows.map(toMatch);
  });

  app.get('/api/competitions/:id/standings', async (req) => {
    const user = await getUser(req);
    const comp = await loadCompetition(pool, (req.params as any).id);
    await assertReadable(pool, comp, user);
    const data = await loadData(pool, comp);
    return { tables: standingsFor(comp, data), brackets: bracketsFor(data) };
  });

  app.get('/api/competitions/:id/stats', async (req): Promise<CompetitionStatsDTO> => {
    const user = await getUser(req);
    const comp = await loadCompetition(pool, (req.params as any).id);
    await assertReadable(pool, comp, user);
    const data = await loadData(pool, comp);
    const sm = data.matches.filter((m) => m.status !== 'cancelled').map(toStandingMatch);
    return {
      stats: competitionStats(data.participants.map((p) => p.id), sm),
      players: data.participants.map((p) => ({ participantId: p.id, ...playerStats(new Set([p.id]), sm) })),
    };
  });

  app.get('/api/competitions/:id/audit', async (req): Promise<AuditDTO[]> => {
    const u = await requireUser(req);
    const comp = await loadCompetition(pool, (req.params as any).id);
    if (comp.organizer_id !== u.id) throw notFound();
    const rows = await q(
      pool,
      `select a.*, u.pseudo as actor_pseudo from audit_logs a left join users u on u.id = a.actor_id
       where a.competition_id = $1 order by a.id desc limit 200`,
      [comp.id],
    );
    return rows.map((r: any) => ({
      id: String(r.id),
      actorPseudo: r.actor_pseudo ?? (r.actor_id ? null : 'Automatique'),
      entity: r.entity,
      entityId: r.entity_id,
      action: r.action,
      before: r.before,
      after: r.after,
      createdAt: r.created_at,
    }));
  });
}
