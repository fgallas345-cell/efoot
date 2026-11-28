import { buildSlots, computeBracket, legsForRound, roundName, type KoMatch } from './bracket';
import { drawGroups, orderBySeed, roundRobin } from './pairings';
import { createRng } from './rng';
import { schedule, type BusyEntry } from './scheduler';
import type { CompetitionSettings, Format } from './settings';
import { computeStandings, type StandingMatch } from './standings';

/**
 * Plan complet d'une compétition (tirage + calendrier), calculé en aperçu
 * puis enregistré tel quel à la publication.
 */

export type PhaseType = 'league' | 'groups' | 'knockout';

export interface PlanPhase {
  idx: number;
  type: PhaseType;
  status: 'pending' | 'active';
  settings: PhaseSettings;
}

export interface PhaseSettings {
  /** Groupes (phase de groupes) */
  groups?: { label: string; members: string[] }[];
  /** Premier tour du tableau, dans l'ordre (null = exempt) */
  slots?: (string | null)[] | null;
  /** Nombre de qualifiés par groupe (groupes) ou au total (championnat → play-offs) */
  qualifiersPerGroup?: number;
  qualifiers?: number;
  legs?: 1 | 2;
}

export interface PlanMatch {
  key: string;
  phaseIdx: number;
  groupLabel: string | null;
  round: number;
  roundName: string;
  tie: number | null;
  leg: number;
  homeId: string;
  awayId: string;
  scheduledAt: string | null;
}

export interface Plan {
  seed: string;
  format: Format;
  phases: PlanPhase[];
  matches: PlanMatch[];
  unscheduledCount: number;
  endDate: string | null;
  deadlineExceeded: boolean;
  warnings: string[];
  participantIds: string[];
}

export interface PlanParticipant {
  id: string;
  seed: number | null;
}

export class PlanError extends Error {}

export function validateFormat(format: Format, n: number, s: CompetitionSettings): string | null {
  if (n < 2) return 'Il faut au moins 2 participants.';
  if (n > 128) return 'Maximum 128 participants.';
  if (format === 'groups_knockout') {
    if (n < 4) return 'Il faut au moins 4 participants pour des groupes.';
    const groupCount = Math.ceil(n / s.groupSize);
    const minSize = Math.floor(n / groupCount);
    if (minSize < 2) return 'Groupes trop petits : réduisez la taille des groupes.';
    if (s.qualifiersPerGroup >= minSize) {
      return `Trop de qualifiés par groupe (${s.qualifiersPerGroup}) pour des groupes de ${minSize}.`;
    }
    if (groupCount * s.qualifiersPerGroup < 2) return 'Il faut au moins 2 qualifiés pour la phase finale.';
  }
  if (format === 'league_playoff') {
    if (s.playoffQualifiers >= n) return 'Le nombre de qualifiés pour les play-offs doit être inférieur au nombre de joueurs.';
    if (s.playoffQualifiers < 2) return 'Au moins 2 qualifiés pour les play-offs.';
  }
  return null;
}

export function bracketOptions(s: CompetitionSettings) {
  return { legs: s.knockoutLegs, finalLegs: s.finalLegs, thirdPlace: s.thirdPlace };
}

/** Matchs à créer pour une confrontation de tableau dont les deux joueurs sont connus. */
export function tieMatches(
  phaseIdx: number,
  round: number,
  roundsCount: number,
  tie: number,
  a: string,
  b: string,
  legs: number,
  isThirdPlace: boolean,
): PlanMatch[] {
  const name = isThirdPlace ? 'Petite finale' : roundName(round, roundsCount);
  const out: PlanMatch[] = [];
  for (let leg = 1; leg <= legs; leg++) {
    out.push({
      key: `p${phaseIdx}-r${round}-t${tie}-l${leg}`,
      phaseIdx,
      groupLabel: null,
      round,
      roundName: legs === 2 ? `${name} (${leg === 1 ? 'aller' : 'retour'})` : name,
      tie,
      leg,
      homeId: leg === 1 ? a : b,
      awayId: leg === 1 ? b : a,
      scheduledAt: null,
    });
  }
  return out;
}

