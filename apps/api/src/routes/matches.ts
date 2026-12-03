import type { App } from '../http';
import { z } from 'zod';
import {
  allTies,
  bracketOptions,
  computeBracket,
  headToHead,
  isFinished,
  legsForRound,
  type MatchDetailDTO,
} from '@efoot/engine';
import { getUser, requirePinUser } from '../auth';
import { one, pool, q, tx } from '../db';
import { notFound } from '../errors';
import {
  applyForfeit,
  assertReadable,
  enterResult,
  loadCompetition,
  rescheduleMatch,
  suggestSlots,
  undoLast,
} from '../services/competition';
import { MATCH_SELECT, readableBy, toCompetition, toKoMatch, toMatch, toParticipant, toStandingMatch, type MatchRow, type ParticipantRow, type PhaseRow } from '../services/mappers';

const resultSchema = z.object({
  homeScore: z.number().int().min(0).max(99),
  awayScore: z.number().int().min(0).max(99),
  homeEt: z.number().int().min(0).max(99).nullable().optional(),
  awayEt: z.number().int().min(0).max(99).nullable().optional(),
  homePens: z.number().int().min(0).max(99).nullable().optional(),
  awayPens: z.number().int().min(0).max(99).nullable().optional(),
  screenshotUrl: z.string().max(300).nullable().optional(),
  force: z.boolean().optional(),
});

export async function matchRoutes(app: App) {
  app.get('/api/matches/:id', async (req): Promise<MatchDetailDTO> => {
    const user = await getUser(req);
    const m = await one<MatchRow>(pool, `${MATCH_SELECT} where m.id = $1`, [(req.params as any).id]);
    if (!m) throw notFound('Match introuvable');
    const comp = await loadCompetition(pool, m.competition_id);
    const access = await assertReadable(pool, comp, user);
    const parts = await q<ParticipantRow>(pool, 'select * from participants where id = any($1::uuid[])', [[m.home_id, m.away_id].filter(Boolean)]);
    const home = parts.find((p) => p.id === m.home_id) ?? null;
    const away = parts.find((p) => p.id === m.away_id) ?? null;

    // Face-à-face : toutes compétitions lisibles si les deux joueurs ont un compte, sinon cette compétition
    let history: MatchRow[] = [];
    if (home && away) {
      if (home.user_id && away.user_id) {
        history = await q<MatchRow>(
          pool,
          `${MATCH_SELECT}
           where m.status in ('played','forfeit')
             and ((hp.user_id = $1 and ap.user_id = $2) or (hp.user_id = $2 and ap.user_id = $1))
             and ${user ? readableBy('$3') : "c.visibility = 'public' and c.blocked_at is null"}
           order by m.scheduled_at desc`,
          user ? [home.user_id, away.user_id, user.id] : [home.user_id, away.user_id],
        );
      } else {
        history = await q<MatchRow>(
          pool,
          `${MATCH_SELECT} where m.status in ('played','forfeit') and ((m.home_id = $1 and m.away_id = $2) or (m.home_id = $2 and m.away_id = $1)) order by m.scheduled_at desc`,
          [home.id, away.id],
        );
      }
    }
    // ensembles d'identifiants participant par joueur (par compte si possible)
    const idsFor = async (p: ParticipantRow | null) => {
      if (!p) return new Set<string>();
      if (!p.user_id) return new Set([p.id]);
      const rows = await q<{ id: string }>(pool, 'select id from participants where user_id = $1', [p.user_id]);
      return new Set(rows.map((r) => r.id));
    };
    const h2h = home && away ? headToHead(await idsFor(home), await idsFor(away), history.map(toStandingMatch)) : null;

    // Match à élimination : décisif ? cumul de l'aller ?
    let isDecidingKoLeg = false;
    let aggregateBefore: MatchDetailDTO['aggregateBefore'] = null;
    if (m.phase_type === 'knockout') {
      const ph = await one<PhaseRow>(pool, 'select * from phases where id = $1', [m.phase_id]);
      const km = await q<MatchRow>(pool, "select * from matches where phase_id = $1 and status <> 'cancelled'", [m.phase_id]);
      const settings = toCompetition(comp).settings;
      if (ph?.settings.slots) {
        const state = computeBracket(ph.settings.slots, km.map(toKoMatch), bracketOptions(settings));
        const tie = allTies(state).find((t) => t.round === m.round && t.tie === m.tie);
        if (tie) {
          const legs = legsForRound(tie.round, state.roundsCount, bracketOptions(settings), tie.isThirdPlace);
          isDecidingKoLeg = m.leg === legs;
          if (legs === 2 && m.leg === 2) {
            const first = km.find((x) => x.round === m.round && x.tie === m.tie && x.leg === 1 && isFinished(x.status));
            if (first) {
              // du point de vue du match retour (domicile = extérieur de l'aller)
              aggregateBefore = { home: (first.away_score ?? 0) + (first.away_et ?? 0), away: (first.home_score ?? 0) + (first.home_et ?? 0) };
            }
          }
        }
      }
    }

    return {
      match: toMatch(m),
      competition: toCompetition(comp),
      home: home ? toParticipant(home, access.isOwner) : null,
      away: away ? toParticipant(away, access.isOwner) : null,
      headToHead: h2h,
      history: history.filter((h) => h.id !== m.id).slice(0, 10).map(toMatch),
      isOrganizer: access.isOwner,
      isDecidingKoLeg,
      aggregateBefore,
    };
  });

  /** enterResult(id, score) / correctResult(id, score) */
  app.post('/api/matches/:id/result', async (req) => {
    const u = await requirePinUser(req);
    const body = resultSchema.parse(req.body);
    await tx((c, after) => enterResult(c, (req.params as any).id, body, u, after));
    return { ok: true };
  });

  /** applyForfeit(id, type) */
  app.post('/api/matches/:id/forfeit', async (req) => {
    const u = await requirePinUser(req);
    const body = z.object({ type: z.enum(['home', 'away', 'double']), force: z.boolean().optional() }).parse(req.body);
    await tx((c, after) => applyForfeit(c, (req.params as any).id, body.type, u, !!body.force, after));
    return { ok: true };
  });

  /** rescheduleMatch(id, date) : accepté même en conflit, mais signalé. */
  app.post('/api/matches/:id/reschedule', async (req) => {
    const u = await requirePinUser(req);
    const body = z.object({ scheduledAt: z.string() }).parse(req.body);
    return tx((c, after) => rescheduleMatch(c, (req.params as any).id, body.scheduledAt, u, after));
  });

  app.get('/api/matches/:id/suggestions', async (req) => {
    await requirePinUser(req);
    return { slots: await suggestSlots(pool, (req.params as any).id) };
  });

  app.post('/api/matches/:id/undo', async (req) => {
    const u = await requirePinUser(req);
    const force = !!(req.body as any)?.force;
    return tx((c, after) => undoLast(c, { matchId: (req.params as any).id }, u, force, after));
  });
}
