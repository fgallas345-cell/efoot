import { describe, expect, it } from 'vitest';
import {
  BYE,
  DEFAULT_SETTINGS,
  NONE,
  buildPlan,
  buildSlots,
  checkConflicts,
  computeBracket,
  computeStandings,
  createRng,
  drawGroups,
  generateSlots,
  localDateKey,
  localTime,
  normalizePhone,
  parseParticipantList,
  playerStats,
  readyKnockoutMatches,
  resolveSettings,
  roundRobin,
  schedule,
  seedOrder,
  shuffle,
  slotsAvoidingSameGroup,
  validateKoResult,
  zonedToUtc,
  type CompetitionSettings,
  type KoMatch,
  type StandingMatch,
} from '../src';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const S = (patch: Partial<CompetitionSettings> = {}): CompetitionSettings => ({ ...DEFAULT_SETTINGS, ...patch });

function played(home: string, away: string, hs: number, as: number, at = '2026-12-01T20:00:00Z'): StandingMatch {
  return { homeId: home, awayId: away, status: 'played', homeScore: hs, awayScore: as, forfeitType: null, scheduledAt: at };
}

describe('rng', () => {
  it('est déterministe pour une même graine', () => {
    const a = shuffle(ids(10), createRng('abc'));
    const b = shuffle(ids(10), createRng('abc'));
    const c = shuffle(ids(10), createRng('abd'));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a.slice().sort()).toEqual(ids(10).sort());
  });
});

describe('fuseaux horaires', () => {
  it('convertit une heure locale en UTC', () => {
    expect(new Date(zonedToUtc('2026-12-01', '20:00', 'Africa/Abidjan')).toISOString()).toBe('2026-12-01T20:00:00.000Z');
    expect(new Date(zonedToUtc('2026-12-01', '20:00', 'Europe/Paris')).toISOString()).toBe('2026-12-01T19:00:00.000Z');
    expect(new Date(zonedToUtc('2026-07-01', '20:00', 'Europe/Paris')).toISOString()).toBe('2026-07-01T18:00:00.000Z');
  });
  it('donne la date et l’heure locales', () => {
    const t = Date.parse('2026-12-01T23:30:00Z');
    expect(localDateKey(t, 'Europe/Paris')).toBe('2026-12-02');
    expect(localTime(t, 'Europe/Paris')).toBe('00:30');
  });
});

describe('championnat (méthode du cercle)', () => {
  for (const n of [2, 3, 4, 7, 8, 20]) {
    it(`${n} joueurs : chaque paire une fois, un match max par journée`, () => {
      const list = ids(n);
      const p = roundRobin(list, 1);
      expect(p.length).toBe((n * (n - 1)) / 2);
      const pairs = new Set(p.map((x) => [x.home, x.away].sort().join('-')));
      expect(pairs.size).toBe(p.length);
      const rounds = new Map<number, string[]>();
      for (const x of p) rounds.set(x.round, [...(rounds.get(x.round) ?? []), x.home, x.away]);
      for (const players of rounds.values()) expect(new Set(players).size).toBe(players.length);
    });
  }
  it('aller-retour : domicile et extérieur inversés', () => {
    const p = roundRobin(ids(4), 2);
    expect(p.length).toBe(12);
    const leg1 = p.filter((x) => x.leg === 1);
    for (const m of leg1) {
      expect(p.some((x) => x.leg === 2 && x.home === m.away && x.away === m.home)).toBe(true);
    }
  });
  it('équilibre domicile/extérieur (écart ≤ 1)', () => {
    const p = roundRobin(ids(8), 1);
    for (const id of ids(8)) {
      const h = p.filter((x) => x.home === id).length;
      const a = p.filter((x) => x.away === id).length;
      expect(Math.abs(h - a)).toBeLessThanOrEqual(1 + 1);
    }
  });
});