/** Matchs de tableau dont les deux joueurs sont connus (premier tour, ou tours débloqués). */
export function readyKnockoutMatches(phaseIdx: number, slots: (string | null)[], existing: KoMatch[], s: CompetitionSettings): PlanMatch[] {
  const state = computeBracket(slots, existing, bracketOptions(s));
  const out: PlanMatch[] = [];
  const ties = [...state.rounds.flat(), ...(state.thirdPlace ? [state.thirdPlace] : [])];
  for (const t of ties) {
    if (typeof t.a !== 'string' || typeof t.b !== 'string' || t.a === 'BYE' || t.a === 'NONE' || t.b === 'BYE' || t.b === 'NONE') continue;
    const hasAny = existing.some((m) => m.round === t.round && m.tie === t.tie);
    if (hasAny) continue;
    const legs = legsForRound(t.round, state.roundsCount, bracketOptions(s), t.isThirdPlace);
    out.push(...tieMatches(phaseIdx, t.round, state.roundsCount, t.tie, t.a, t.b, legs, t.isThirdPlace));
  }
  return out;
}

export function buildPlan(
  format: Format,
  participants: readonly PlanParticipant[],
  settings: CompetitionSettings,
  seed: string,
  nowMs: number,
): Plan {
  const err = validateFormat(format, participants.length, settings);
  if (err) throw new PlanError(err);
  const rng = createRng(seed);
  const phases: PlanPhase[] = [];
  const matches: PlanMatch[] = [];
  const warnings: string[] = [];

  if (format === 'league' || format === 'league_playoff') {
    const ids = orderBySeed(participants, rng);
    phases.push({ idx: 0, type: 'league', status: 'active', settings: { legs: settings.leagueLegs } });
    for (const p of roundRobin(ids, settings.leagueLegs)) {
      matches.push({
        key: `p0-r${p.round}-${p.home}-${p.away}`,
        phaseIdx: 0,
        groupLabel: null,
        round: p.round,
        roundName: `Journée ${p.round + 1}`,
        tie: null,
        leg: p.leg,
        homeId: p.home,
        awayId: p.away,
        scheduledAt: null,
      });
    }
    if (format === 'league_playoff') {
      phases.push({ idx: 1, type: 'knockout', status: 'pending', settings: { qualifiers: settings.playoffQualifiers, slots: null } });
    }
  } else if (format === 'groups_knockout') {
    const groupCount = Math.ceil(participants.length / settings.groupSize);
    const groups = drawGroups(participants, groupCount, rng);
    phases.push({ idx: 0, type: 'groups', status: 'active', settings: { groups, legs: settings.leagueLegs, qualifiersPerGroup: settings.qualifiersPerGroup } });
    // Journées entrelacées : journée 1 de tous les groupes, puis journée 2…
    const perGroup = groups.map((g) => roundRobin(g.members, settings.leagueLegs).map((p) => ({ ...p, group: g.label })));
    const maxRound = Math.max(0, ...perGroup.flat().map((p) => p.round));
    for (let r = 0; r <= maxRound; r++) {
      for (const list of perGroup) {
        for (const p of list.filter((x) => x.round === r)) {
          matches.push({
            key: `p0-g${p.group}-r${p.round}-${p.home}-${p.away}`,
            phaseIdx: 0,
            groupLabel: p.group,
            round: p.round,
            roundName: `Journée ${p.round + 1}`,
            tie: null,
            leg: p.leg,
            homeId: p.home,
            awayId: p.away,
            scheduledAt: null,
          });
        }
      }
    }
    phases.push({ idx: 1, type: 'knockout', status: 'pending', settings: { qualifiersPerGroup: settings.qualifiersPerGroup, slots: null } });
  } else {
    const ordered = orderBySeed(participants, rng);
    const slots = buildSlots(ordered);
    phases.push({ idx: 0, type: 'knockout', status: 'active', settings: { slots } });
    matches.push(...readyKnockoutMatches(0, slots, [], settings));
    const byes = slots.filter((s) => s === null).length;
    if (byes > 0) warnings.push(`${byes} exempt(s) au premier tour : le nombre de joueurs n'est pas une puissance de 2.`);
  }

  // Ordre de placement : par journée/tour
  const order = matches.slice().sort((a, b) => a.phaseIdx - b.phaseIdx || a.round - b.round || a.leg - b.leg);
  const res = schedule(
    order.map((m) => ({ id: m.key, home: m.homeId, away: m.awayId })),
    { settings, from: nowMs },
  );
  for (const m of matches) {
    const t = res.assignments.get(m.key);
    m.scheduledAt = t !== undefined ? new Date(t).toISOString() : null;
  }
  matches.sort((a, b) => (a.scheduledAt ?? '9').localeCompare(b.scheduledAt ?? '9'));

  if (res.unscheduled.length) {
    warnings.push(`${res.unscheduled.length} match(s) sans créneau : élargissez les horaires de jeu ou augmentez le maximum par jour.`);
  } else if (res.deadlineExceeded) {
    warnings.push('Le calendrier dépasse la date de fin souhaitée : élargissez les horaires ou repoussez la fin.');
  }
  if (phases.some((p) => p.status === 'pending')) {
    warnings.push('La phase finale sera programmée automatiquement dès que les qualifiés seront connus ; la date de fin affichée concerne la première phase.');
  }

  return {
    seed,
    format,
    phases,
    matches,
    unscheduledCount: res.unscheduled.length,
    endDate: res.end !== null ? new Date(res.end).toISOString() : null,
    deadlineExceeded: res.deadlineExceeded,
    warnings,
    participantIds: participants.map((p) => p.id),
  };
}

