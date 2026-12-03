/**
 * Types des échanges client/serveur (DTO). Partagés par l'API et la PWA ;
 * ils resteront valables lors du passage à Supabase.
 */
import type { BracketState, ForfeitType, MatchStatus } from './bracket';
import type { PhaseSettings, PhaseType, Plan } from './draw';
import type { CompetitionSettings, Format } from './settings';
import type { StandingRow } from './standings';
import type { CompetitionStats, HeadToHead, PlayerStats } from './stats';

export type Visibility = 'private' | 'public';
export type CompetitionStatus = 'draft' | 'published' | 'finished' | 'archived';
export type ParticipantStatus = 'active' | 'eliminated' | 'withdrawn';

export interface UserDTO {
  id: string;
  phone: string | null;
  pseudo: string;
  hasPin: boolean;
  pinOk: boolean;
  isOrganizer: boolean;
  /** Accès au back-office */
  isAdmin?: boolean;
}

export interface LoginResponse {
  needPseudo?: boolean;
  token?: string;
  user?: UserDTO;
}

export interface ParticipantDTO {
  id: string;
  displayName: string;
  userId: string | null;
  /** Visible uniquement par l'organisateur */
  phone?: string | null;
  seed: number | null;
  status: ParticipantStatus;
}

export interface PhaseDTO {
  id: string;
  idx: number;
  type: PhaseType;
  status: 'pending' | 'active' | 'done';
  settings: PhaseSettings;
}

export interface MatchDTO {
  id: string;
  competitionId: string;
  competitionName?: string;
  phaseId: string;
  phaseIdx: number;
  phaseType: PhaseType;
  groupLabel: string | null;
  round: number;
  roundName: string | null;
  tie: number | null;
  leg: number;
  homeId: string | null;
  awayId: string | null;
  homeName?: string;
  awayName?: string;
  scheduledAt: string | null;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  homeEt: number | null;
  awayEt: number | null;
  homePens: number | null;
  awayPens: number | null;
  forfeitType: ForfeitType | null;
  screenshotUrl: string | null;
  conflict: boolean;
  conflictNotes: string[];
  enteredAt: string | null;
}

export interface AwardDTO {
  participantId: string;
  type: 'champion' | 'runner_up' | 'third' | 'best_attack' | 'best_defense';
  label: string;
  displayName?: string;
  competitionId?: string;
  competitionName?: string;
  season?: string | null;
}

export interface AdjustmentDTO {
  id: string;
  participantId: string;
  points: number;
  reason: string;
  createdAt: string;
}

export interface CompetitionDTO {
  id: string;
  slug: string;
  name: string;
  season: string | null;
  logoUrl: string | null;
  format: Format;
  visibility: Visibility;
  status: CompetitionStatus;
  settings: CompetitionSettings;
  organizerId: string;
  organizerPseudo?: string;
  createdAt: string;
  publishedAt: string | null;
  finishedAt: string | null;
  participantsCount?: number;
  isOrganizer?: boolean;
  myParticipantId?: string | null;
  /** Suspendue par l'administrateur (invisible pour les joueurs) */
  blockedAt?: string | null;
  blockedReason?: string | null;
}

export interface CompetitionDetailDTO extends CompetitionDTO {
  participants: ParticipantDTO[];
  phases: PhaseDTO[];
  isOrganizer: boolean;
  myParticipantId: string | null;
  preview: Plan | null;
  adjustments: AdjustmentDTO[];
  awards: AwardDTO[];
  consent: boolean;
  /** Toutes les phases terminées : la compétition peut être clôturée */
  canClose: boolean;
}

export interface StandingsTableDTO {
  phaseId: string;
  phaseIdx: number;
  phaseType: PhaseType;
  groupLabel: string | null;
  qualifiers: number;
  rows: StandingRow[];
}

export interface BracketDTO {
  phaseId: string;
  phaseIdx: number;
  state: BracketState | null;
}

export interface MatchDetailDTO {
  match: MatchDTO;
  competition: CompetitionDTO;
  home: ParticipantDTO | null;
  away: ParticipantDTO | null;
  headToHead: HeadToHead | null;
  history: MatchDTO[];
  isOrganizer: boolean;
  /** Le match est décisif d'une confrontation à élimination (prolongations / tirs au but possibles) */
  isDecidingKoLeg: boolean;
  aggregateBefore: { home: number; away: number } | null;
}

export interface HomeDTO {
  nextMatch: MatchDTO | null;
  upcoming: MatchDTO[];
  recent: MatchDTO[];
  positions: { competitionId: string; competitionName: string; rank: number; of: number; points: number; groupLabel: string | null }[];
}

export interface DashboardDTO {
  today: MatchDTO[];
  toEnter: MatchDTO[];
  conflicts: MatchDTO[];
  competitions: CompetitionDTO[];
}

export interface NotificationDTO {
  id: string;
  type: string;
  title: string;
  body: string;
  url: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AuditDTO {
  id: string;
  actorPseudo: string | null;
  entity: string;
  entityId: string;
  action: string;
  before: unknown;
  after: unknown;
  createdAt: string;
}

export interface UserStatsDTO {
  user: { id: string; pseudo: string };
  stats: PlayerStats;
  awards: AwardDTO[];
  competitions: number;
}

export interface CompetitionStatsDTO {
  stats: CompetitionStats;
  players: (PlayerStats & { participantId: string })[];
}

export interface ResultInput {
  homeScore: number;
  awayScore: number;
  homeEt?: number | null;
  awayEt?: number | null;
  homePens?: number | null;
  awayPens?: number | null;
  screenshotUrl?: string | null;
  force?: boolean;
}

// ------------------------------------------------------------------ Back-office

export interface AdminUserDTO {
  id: string;
  pseudo: string;
  phone: string | null;
  createdAt: string;
  isAdmin: boolean;
  hasPin: boolean;
  deleted: boolean;
  blockedAt: string | null;
  blockedReason: string | null;
  organized: number;
  playing: number;
}

export interface AdminCompetitionDTO {
  id: string;
  slug: string;
  name: string;
  season: string | null;
  format: Format;
  status: CompetitionStatus;
  visibility: Visibility;
  organizerId: string;
  organizerPseudo: string;
  organizerPhone: string | null;
  participantsCount: number;
  matchesPlayed: number;
  matchesTotal: number;
  createdAt: string;
  blockedAt: string | null;
  blockedReason: string | null;
}

export interface AdminStatsDTO {
  users: { total: number; blocked: number; last7d: number; admins: number };
  competitions: { total: number; draft: number; published: number; finished: number; blocked: number };
  matches: { played: number; upcoming: number; awaiting: number };
  recentUsers: AdminUserDTO[];
  recentCompetitions: AdminCompetitionDTO[];
}

export interface AdminAuditDTO {
  id: number;
  createdAt: string;
  actorPseudo: string | null;
  /** Compétition ou joueur concerné */
  target: string | null;
  competitionSlug: string | null;
  entity: string;
  entityId: string;
  action: string;
}