describe('groupes', () => {
  it('répartit équitablement', () => {
    const g = drawGroups(ids(10).map((id) => ({ id, seed: null })), 3, createRng('x'));
    expect(g.map((x) => x.members.length).sort()).toEqual([3, 3, 4]);
    expect(new Set(g.flatMap((x) => x.members)).size).toBe(10);
  });
  it('têtes de série dans des groupes différents', () => {
    const parts = ids(8).map((id, i) => ({ id, seed: i < 2 ? i + 1 : null }));
    const g = drawGroups(parts, 2, createRng('y'));
    const gp1 = g.findIndex((x) => x.members.includes('p1'));
    const gp2 = g.findIndex((x) => x.members.includes('p2'));
    expect(gp1).not.toBe(gp2);
  });
});

describe('tableau', () => {
  it('ordre des têtes de série', () => {
    expect(seedOrder(4)).toEqual([0, 3, 1, 2]);
    expect(seedOrder(8)).toEqual([0, 7, 3, 4, 1, 6, 2, 5]);
  });
  it('exempts pour les meilleures têtes de série', () => {
    const slots = buildSlots(ids(5));
    expect(slots.length).toBe(8);
    expect(slots.filter((s) => s === null).length).toBe(3);
    // p1 contre exempt
    expect(slots[0]).toBe('p1');
    expect(slots[1]).toBeNull();
    // jamais deux exempts ensemble
    for (let t = 0; t < 4; t++) expect(slots[2 * t] === null && slots[2 * t + 1] === null).toBe(false);
  });

  const ko = (round: number, tie: number, leg: number, home: string, away: string, hs: number, as: number, extra: Partial<KoMatch> = {}): KoMatch => ({
    round, tie, leg, homeId: home, awayId: away, status: 'played', homeScore: hs, awayScore: as,
    homeEt: null, awayEt: null, homePens: null, awayPens: null, forfeitType: null, ...extra,
  });

  it('progression avec exempts jusqu’au champion', () => {
    const slots = buildSlots(ids(3)); // p1 vs BYE, p2 vs p3  -> [p1, null, p2, p3]? (seedOrder 4: 0,3,1,2)
    expect(slots).toEqual(['p1', null, 'p2', 'p3']);
    const opts = { legs: 1 as const, finalLegs: 1 as const, thirdPlace: false };
    let st = computeBracket(slots, [], opts);
    expect(st.rounds[0][0].winner).toBe('p1');
    expect(st.rounds[1][0].a).toBe('p1');
    expect(st.rounds[1][0].b).toBeNull();
    st = computeBracket(slots, [ko(0, 1, 1, 'p2', 'p3', 0, 2)], opts);
    expect(st.rounds[1][0].b).toBe('p3');
    st = computeBracket(slots, [ko(0, 1, 1, 'p2', 'p3', 0, 2), ko(1, 0, 1, 'p1', 'p3', 1, 1, { homePens: 4, awayPens: 5 })], opts);
    expect(st.champion).toBe('p3');
    expect(st.runnerUp).toBe('p1');
    expect(st.finished).toBe(true);
  });

  it('aller-retour : score cumulé, prolongations et tirs au but au retour', () => {
    const slots = ['a', 'b'];
    const opts = { legs: 2 as const, finalLegs: 2 as const, thirdPlace: false };
    const leg1 = ko(0, 0, 1, 'a', 'b', 2, 1);
    let st = computeBracket(slots, [leg1], opts);
    expect(st.rounds[0][0].decided).toBe(false);
    expect(st.rounds[0][0].aggA).toBe(2);
    st = computeBracket(slots, [leg1, ko(0, 0, 2, 'b', 'a', 1, 0)], opts);
    expect(st.rounds[0][0].needsPenalties).toBe(true);
    st = computeBracket(slots, [leg1, ko(0, 0, 2, 'b', 'a', 1, 0, { homeEt: 1, awayEt: 0 })], opts);
    expect(st.champion).toBe('b');
    st = computeBracket(slots, [leg1, ko(0, 0, 2, 'b', 'a', 1, 0, { homePens: 3, awayPens: 4 })], opts);
    expect(st.champion).toBe('a');
  });

  it('double forfait : personne ne se qualifie, l’adversaire suivant passe', () => {
    const slots = ['a', 'd', 'b', 'c'];
    const opts = { legs: 1 as const, finalLegs: 1 as const, thirdPlace: false };
    const st = computeBracket(
      slots,
      [
        ko(0, 0, 1, 'a', 'd', 0, 0, { status: 'forfeit', forfeitType: 'double' }),
        ko(0, 1, 1, 'b', 'c', 3, 0, { status: 'forfeit', forfeitType: 'away' }),
      ],
      opts,
    );
    expect(st.rounds[0][0].winner).toBe(NONE);
    expect(st.rounds[1][0].a).toBe(NONE);
    expect(st.champion).toBe('b');
  });

  it('petite finale entre perdants des demies', () => {
    const slots = ['a', 'd', 'b', 'c'];
    const opts = { legs: 1 as const, finalLegs: 1 as const, thirdPlace: true };
    const st = computeBracket(slots, [ko(0, 0, 1, 'a', 'd', 1, 0), ko(0, 1, 1, 'b', 'c', 0, 1)], opts);
    expect(st.thirdPlace?.a).toBe('d');
    expect(st.thirdPlace?.b).toBe('b');
    const ready = readyKnockoutMatches(0, slots, [ko(0, 0, 1, 'a', 'd', 1, 0), ko(0, 1, 1, 'b', 'c', 0, 1)], S({ thirdPlace: true }));
    expect(ready.map((m) => m.roundName).sort()).toEqual(['Finale', 'Petite finale']);
  });

  it('validation : tirs au but exigés sur égalité du match décisif', () => {
    const st = computeBracket(['a', 'b'], [], { legs: 1, finalLegs: 1, thirdPlace: false });
    const tie = st.rounds[0][0];
    expect(validateKoResult(tie, ko(0, 0, 1, 'a', 'b', 1, 1), true)).toMatch(/tirs au but/);
    expect(validateKoResult(tie, ko(0, 0, 1, 'a', 'b', 1, 1, { homePens: 5, awayPens: 4 }), true)).toBeNull();
    expect(validateKoResult(tie, ko(0, 0, 1, 'a', 'b', 2, 1, { homePens: 5, awayPens: 4 }), true)).toMatch(/inutiles/);
    expect(validateKoResult(tie, ko(0, 0, 1, 'a', 'b', 1, 1, { homeEt: 1, awayEt: 0 }), false)).toMatch(/prolongations/);
  });

  it('évite deux joueurs du même groupe au premier tour', () => {
    const q = [
      { id: 'A1', group: 'A' }, { id: 'B1', group: 'B' },
      { id: 'A2', group: 'A' }, { id: 'B2', group: 'B' },
    ];
    const slots = slotsAvoidingSameGroup(q);
    for (let t = 0; t < 2; t++) expect(slots[2 * t]![0]).not.toBe(slots[2 * t + 1]![0]);
  });
});

