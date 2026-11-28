/**
 * Tableau à élimination directe : placement avec exempts, résolution des confrontations
 * (match unique ou aller-retour, prolongations, tirs au but, forfaits) et progression.
 */

export const BYE = 'BYE' as const;
/** Personne ne se qualifie (double forfait). */
export const NONE = 'NONE' as const;

/** id de participant, exempt, personne, ou null = pas encore connu */
export type Entrant = string | typeof BYE | typeof NONE | null;

export type MatchStatus = 'scheduled' | 'awaiting_result' | 'played' | 'forfeit' | 'postponed' | 'cancelled';
export type ForfeitType = 'home' | 'away' | 'double';

export function isFinished(status: MatchStatus): boolean {
  return status === 'played' || status === 'forfeit';
}

export function isRealEntrant(e: Entrant): e is string {
  return e !== null && e !== BYE && e !== NONE;
}

export function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** Ordre standard des têtes de série dans un tableau de taille `size` (puissance de 2). */
export function seedOrder(size: number): number[] {
  let arr = [0];
  while (arr.length < size) {
    const n = arr.length * 2;
    arr = arr.flatMap((s) => [s, n - 1 - s]);
  }
  return arr;
}

/**
 * Place les participants (ordonnés du meilleur au moins bon) dans le tableau.
 * Les places en trop sont des exempts (null), attribués aux meilleures têtes de série.
 */
export function buildSlots(entrantsBySeed: readonly string[]): (string | null)[] {
  const size = Math.max(2, nextPow2(entrantsBySeed.length));
  return seedOrder(size).map((s) => (s < entrantsBySeed.length ? entrantsBySeed[s] : null));
}

export interface KoMatch {
  id?: string;
  round: number;
  tie: number;
  leg: number;
  homeId: string | null;
  awayId: string | null;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  homeEt: number | null;
  awayEt: number | null;
  homePens: number | null;
  awayPens: number | null;
  forfeitType: ForfeitType | null;
  scheduledAt?: string | null;
}

export interface KoTie {
  round: number;
  tie: number;
  a: Entrant;
  b: Entrant;
  legs: number;
  isThirdPlace: boolean;
  matches: KoMatch[];
  /** Score cumulé (temps réglementaire + prolongations) */
  aggA: number | null;
  aggB: number | null;
  pensA: number | null;
  pensB: number | null;
  winner: Entrant;
  loser: Entrant;
  decided: boolean;
  /** Tous les matchs joués mais égalité sans tirs au but */
  needsPenalties: boolean;
}

export interface BracketOptions {
  legs: 1 | 2;
  finalLegs: 1 | 2;
  thirdPlace: boolean;
}

export interface BracketState {
  size: number;
  roundsCount: number;
  rounds: KoTie[][];
  thirdPlace: KoTie | null;
  champion: Entrant;
  runnerUp: Entrant;
  third: Entrant;
  finished: boolean;
}

export function roundName(round: number, roundsCount: number): string {
  const fromEnd = roundsCount - 1 - round;
  switch (fromEnd) {
    case 0:
      return 'Finale';
    case 1:
      return 'Demi-finales';
    case 2:
      return 'Quarts de finale';
    case 3:
      return 'Huitièmes de finale';
    case 4:
      return 'Seizièmes de finale';
    case 5:
      return '32es de finale';
    default:
      return `Tour ${round + 1}`;
  }
}

export function legsForRound(round: number, roundsCount: number, opts: BracketOptions, isThirdPlace = false): number {
  if (isThirdPlace) return 1;
  return round === roundsCount - 1 ? opts.finalLegs : opts.legs;
}

/** Points de vue « a » sur un match : buts (réglementaire + prolongations) et tirs au but. */
function goalsFor(m: KoMatch, id: string): { goals: number; pens: number | null } {
  const home = m.homeId === id;
  const g = (home ? m.homeScore : m.awayScore) ?? 0;
  const et = (home ? m.homeEt : m.awayEt) ?? 0;
  const pens = home ? m.homePens : m.awayPens;
  return { goals: g + et, pens };
}

export function decideTie(a: Entrant, b: Entrant, matches: KoMatch[], legs: number): Omit<KoTie, 'round' | 'tie' | 'isThirdPlace'> {
  const base = {
    a,
    b,
    legs,
    matches,
    aggA: null as number | null,
    aggB: null as number | null,
    pensA: null as number | null,
    pensB: null as number | null,
    winner: null as Entrant,
    loser: null as Entrant,
    decided: false,
    needsPenalties: false,
  };

  // Confrontations sans match réel
  if (!isRealEntrant(a) || !isRealEntrant(b)) {
    if (a === null || b === null) {
      // un des deux inconnu : si l'autre est un exempt/personne, on attend quand même
      return base;
    }
    if (isRealEntrant(a)) return { ...base, winner: a, loser: b, decided: true };
    if (isRealEntrant(b)) return { ...base, winner: b, loser: a, decided: true };
    // BYE/NONE contre BYE/NONE
    const w = a === NONE || b === NONE ? NONE : BYE;
    return { ...base, winner: w, loser: w, decided: true };
  }

  const relevant = matches.filter((m) => (m.homeId === a && m.awayId === b) || (m.homeId === b && m.awayId === a));
  const finished = relevant.filter((m) => isFinished(m.status)).sort((x, y) => x.leg - y.leg);

  if (finished.some((m) => m.status === 'forfeit' && m.forfeitType === 'double')) {
    return { ...base, matches: relevant, winner: NONE, loser: NONE, decided: true };
  }

  let aggA = 0;
  let aggB = 0;
  for (const m of finished) {
    aggA += goalsFor(m, a).goals;
    aggB += goalsFor(m, b).goals;
  }
  const partial = { ...base, matches: relevant, aggA: finished.length ? aggA : null, aggB: finished.length ? aggB : null };

  if (finished.length < legs) return partial;

  // Forfait simple sur match unique : le vainqueur est connu même si le score est nul
  if (legs === 1 && finished[0].status === 'forfeit') {
    const m = finished[0];
    const winner = m.forfeitType === 'home' ? m.awayId : m.homeId;
    return { ...partial, winner, loser: winner === a ? b : a, decided: true };
  }

  if (aggA !== aggB) {
    const winner = aggA > aggB ? a : b;
    return { ...partial, winner, loser: winner === a ? b : a, decided: true };
  }

  const last = finished[finished.length - 1];
  const pA = goalsFor(last, a).pens;
  const pB = goalsFor(last, b).pens;
  if (pA !== null && pB !== null && pA !== pB) {
    const winner = pA > pB ? a : b;
    return { ...partial, pensA: pA, pensB: pB, winner, loser: winner === a ? b : a, decided: true };
  }
  return { ...partial, pensA: pA, pensB: pB, needsPenalties: true };
}

