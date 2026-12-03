import {
  allTies,
  bracketOptions,
  buildPlan,
  checkConflicts,
  competitionStats,
  computeBracket,
  computeStandings,
  gapOk,
  generateSlots,
  localDateKey,
  groupQualifiers,
  isFinished,
  isRealEntrant,
  newSeed,
  PlanError,
  readSettings,
  scheduleNew,
  slotsAvoidingSameGroup,
  buildSlots,
  tieMatches,
  validateKoResult,
  type BracketDTO,
  type CompetitionSettings,
  type KoMatch,
  type Plan,
  type ResultInput,
  type StandingsTableDTO,
} from '@efoot/engine';
import type { DbClient } from '../db';
import { one, pool, q, type Db } from '../db';
import { badRequest, forbidden, needsConfirmation, notFound } from '../errors';
import type { AuthUser } from '../auth';
import { notify, participantUserIds } from '../notify';
import { emitCompetition } from '../realtime';
import {
  matchSnapshot,
  MATCH_SELECT,
  toKoMatch,
  toStandingMatch,
  type CompRow,
  type MatchRow,
  type MatchSnapshot,
  type ParticipantRow,
  type PhaseRow,
} from './mappers';

type After = (cb: () => unknown) => void;

// ---------------------------------------------------------------- chargement / accès

export async function loadCompetition(db: Db, idOrSlug: string, forUpdate = false): Promise<CompRow> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrSlug);
  const row = await one<CompRow>(
    db,
    `select c.*, u.pseudo as organizer_pseudo from competitions c join users u on u.id = c.organizer_id
     where ${isUuid ? 'c.id = $1' : 'c.slug = $1'} ${forUpdate ? 'for update of c' : ''}`,
    [idOrSlug],
  );
  if (!row) throw notFound('Compétition introuvable');
  return row;
}

export interface Access {
  canRead: boolean;
  isOwner: boolean;
  participantId: string | null;
}

export async function getAccess(db: Db, comp: CompRow, user: AuthUser | null): Promise<Access> {
  // Compétition suspendue : lecture seule, et seulement pour l'administrateur
  if (comp.blocked_at) return { canRead: !!user?.isAdmin, isOwner: false, participantId: null };
  const isOwner = !!user && comp.organizer_id === user.id;
  let participantId: string | null = null;
  if (user) {
    const p = await one<{ id: string }>(db, 'select id from participants where competition_id = $1 and user_id = $2 limit 1', [comp.id, user.id]);
    participantId = p?.id ?? null;
  }
  const canRead = comp.visibility === 'public' || isOwner || (!!participantId && comp.status !== 'draft') || !!user?.isAdmin;
  return { canRead, isOwner, participantId };
}

export async function assertReadable(db: Db, comp: CompRow, user: AuthUser | null): Promise<Access> {
  const a = await getAccess(db, comp, user);
  if (!a.canRead) {
    if (comp.blocked_at) throw forbidden('Cette compétition a été suspendue par l’administrateur.', 'competition_blocked');
    throw user ? forbidden('Compétition privée') : notFound('Compétition introuvable ou privée');
  }
  return a;
}

/** Écriture : propriétaire + PIN déverrouillé (vérifié par requirePinUser en amont). */
export function assertOrganizer(comp: CompRow, user: AuthUser): void {
  if (comp.organizer_id !== user.id) throw forbidden();
  if (!user.pinOk) throw forbidden('Saisissez votre code organisateur', 'pin_required');
}

export async function audit(
  db: Db,
  competitionId: string | null,
  actorId: string | null,
  entity: string,
  entityId: string,
  action: string,
  before: unknown,
  after: unknown,
): Promise<void> {
  await db.query(
    'insert into audit_logs(competition_id, actor_id, entity, entity_id, action, before, after) values ($1,$2,$3,$4,$5,$6,$7)',
    [competitionId, actorId, entity, entityId, action, before === undefined ? null : JSON.stringify(before), after === undefined ? null : JSON.stringify(after)],
  );
}

export interface CompData {
  settings: CompetitionSettings;
  participants: ParticipantRow[];
  phases: PhaseRow[];
  matches: MatchRow[];
  adjustments: Record<string, number>;
}

