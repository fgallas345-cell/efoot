import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ClipboardList, CloudUpload, Lock, LockOpen, Plus, RefreshCw, Trophy, TriangleAlert, X } from 'lucide-react';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { discardPending, flushPending, getPending, onPendingChange, type PendingResult } from '../lib/queue';
import { useRealtime } from '../lib/realtime';
import { MatchCard } from '../components/MatchCard';
import { CompetitionRow } from './Competitions';
import { Button, Card, Empty, ErrorBox, IconBox, PageHeader, PageSkeleton, SectionTitle, StatTile } from '../components/ui';

export default function Organize() {
  const { user, askPin, run, setSession } = useAuth();
  const q = useQuery({ queryKey: ['dashboard'], queryFn: Api.dashboard });
  const [pending, setPending] = useState<PendingResult[]>([]);
  useEffect(() => {
    getPending().then(setPending);
    return onPendingChange(setPending);
  }, []);
  useRealtime(q.data?.competitions.filter((c) => c.status === 'published').map((c) => c.id) ?? []);

  if (q.isPending) return <PageSkeleton />;
  if (q.error && !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const toEnterIds = new Set(d.toEnter.map((m) => m.id));
  const today = d.today.filter((m) => m.status !== 'played' && m.status !== 'forfeit' && !toEnterIds.has(m.id));
  const running = d.competitions.filter((c) => c.status === 'published').length;

  return (
    <div>
      <PageHeader
        title="Organiser"
        subtitle="Ton tableau de bord"
        action={
          <Link to="/organize/new">
            <Button size="sm" icon={Plus}>
              Créer
            </Button>
          </Link>
        }
      />

      <Card className={user?.pinOk ? 'flex items-center gap-3 border-accent/40' : 'flex items-center gap-3'}>
        <IconBox icon={user?.pinOk ? LockOpen : Lock} tone={user?.pinOk ? 'accent' : 'neutral'} size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{user?.pinOk ? 'Mode organisateur actif' : 'Mode organisateur verrouillé'}</p>
          <p className="text-xs text-muted">{user?.pinOk ? 'Tu peux saisir et corriger les résultats.' : 'Ton code est demandé avant toute modification.'}</p>
        </div>
        {user?.pinOk ? (
          <Button
            size="sm"
            variant="secondary"
            icon={Lock}
            onClick={async () => {
              const r = await run(() => Api.lockPin());
              if (r) setSession(r.token, r.user);
            }}
          >
            Verrouiller
          </Button>
        ) : (
          <Button size="sm" icon={LockOpen} onClick={() => askPin()}>
            Déverrouiller
          </Button>
        )}
      </Card>

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <StatTile icon={ClipboardList} label="À saisir" value={d.toEnter.length} tone={d.toEnter.length ? 'warn' : 'accent'} />
        <StatTile icon={CalendarClock} label="Aujourd'hui" value={today.length} tone="cyan" />
        <StatTile icon={Trophy} label="En cours" value={running} tone="gold" />
      </div>

      {pending.length > 0 && (
        <>
          <SectionTitle
            icon={CloudUpload}
            action={
              <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => flushPending()}>
                Renvoyer
              </Button>
            }
          >
            En attente d'envoi
          </SectionTitle>
          <div className="space-y-2">
            {pending.map((p) => (
              <Card key={p.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <p className="font-semibold">{p.label}</p>
                  {p.error ? <p className="text-xs text-danger">{p.error}</p> : <p className="text-xs text-muted">Sera envoyé au retour du réseau</p>}
                </div>
                {p.error && (
                  <Button size="sm" variant="ghost" icon={X} onClick={() => discardPending(p.id)}>
                    Abandonner
                  </Button>
                )}
              </Card>
            ))}
          </div>
        </>
      )}

      <SectionTitle icon={ClipboardList}>Résultats à saisir</SectionTitle>
      {d.toEnter.length ? (
        <div className="space-y-2.5">
          {d.toEnter.map((m) => (
            <MatchCard key={m.id} m={m} showCompetition />
          ))}
        </div>
      ) : (
        <Card className="flex items-center gap-3 p-3 text-sm text-muted">
          <IconBox icon={ClipboardList} size={34} /> Tout est à jour, bravo !
        </Card>
      )}

      {d.conflicts.length > 0 && (
        <>
          <SectionTitle icon={TriangleAlert}>Conflits d'horaires</SectionTitle>
          <div className="space-y-2.5">
            {d.conflicts.map((m) => (
              <MatchCard key={m.id} m={m} showCompetition />
            ))}
          </div>
        </>
      )}

      <SectionTitle icon={CalendarClock}>Prochaines 24 h</SectionTitle>
      {today.length ? (
        <div className="space-y-2.5">
          {today.map((m) => (
            <MatchCard key={m.id} m={m} showCompetition />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">Aucun match prévu dans les prochaines 24 h.</p>
      )}

      <SectionTitle icon={Trophy}>Mes compétitions</SectionTitle>
      {d.competitions.length ? (
        <div className="space-y-2.5">
          {d.competitions.map((c) => (
            <CompetitionRow key={c.id} c={c} />
          ))}
        </div>
      ) : (
        <Empty
          icon={Trophy}
          title="Aucune compétition"
          action={
            <Link to="/organize/new">
              <Button icon={Plus}>Créer ma première compétition</Button>
            </Link>
          }
        >
          Joueurs, règles et horaires : moins de 10 minutes.
        </Empty>
      )}
    </div>
  );
}
