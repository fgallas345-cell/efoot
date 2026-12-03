import {
  readSettings,
  type CompetitionDTO,
  type KoMatch,
  type MatchDTO,
  type ParticipantDTO,
  type PhaseDTO,
  type StandingMatch,
} from '@efoot/engine';

export interface CompRow {
  id: string;
  organizer_id: string;
  organizer_pseudo?: string;
  name: string;
  slug: string;
  season: string | null;
  logo_url: string | null;
  format: CompetitionDTO['format'];
  visibility: CompetitionDTO['visibility'];
  status: CompetitionDTO['status'];
  settings: unknown;
  consent: boolean;
  draw_seed: string | null;
  draw_preview: any;
  created_at: string;
  published_at: string | null;
  finished_at: string | null;
  participants_count?: number;
  blocked_at?: string | null;
  blocked_reason?: string | null;
}

export interface ParticipantRow {
  id: string;
  competition_id: string;
  user_id: string | null;
  display_name: string;
  phone: string | null;
  seed: number | null;
  status: ParticipantDTO['status'];
  position: number;
}

export interface PhaseRow {
  id: string;
  competition_id: string;
  idx: number;
  type: PhaseDTO['type'];
  status: PhaseDTO['status'];
  settings: any;
}

export interface MatchRow {
  id: string;
  competition_id: string;
  phase_id: string;
  phase_idx?: number;
  phase_type?: PhaseDTO['type'];
  competition_name?: string;
  home_name?: string | null;
  away_name?: string | null;
  group_label: string | null;
  round: number;
  round_name: string | null;
  tie: number | null;
  leg: number;
  home_id: string | null;
  away_id: string | null;
  scheduled_at: string | null;
  status: MatchDTO['status'];
  home_score: number | null;
  away_score: number | null;
  home_et: number | null;
  away_et: number | null;
  home_pens: number | null;
  away_pens: number | null;
  forfeit_type: MatchDTO['forfeitType'];
  screenshot_url: string | null;
  conflict: boolean;
  conflict_notes: string[];
  entered_by: string | null;
  entered_at: string | null;
}

export const MATCH_SELECT = `
  select m.*, ph.idx as phase_idx, ph.type as phase_type, c.name as competition_name,
         hp.display_name as home_name, ap.display_name as away_name
  from matches m
  join phases ph on ph.id = m.phase_id
  join competitions c on c.id = m.competition_id
  left join participants hp on hp.id = m.home_id
  left join participants ap on ap.id = m.away_id`;

export function toCompetition(r: CompRow): CompetitionDTO {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    season: r.season,
    logoUrl: r.logo_url,
    format: r.format,
    visibility: r.visibility,
    status: r.status,
    settings: readSettings(r.settings),
    organizerId: r.organizer_id,
    organizerPseudo: r.organizer_pseudo,
    createdAt: r.created_at,
    publishedAt: r.published_at,
    finishedAt: r.finished_at,
    participantsCount: r.participants_count,
    blockedAt: r.blocked_at ?? null,
    blockedReason: r.blocked_reason ?? null,
  };
}

export function toParticipant(r: ParticipantRow, showPhone: boolean): ParticipantDTO {
  const p: ParticipantDTO = {
    id: r.id,
    displayName: r.display_name,
    userId: r.user_id,
    seed: r.seed,
    status: r.status,
  };
  if (showPhone) p.phone = r.phone;
  return p;
}

export function toPhase(r: PhaseRow): PhaseDTO {
  return { id: r.id, idx: r.idx, type: r.type, status: r.status, settings: r.settings ?? {} };
}

export function toMatch(r: MatchRow): MatchDTO {
  return {
    id: r.id,
    competitionId: r.competition_id,
    competitionName: r.competition_name,
    phaseId: r.phase_id,
    phaseIdx: r.phase_idx ?? 0,
    phaseType: r.phase_type ?? 'league',
    groupLabel: r.group_label,
    round: r.round,
    roundName: r.round_name,
    tie: r.tie,
    leg: r.leg,
    homeId: r.home_id,
    awayId: r.away_id,
    homeName: r.home_name ?? undefined,
    awayName: r.away_name ?? undefined,
    scheduledAt: r.scheduled_at,
    status: r.status,
    homeScore: r.home_score,
    awayScore: r.away_score,
    homeEt: r.home_et,
    awayEt: r.away_et,
    homePens: r.home_pens,
    awayPens: r.away_pens,
    forfeitType: r.forfeit_type,
    screenshotUrl: r.screenshot_url,
    conflict: r.conflict,
    conflictNotes: r.conflict_notes ?? [],
    enteredAt: r.entered_at,
  };
}

export function toKoMatch(r: MatchRow): KoMatch {
  return {
    id: r.id,
    round: r.round,
    tie: r.tie ?? 0,
    leg: r.leg,
    homeId: r.home_id,
    awayId: r.away_id,
    status: r.status,
    homeScore: r.home_score,
    awayScore: r.away_score,
    homeEt: r.home_et,
    awayEt: r.away_et,
    homePens: r.home_pens,
    awayPens: r.away_pens,
    forfeitType: r.forfeit_type,
    scheduledAt: r.scheduled_at,
  };
}

export function toStandingMatch(r: MatchRow): StandingMatch {
  return {
    homeId: r.home_id,
    awayId: r.away_id,
    status: r.status,
    homeScore: r.home_score,
    awayScore: r.away_score,
    homeEt: r.home_et,
    awayEt: r.away_et,
    forfeitType: r.forfeit_type,
    scheduledAt: r.scheduled_at,
  };
}

/** Champs d'un match enregistrés dans le journal (avant / après). */
export function matchSnapshot(r: MatchRow) {
  return {
    status: r.status,
    scheduled_at: r.scheduled_at,
    home_score: r.home_score,
    away_score: r.away_score,
    home_et: r.home_et,
    away_et: r.away_et,
    home_pens: r.home_pens,
    away_pens: r.away_pens,
    forfeit_type: r.forfeit_type,
    screenshot_url: r.screenshot_url,
    conflict: r.conflict,
    conflict_notes: r.conflict_notes,
  };
}
export type MatchSnapshot = ReturnType<typeof matchSnapshot>;

/** SQL : la compétition c est lisible par l'utilisateur $n */
/** Visible par l'utilisateur ; une compétition suspendue n'est visible que dans le back-office. */
export const readableBy = (param: string) =>
  `c.blocked_at is null and (c.visibility = 'public' or c.organizer_id = ${param} or exists (select 1 from participants rp where rp.competition_id = c.id and rp.user_id = ${param}))`;
