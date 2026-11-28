import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStandings, type CompetitionSettings, type StandingMatch, type Tiebreaker } from '../src';

/**
 * 20 scénarios de référence pour les départages (critère d'acceptation §10.5).
 * Ordre par défaut (§4.2) : points, points en confrontations directes, diff. de buts en confrontations
 * directes, diff. de buts générale, buts marqués, victoires, tirage au sort.
 * Chaque ordre attendu est calculé à la main dans le commentaire du scénario.
 */

const P = (h: string, a: string, hs: number, as: number): StandingMatch => ({ homeId: h, awayId: a, status: 'played', homeScore: hs, awayScore: as, forfeitType: null });
const F = (h: string, a: string, loser: 'home' | 'away' | 'double', score = 3): StandingMatch => ({
  homeId: h,
  awayId: a,
  status: 'forfeit',
  homeScore: loser === 'away' ? score : 0,
  awayScore: loser === 'home' ? score : 0,
  forfeitType: loser,
});
const LATER = (h: string, a: string): StandingMatch => ({ homeId: h, awayId: a, status: 'scheduled', homeScore: null, awayScore: null, forfeitType: null });

const settings = (tiebreakers?: Tiebreaker[]): CompetitionSettings => ({ ...DEFAULT_SETTINGS, ...(tiebreakers ? { tiebreakers } : {}) });
const order = (ids: string[], matches: StandingMatch[], tb?: Tiebreaker[], adjustments?: Record<string, number>, seed = 'ref') =>
  computeStandings(ids, matches, settings(tb), { adjustments, seed }).map((r) => r.participantId);