export async function loadData(db: Db, comp: CompRow): Promise<CompData> {
  const [participants, phases, matches, adj] = await Promise.all([
    q<ParticipantRow>(db, 'select * from participants where competition_id = $1 order by position, created_at', [comp.id]),
    q<PhaseRow>(db, 'select * from phases where competition_id = $1 order by idx', [comp.id]),
    q<MatchRow>(db, `${MATCH_SELECT} where m.competition_id = $1 order by m.scheduled_at nulls last, m.round, m.tie, m.leg`, [comp.id]),
    q<{ participant_id: string; points: number }>(db, 'select participant_id, sum(points)::int as points from point_adjustments where competition_id = $1 group by participant_id', [comp.id]),
  ]);
  return {
    settings: readSettings(comp.settings),
    participants,
    phases,
    matches,
    adjustments: Object.fromEntries(adj.map((a) => [a.participant_id, a.points])),
  };
}

// ---------------------------------------------------------------- classements / tableaux

export function standingsFor(comp: CompRow, data: CompData): StandingsTableDTO[] {
  const out: StandingsTableDTO[] = [];
  const seed = comp.draw_seed ?? comp.id;
  for (const ph of data.phases) {
    if (ph.type === 'knockout') continue;
    const pm = data.matches.filter((m) => m.phase_id === ph.id && m.status !== 'cancelled').map(toStandingMatch);
    const next = data.phases.find((p) => p.idx === ph.idx + 1);
    if (ph.type === 'groups') {
      for (const g of (ph.settings.groups ?? []) as { label: string; members: string[] }[]) {
        out.push({
          phaseId: ph.id,
          phaseIdx: ph.idx,
          phaseType: ph.type,
          groupLabel: g.label,
          qualifiers: ph.settings.qualifiersPerGroup ?? 0,
          rows: computeStandings(g.members, pm, data.settings, { adjustments: data.adjustments, seed }),
        });
      }
    } else {
      const ids = data.participants.map((p) => p.id);
      out.push({
        phaseId: ph.id,
        phaseIdx: ph.idx,
        phaseType: ph.type,
        groupLabel: null,
        qualifiers: next ? (next.settings.qualifiers ?? 0) : 1,
        rows: computeStandings(ids, pm, data.settings, { adjustments: data.adjustments, seed }),
      });
    }
  }
  return out;
}

export function bracketsFor(data: CompData): BracketDTO[] {
  return data.phases
    .filter((p) => p.type === 'knockout')
    .map((ph) => {
      const slots = ph.settings.slots as (string | null)[] | null | undefined;
      const km = data.matches.filter((m) => m.phase_id === ph.id && m.status !== 'cancelled').map(toKoMatch);
      return { phaseId: ph.id, phaseIdx: ph.idx, state: slots ? computeBracket(slots, km, bracketOptions(data.settings)) : null };
    });
}

/** Tableau final attendu à partir de la phase précédente terminée. */
function expectedSlots(comp: CompRow, data: CompData, prev: PhaseRow, ko: PhaseRow): (string | null)[] | null {
  if (prev.status !== 'done') return null;
  const pm = data.matches.filter((m) => m.phase_id === prev.id && m.status !== 'cancelled').map(toStandingMatch);
  const seed = comp.draw_seed ?? comp.id;
  if (prev.type === 'groups') {
    const q = groupQualifiers(prev.settings.groups ?? [], pm, data.settings, ko.settings.qualifiersPerGroup ?? 2, { adjustments: data.adjustments, seed });
    return slotsAvoidingSameGroup(q);
  }
  if (prev.type === 'league') {
    const rows = computeStandings(data.participants.map((p) => p.id), pm, data.settings, { adjustments: data.adjustments, seed });
    return buildSlots(rows.slice(0, ko.settings.qualifiers ?? 4).map((r) => r.participantId));
  }
  return null;
}

// ---------------------------------------------------------------- synchronisation des phases

interface SyncResult {
  created: string[];
}

/**
 * Fait avancer la compétition après un changement de résultat :
 * fin de phase, qualifiés, tours suivants du tableau, programmation.
 * Un changement qui invaliderait des matchs déjà joués exige `force`.
 */
