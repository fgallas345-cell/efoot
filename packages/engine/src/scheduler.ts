import type { CompetitionSettings } from './settings';
import { addDays, daysBetween, localDateKey, timeToMinutes, weekdayOf, zonedToUtc } from './tz';

/**
 * Planification automatique : découpe les jours/heures de jeu en créneaux,
 * puis place les matchs dans l'ordre donné, au plus tôt, en respectant :
 *  - l'intervalle minimum entre deux matchs d'un même joueur,
 *  - le maximum de matchs par joueur et par jour,
 *  - le nombre de matchs simultanés,
 *  - l'ordre des matchs de chaque joueur (journée N avant journée N+1).
 */

export interface ScheduleMatch {
  id: string;
  home: string;
  away: string;
}

export interface BusyEntry {
  playerId: string;
  start: number;
}

export interface ScheduleOptions {
  settings: CompetitionSettings;
  /** Aucun match avant cet instant (ms). Le début de compétition est aussi respecté. */
  from: number;
  /** Matchs déjà programmés (autres tours, autres phases). */
  busy?: BusyEntry[];
  /** Instants de début des matchs déjà programmés (pour la limite de simultanéité). */
  occupied?: number[];
  horizonDays?: number;
}

export interface ScheduleResult {
  assignments: Map<string, number>;
  unscheduled: string[];
  /** Fin du dernier match placé (ms) */
  end: number | null;
  deadlineExceeded: boolean;
}

const MIN = 60_000;

