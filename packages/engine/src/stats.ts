import { outcomeFor, type FormLetter, type StandingMatch } from './standings';

/**
 * Statistiques individuelles. Les buts des matchs perdus/gagnés par forfait
 * ne comptent pas dans les stats individuelles (mais le résultat oui).
 */

export interface PlayerStats {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  winRate: number;
  gf: number;
  ga: number;
  cleanSheets: number;
  /** ex. { type: 'W', count: 3 } */
  streak: { type: FormLetter; count: number } | null;
  form: FormLetter[];
  biggestWin: { gf: number; ga: number } | null;
}

export function playerStats(ids: ReadonlySet<string>, matches: readonly StandingMatch[]): PlayerStats {
  const mine = matches
    .filter((m) => (m.status === 'played' || m.status === 'forfeit') && ((m.homeId && ids.has(m.homeId)) || (m.awayId && ids.has(m.awayId))))
    .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
  const s: PlayerStats = {
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    winRate: 0,
    gf: 0,
    ga: 0,
    cleanSheets: 0,
    streak: null,
    form: [],
    biggestWin: null,
  };
  const letters: FormLetter[] = [];
  for (const m of mine) {
    const id = m.homeId && ids.has(m.homeId) ? m.homeId : (m.awayId as string);
    const o = outcomeFor(m, id);
    if (!o) continue;
    s.played++;
    if (o.result === 'W') s.won++;
    else if (o.result === 'D') s.drawn++;
    else s.lost++;
    letters.push(o.result);
    if (m.status === 'played') {
      s.gf += o.gf;
      s.ga += o.ga;
      if (o.ga === 0) s.cleanSheets++;
      if (o.result === 'W' && (!s.biggestWin || o.gf - o.ga > s.biggestWin.gf - s.biggestWin.ga || (o.gf - o.ga === s.biggestWin.gf - s.biggestWin.ga && o.gf > s.biggestWin.gf))) {
        s.biggestWin = { gf: o.gf, ga: o.ga };
      }
    }
  }
  s.winRate = s.played ? Math.round((s.won / s.played) * 100) : 0;
  s.form = letters.slice(-5);
  if (letters.length) {
    const last = letters[letters.length - 1];
    let c = 0;
    for (let i = letters.length - 1; i >= 0 && letters[i] === last; i--) c++;
    s.streak = { type: last, count: c };
  }
  return s;
}

export interface HeadToHead {
  played: number;
  winsA: number;
  winsB: number;
  draws: number;
  goalsA: number;
  goalsB: number;
}

export function headToHead(a: ReadonlySet<string>, b: ReadonlySet<string>, matches: readonly StandingMatch[]): HeadToHead {
  const r: HeadToHead = { played: 0, winsA: 0, winsB: 0, draws: 0, goalsA: 0, goalsB: 0 };
  for (const m of matches) {
    if (!m.homeId || !m.awayId) continue;
    const aHome = a.has(m.homeId) && b.has(m.awayId);
    const aAway = a.has(m.awayId) && b.has(m.homeId);
    if (!aHome && !aAway) continue;
    const idA = aHome ? m.homeId : m.awayId;
    const o = outcomeFor(m, idA);
    if (!o) continue;
    r.played++;
    if (o.result === 'W') r.winsA++;
    else if (o.result === 'L') r.winsB++;
    else r.draws++;
    if (m.status === 'played') {
      r.goalsA += o.gf;
      r.goalsB += o.ga;
    }
  }
  return r;
}

export interface CompetitionStats {
  matchesPlayed: number;
  goals: number;
  avgGoals: number;
  biggestWin: { homeId: string; awayId: string; homeScore: number; awayScore: number } | null;
  bestAttack: { participantId: string; gf: number } | null;
  bestDefense: { participantId: string; ga: number } | null;
  perPlayer: Record<string, { played: number; gf: number; ga: number }>;
}

export function competitionStats(participantIds: readonly string[], matches: readonly StandingMatch[]): CompetitionStats {
  const per: CompetitionStats['perPlayer'] = {};
  for (const id of participantIds) per[id] = { played: 0, gf: 0, ga: 0 };
  let goals = 0;
  let played = 0;
  let biggest: CompetitionStats['biggestWin'] = null;
  for (const m of matches) {
    if (m.status !== 'played' || !m.homeId || !m.awayId) continue;
    const hs = (m.homeScore ?? 0) + (m.homeEt ?? 0);
    const as = (m.awayScore ?? 0) + (m.awayEt ?? 0);
    played++;
    goals += hs + as;
    for (const [id, f, a] of [
      [m.homeId, hs, as],
      [m.awayId, as, hs],
    ] as const) {
      if (!per[id]) continue;
      per[id].played++;
      per[id].gf += f;
      per[id].ga += a;
    }
    const diff = Math.abs(hs - as);
    if (diff > 0 && (!biggest || diff > Math.abs(biggest.homeScore - biggest.awayScore) || (diff === Math.abs(biggest.homeScore - biggest.awayScore) && hs + as > biggest.homeScore + biggest.awayScore))) {
      biggest = { homeId: m.homeId, awayId: m.awayId, homeScore: hs, awayScore: as };
    }
  }
  const withMatches = Object.entries(per).filter(([, v]) => v.played > 0);
  const bestAttack = withMatches.length
    ? withMatches.reduce((best, cur) => (cur[1].gf > best[1].gf ? cur : best))
    : null;
  const bestDefense = withMatches.length
    ? withMatches.reduce((best, cur) => (cur[1].ga / cur[1].played < best[1].ga / best[1].played ? cur : best))
    : null;
  return {
    matchesPlayed: played,
    goals,
    avgGoals: played ? Math.round((goals / played) * 100) / 100 : 0,
    biggestWin: biggest,
    bestAttack: bestAttack ? { participantId: bestAttack[0], gf: bestAttack[1].gf } : null,
    bestDefense: bestDefense ? { participantId: bestDefense[0], ga: bestDefense[1].ga } : null,
    perPlayer: per,
  };
}
