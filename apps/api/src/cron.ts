import { addDays, localDateKey, readSettings } from '@efoot/engine';
import { pool, q, tx } from './db';
import { notify } from './notify';
import { emitCompetition } from './realtime';
import { applyForfeit, fmtDate } from './services/competition';
import type { CompRow } from './services/mappers';

/**
 * Tâches planifiées (toutes les minutes). Avec Supabase : pg_cron + Edge Function.
 *  - rappel « ton match demain » (24 h avant) et « ton match dans 1 h »
 *  - passage en « attente de résultat » après l'heure + délai de forfait, alerte organisateur
 *  - sans résultat après le délai choisi : alerte puis double forfait automatique si l'option est active
 */

interface Row {
  id: string;
  competition_id: string;
  scheduled_at: string;
  status: string;
  round_name: string | null;
  home_name: string;
  away_name: string;
  home_user: string | null;
  away_user: string | null;
  organizer_id: string;
  settings: unknown;
  comp_name: string;
  slug: string;
  reminded_day: boolean;
  reminded_hour: boolean;
  alerted_awaiting: boolean;
  alerted_timeout: boolean;
}

const BASE = `
  select m.id, m.competition_id, m.scheduled_at, m.status, m.round_name, m.reminded_day, m.reminded_hour, m.alerted_awaiting, m.alerted_timeout,
         hp.display_name as home_name, ap.display_name as away_name, hp.user_id as home_user, ap.user_id as away_user,
         c.organizer_id, c.settings, c.name as comp_name, c.slug
  from matches m
  join competitions c on c.id = m.competition_id
  join participants hp on hp.id = m.home_id
  join participants ap on ap.id = m.away_id
  where c.status = 'published' and c.blocked_at is null and m.scheduled_at is not null`;

export async function runCron(now = Date.now()): Promise<void> {
  const nowIso = new Date(now).toISOString();
  const touched = new Set<string>();

  // Rappels
  const soon = await q<Row>(pool, `${BASE} and m.status = 'scheduled' and m.scheduled_at > $1 and m.scheduled_at <= $1::timestamptz + interval '24 hours'
    and (not m.reminded_day or not m.reminded_hour)`, [nowIso]);
  for (const m of soon) {
    const t = Date.parse(m.scheduled_at);
    const comp = { settings: m.settings } as CompRow;
    if (t - now <= 60 * 60_000 && !m.reminded_hour) {
      await pool.query('update matches set reminded_hour = true, reminded_day = true where id = $1', [m.id]);
      await notify([m.home_user, m.away_user], {
        type: 'reminder_hour',
        title: 'Ton match dans 1 h ⚽',
        body: `${m.home_name} – ${m.away_name} · ${fmtDate(m.scheduled_at, comp)}`,
        url: `/m/${m.id}`,
      });
    } else if (t - now > 60 * 60_000 && !m.reminded_day) {
      await pool.query('update matches set reminded_day = true where id = $1', [m.id]);
      // « demain » seulement si le match a bien lieu le lendemain (fuseau de la compétition)
      const tz = readSettings(m.settings).timezone;
      const today = localDateKey(now, tz);
      const matchDay = localDateKey(t, tz);
      const title = matchDay === today ? "Ton match aujourd'hui" : matchDay === addDays(today, 1) ? 'Ton match demain' : 'Ton prochain match';
      await notify([m.home_user, m.away_user], {
        type: 'reminder_day',
        title,
        body: `${m.home_name} – ${m.away_name} · ${fmtDate(m.scheduled_at, comp)}`,
        url: `/m/${m.id}`,
      });
    }
  }

  // Heure dépassée + délai de forfait -> en attente de résultat
  const late = await q<Row>(pool, `${BASE} and m.status in ('scheduled','postponed') and m.scheduled_at < $1`, [nowIso]);
  for (const m of late) {
    const s = readSettings(m.settings);
    if (Date.parse(m.scheduled_at) + s.forfeitDelayMinutes * 60_000 > now) continue;
    await pool.query("update matches set status = 'awaiting_result', alerted_awaiting = true, updated_at = now() where id = $1", [m.id]);
    touched.add(m.competition_id);
    if (!m.alerted_awaiting) {
      await notify([m.organizer_id], {
        type: 'awaiting_result',
        title: `Résultat à saisir · ${m.comp_name}`,
        body: `${m.home_name} – ${m.away_name}`,
        url: `/m/${m.id}`,
      });
    }
  }

  // Sans résultat après le délai : alerte puis forfait automatique
  const waiting = await q<Row>(pool, `${BASE} and m.status = 'awaiting_result'`, []);
  for (const m of waiting) {
    const s = readSettings(m.settings);
    if (Date.parse(m.scheduled_at) + s.resultTimeoutHours * 3600_000 > now) continue;
    if (s.autoForfeit) {
      try {
        await tx((c, after) => applyForfeit(c, m.id, s.autoForfeitType, null, false, after));
        await notify([m.organizer_id], {
          type: 'auto_forfeit',
          title: `Forfait automatique · ${m.comp_name}`,
          body: `${m.home_name} – ${m.away_name} : aucun résultat après ${s.resultTimeoutHours} h`,
          url: `/m/${m.id}`,
        });
      } catch (e) {
        // ex. le forfait invaliderait un tour déjà joué : on laisse l'organisateur décider
        if (!m.alerted_timeout) {
          await pool.query('update matches set alerted_timeout = true where id = $1', [m.id]);
          await notify([m.organizer_id], { type: 'timeout', title: `Résultat manquant · ${m.comp_name}`, body: `${m.home_name} – ${m.away_name}`, url: `/m/${m.id}` });
        }
        console.warn('auto forfeit skipped', (e as Error).message);
      }
    } else if (!m.alerted_timeout) {
      await pool.query('update matches set alerted_timeout = true where id = $1', [m.id]);
      await notify([m.organizer_id], {
        type: 'timeout',
        title: `Résultat manquant depuis ${s.resultTimeoutHours} h · ${m.comp_name}`,
        body: `${m.home_name} – ${m.away_name} : saisissez le résultat, reprogrammez ou déclarez forfait.`,
        url: `/m/${m.id}`,
      });
    }
  }

  await Promise.all([...touched].map((id) => emitCompetition(id, 'cron')));
}

let running = false;
export function startCron(): void {
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runCron();
    } catch (e) {
      console.error('cron', e);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 5_000);
  setInterval(tick, 60_000).unref();
}
