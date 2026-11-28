import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, ChevronRight, Megaphone, Plus, Trophy } from 'lucide-react';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime, relativeDay, fmtTime } from '../lib/format';
import { MatchCard } from '../components/MatchCard';
import { Badge, Crest, ErrorBox, LaurelRank, PageSkeleton, PersonAvatar, SectionTitle, SoccerBall } from '../components/ui';

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function CountdownBlocks({ iso }: { iso: string }) {
  const now = useNow();
  const diff = Math.max(0, Date.parse(iso) - now);
  if (diff === 0) return <p className="font-display text-2xl font-extrabold text-accent uppercase italic">C'est l'heure !</p>;
  const d = Math.floor(diff / 86400_000);
  const h = Math.floor((diff % 86400_000) / 3600_000);
  const m = Math.floor((diff % 3600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  const blocks = d > 0 ? [[d, 'jours'], [h, 'heures'], [m, 'min']] : [[h, 'heures'], [m, 'min'], [s, 'sec']];
  return (
    <div className="flex gap-2" role="timer" aria-label="Compte à rebours">
      {blocks.map(([v, l]) => (
        <div key={l} className="min-w-14 rounded-2xl border border-white/10 bg-white/8 px-2.5 py-1.5 text-center backdrop-blur animate-bounce-in">
          <p className="font-display tabular text-2xl leading-none font-extrabold">{String(v).padStart(2, '0')}</p>
          <p className="hero-muted mt-0.5 text-[10px] font-semibold tracking-wider uppercase">{l}</p>
        </div>
      ))}
    </div>
  );
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? 'Bonne nuit' : h < 18 ? 'Bonjour' : 'Bonsoir';
};

const QuickTile = ({ to, icon: Icon, label }: { to: string; icon: typeof Trophy; label: string }) => (
  <Link
    to={to}
    className="tile group flex min-h-[6.5rem] flex-col items-center justify-center gap-2.5 rounded-3xl px-1 py-4 text-center text-[13px] font-bold tracking-tight sm:text-sm transition-all duration-200 hover:-translate-y-1 hover:border-accent/50"
  >
    <Icon size={30} strokeWidth={1.8} className="text-accent-ink drop-shadow-[0_0_10px_rgba(142,229,63,0.55)] dark:text-accent transition-transform duration-200 group-hover:scale-110" aria-hidden />
    <span className="max-w-full truncate">{label}</span>
  </Link>
);

export default function Home() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['home'], queryFn: Api.home });
  if (q.isPending) return <PageSkeleton />;
  if (q.error && !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const next = d.nextMatch;

  return (
    <div className="animate-rise space-y-6">
      <section className="stadium -mx-1 flex min-h-[11.5rem] items-center rounded-[2rem] py-6 pr-32 pl-5 sm:pr-48">
        <div className="min-w-0">
          <p className="font-display text-[1.6rem] leading-none font-semibold text-white/75 animate-bounce-in" style={{ animationDelay: '50ms' }}>
            {greeting()},
          </p>
          <h1 className="font-display mt-1 flex items-center gap-2 text-[2.7rem] leading-none font-extrabold uppercase animate-bounce-in" style={{ animationDelay: '100ms' }}>
            <span className="truncate">{user?.pseudo}</span>
            <span className="shrink-0 text-[2rem]" aria-hidden>
              👋
            </span>
          </h1>
          <p className="hero-muted mt-2.5 text-sm font-medium italic sm:text-[15px]">Prêt pour un nouveau défi ?</p>
        </div>
        <SoccerBall size={170} className="animate-float pointer-events-none absolute -top-2 -right-5 sm:right-2" />
      </section>

      {next ? (
        <Link to={`/m/${next.id}`} className="stadium block rounded-[2rem] p-5 transition-all duration-300 hover:-translate-y-1 hover:scale-[1.005]">
          <div className="pitch-lines" />
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[11px] font-bold tracking-[0.15em] uppercase">
              <span className="live-dot h-2 w-2 rounded-full bg-accent animate-pulse-ring" /> Prochain match
            </span>
            {next.status === 'awaiting_result' ? <Badge tone="warn">Résultat attendu</Badge> : <span className="hero-muted truncate text-xs font-semibold">{next.competitionName}</span>}
          </div>
          <div className="my-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
            <div className="flex min-w-0 flex-col items-center gap-2 animate-rise" style={{ animationDelay: '150ms' }}>
              <Crest name={next.homeName ?? '?'} size={58} />
              <span className="font-display w-full truncate text-xl font-extrabold uppercase">{next.homeName}</span>
            </div>
            <div className="flex flex-col items-center animate-rise" style={{ animationDelay: '250ms' }}>
              <span className="font-display text-3xl font-extrabold text-accent italic">VS</span>
              <span className="hero-muted mt-1 text-xs font-semibold">{next.scheduledAt ? fmtTime(next.scheduledAt) : ''}</span>
            </div>
            <div className="flex min-w-0 flex-col items-center gap-2 animate-rise" style={{ animationDelay: '350ms' }}>
              <Crest name={next.awayName ?? '?'} size={58} />
              <span className="font-display w-full truncate text-xl font-extrabold uppercase">{next.awayName}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3 animate-rise" style={{ animationDelay: '450ms' }}>
            <div>
              <p className="hero-muted text-[11px] font-semibold tracking-wider uppercase">{next.roundName}</p>
              <p className="text-sm font-semibold">{next.scheduledAt ? `${relativeDay(next.scheduledAt)} · ${fmtTime(next.scheduledAt)}` : 'Date à définir'}</p>
            </div>
            {next.scheduledAt && <CountdownBlocks iso={next.scheduledAt} />}
          </div>
        </Link>
      ) : (
        <Link
          to={user?.isOrganizer ? '/organize' : '/calendar'}
          className="btn-neon flex min-h-15 items-center justify-center gap-3 rounded-full px-6 text-[17px] font-bold transition-all duration-200"
        >
          <Trophy size={22} strokeWidth={2.4} aria-hidden />
          <span className="flex-1 text-center">Aucun match à venir</span>
          <ChevronRight size={20} strokeWidth={2.6} aria-hidden />
        </Link>
      )}

      <div className="grid grid-cols-3 gap-3">
        {[
          { to: '/calendar', icon: CalendarDays, label: 'Calendrier' },
          { to: '/competitions', icon: Trophy, label: 'Compétitions' },
          { to: user?.isOrganizer ? '/organize' : '/organize/new', icon: user?.isOrganizer ? Megaphone : Plus, label: user?.isOrganizer ? 'Organiser' : 'Créer' },
        ].map(({ to, icon: Icon, label }, i) => (
          <QuickTile key={to} to={to} icon={Icon} label={label} />
        ))}
      </div>

      {d.positions.length > 0 && (
        <>
          <SectionTitle
            action={
              <Link to="/competitions" className="flex min-h-9 items-center gap-1.5 text-sm font-semibold text-fg/85 hover:text-fg">
                Voir tout <ArrowRight size={15} />
              </Link>
            }
          >
            Mes classements
          </SectionTitle>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {d.positions.map((p) => (
              <Link
                key={p.competitionId + (p.groupLabel ?? '')}
                to={`/c/${p.competitionId}`}
                className="tile group flex items-center gap-3.5 rounded-3xl p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/50"
              >
                <LaurelRank rank={p.rank} size={58} />
                <PersonAvatar size={50} />
                <div className="min-w-0 flex-1">
                  <p className="font-display truncate text-xl font-bold">{p.competitionName}</p>
                  <p className="flex items-center gap-1.5 text-sm text-muted">
                    <Trophy size={15} className="text-gold" aria-hidden />
                    <b className="tabular text-fg">{p.points}</b> pts
                    {p.groupLabel ? <span>· Gr. {p.groupLabel}</span> : null}
                    <span className="text-muted/70">· {p.rank}/{p.of}</span>
                  </p>
                </div>
                <ChevronRight size={22} className="text-fg/80 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
            ))}
          </div>
        </>
      )}

      {d.upcoming.length > 1 && (
        <>
          <SectionTitle
            action={
              <Link to="/calendar" className="flex min-h-9 items-center gap-1.5 text-sm font-semibold text-fg/85 hover:text-fg">
                Voir tout <ArrowRight size={15} />
              </Link>
            }
          >
            À venir
          </SectionTitle>
          <div className="space-y-2.5">
            {d.upcoming.slice(1).map((m) => (
              <MatchCard key={m.id} m={m} showCompetition />
            ))}
          </div>
        </>
      )}

      {d.recent.length > 0 && (
        <>
          <SectionTitle>Derniers résultats</SectionTitle>
          <div className="space-y-2.5">
            {d.recent.map((m) => (
              <MatchCard key={m.id} m={m} showCompetition />
            ))}
          </div>
        </>
      )}
      {next?.scheduledAt && <p className="sr-only">{fmtDateTime(next.scheduledAt)}</p>}
    </div>
  );
}