/** Programme une liste de nouveaux matchs en tenant compte des matchs déjà programmés. */
export function scheduleNew(
  newMatches: readonly { key: string; homeId: string; awayId: string }[],
  existing: readonly { homeId: string | null; awayId: string | null; scheduledAt: string | null; status: string }[],
  settings: CompetitionSettings,
  nowMs: number,
): Map<string, number> {
  const busy: BusyEntry[] = [];
  const occupied: number[] = [];
  for (const m of existing) {
    if (!m.scheduledAt || m.status === 'cancelled') continue;
    const t = Date.parse(m.scheduledAt);
    occupied.push(t);
    if (m.homeId) busy.push({ playerId: m.homeId, start: t });
    if (m.awayId) busy.push({ playerId: m.awayId, start: t });
  }
  const res = schedule(
    newMatches.map((m) => ({ id: m.key, home: m.homeId, away: m.awayId })),
    { settings, from: nowMs + 60 * 60_000, busy, occupied },
  );
  return res.assignments;
}

/**
 * Qualifiés pour la phase finale, du meilleur au moins bon :
 * tous les 1ers (comparés entre groupes), puis les 2es, etc.
 * Retourne aussi le groupe d'origine pour éviter deux joueurs du même groupe au 1er tour.
 */
export function groupQualifiers(
  groups: { label: string; members: string[] }[],
  matches: readonly StandingMatch[],
  settings: CompetitionSettings,
  perGroup: number,
  opts: { adjustments?: Record<string, number>; seed?: string } = {},
): { id: string; group: string }[] {
  const tables = groups.map((g) => ({
    label: g.label,
    rows: computeStandings(g.members, matches.filter((m) => m.homeId && g.members.includes(m.homeId)), settings, opts),
  }));
  const out: { id: string; group: string }[] = [];
  for (let k = 0; k < perGroup; k++) {
    const tier = tables
      .map((t) => ({ row: t.rows[k], group: t.label }))
      .filter((x) => x.row)
      .sort((a, b) => b.row.points - a.row.points || b.row.gd - a.row.gd || b.row.gf - a.row.gf || a.group.localeCompare(b.group));
    out.push(...tier.map((x) => ({ id: x.row.participantId, group: x.group })));
  }
  return out;
}

/** Construit le tableau final en évitant, si possible, deux joueurs du même groupe au premier tour. */
export function slotsAvoidingSameGroup(qualifiers: { id: string; group: string }[]): (string | null)[] {
  const slots = buildSlots(qualifiers.map((q) => q.id));
  const groupOf = new Map(qualifiers.map((q) => [q.id, q.group]));
  const ties = slots.length / 2;
  for (let t = 0; t < ties; t++) {
    const a = slots[2 * t];
    const b = slots[2 * t + 1];
    if (!a || !b || groupOf.get(a) !== groupOf.get(b)) continue;
    for (let u = 0; u < ties; u++) {
      if (u === t) continue;
      const c = slots[2 * u];
      const d = slots[2 * u + 1];
      if (!c || !d) continue;
      // échange b <-> d si cela résout les deux confrontations
      if (groupOf.get(a) !== groupOf.get(d) && groupOf.get(c) !== groupOf.get(b)) {
        slots[2 * t + 1] = d;
        slots[2 * u + 1] = b;
        break;
      }
    }
  }
  return slots;
}