/**
 * Calcule l'état complet du tableau à partir du premier tour et des matchs saisis.
 * Les matchs sont identifiés par (round, tie, leg). La petite finale est (dernier tour, tie 1).
 */
export function computeBracket(slots: readonly (string | null)[], matches: readonly KoMatch[], opts: BracketOptions): BracketState {
  const size = slots.length;
  const roundsCount = Math.max(1, Math.log2(size));
  const byKey = new Map<string, KoMatch[]>();
  for (const m of matches) {
    const k = `${m.round}:${m.tie}`;
    const list = byKey.get(k) ?? [];
    list.push(m);
    byKey.set(k, list);
  }

  const rounds: KoTie[][] = [];
  for (let r = 0; r < roundsCount; r++) {
    const ties: KoTie[] = [];
    const count = size / 2 ** (r + 1);
    for (let t = 0; t < count; t++) {
      let a: Entrant;
      let b: Entrant;
      if (r === 0) {
        a = slots[2 * t] ?? BYE;
        b = slots[2 * t + 1] ?? BYE;
      } else {
        a = rounds[r - 1][2 * t].winner;
        b = rounds[r - 1][2 * t + 1].winner;
      }
      const legs = legsForRound(r, roundsCount, opts);
      const res = decideTie(a, b, byKey.get(`${r}:${t}`) ?? [], legs);
      ties.push({ ...res, round: r, tie: t, isThirdPlace: false });
    }
    rounds.push(ties);
  }

  let thirdPlace: KoTie | null = null;
  if (opts.thirdPlace && roundsCount >= 2) {
    const semis = rounds[roundsCount - 2];
    const la = semis[0].decided ? semis[0].loser : null;
    const lb = semis[1].decided ? semis[1].loser : null;
    const r = roundsCount - 1;
    const res = decideTie(la, lb, byKey.get(`${r}:1`) ?? [], 1);
    thirdPlace = { ...res, round: r, tie: 1, isThirdPlace: true };
  }

  const final = rounds[roundsCount - 1][0];
  const champion = final.decided ? final.winner : null;
  const runnerUp = final.decided ? final.loser : null;
  const third = thirdPlace?.decided ? thirdPlace.winner : null;
  const finished = final.decided && (!thirdPlace || thirdPlace.decided);

  return { size, roundsCount, rounds, thirdPlace, champion, runnerUp, third, finished };
}

/** Toutes les confrontations (y compris petite finale) à plat. */
export function allTies(state: BracketState): KoTie[] {
  const list = state.rounds.flat();
  if (state.thirdPlace) list.push(state.thirdPlace);
  return list;
}

/** Validation d'un résultat de match à élimination : le match décisif doit désigner un vainqueur. */
export function validateKoResult(
  tie: KoTie,
  candidate: KoMatch,
  extraTimeEnabled: boolean,
): string | null {
  if (candidate.status === 'forfeit') return null;
  const others = tie.matches.filter((m) => !(m.leg === candidate.leg));
  const all = [...others, candidate];
  const finishedCount = all.filter((m) => isFinished(m.status)).length;
  const isDeciding = candidate.leg === tie.legs || finishedCount >= tie.legs;
  if (!isDeciding) {
    if (candidate.homeEt !== null || candidate.awayEt !== null || candidate.homePens !== null || candidate.awayPens !== null) {
      return 'Prolongations et tirs au but seulement sur le match décisif.';
    }
    return null;
  }
  if (!extraTimeEnabled && (candidate.homeEt !== null || candidate.awayEt !== null)) {
    return 'Les prolongations ne sont pas activées pour cette compétition.';
  }
  const res = decideTie(tie.a, tie.b, all, tie.legs);
  if (res.decided) {
    // Tirs au but saisis alors qu'il n'y avait pas égalité
    const regTie = res.aggA === res.aggB;
    if (!regTie && (candidate.homePens !== null || candidate.awayPens !== null)) {
      return 'Tirs au but inutiles : la confrontation n’est pas à égalité.';
    }
    return null;
  }
  if (res.needsPenalties) {
    if (candidate.homePens !== null && candidate.awayPens !== null && candidate.homePens === candidate.awayPens) {
      return 'Les tirs au but doivent désigner un vainqueur.';
    }
    return 'Égalité : saisissez les tirs au but (et les prolongations si elles ont été jouées).';
  }
  return null;
}