describe('départages : 20 scénarios de référence', () => {
  it('01 · points seuls', () => {
    // a 6, b 3, c 0
    expect(order(['c', 'b', 'a'], [P('a', 'b', 1, 0), P('b', 'c', 1, 0), P('a', 'c', 2, 0)])).toEqual(['a', 'b', 'c']);
  });

  it('02 · confrontation directe avant différence de buts générale', () => {
    // a 6 (+1), b 6 (+5), c 4, d 1 ; a a battu b
    const m = [P('a', 'b', 1, 0), P('c', 'd', 0, 0), P('a', 'c', 0, 1), P('b', 'd', 5, 0), P('a', 'd', 1, 0), P('b', 'c', 1, 0)];
    expect(order(['a', 'b', 'c', 'd'], m)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('03 · nul en confrontation directe : différence de buts générale', () => {
    // a 4 (+3), b 4 (+1)
    expect(order(['b', 'a', 'c'], [P('a', 'b', 1, 1), P('a', 'c', 3, 0), P('b', 'c', 1, 0)])).toEqual(['a', 'b', 'c']);
  });

  it('04 · même différence de buts : buts marqués', () => {
    // a 4 (4-3), b 4 (3-2) : diff +1 tous deux, a a marqué plus
    expect(order(['b', 'a', 'c'], [P('a', 'b', 2, 2), P('a', 'c', 2, 1), P('b', 'c', 1, 0)])).toEqual(['a', 'b', 'c']);
  });

  it('05 · tout égal sauf le nombre de victoires', () => {
    // y 4 ; a 3 (V+D, 1-1) et b 3 (3 nuls, 1-1) sans confrontation ; z 1 (0) devant x 1 (-1)
    const m = [P('a', 'x', 1, 0), P('y', 'a', 1, 0), P('b', 'x', 1, 1), P('b', 'y', 0, 0), P('b', 'z', 0, 0)];
    expect(order(['a', 'b', 'x', 'y', 'z'], m)).toEqual(['y', 'a', 'b', 'z', 'x']);
  });

  it('06 · cercle parfait à trois : tirage au sort reproductible', () => {
    const m = [P('a', 'b', 1, 0), P('b', 'c', 1, 0), P('c', 'a', 1, 0)];
    const r1 = order(['a', 'b', 'c'], m);
    expect(r1.slice().sort()).toEqual(['a', 'b', 'c']);
    expect(order(['c', 'a', 'b'], m)).toEqual(r1);
  });

  it('07 · égalité à trois tranchée par la diff. de buts du mini-championnat', () => {
    // a, b, c 6 pts ; mini-championnat : 3 pts chacun ; diff : a +1, b 0, c -1
    const m = [P('a', 'b', 2, 0), P('b', 'c', 2, 0), P('c', 'a', 1, 0), P('a', 'd', 1, 0), P('b', 'd', 1, 0), P('c', 'd', 1, 0)];
    expect(order(['d', 'c', 'b', 'a'], m)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('08 · aller-retour : diff. de buts sur les deux confrontations', () => {
    // a 6 (+2), b 6 (+5) ; confrontations : a 2-0 puis 0-1 -> a +1
    const m = [P('a', 'b', 2, 0), P('b', 'a', 1, 0), P('b', 'c', 5, 0), P('a', 'c', 1, 0)];
    expect(order(['b', 'a', 'c'], m)).toEqual(['a', 'b', 'c']);
  });

  it('09 · aller-retour parfaitement égal : diff. de buts générale', () => {
    // a 6 (+3), b 6 (+1) ; confrontations 2-0 / 0-2
    const m = [P('a', 'b', 2, 0), P('b', 'a', 2, 0), P('a', 'c', 3, 0), P('b', 'c', 1, 0)];
    expect(order(['b', 'a', 'c'], m)).toEqual(['a', 'b', 'c']);
  });

  it('10 · critère « buts marqués en confrontations directes »', () => {
    // trois nuls : 2 pts chacun ; buts en confrontations : b 3, a 2, c 1
    const m = [P('a', 'b', 2, 2), P('b', 'c', 1, 1), P('a', 'c', 0, 0)];
    expect(order(['a', 'b', 'c'], m, ['points', 'h2h_gf', 'lot'])).toEqual(['b', 'a', 'c']);
  });

  it('11 · retrait de points qui crée une égalité, tranchée par la confrontation directe', () => {
    // a 6 - 3 = 3, b 3 ; a a battu b
    const m = [P('a', 'b', 1, 0), P('a', 'c', 1, 0), P('b', 'c', 1, 0)];
    expect(order(['b', 'a', 'c'], m, undefined, { a: -3 })).toEqual(['a', 'b', 'c']);
  });

  it('12 · buts de forfait comptés dans les confrontations directes', () => {
    // b forfait contre a (3-0) ; cercle : 3 pts chacun ; diff. confrontations : a +2, c 0, b -2
    const m = [F('a', 'b', 'away'), P('b', 'c', 1, 0), P('c', 'a', 1, 0)];
    expect(order(['a', 'b', 'c'], m)).toEqual(['a', 'c', 'b']);
  });

  it('13 · double forfait : aucun point ni but', () => {
    // c 2 ; a 1 (1-1) et b 1 (0-0) : confrontation = double forfait, diff. égale, a a marqué plus
    const m = [F('a', 'b', 'double'), P('a', 'c', 1, 1), P('b', 'c', 0, 0)];
    expect(order(['b', 'a', 'c'], m)).toEqual(['c', 'a', 'b']);
  });

  it('14 · un match pas encore joué ne compte pas', () => {
    const rows = computeStandings(['a', 'b'], [P('a', 'b', 1, 0), LATER('b', 'a')], settings());
    expect(rows.map((r) => r.participantId)).toEqual(['a', 'b']);
    expect(rows[1]).toMatchObject({ played: 1, points: 0 });
  });

  it('15 · égalité totale à quatre : tirage au sort reproductible avec la graine', () => {
    const m = [P('a', 'b', 0, 0), P('c', 'd', 0, 0), P('a', 'c', 0, 0), P('b', 'd', 0, 0), P('a', 'd', 0, 0), P('b', 'c', 0, 0)];
    const r1 = order(['a', 'b', 'c', 'd'], m, undefined, undefined, 'graine-42');
    expect(order(['d', 'c', 'b', 'a'], m, undefined, undefined, 'graine-42')).toEqual(r1);
    expect(r1.slice().sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('16 · confrontation non jouée : diff. de buts générale', () => {
    // a 3 (+3), b 3 (+1) ; c 1 (-3), d 1 (-1) : c-d nul, d devant à la diff.
    const m = [P('a', 'c', 3, 0), P('b', 'd', 1, 0), P('c', 'd', 0, 0)];
    expect(order(['d', 'c', 'b', 'a'], m)).toEqual(['a', 'b', 'd', 'c']);
  });

  it('17 · ordre modifié : diff. de buts avant confrontation directe', () => {
    // a 6 (+2), b 6 (+5), c 3, d 0 ; a a battu b mais b a la meilleure diff.
    const m = [P('a', 'b', 1, 0), P('a', 'c', 1, 0), P('b', 'c', 5, 0), P('c', 'd', 1, 0), P('b', 'd', 1, 0)];
    expect(order(['a', 'b', 'c', 'd'], m)).toEqual(['a', 'b', 'c', 'd']);
    expect(order(['a', 'b', 'c', 'd'], m, ['points', 'gd', 'h2h_points', 'lot'])).toEqual(['b', 'a', 'c', 'd']);
  });

  it('18 · ordre modifié : victoires avant diff. de buts', () => {
    // y 4 ; a 3 (1 V, -2) et b 3 (0 V, 0) ; z 1 (0) devant x 1 (-1)
    const m = [P('a', 'x', 1, 0), P('y', 'a', 3, 0), P('b', 'x', 0, 0), P('b', 'y', 0, 0), P('b', 'z', 0, 0)];
    expect(order(['a', 'b', 'x', 'y', 'z'], m, ['points', 'wins', 'gd', 'lot'])).toEqual(['y', 'a', 'b', 'z', 'x']);
  });

  it('19 · mêmes résultats, ordre par défaut : la diff. passe avant les victoires', () => {
    const m = [P('a', 'x', 1, 0), P('y', 'a', 3, 0), P('b', 'x', 0, 0), P('b', 'y', 0, 0), P('b', 'z', 0, 0)];
    expect(order(['a', 'b', 'x', 'y', 'z'], m)).toEqual(['y', 'b', 'a', 'z', 'x']);
  });

  it('20 · championnat complet à 5 avec égalité à trois', () => {
    // a 7 ; b, d, e 5 (trois nuls entre eux) -> diff. : b +1, d +1, e -2 -> buts : b 6, d 4 ; c 4
    const m = [
      P('a', 'b', 2, 1), P('a', 'c', 1, 1), P('a', 'd', 0, 2), P('a', 'e', 3, 0),
      P('b', 'c', 2, 0), P('b', 'd', 1, 1), P('b', 'e', 2, 2),
      P('c', 'd', 1, 0), P('c', 'e', 0, 1),
      P('d', 'e', 1, 1),
    ];
    const rows = computeStandings(['e', 'd', 'c', 'b', 'a'], m, settings());
    expect(rows.map((r) => r.participantId)).toEqual(['a', 'b', 'd', 'e', 'c']);
    expect(rows.map((r) => r.points)).toEqual([7, 5, 5, 5, 4]);
  });
});