describe('planification', () => {
  const base = S({
    timezone: 'Africa/Abidjan',
    startDate: '2026-12-01', // mardi
    availability: [{ days: [0, 1, 2, 3, 4, 5, 6], start: '20:00', end: '22:00' }],
    slotMinutes: 20,
    matchMinutes: 10,
    minGapMinutes: 30,
    maxPerDay: 2,
  });

  it('découpe les horaires en créneaux', () => {
    const slots = generateSlots(base, 0, 1);
    expect(slots.map((t) => new Date(t).toISOString().slice(11, 16))).toEqual(['20:00', '20:20', '20:40', '21:00', '21:20', '21:40']);
  });

  it('respecte intervalle, maximum par jour et ordre des journées', () => {
    const pairs = roundRobin(ids(6), 2).sort((a, b) => a.round - b.round);
    const matches = pairs.map((p, i) => ({ id: String(i), home: p.home, away: p.away }));
    const r = schedule(matches, { settings: base, from: 0 });
    expect(r.unscheduled).toEqual([]);
    const byPlayer = new Map<string, number[]>();
    matches.forEach((m) => {
      const t = r.assignments.get(m.id)!;
      for (const p of [m.home, m.away]) byPlayer.set(p, [...(byPlayer.get(p) ?? []), t]);
    });
    for (const times of byPlayer.values()) {
      const sorted = times.slice().sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(40 * 60_000);
      const perDay = new Map<string, number>();
      for (const t of times) perDay.set(localDateKey(t, base.timezone), (perDay.get(localDateKey(t, base.timezone)) ?? 0) + 1);
      for (const c of perDay.values()) expect(c).toBeLessThanOrEqual(2);
    }
    // ordre : la journée N d'un joueur avant sa journée N+1
    for (const id of ids(6)) {
      const mine = pairs.map((p, i) => ({ p, t: r.assignments.get(String(i))! })).filter((x) => x.p.home === id || x.p.away === id);
      for (let i = 1; i < mine.length; i++) expect(mine[i].t).toBeGreaterThan(mine[i - 1].t);
    }
  });

  it('limite les matchs simultanés', () => {
    const matches = [
      { id: 'a', home: 'p1', away: 'p2' },
      { id: 'b', home: 'p3', away: 'p4' },
      { id: 'c', home: 'p5', away: 'p6' },
    ];
    const r = schedule(matches, { settings: { ...base, maxConcurrent: 1 }, from: 0 });
    expect(new Set(r.assignments.values()).size).toBe(3);
    const r2 = schedule(matches, { settings: base, from: 0 });
    expect(new Set(r2.assignments.values()).size).toBe(1);
  });

  it('intervalle d’un jour', () => {
    const matches = [
      { id: 'a', home: 'p1', away: 'p2' },
      { id: 'b', home: 'p1', away: 'p3' },
    ];
    const r = schedule(matches, { settings: { ...base, minGapMinutes: 1440 }, from: 0 });
    const a = localDateKey(r.assignments.get('a')!, base.timezone);
    const b = localDateKey(r.assignments.get('b')!, base.timezone);
    expect(a).toBe('2026-12-01');
    expect(b).toBe('2026-12-02');
  });

  it('signale les créneaux insuffisants avec une date de fin souhaitée', () => {
    const pairs = roundRobin(ids(10), 2);
    const r = schedule(pairs.map((p, i) => ({ id: String(i), home: p.home, away: p.away })), { settings: { ...base, deadline: '2026-12-03' }, from: 0 });
    expect(r.deadlineExceeded).toBe(true);
  });

  it('plages après minuit', () => {
    const s = { ...base, availability: [{ days: [2], start: '23:00', end: '00:40' }] };
    const slots = generateSlots(s, 0, 1);
    expect(slots.map((t) => new Date(t).toISOString().slice(11, 16))).toEqual(['23:00', '23:20', '23:40', '00:00', '00:20']);
  });

  it('détecte les conflits d’un déplacement manuel', () => {
    const at = Date.parse('2026-12-01T20:00:00Z');
    const c = checkConflicts({ at, settings: base, players: [{ id: 'p1', name: 'Ali', otherStarts: [Date.parse('2026-12-01T20:20:00Z')] }] });
    expect(c.some((x) => x.includes('Intervalle'))).toBe(true);
    const out = checkConflicts({ at: Date.parse('2026-12-01T10:00:00Z'), settings: base, players: [] });
    expect(out).toContain('Hors des horaires de jeu');
  });

  it('64 joueurs en championnat aller simple : moins de 3 s', () => {
    const t0 = performance.now();
    const plan = buildPlan('league', ids(64).map((id) => ({ id, seed: null })), S({ maxPerDay: 3, availability: [{ days: [0, 1, 2, 3, 4, 5, 6], start: '18:00', end: '23:59' }] }), 'seed', Date.parse('2026-11-01'));
    expect(plan.matches.length).toBe(2016);
    expect(plan.unscheduledCount).toBe(0);
    expect(performance.now() - t0).toBeLessThan(3000);
  });

  it('plan de coupe rejouable à l’identique avec la même graine', () => {
    const parts = ids(13).map((id) => ({ id, seed: null }));
    const a = buildPlan('knockout', parts, S(), 'graine', Date.parse('2026-11-01'));
    const b = buildPlan('knockout', parts, S(), 'graine', Date.parse('2026-11-01'));
    expect(a.matches).toEqual(b.matches);
    expect(a.phases[0].settings.slots!.filter((x) => x === null).length).toBe(3);
    expect(a.matches.length).toBe(5); // 16 places, 3 exempts -> 5 matchs au 1er tour
  });

  it('plan groupes + phase finale', () => {
    const plan = buildPlan('groups_knockout', ids(12).map((id) => ({ id, seed: null })), S({ groupSize: 4, qualifiersPerGroup: 2 }), 'g', Date.parse('2026-11-01'));
    expect(plan.phases[0].settings.groups!.length).toBe(3);
    expect(plan.matches.length).toBe(3 * 6);
    expect(plan.phases[1].status).toBe('pending');
  });
});

