import { type Rng, shuffle } from './rng';

export interface Pairing {
  /** Journée (0-based) */
  round: number;
  home: string;
  away: string;
  /** 1 = aller, 2 = retour */
  leg: number;
}

/**
 * Championnat tous contre tous, méthode du cercle.
 * Nombre impair : un joueur est exempt à chaque journée.
 * Aller-retour : la phase retour reprend l'ordre des journées en inversant domicile/extérieur.
 */
export function roundRobin(ids: readonly string[], legs: 1 | 2 = 1): Pairing[] {
  if (ids.length < 2) return [];
  const list: (string | null)[] = ids.slice();
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const rounds = n - 1;
  const half = n / 2;
  const out: Pairing[] = [];
  let arr = list.slice();
  const homeCount = new Map<string, number>();
  const awayCount = new Map<string, number>();
  const balance = (id: string) => (homeCount.get(id) ?? 0) - (awayCount.get(id) ?? 0);

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a === null || b === null) continue;
      // Domicile à celui qui a le moins reçu ; à égalité, alternance
      let homeIsA: boolean;
      if (balance(a) !== balance(b)) homeIsA = balance(a) < balance(b);
      else homeIsA = (r + i) % 2 === 0;
      const home = homeIsA ? a : b;
      const away = homeIsA ? b : a;
      homeCount.set(home, (homeCount.get(home) ?? 0) + 1);
      awayCount.set(away, (awayCount.get(away) ?? 0) + 1);
      out.push({ round: r, home, away, leg: 1 });
    }
    // rotation : le premier reste fixe
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }

  if (legs === 2) {
    const first = out.slice();
    for (const p of first) {
      out.push({ round: p.round + rounds, home: p.away, away: p.home, leg: 2 });
    }
  }
  return out;
}

export const GROUP_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export interface GroupDraw {
  label: string;
  members: string[];
}

/**
 * Répartition en groupes.
 * - Sans têtes de série : mélange puis distribution circulaire.
 * - Avec têtes de série (seed) : chapeaux de taille `groupCount` dans l'ordre des seeds,
 *   chaque chapeau mélangé puis distribué un par groupe.
 */
export function drawGroups(
  participants: readonly { id: string; seed: number | null }[],
  groupCount: number,
  rng: Rng,
): GroupDraw[] {
  const groups: GroupDraw[] = Array.from({ length: groupCount }, (_, i) => ({
    label: GROUP_LABELS[i] ?? `G${i + 1}`,
    members: [],
  }));
  const ordered = orderBySeed(participants, rng);
  for (let p = 0; p * groupCount < ordered.length; p++) {
    const pot = shuffle(ordered.slice(p * groupCount, (p + 1) * groupCount), rng);
    // Le chapeau partiel (dernier) va dans des groupes tirés au sort
    const targets = shuffle(
      groups.map((_, i) => i),
      rng,
    ).sort((a, b) => groups[a].members.length - groups[b].members.length);
    pot.forEach((id, k) => groups[targets[k]].members.push(id));
  }
  return groups;
}

/** Ordonne par tête de série (1 = meilleure), les non-classés à la fin dans un ordre aléatoire. */
export function orderBySeed(participants: readonly { id: string; seed: number | null }[], rng: Rng): string[] {
  const seeded = participants
    .filter((p) => p.seed !== null && p.seed !== undefined)
    .sort((a, b) => (a.seed as number) - (b.seed as number))
    .map((p) => p.id);
  const unseeded = shuffle(
    participants.filter((p) => p.seed === null || p.seed === undefined).map((p) => p.id),
    rng,
  );
  // Si personne n'est tête de série, ordre totalement aléatoire
  return [...seeded, ...unseeded];
}