/** Liste triée des débuts de créneaux entre `from` et l'horizon. */
export function generateSlots(settings: CompetitionSettings, from: number, horizonDays = 730): number[] {
  const tz = settings.timezone;
  const startMs = Math.max(from, zonedToUtc(settings.startDate, '00:00', tz));
  const firstDay = addDays(localDateKey(startMs, tz), -1); // la veille, pour les plages après minuit
  const slotMs = settings.slotMinutes * MIN;
  const set = new Set<number>();
  for (let d = 0; d <= horizonDays; d++) {
    const date = addDays(firstDay, d);
    const wd = weekdayOf(date);
    for (const rule of settings.availability) {
      if (!rule.days.includes(wd)) continue;
      const ws = zonedToUtc(date, rule.start, tz);
      const overnight = timeToMinutes(rule.end) <= timeToMinutes(rule.start);
      const we = zonedToUtc(overnight ? addDays(date, 1) : date, rule.end, tz);
      for (let t = ws; t + slotMs <= we; t += slotMs) {
        if (t >= startMs) set.add(t);
      }
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

interface PlayerState {
  starts: number[];
  days: Map<string, number>;
  last: number;
}

function lowerBound(arr: number[], v: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function gapOk(a: number, b: number, settings: CompetitionSettings, dayKeyA?: string, dayKeyB?: string): boolean {
  const gap = settings.minGapMinutes;
  if (gap >= 1440 && gap % 1440 === 0) {
    const ka = dayKeyA ?? localDateKey(a, settings.timezone);
    const kb = dayKeyB ?? localDateKey(b, settings.timezone);
    return Math.abs(daysBetween(ka, kb)) >= gap / 1440;
  }
  return Math.abs(a - b) >= (settings.matchMinutes + gap) * MIN && Math.abs(a - b) >= settings.slotMinutes * MIN;
}

export function schedule(matches: readonly ScheduleMatch[], opts: ScheduleOptions): ScheduleResult {
  const { settings } = opts;
  const tz = settings.timezone;
  const slots = generateSlots(settings, opts.from, opts.horizonDays ?? 730);
  const dayKeys = new Map<number, string>();
  const dayOf = (t: number) => {
    let k = dayKeys.get(t);
    if (!k) {
      k = localDateKey(t, tz);
      dayKeys.set(t, k);
    }
    return k;
  };

  const players = new Map<string, PlayerState>();
  const player = (id: string) => {
    let p = players.get(id);
    if (!p) {
      p = { starts: [], days: new Map(), last: -Infinity };
      players.set(id, p);
    }
    return p;
  };
  for (const b of opts.busy ?? []) {
    const p = player(b.playerId);
    p.starts.push(b.start);
    const k = dayOf(b.start);
    p.days.set(k, (p.days.get(k) ?? 0) + 1);
    p.last = Math.max(p.last, b.start);
  }
  const concurrent = new Map<number, number>();
  for (const t of opts.occupied ?? []) concurrent.set(t, (concurrent.get(t) ?? 0) + 1);

  const assignments = new Map<string, number>();
  const unscheduled: string[] = [];
  let end: number | null = null;

  for (const m of matches) {
    const ph = player(m.home);
    const pa = player(m.away);
    const after = Math.max(ph.last, pa.last);
    let i = after === -Infinity ? 0 : lowerBound(slots, after + 1);
    let placed: number | null = null;
    for (; i < slots.length; i++) {
      const t = slots[i];
      if (settings.maxConcurrent > 0 && (concurrent.get(t) ?? 0) >= settings.maxConcurrent) continue;
      const k = dayOf(t);
      if ((ph.days.get(k) ?? 0) >= settings.maxPerDay) continue;
      if ((pa.days.get(k) ?? 0) >= settings.maxPerDay) continue;
      if (!ph.starts.every((s) => gapOk(s, t, settings, dayOf(s), k))) continue;
      if (!pa.starts.every((s) => gapOk(s, t, settings, dayOf(s), k))) continue;
      placed = t;
      break;
    }
    if (placed === null) {
      unscheduled.push(m.id);
      continue;
    }
    assignments.set(m.id, placed);
    const k = dayOf(placed);
    for (const p of [ph, pa]) {
      p.starts.push(placed);
      p.days.set(k, (p.days.get(k) ?? 0) + 1);
      p.last = Math.max(p.last, placed);
    }
    concurrent.set(placed, (concurrent.get(placed) ?? 0) + 1);
    const finish = placed + settings.slotMinutes * MIN;
    end = end === null ? finish : Math.max(end, finish);
  }

  let deadlineExceeded = unscheduled.length > 0;
  if (settings.deadline && end !== null) {
    const deadlineEnd = zonedToUtc(addDays(settings.deadline, 1), '00:00', tz);
    if (end > deadlineEnd) deadlineExceeded = true;
  }
  return { assignments, unscheduled, end, deadlineExceeded };
}

/** Le créneau est-il dans les horaires de jeu ? */
export function isWithinAvailability(t: number, settings: CompetitionSettings): boolean {
  const tz = settings.timezone;
  const date = localDateKey(t, tz);
  for (const d of [addDays(date, -1), date]) {
    const wd = weekdayOf(d);
    for (const rule of settings.availability) {
      if (!rule.days.includes(wd)) continue;
      const ws = zonedToUtc(d, rule.start, tz);
      const overnight = timeToMinutes(rule.end) <= timeToMinutes(rule.start);
      const we = zonedToUtc(overnight ? addDays(d, 1) : d, rule.end, tz);
      if (t >= ws && t + settings.matchMinutes * MIN <= we) return true;
    }
  }
  return false;
}

export interface ConflictCheckInput {
  at: number;
  players: { id: string; name: string; otherStarts: number[] }[];
  settings: CompetitionSettings;
}

/** Conflits d'un déplacement manuel (le déplacement reste accepté, mais signalé). */
export function checkConflicts({ at, players, settings }: ConflictCheckInput): string[] {
  const out: string[] = [];
  if (!isWithinAvailability(at, settings)) out.push('Hors des horaires de jeu');
  const k = localDateKey(at, settings.timezone);
  for (const p of players) {
    if (p.otherStarts.some((s) => !gapOk(s, at, settings))) {
      out.push(`Intervalle minimum non respecté pour ${p.name}`);
    }
    const sameDay = p.otherStarts.filter((s) => localDateKey(s, settings.timezone) === k).length;
    if (sameDay + 1 > settings.maxPerDay) {
      out.push(`Plus de ${settings.maxPerDay} match(s) le même jour pour ${p.name}`);
    }
  }
  return out;
}