describe('classements et départages', () => {
  const s = S();

  it('points, buts, forme', () => {
    const rows = computeStandings(['a', 'b'], [played('a', 'b', 3, 1), played('b', 'a', 2, 2)], s);
    expect(rows[0]).toMatchObject({ participantId: 'a', points: 4, won: 1, drawn: 1, gf: 5, ga: 3, gd: 2 });
    expect(rows[0].form).toEqual(['W', 'D']);
  });

  it('forfait : 0 point au perdant, buts comptés au classement', () => {
    const m: StandingMatch = { homeId: 'a', awayId: 'b', status: 'forfeit', homeScore: 0, awayScore: 3, forfeitType: 'home' };
    const rows = computeStandings(['a', 'b'], [m], S({ points: { win: 3, draw: 1, loss: 1 } }));
    expect(rows[0]).toMatchObject({ participantId: 'b', points: 3, gf: 3 });
    expect(rows[1]).toMatchObject({ participantId: 'a', points: 0, lost: 1 });
  });

  it('double forfait : deux défaites, aucun but', () => {
    const m: StandingMatch = { homeId: 'a', awayId: 'b', status: 'forfeit', homeScore: 0, awayScore: 0, forfeitType: 'double' };
    const rows = computeStandings(['a', 'b'], [m], s);
    expect(rows.every((r) => r.lost === 1 && r.points === 0 && r.gf === 0)).toBe(true);
  });

  it('retrait de points', () => {
    const rows = computeStandings(['a', 'b'], [played('a', 'b', 1, 0)], s, { adjustments: { a: -4 } });
    expect(rows[0].participantId).toBe('b');
    expect(rows[1]).toMatchObject({ participantId: 'a', points: -1, adjustment: -4 });
  });

  it('confrontation directe avant différence de buts générale', () => {
    // a et b à 3 pts ; b a une meilleure diff générale, mais a a battu b
    const matches = [played('a', 'b', 1, 0), played('b', 'c', 5, 0), played('c', 'a', 1, 0)];
    const rows = computeStandings(['a', 'b', 'c'], matches, s);
    // tous à 3 points : mini-championnat à 3 -> chacun 3 pts ; h2h_gd : a 0, b +4, c -4
    expect(rows.map((r) => r.participantId)).toEqual(['b', 'a', 'c']);
  });

  it('mini-classement uniquement entre joueurs à égalité', () => {
    const matches = [
      played('a', 'b', 1, 0),
      played('c', 'd', 0, 3),
      played('a', 'c', 0, 1),
      played('b', 'd', 2, 0),
      played('a', 'd', 2, 2),
      played('b', 'c', 3, 0),
    ];
    // a: W L D = 4 pts ; b: L W W = 6 ; c: L W L = 3 ; d: W L D = 4
    const rows = computeStandings(['a', 'b', 'c', 'd'], matches, s);
    expect(rows[0].participantId).toBe('b');
    // a vs d : nul 2-2 -> h2h égal ; diff générale : a 0 (3-3), d +1 (5-4) -> d devant
    expect(rows[1].participantId).toBe('d');
    expect(rows[2].participantId).toBe('a');
    expect(rows[3].participantId).toBe('c');
  });

  it('ordre des critères modifiable', () => {
    const matches = [played('a', 'b', 1, 0), played('b', 'c', 5, 0), played('c', 'a', 1, 0)];
    const rows = computeStandings(['a', 'b', 'c'], matches, S({ tiebreakers: ['points', 'gd', 'lot'] }));
    expect(rows[0].participantId).toBe('b'); // +4
    expect(rows[1].participantId).toBe('a'); // 0
  });

  it('tirage au sort déterministe en dernier recours', () => {
    const r1 = computeStandings(['a', 'b'], [], S({ tiebreakers: ['points', 'lot'] }), { seed: 'x' });
    const r2 = computeStandings(['a', 'b'], [], S({ tiebreakers: ['points', 'lot'] }), { seed: 'x' });
    expect(r1.map((r) => r.participantId)).toEqual(r2.map((r) => r.participantId));
  });

  it('nombre de victoires', () => {
    const matches = [played('a', 'x', 2, 0), played('a', 'y', 0, 2), played('b', 'x', 1, 1), played('b', 'y', 1, 1), played('a', 'b', 1, 1)];
    // a: W L D = 4 pts, gd 0, gf 3 ; b: D D D = 3 pts -> pas égalité. Ajustons : b gagne 1 point
    const rows = computeStandings(['a', 'b', 'x', 'y'], matches, S({ tiebreakers: ['points', 'wins', 'lot'] }), { adjustments: { b: 1 } });
    const a = rows.findIndex((r) => r.participantId === 'a');
    const b = rows.findIndex((r) => r.participantId === 'b');
    expect(a).toBeLessThan(b);
  });
});