export async function syncCompetition(c: DbClient, comp: CompRow, force: boolean): Promise<SyncResult> {
  const created: string[] = [];
  for (let iter = 0; iter < 12; iter++) {
    const data = await loadData(c, comp);
    let changed = false;

    for (const ph of data.phases) {
      const pm = data.matches.filter((m) => m.phase_id === ph.id);
      const prev = data.phases.find((p) => p.idx === ph.idx - 1);

      if (ph.type !== 'knockout') {
        const allDone = pm.length > 0 && pm.every((m) => isFinished(m.status) || m.status === 'cancelled');
        if (allDone && ph.status === 'active') {
          await c.query("update phases set status = 'done' where id = $1", [ph.id]);
          changed = true;
        } else if (!allDone && ph.status === 'done') {
          await c.query("update phases set status = 'active' where id = $1", [ph.id]);
          changed = true;
        }
        if (changed) break;
        continue;
      }

      // Phase finale dépendant d'une phase précédente
      if (prev) {
        const exp = expectedSlots(comp, data, prev, ph);
        const cur = (ph.settings.slots ?? null) as (string | null)[] | null;
        if (JSON.stringify(exp) !== JSON.stringify(cur)) {
          if (pm.some((m) => isFinished(m.status)) && !force) {
            throw needsConfirmation('Ce changement modifie les qualifiés alors que la phase finale a déjà commencé. Ses résultats seront effacés.');
          }
          if (pm.length) await c.query('delete from matches where phase_id = $1', [ph.id]);
          await c.query('update phases set settings = settings || $2::jsonb, status = $3 where id = $1', [
            ph.id,
            JSON.stringify({ slots: exp }),
            exp ? 'active' : 'pending',
          ]);
          changed = true;
          break;
        }
      }
      if (ph.status === 'pending') continue;
      const slots = ph.settings.slots as (string | null)[] | null;
      if (!slots) continue;

      const km = pm.filter((m) => m.status !== 'cancelled').map(toKoMatch);
      const state = computeBracket(slots, km, bracketOptions(data.settings));
      const toCreate: ReturnType<typeof tieMatches> = [];
      for (const t of allTies(state)) {
        const existing = pm.filter((m) => m.round === t.round && m.tie === t.tie);
        const real = isRealEntrant(t.a) && isRealEntrant(t.b);
        if (existing.length) {
          const mismatch =
            !real ||
            existing.some((m) => !((m.home_id === t.a && m.away_id === t.b) || (m.home_id === t.b && m.away_id === t.a)));
          if (mismatch) {
            if (existing.some((m) => isFinished(m.status)) && !force) {
              throw needsConfirmation('Ce changement modifie un tour suivant déjà joué. Les résultats de ce tour seront effacés.');
            }
            await c.query('delete from matches where id = any($1::uuid[])', [existing.map((m) => m.id)]);
            changed = true;
          }
        } else if (real) {
          toCreate.push(
            ...tieMatches(ph.idx, t.round, state.roundsCount, t.tie, t.a as string, t.b as string, t.legs, t.isThirdPlace),
          );
        }
      }
      if (changed) break;

      if (toCreate.length) {
        const times = scheduleNew(
          toCreate.map((m) => ({ key: m.key, homeId: m.homeId, awayId: m.awayId })),
          data.matches.map((m) => ({ homeId: m.home_id, awayId: m.away_id, scheduledAt: m.scheduled_at, status: m.status })),
          data.settings,
          Date.now(),
        );
        const statusOf = new Map(data.participants.map((p) => [p.id, p.status]));
        for (const m of toCreate) {
          const t = times.get(m.key);
          // Joueur retiré : forfait direct
          const hw = statusOf.get(m.homeId) === 'withdrawn';
          const aw = statusOf.get(m.awayId) === 'withdrawn';
          const ff = hw && aw ? 'double' : hw ? 'home' : aw ? 'away' : null;
          const fs = data.settings.forfeitScore;
          const row = await one<{ id: string }>(
            c,
            `insert into matches(competition_id, phase_id, round, round_name, tie, leg, home_id, away_id, scheduled_at, status, forfeit_type, home_score, away_score)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
            [
              comp.id,
              ph.id,
              m.round,
              m.roundName,
              m.tie,
              m.leg,
              m.homeId,
              m.awayId,
              t !== undefined ? new Date(t).toISOString() : null,
              ff ? 'forfeit' : 'scheduled',
              ff,
              ff === 'double' ? 0 : ff === 'home' ? fs.loser : ff === 'away' ? fs.winner : null,
              ff === 'double' ? 0 : ff === 'home' ? fs.winner : ff === 'away' ? fs.loser : null,
            ],
          );
          created.push(row!.id);
        }
        changed = true;
        break;
      }

      const shouldBe = state.finished ? 'done' : 'active';
      if (ph.status !== shouldBe) {
        await c.query('update phases set status = $2 where id = $1', [ph.id, shouldBe]);
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  return { created };
}

/** Notifications pour les matchs créés automatiquement (tour suivant). */
async function notifyCreated(c: Db, comp: CompRow, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const rows = await q<MatchRow & { home_user: string | null; away_user: string | null }>(
    c,
    `select m.*, hp.display_name as home_name, ap.display_name as away_name, hp.user_id as home_user, ap.user_id as away_user
     from matches m left join participants hp on hp.id = m.home_id left join participants ap on ap.id = m.away_id
     where m.id = any($1::uuid[]) and m.leg = 1`,
    [ids],
  );
  for (const m of rows) {
    await notify([m.home_user, m.away_user], {
      type: 'next_round',
      title: `${comp.name} : ${m.round_name ?? 'prochain tour'}`,
      body: `${m.home_name} – ${m.away_name}${m.scheduled_at ? ` · ${fmtDate(m.scheduled_at, comp)}` : ''}`,
      url: `/m/${m.id}`,
    });
  }
}

export function fmtDate(iso: string, comp: CompRow): string {
  const s = readSettings(comp.settings);
  return new Intl.DateTimeFormat('fr-FR', { timeZone: s.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

// ---------------------------------------------------------------- tirage

export async function generateDraw(c: DbClient, comp: CompRow, seedInput?: string): Promise<Plan> {
  if (comp.status !== 'draft') throw badRequest('Le tirage est déjà publié : il ne peut plus être refait.');
  const participants = await q<ParticipantRow>(c, 'select * from participants where competition_id = $1 order by position, created_at', [comp.id]);
  const settings = readSettings(comp.settings);
  const seed = seedInput?.trim() || newSeed();
  let plan: Plan;
  try {
    plan = buildPlan(comp.format, participants.map((p) => ({ id: p.id, seed: p.seed })), settings, seed, Date.now());
  } catch (e) {
    if (e instanceof PlanError) throw badRequest(e.message);
    throw e;
  }
  await c.query('update competitions set draw_preview = $2 where id = $1', [comp.id, JSON.stringify(plan)]);
  return plan;
}

export async function publishDraw(c: DbClient, comp: CompRow, user: AuthUser, after: After): Promise<void> {
  if (comp.status !== 'draft') throw badRequest('Déjà publié.');
  const plan = comp.draw_preview as Plan | null;
  if (!plan) throw badRequest('Générez d’abord le tirage.');
  const participants = await q<ParticipantRow>(c, 'select * from participants where competition_id = $1', [comp.id]);
  const ids = new Set(participants.map((p) => p.id));
  if (ids.size !== plan.participantIds.length || plan.participantIds.some((id) => !ids.has(id))) {
    throw badRequest('Les participants ont changé depuis le tirage : relancez le tirage.');
  }
  if (participants.some((p) => p.phone) && !comp.consent) {
    throw badRequest('Confirmez avoir l’accord des joueurs pour enregistrer leur numéro.');
  }
  if (plan.unscheduledCount > 0) {
    throw badRequest('Certains matchs n’ont pas de créneau : élargissez les horaires puis relancez le tirage.');
  }
  const phaseIds = new Map<number, string>();
  for (const ph of plan.phases) {
    const row = await one<{ id: string }>(c, 'insert into phases(competition_id, idx, type, status, settings) values ($1,$2,$3,$4,$5) returning id', [
      comp.id,
      ph.idx,
      ph.type,
      ph.status,
      JSON.stringify(ph.settings),
    ]);
    phaseIds.set(ph.idx, row!.id);
  }
  for (const m of plan.matches) {
    await c.query(
      `insert into matches(competition_id, phase_id, group_label, round, round_name, tie, leg, home_id, away_id, scheduled_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [comp.id, phaseIds.get(m.phaseIdx), m.groupLabel, m.round, m.roundName, m.tie, m.leg, m.homeId, m.awayId, m.scheduledAt],
    );
  }
  await c.query("update competitions set status = 'published', published_at = now(), draw_seed = $2, draw_preview = null where id = $1", [comp.id, plan.seed]);
  await audit(c, comp.id, user.id, 'competition', comp.id, 'publish', null, { seed: plan.seed, matches: plan.matches.length });
  const res = await syncCompetition(c, { ...comp, status: 'published', draw_seed: plan.seed }, false);
  after(async () => {
    const users = await participantUserIds(comp.id);
    await notify(users, {
      type: 'draw_published',
      title: `Tirage publié : ${comp.name}`,
      body: 'Ton calendrier est disponible.',
      url: `/c/${comp.slug}`,
    });
    await notifyCreated(pool, comp, res.created);
    await emitCompetition(comp.id, 'published');
  });
}

// ---------------------------------------------------------------- résultats

async function loadMatchForWrite(c: DbClient, matchId: string, user: AuthUser | null) {
  const m = await one<MatchRow>(c, `${MATCH_SELECT} where m.id = $1`, [matchId]);
  if (!m) throw notFound('Match introuvable');
  const comp = await loadCompetition(c, m.competition_id, true);
  if (user) assertOrganizer(comp, user);
  if (comp.status !== 'published') throw badRequest('La compétition n’est pas en cours.');
  return { m, comp };
}

function koTieFor(data: CompData, m: MatchRow) {
  const ph = data.phases.find((p) => p.id === m.phase_id);
  if (!ph || ph.type !== 'knockout' || !ph.settings.slots) return null;
  const km = data.matches.filter((x) => x.phase_id === ph.id && x.status !== 'cancelled').map(toKoMatch);
  const state = computeBracket(ph.settings.slots, km, bracketOptions(data.settings));
  return allTies(state).find((t) => t.round === m.round && t.tie === m.tie) ?? null;
}

const nonNeg = (n: number | null | undefined, label: string) => {
  if (n === null || n === undefined) return null;
  if (!Number.isInteger(n) || n < 0 || n > 99) throw badRequest(`${label} invalide`);
  return n;
};

export async function enterResult(c: DbClient, matchId: string, input: ResultInput, user: AuthUser, after: After) {
  const { m, comp } = await loadMatchForWrite(c, matchId, user);
  if (!m.home_id || !m.away_id) throw badRequest('Les deux joueurs ne sont pas encore connus.');
  if (m.status === 'cancelled') throw badRequest('Match annulé.');
  const hs = nonNeg(input.homeScore, 'Score')!;
  const as = nonNeg(input.awayScore, 'Score')!;
  if (hs === null || as === null) throw badRequest('Score manquant');
  const data = await loadData(c, comp);
  const isKo = m.phase_type === 'knockout';
  const candidate: KoMatch = {
    round: m.round,
    tie: m.tie ?? 0,
    leg: m.leg,
    homeId: m.home_id,
    awayId: m.away_id,
    status: 'played',
    homeScore: hs,
    awayScore: as,
    homeEt: isKo ? nonNeg(input.homeEt, 'Prolongations') : null,
    awayEt: isKo ? nonNeg(input.awayEt, 'Prolongations') : null,
    homePens: isKo ? nonNeg(input.homePens, 'Tirs au but') : null,
    awayPens: isKo ? nonNeg(input.awayPens, 'Tirs au but') : null,
    forfeitType: null,
  };
  if ((candidate.homeEt === null) !== (candidate.awayEt === null)) throw badRequest('Prolongations : saisissez les deux scores.');
  if ((candidate.homePens === null) !== (candidate.awayPens === null)) throw badRequest('Tirs au but : saisissez les deux scores.');
  if (isKo) {
    const tie = koTieFor(data, m);
    if (tie) {
      const err = validateKoResult(tie, candidate, data.settings.extraTime);
      if (err) throw badRequest(err, 'invalid_ko_result');
    }
  }
  const before = matchSnapshot(m);
  const updated = await one<MatchRow>(
    c,
    `update matches set status = 'played', home_score = $2, away_score = $3, home_et = $4, away_et = $5,
       home_pens = $6, away_pens = $7, forfeit_type = null,
       screenshot_url = coalesce($8, screenshot_url), entered_by = $9, entered_at = now(), updated_at = now()
     where id = $1 returning *`,
    [m.id, hs, as, candidate.homeEt, candidate.awayEt, candidate.homePens, candidate.awayPens, input.screenshotUrl ?? null, user.id],
  );
  await audit(c, comp.id, user.id, 'match', m.id, before.status === 'played' || before.status === 'forfeit' ? 'correct_result' : 'result', before, matchSnapshot(updated!));
  await afterResultChange(c, comp, m, !!input.force, after, `${m.home_name} ${hs}–${as} ${m.away_name}`);
}

export async function applyForfeit(
  c: DbClient,
  matchId: string,
  type: 'home' | 'away' | 'double',
  user: AuthUser | null,
  force: boolean,
  after: After,
) {
  const { m, comp } = await loadMatchForWrite(c, matchId, user);
  if (!m.home_id || !m.away_id) throw badRequest('Les deux joueurs ne sont pas encore connus.');
  const s = readSettings(comp.settings);
  const hs = type === 'double' ? 0 : type === 'home' ? s.forfeitScore.loser : s.forfeitScore.winner;
  const as = type === 'double' ? 0 : type === 'home' ? s.forfeitScore.winner : s.forfeitScore.loser;
  const before = matchSnapshot(m);
  const updated = await one<MatchRow>(
    c,
    `update matches set status = 'forfeit', forfeit_type = $2, home_score = $3, away_score = $4,
       home_et = null, away_et = null, home_pens = null, away_pens = null,
       entered_by = $5, entered_at = now(), updated_at = now() where id = $1 returning *`,
    [m.id, type, hs, as, user?.id ?? null],
  );
  await audit(c, comp.id, user?.id ?? null, 'match', m.id, user ? 'forfeit' : 'auto_forfeit', before, matchSnapshot(updated!));
  const label = type === 'double' ? 'double forfait' : `forfait de ${type === 'home' ? m.home_name : m.away_name}`;
  await afterResultChange(c, comp, m, force, after, `${m.home_name} – ${m.away_name} : ${label}`);
}

async function afterResultChange(c: DbClient, comp: CompRow, m: MatchRow, force: boolean, after: After, summary: string) {
  const res = await syncCompetition(c, comp, force);
  // Qualification / élimination
  const data = await loadData(c, comp);
  const tie = m.phase_type === 'knockout' ? koTieFor(data, m) : null;
  const userOf = new Map(data.participants.map((p) => [p.id, p.user_id]));
  after(async () => {
    await notify([userOf.get(m.home_id!), userOf.get(m.away_id!)], {
      type: 'result',
      title: `Résultat enregistré · ${comp.name}`,
      body: summary,
      url: `/m/${m.id}`,
    });
    if (tie?.decided && isRealEntrant(tie.winner)) {
      const ph = data.phases.find((p) => p.id === m.phase_id);
      const roundsCount = Math.log2(((ph?.settings.slots as unknown[]) ?? [0, 0]).length);
      const isFinal = !tie.isThirdPlace && tie.round === roundsCount - 1;
      await notify([userOf.get(tie.winner)], {
        type: 'qualified',
        title: isFinal ? `🏆 Champion : ${comp.name} !` : `Qualifié · ${comp.name}`,
        body: isFinal ? 'Bravo, tu remportes la compétition.' : 'Tu passes au tour suivant.',
        url: `/c/${comp.slug}`,
      });
      if (isRealEntrant(tie.loser)) {
        await notify([userOf.get(tie.loser)], { type: 'eliminated', title: `Éliminé · ${comp.name}`, body: 'Merci pour ta participation.', url: `/c/${comp.slug}` });
      }
    }
    await notifyCreated(pool, comp, res.created);
    await emitCompetition(comp.id, 'result');
  });
}

export async function undoLast(c: DbClient, compIdOrMatch: { competitionId?: string; matchId?: string }, user: AuthUser, force: boolean, after: After) {
  const entry = await one<{ id: number; entity_id: string; before: MatchSnapshot; competition_id: string; action: string }>(
    c,
    compIdOrMatch.matchId
      ? "select * from audit_logs where entity = 'match' and entity_id = $1 and action <> 'undo' order by id desc limit 1"
      : "select * from audit_logs where entity = 'match' and competition_id = $1 and action <> 'undo' order by id desc limit 1",
    [compIdOrMatch.matchId ?? compIdOrMatch.competitionId],
  );
  if (!entry?.before) throw badRequest('Aucune modification à annuler.');
  const { m, comp } = await loadMatchForWrite(c, entry.entity_id, user);
  const b = entry.before;
  const current = matchSnapshot(m);
  const updated = await one<MatchRow>(
    c,
    `update matches set status = $2, scheduled_at = $3, home_score = $4, away_score = $5, home_et = $6, away_et = $7,
       home_pens = $8, away_pens = $9, forfeit_type = $10, screenshot_url = $11, conflict = $12, conflict_notes = $13, updated_at = now()
     where id = $1 returning *`,
    [m.id, b.status, b.scheduled_at, b.home_score, b.away_score, b.home_et, b.away_et, b.home_pens, b.away_pens, b.forfeit_type, b.screenshot_url, b.conflict ?? false, b.conflict_notes ?? []],
  );
  await audit(c, comp.id, user.id, 'match', m.id, 'undo', current, matchSnapshot(updated!));
  // supprime la trace « annulée » de la pile en la marquant via une entrée « undo » ; l'entrée d'origine reste (journal en ajout seul)
  await c.query("update audit_logs set action = action || ':undone' where id = $1", [entry.id]);
  await syncCompetition(c, comp, force);
  after(() => emitCompetition(comp.id, 'undo'));
  return { matchId: m.id };
}

// ---------------------------------------------------------------- programmation manuelle

export async function rescheduleMatch(c: DbClient, matchId: string, at: string, user: AuthUser, after: After) {
  const { m, comp } = await loadMatchForWrite(c, matchId, user);
  if (isFinished(m.status)) throw badRequest('Match déjà joué.');
  const t = Date.parse(at);
  if (Number.isNaN(t)) throw badRequest('Date invalide');
  const data = await loadData(c, comp);
  const others = (pid: string | null) =>
    data.matches
      .filter((x) => x.id !== m.id && x.scheduled_at && x.status !== 'cancelled' && pid && (x.home_id === pid || x.away_id === pid))
      .map((x) => Date.parse(x.scheduled_at!));
  const players = [
    m.home_id ? { id: m.home_id, name: m.home_name ?? '?', otherStarts: others(m.home_id) } : null,
    m.away_id ? { id: m.away_id, name: m.away_name ?? '?', otherStarts: others(m.away_id) } : null,
  ].filter((x): x is NonNullable<typeof x> => !!x);
  const conflicts = checkConflicts({ at: t, players, settings: data.settings });
  const before = matchSnapshot(m);
  const status = t > Date.now() ? 'scheduled' : m.status === 'postponed' ? 'scheduled' : m.status;
  const updated = await one<MatchRow>(
    c,
    `update matches set scheduled_at = $2, status = $3, conflict = $4, conflict_notes = $5,
       reminded_day = false, reminded_hour = false, alerted_awaiting = false, alerted_timeout = false, updated_at = now()
     where id = $1 returning *`,
    [m.id, new Date(t).toISOString(), status, conflicts.length > 0, conflicts],
  );
  await audit(c, comp.id, user.id, 'match', m.id, 'reschedule', before, matchSnapshot(updated!));
  const userOf = new Map(data.participants.map((p) => [p.id, p.user_id]));
  after(async () => {
    await notify([userOf.get(m.home_id ?? ''), userOf.get(m.away_id ?? '')], {
      type: 'reschedule',
      title: `Changement d’horaire · ${comp.name}`,
      body: `${m.home_name} – ${m.away_name} : ${fmtDate(new Date(t).toISOString(), comp)}`,
      url: `/m/${m.id}`,
    });
    await emitCompetition(comp.id, 'reschedule');
  });
  return { conflicts };
}

/** Prochains créneaux libres (intervalle, maximum par jour, simultanéité) pour reprogrammer un match. */
export async function suggestSlots(db: Db, matchId: string, count = 4): Promise<string[]> {
  const m = await one<MatchRow>(db, 'select * from matches where id = $1', [matchId]);
  if (!m || !m.home_id || !m.away_id) return [];
  const comp = await loadCompetition(db, m.competition_id);
  const data = await loadData(db, comp);
  const s = data.settings;
  const others = data.matches.filter((x) => x.id !== m.id && x.scheduled_at && x.status !== 'cancelled');
  const startsOf = (pid: string) => others.filter((x) => x.home_id === pid || x.away_id === pid).map((x) => Date.parse(x.scheduled_at!));
  const home = startsOf(m.home_id);
  const away = startsOf(m.away_id);
  const occupied = new Map<number, number>();
  for (const x of others) occupied.set(Date.parse(x.scheduled_at!), (occupied.get(Date.parse(x.scheduled_at!)) ?? 0) + 1);
  const out: string[] = [];
  for (const t of generateSlots(s, Date.now() + 30 * 60_000, 60)) {
    if (s.maxConcurrent > 0 && (occupied.get(t) ?? 0) >= s.maxConcurrent) continue;
    const day = localDateKey(t, s.timezone);
    const ok = [home, away].every(
      (starts) => starts.every((x) => gapOk(x, t, s)) && starts.filter((x) => localDateKey(x, s.timezone) === day).length < s.maxPerDay,
    );
    if (!ok) continue;
    out.push(new Date(t).toISOString());
    if (out.length >= count) break;
  }
  return out;
}

// ---------------------------------------------------------------- participants en cours de compétition

export async function withdrawParticipant(c: DbClient, comp: CompRow, participantId: string, user: AuthUser, force: boolean, after: After) {
  const p = await one<ParticipantRow>(c, 'select * from participants where id = $1 and competition_id = $2', [participantId, comp.id]);
  if (!p) throw notFound('Participant introuvable');
  if (p.status === 'withdrawn') throw badRequest('Déjà retiré.');
  const data = await loadData(c, comp);
  const mine = data.matches.filter((m) => (m.home_id === p.id || m.away_id === p.id) && m.status !== 'cancelled');
  const roundRobinMatches = mine.filter((m) => m.phase_type !== 'knockout');
  const playedRR = roundRobinMatches.filter((m) => isFinished(m.status)).length;
  const voidAll = data.settings.withdrawalPolicy === 'void_if_under_half' && roundRobinMatches.length > 0 && playedRR < roundRobinMatches.length / 2;
  await c.query("update participants set status = 'withdrawn' where id = $1", [p.id]);
  const fs = data.settings.forfeitScore;
  if (voidAll) {
    await c.query("update matches set status = 'cancelled', updated_at = now() where id = any($1::uuid[]) and phase_id in (select id from phases where type <> 'knockout')", [
      roundRobinMatches.map((m) => m.id),
    ]);
  }
  for (const m of mine) {
    if (isFinished(m.status) || (voidAll && m.phase_type !== 'knockout')) continue;
    const home = m.home_id === p.id;
    await c.query(
      `update matches set status = 'forfeit', forfeit_type = $2, home_score = $3, away_score = $4, entered_by = $5, entered_at = now(), updated_at = now() where id = $1`,
      [m.id, home ? 'home' : 'away', home ? fs.loser : fs.winner, home ? fs.winner : fs.loser, user.id],
    );
  }
  await audit(c, comp.id, user.id, 'participant', p.id, 'withdraw', { status: p.status }, { status: 'withdrawn', voidAll });
  await syncCompetition(c, comp, force);
  after(() => emitCompetition(comp.id, 'withdraw'));
  return { voided: voidAll };
}

// ---------------------------------------------------------------- clôture

export async function closeCompetition(c: DbClient, comp: CompRow, user: AuthUser, force: boolean, after: After) {
  if (comp.status !== 'published') throw badRequest('La compétition n’est pas en cours.');
  const data = await loadData(c, comp);
  const allDone = data.phases.every((p) => p.status === 'done');
  if (!allDone && !force) throw needsConfirmation('Des matchs restent à jouer. Clôturer quand même ?');
  const awards: { pid: string; type: string; label: string }[] = [];
  const last = data.phases[data.phases.length - 1];
  if (last?.type === 'knockout') {
    const b = bracketsFor(data).find((x) => x.phaseId === last.id)?.state;
    if (b && isRealEntrant(b.champion)) awards.push({ pid: b.champion, type: 'champion', label: 'Champion' });
    if (b && isRealEntrant(b.runnerUp)) awards.push({ pid: b.runnerUp, type: 'runner_up', label: 'Finaliste' });
    if (b && isRealEntrant(b.third)) awards.push({ pid: b.third, type: 'third', label: '3e place' });
  } else if (last) {
    const table = standingsFor(comp, data).find((t) => t.phaseId === last.id);
    const rows = table?.rows ?? [];
    if (rows[0]) awards.push({ pid: rows[0].participantId, type: 'champion', label: 'Champion' });
    if (rows[1]) awards.push({ pid: rows[1].participantId, type: 'runner_up', label: 'Vice-champion' });
    if (rows[2]) awards.push({ pid: rows[2].participantId, type: 'third', label: '3e place' });
  }
  const st = competitionStats(
    data.participants.map((p) => p.id),
    data.matches.filter((m) => m.status !== 'cancelled').map(toStandingMatch),
  );
  if (st.bestAttack) awards.push({ pid: st.bestAttack.participantId, type: 'best_attack', label: `Meilleure attaque (${st.bestAttack.gf} buts)` });
  if (st.bestDefense) awards.push({ pid: st.bestDefense.participantId, type: 'best_defense', label: `Meilleure défense (${st.bestDefense.ga} buts encaissés)` });
  await c.query('delete from awards where competition_id = $1', [comp.id]);
  for (const a of awards) {
    await c.query('insert into awards(competition_id, participant_id, type, label) values ($1,$2,$3,$4)', [comp.id, a.pid, a.type, a.label]);
  }
  await c.query("update competitions set status = 'finished', finished_at = now() where id = $1", [comp.id]);
  await audit(c, comp.id, user.id, 'competition', comp.id, 'close', null, { awards });
  const champ = awards.find((a) => a.type === 'champion');
  const champName = champ ? data.participants.find((p) => p.id === champ.pid)?.display_name : null;
  after(async () => {
    await notify(await participantUserIds(comp.id), {
      type: 'closed',
      title: `${comp.name} est terminée`,
      body: champName ? `🏆 Champion : ${champName}` : 'Consultez le palmarès.',
      url: `/c/${comp.slug}`,
    });
    await emitCompetition(comp.id, 'closed');
  });
}
