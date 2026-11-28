import type { ForfeitType, MatchStatus } from './bracket';
import { hashString } from './rng';
import type { CompetitionSettings, Tiebreaker } from './settings';

export interface StandingMatch {
  homeId: string | null;
  awayId: string | null;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  homeEt?: number | null;
  awayEt?: number | null;
  forfeitType: ForfeitType | null;
  /** pour l'ordre de la forme */
  scheduledAt?: string | null;
}

export type FormLetter = 'W' | 'D' | 'L';

export interface StandingRow {
  participantId: string;
  rank: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  adjustment: number;
  form: FormLetter[];
}

interface Outcome {
  gf: number;
  ga: number;
  result: FormLetter;
}

/** Résultat d'un match du point de vue d'un joueur. Les buts de forfait comptent au classement. */
export function outcomeFor(m: StandingMatch, id: string): Outcome | null {
  if (m.status !== 'played' && m.status !== 'forfeit') return null;
  const home = m.homeId === id;
  if (!home && m.awayId !== id) return null;
  if (m.status === 'forfeit' && m.forfeitType === 'double') return { gf: 0, ga: 0, result: 'L' };
  const hs = (m.homeScore ?? 0) + (m.homeEt ?? 0);
  const as = (m.awayScore ?? 0) + (m.awayEt ?? 0);
  const gf = home ? hs : as;
  const ga = home ? as : hs;
  if (m.status === 'forfeit') {
    const lostByForfeit = (m.forfeitType === 'home' && home) || (m.forfeitType === 'away' && !home);
    return { gf, ga, result: lostByForfeit ? 'L' : 'W' };
  }
  return { gf, ga, result: gf > ga ? 'W' : gf < ga ? 'L' : 'D' };
}

interface Acc {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
}

function accumulate(ids: readonly string[], matches: readonly StandingMatch[], pts: CompetitionSettings['points']): Map<string, Acc> {
  const set = new Set(ids);
  const map = new Map<string, Acc>();
  for (const id of ids) map.set(id, { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 });
  for (const m of matches) {
    if (!m.homeId || !m.awayId || !set.has(m.homeId) || !set.has(m.awayId)) continue;
    for (const id of [m.homeId, m.awayId]) {
      const o = outcomeFor(m, id);
      if (!o) continue;
      const a = map.get(id)!;
      a.played++;
      a.gf += o.gf;
      a.ga += o.ga;
      if (o.result === 'W') {
        a.won++;
        a.points += pts.win;
      } else if (o.result === 'D') {
        a.drawn++;
        a.points += pts.draw;
      } else {
        a.lost++;
        // forfait subi : 0 point (jamais le bonus de défaite)
        const forfeitLoss = m.status === 'forfeit';
        a.points += forfeitLoss ? 0 : pts.loss;
      }
    }
  }
  return map;
}

export interface StandingsOptions {
  adjustments?: Record<string, number>;
  /** Graine pour le critère « tirage au sort » */
  seed?: string;
}

/**
 * Classement avec départages successifs. Les critères de confrontations directes
 * sont calculés uniquement entre les joueurs encore à égalité à ce stade (mini-classement).
 */
export function computeStandings(
  participantIds: readonly string[],
  matches: readonly StandingMatch[],
  settings: Pick<CompetitionSettings, 'points' | 'tiebreakers'>,
  opts: StandingsOptions = {},
): StandingRow[] {
  const adj = opts.adjustments ?? {};
  const totals = accumulate(participantIds, matches, settings.points);
  const seed = opts.seed ?? 'standings';

  const value = (crit: Tiebreaker, id: string, group: readonly string[], h2h: Map<string, Acc> | null): number => {
    const t = totals.get(id)!;
    switch (crit) {
      case 'points':
        return t.points + (adj[id] ?? 0);
      case 'gd':
        return t.gf - t.ga;
      case 'gf':
        return t.gf;
      case 'wins':
        return t.won;
      case 'h2h_points':
        return h2h!.get(id)!.points;
      case 'h2h_gd':
        return h2h!.get(id)!.gf - h2h!.get(id)!.ga;
      case 'h2h_gf':
        return h2h!.get(id)!.gf;
      case 'lot':
        return hashString(`${seed}:${id}`);
    }
  };

  const rankGroup = (group: string[], critIdx: number): string[][] => {
    if (group.length <= 1 || critIdx >= settings.tiebreakers.length) {
      // égalité parfaite : ordre stable par id
      return group.length <= 1 ? [group] : [group.slice().sort()];
    }
    const crit = settings.tiebreakers[critIdx];
    const h2h = crit.startsWith('h2h') ? accumulate(group, matches, settings.points) : null;
    const vals = new Map(group.map((id) => [id, value(crit, id, group, h2h)]));
    const sorted = group.slice().sort((a, b) => vals.get(b)! - vals.get(a)!);
    const out: string[][] = [];
    let i = 0;
    while (i < sorted.length) {
      let j = i + 1;
      while (j < sorted.length && vals.get(sorted[j]) === vals.get(sorted[i])) j++;
      const sub = sorted.slice(i, j);
      out.push(...(sub.length > 1 ? rankGroup(sub, critIdx + 1) : [sub]));
      i = j;
    }
    return out;
  };

  // Le premier critère est toujours appliqué, puis les suivants sur les sous-groupes à égalité
  const ordered = rankGroup(participantIds.slice(), 0).flat();

  // Rangs : ex aequo seulement si égalité parfaite sur tous les critères (impossible avec « lot »)
  const rows: StandingRow[] = ordered.map((id, idx) => {
    const t = totals.get(id)!;
    return {
      participantId: id,
      rank: idx + 1,
      played: t.played,
      won: t.won,
      drawn: t.drawn,
      lost: t.lost,
      gf: t.gf,
      ga: t.ga,
      gd: t.gf - t.ga,
      points: t.points + (adj[id] ?? 0),
      adjustment: adj[id] ?? 0,
      form: formOf(id, matches),
    };
  });
  return rows;
}

/** 5 derniers résultats, du plus ancien au plus récent. */
export function formOf(id: string, matches: readonly StandingMatch[], n = 5): FormLetter[] {
  return matches
    .filter((m) => (m.homeId === id || m.awayId === id) && (m.status === 'played' || m.status === 'forfeit'))
    .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''))
    .map((m) => outcomeFor(m, id)!.result)
    .slice(-n);
}