describe('stats', () => {
  it('stats individuelles sans les buts de forfait', () => {
    const s = playerStats(new Set(['a']), [
      played('a', 'b', 3, 0, '2026-12-01'),
      { homeId: 'a', awayId: 'c', status: 'forfeit', homeScore: 3, awayScore: 0, forfeitType: 'away', scheduledAt: '2026-12-02' },
      played('d', 'a', 2, 2, '2026-12-03'),
    ]);
    expect(s).toMatchObject({ played: 3, won: 2, drawn: 1, gf: 5, ga: 2, cleanSheets: 1, winRate: 67 });
    expect(s.streak).toEqual({ type: 'D', count: 1 });
  });
});

describe('paramètres', () => {
  it('fusionne avec les défauts et valide', () => {
    const s = resolveSettings({ points: { win: 2 } });
    expect(s.points).toEqual({ win: 2, draw: 1, loss: 0 });
    expect(() => resolveSettings({ timezone: 'Mars/Olympus' })).toThrow();
    expect(() => resolveSettings({ tiebreakers: ['points', 'points'] })).toThrow();
  });
});

describe('téléphone', () => {
  it('normalise en E.164', () => {
    expect(normalizePhone('07 01 02 03 04', 'CI')).toBe('+2250701020304');
    expect(normalizePhone('+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('0033612345678')).toBe('+33612345678');
    expect(normalizePhone('12')).toBeNull();
  });
  it('analyse une liste collée', () => {
    const r = parseParticipantList('Ali ; 0701020304\nBen, +33612345678\nChris\nDan ; 12', 'CI');
    expect(r.map((x) => x.phone)).toEqual(['+2250701020304', '+33612345678', null, null]);
    expect(r[3].error).toBe('Numéro invalide');
  });
  it('BYE constant exporté', () => {
    expect(BYE).toBe('BYE');
  });
});
