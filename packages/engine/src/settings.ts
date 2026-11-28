import { z } from 'zod';
import { isValidTimeZone } from './tz';

/**
 * Paramètres d'une compétition (colonne JSONB `settings`).
 * Le moteur n'a aucune règle codée en dur : tout vient d'ici, avec des valeurs par défaut.
 */

export const FORMATS = ['league', 'knockout', 'groups_knockout', 'league_playoff'] as const;
export type Format = (typeof FORMATS)[number];

export const FORMAT_LABELS: Record<Format, string> = {
  league: 'Championnat',
  knockout: 'Coupe à élimination',
  groups_knockout: 'Groupes + phase finale',
  league_playoff: 'Championnat puis play-offs',
};

export const TIEBREAKERS = [
  'points',
  'h2h_points',
  'h2h_gd',
  'h2h_gf',
  'gd',
  'gf',
  'wins',
  'lot',
] as const;
export type Tiebreaker = (typeof TIEBREAKERS)[number];

export const TIEBREAKER_LABELS: Record<Tiebreaker, string> = {
  points: 'Points',
  h2h_points: 'Points en confrontations directes',
  h2h_gd: 'Différence de buts en confrontations directes',
  h2h_gf: 'Buts marqués en confrontations directes',
  gd: 'Différence de buts générale',
  gf: 'Buts marqués',
  wins: 'Nombre de victoires',
  lot: 'Tirage au sort',
};

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure au format HH:MM');

export const availabilitySchema = z.object({
  /** 0 = dimanche … 6 = samedi */
  days: z.array(z.number().int().min(0).max(6)).min(1),
  start: hhmm,
  /** Si end <= start, la plage se termine le lendemain (ex. 22:00 → 01:00). */
  end: hhmm,
});
export type Availability = z.infer<typeof availabilitySchema>;

export const settingsSchema = z.object({
  version: z.literal(1),
  points: z.object({
    win: z.number().int().min(0).max(10),
    draw: z.number().int().min(0).max(10),
    loss: z.number().int().min(-5).max(10),
  }),
  tiebreakers: z
    .array(z.enum(TIEBREAKERS))
    .min(1)
    .refine((a) => new Set(a).size === a.length, 'Critère en double'),
  matchMinutes: z.number().int().min(1).max(180),
  slotMinutes: z.number().int().min(5).max(360),
  leagueLegs: z.union([z.literal(1), z.literal(2)]),
  knockoutLegs: z.union([z.literal(1), z.literal(2)]),
  finalLegs: z.union([z.literal(1), z.literal(2)]),
  extraTime: z.boolean(),
  thirdPlace: z.boolean(),
  groupSize: z.number().int().min(2).max(16),
  qualifiersPerGroup: z.number().int().min(1).max(8),
  playoffQualifiers: z.number().int().min(2).max(64),
  timezone: z.string().refine(isValidTimeZone, 'Fuseau horaire inconnu'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date au format AAAA-MM-JJ'),
  /** Date de fin souhaitée (facultative) : l'app alerte si le calendrier la dépasse. */
  deadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  availability: z.array(availabilitySchema).min(1),
  /** Intervalle minimum entre la fin d'un match et le début du suivant pour un même joueur. Multiple de 1440 = en jours. */
  minGapMinutes: z.number().int().min(0).max(10080),
  maxPerDay: z.number().int().min(1).max(20),
  /** 0 = illimité */
  maxConcurrent: z.number().int().min(0).max(100),
  forfeitDelayMinutes: z.number().int().min(0).max(1440),
  postponeHours: z.number().int().min(1).max(720),
  forfeitScore: z.object({
    winner: z.number().int().min(0).max(20),
    loser: z.number().int().min(0).max(20),
  }),
  resultTimeoutHours: z.number().int().min(1).max(720),
  autoForfeit: z.boolean(),
  autoForfeitType: z.enum(['double', 'home', 'away']),
  withdrawalPolicy: z.enum(['forfeit_remaining', 'void_if_under_half']),
});

export type CompetitionSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: CompetitionSettings = {
  version: 1,
  points: { win: 3, draw: 1, loss: 0 },
  tiebreakers: ['points', 'h2h_points', 'h2h_gd', 'gd', 'gf', 'wins', 'lot'],
  matchMinutes: 10,
  slotMinutes: 20,
  leagueLegs: 1,
  knockoutLegs: 1,
  finalLegs: 1,
  extraTime: true,
  thirdPlace: false,
  groupSize: 4,
  qualifiersPerGroup: 2,
  playoffQualifiers: 4,
  timezone: 'Africa/Abidjan',
  startDate: '2026-12-01',
  deadline: null,
  availability: [
    { days: [1, 2, 3, 4, 5], start: '20:00', end: '23:00' },
    { days: [6], start: '16:00', end: '23:00' },
  ],
  minGapMinutes: 30,
  maxPerDay: 2,
  maxConcurrent: 0,
  forfeitDelayMinutes: 15,
  postponeHours: 48,
  forfeitScore: { winner: 3, loser: 0 },
  resultTimeoutHours: 24,
  autoForfeit: false,
  autoForfeitType: 'double',
  withdrawalPolicy: 'forfeit_remaining',
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch === undefined ? base : patch) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    out[k] = isPlainObject(out[k]) && isPlainObject(v) ? deepMerge(out[k], v) : v;
  }
  return out as T;
}

/** Fusionne des paramètres partiels avec les valeurs par défaut, sans valider. */
export function mergeSettings(partial: unknown): CompetitionSettings {
  return deepMerge(DEFAULT_SETTINGS, partial ?? {});
}

/** Fusionne puis valide. Lève une ZodError si invalide. */
export function resolveSettings(partial: unknown): CompetitionSettings {
  return settingsSchema.parse(mergeSettings(partial));
}

/** Version tolérante pour la lecture : retombe sur les défauts si les données stockées sont corrompues. */
export function readSettings(stored: unknown): CompetitionSettings {
  const r = settingsSchema.safeParse(mergeSettings(stored));
  return r.success ? r.data : DEFAULT_SETTINGS;
}

export const WEEKDAY_LABELS = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
