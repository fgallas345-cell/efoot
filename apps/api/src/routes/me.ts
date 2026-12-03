import type { App } from '../http';
import { z } from 'zod';
import { playerStats, type DashboardDTO, type HomeDTO, type UserStatsDTO } from '@efoot/engine';
import { requireUser } from '../auth';
import { one, pool, q } from '../db';
import { notFound } from '../errors';
import { loadData, standingsFor } from '../services/competition';
import { MATCH_SELECT, readableBy, toCompetition, toMatch, toStandingMatch, type CompRow, type MatchRow } from '../services/mappers';

export async function meRoutes(app: App) {
  /** Accueil participant : prochain match, derniers résultats, positions. */
  app.get('/api/me/home', async (req): Promise<HomeDTO> => {
    const u = await requireUser(req);
    const mine = `(hp.user_id = $1 or ap.user_id = $1) and c.status in ('published','finished') and m.status <> 'cancelled' and c.blocked_at is null`;
    const [upcoming, recent] = await Promise.all([
      q<MatchRow>(
        pool,
        `${MATCH_SELECT} where ${mine} and m.status in ('scheduled','awaiting_result','postponed') and m.scheduled_at > now() - interval '3 hours'
         order by m.scheduled_at limit 6`,
        [u.id],
      ),
      q<MatchRow>(pool, `${MATCH_SELECT} where ${mine} and m.status in ('played','forfeit') order by m.scheduled_at desc limit 5`, [u.id]),
    ]);
    const comps = await q<CompRow & { pid: string }>(
      pool,
      `select c.*, p.id as pid from competitions c join participants p on p.competition_id = c.id and p.user_id = $1 where c.status = 'published' and c.blocked_at is null`,
      [u.id],
    );
    const positions: HomeDTO['positions'] = [];
    for (const c of comps) {
      const data = await loadData(pool, c);
      const tables = standingsFor(c, data).filter((t) => t.rows.some((r) => r.participantId === c.pid));
      const t = tables.sort((a, b) => b.phaseIdx - a.phaseIdx)[0];
      if (!t) continue;
      const row = t.rows.find((r) => r.participantId === c.pid)!;
      positions.push({ competitionId: c.slug, competitionName: c.name, rank: row.rank, of: t.rows.length, points: row.points, groupLabel: t.groupLabel });
    }
    return { nextMatch: upcoming[0] ? toMatch(upcoming[0]) : null, upcoming: upcoming.map(toMatch), recent: recent.map(toMatch), positions };
  });

  /** Mon calendrier : tous mes matchs, toutes compétitions confondues. */
  app.get('/api/me/matches', async (req) => {
    const u = await requireUser(req);
    const rows = await q<MatchRow>(
      pool,
      `${MATCH_SELECT} where (hp.user_id = $1 or ap.user_id = $1) and c.status in ('published','finished') and m.status <> 'cancelled' and c.blocked_at is null
       order by m.scheduled_at nulls last`,
      [u.id],
    );
    return rows.map(toMatch);
  });

  /** Tableau de bord organisateur. */
  app.get('/api/organizer/dashboard', async (req): Promise<DashboardDTO> => {
    const u = await requireUser(req);
    const org = `c.organizer_id = $1 and c.status = 'published' and m.home_id is not null and m.away_id is not null and c.blocked_at is null`;
    const [today, toEnter, conflicts, comps] = await Promise.all([
      q<MatchRow>(pool, `${MATCH_SELECT} where ${org} and m.scheduled_at between now() - interval '6 hours' and now() + interval '24 hours' order by m.scheduled_at`, [u.id]),
      q<MatchRow>(pool, `${MATCH_SELECT} where ${org} and m.status in ('scheduled','awaiting_result','postponed') and m.scheduled_at < now() order by m.scheduled_at`, [u.id]),
      q<MatchRow>(pool, `${MATCH_SELECT} where ${org} and m.conflict and m.status not in ('played','forfeit','cancelled') order by m.scheduled_at`, [u.id]),
      q<CompRow>(
        pool,
        `select c.*, (select count(*)::int from participants p where p.competition_id = c.id) as participants_count
         from competitions c where c.organizer_id = $1 order by case c.status when 'published' then 0 when 'draft' then 1 else 2 end, c.created_at desc`,
        [u.id],
      ),
    ]);
    return {
      today: today.map(toMatch),
      toEnter: toEnter.map(toMatch),
      conflicts: conflicts.map(toMatch),
      competitions: comps.map((c) => ({ ...toCompetition(c), isOrganizer: true })),
    };
  });

  /** Profil et statistiques d'un joueur (moi ou un autre), sur les compétitions que je peux voir. */
  app.get('/api/users/:id/stats', async (req): Promise<UserStatsDTO> => {
    const viewer = await requireUser(req);
    const id = (req.params as any).id === 'me' ? viewer.id : z.string().uuid().parse((req.params as any).id);
    const user = await one<{ id: string; pseudo: string }>(pool, 'select id, pseudo from users where id = $1', [id]);
    if (!user) throw notFound('Joueur introuvable');
    const parts = await q<{ id: string; competition_id: string }>(
      pool,
      `select p.id, p.competition_id from participants p join competitions c on c.id = p.competition_id
       where p.user_id = $1 and c.status <> 'draft' and ${readableBy('$2')}`,
      [id, viewer.id],
    );
    const ids = parts.map((p) => p.id);
    const matches = await q<MatchRow>(
      pool,
      `select * from matches where (home_id = any($1::uuid[]) or away_id = any($1::uuid[])) and status in ('played','forfeit')`,
      [ids],
    );
    const awards = await q<any>(
      pool,
      `select a.*, c.name as competition_name, c.slug, c.season from awards a join competitions c on c.id = a.competition_id
       where a.participant_id = any($1::uuid[]) and a.type in ('champion','runner_up','third') order by c.finished_at desc`,
      [ids],
    );
    return {
      user,
      stats: playerStats(new Set(ids), matches.map(toStandingMatch)),
      awards: awards.map((a) => ({ participantId: a.participant_id, type: a.type, label: a.label, competitionId: a.slug, competitionName: a.competition_name, season: a.season })),
      competitions: new Set(parts.map((p) => p.competition_id)).size,
    };
  });
}
