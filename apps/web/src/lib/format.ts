import { FORMAT_LABELS, type Format, type MatchDTO } from '@efoot/engine';

/** Les heures sont affichées dans le fuseau du téléphone. */
const dt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export const fmtDateTime = (iso: string | null | undefined) => (iso ? dt.format(new Date(iso)) : 'Date à définir');
export const fmtDay = (iso: string) => {
  const s = dayFmt.format(new Date(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const fmtTime = (iso: string | null | undefined) => (iso ? timeFmt.format(new Date(iso)) : '--:--');
export const fmtDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : '');

export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function relativeDay(iso: string): string {
  const k = dayKey(iso);
  const today = dayKey(new Date().toISOString());
  const tomorrow = dayKey(new Date(Date.now() + 86400_000).toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86400_000).toISOString());
  if (k === today) return 'Aujourd’hui';
  if (k === tomorrow) return 'Demain';
  if (k === yesterday) return 'Hier';
  return fmtDay(iso);
}

export function countdown(iso: string, now = Date.now()): string {
  const diff = Date.parse(iso) - now;
  if (diff <= 0) return 'C’est l’heure !';
  const m = Math.floor(diff / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d > 0) return `${d} j ${h} h`;
  if (h > 0) return `${h} h ${String(mm).padStart(2, '0')}`;
  const s = Math.floor((diff % 60_000) / 1000);
  return `${mm} min ${String(s).padStart(2, '0')} s`;
}

export const formatLabel = (f: Format) => FORMAT_LABELS[f];

export function isDone(m: MatchDTO): boolean {
  return m.status === 'played' || m.status === 'forfeit';
}

export function scoreText(m: MatchDTO): string | null {
  if (!isDone(m)) return null;
  if (m.status === 'forfeit' && m.forfeitType === 'double') return 'DF';
  const h = (m.homeScore ?? 0) + (m.homeEt ?? 0);
  const a = (m.awayScore ?? 0) + (m.awayEt ?? 0);
  return `${h} – ${a}`;
}

export function scoreExtra(m: MatchDTO): string | null {
  const parts: string[] = [];
  if (m.status === 'forfeit') parts.push(m.forfeitType === 'double' ? 'double forfait' : 'forfait');
  if (m.homeEt !== null || m.awayEt !== null) parts.push('a.p.');
  if (m.homePens !== null && m.awayPens !== null) parts.push(`t.a.b. ${m.homePens}–${m.awayPens}`);
  return parts.length ? parts.join(' · ') : null;
}

export const STATUS_LABELS: Record<MatchDTO['status'], string> = {
  scheduled: 'Programmé',
  awaiting_result: 'En attente de résultat',
  played: 'Joué',
  forfeit: 'Forfait',
  postponed: 'Reporté',
  cancelled: 'Annulé',
};

/** Date locale « YYYY-MM-DDTHH:MM » pour un <input type="datetime-local"> */
export function toLocalInput(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
