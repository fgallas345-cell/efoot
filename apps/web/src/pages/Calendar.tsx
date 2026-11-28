import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CircleCheck, Hourglass } from 'lucide-react';
import type { MatchDTO } from '@efoot/engine';
import { Api } from '../lib/api';
import { dayKey, isDone, relativeDay } from '../lib/format';
import { MatchCard } from '../components/MatchCard';
import { Empty, ErrorBox, PageHeader, PageSkeleton, Segmented, Select } from '../components/ui';

export function groupByDay(list: MatchDTO[]): [string, MatchDTO[]][] {
  const map = new Map<string, MatchDTO[]>();
  for (const m of list) {
    const k = m.scheduledAt ? dayKey(m.scheduledAt) : 'zz';
    map.set(k, [...(map.get(k) ?? []), m]);
  }
  return Array.from(map.entries());
}

export function DayHeader({ iso, count }: { iso: string | null; count: number }) {
  const label = iso ? relativeDay(iso) : 'Date à définir';
  const d = iso ? new Date(iso) : null;
  return (
    <div className="sticky top-[60px] z-10 -mx-4 mb-2.5 flex items-center gap-3 bg-bg/80 px-4 py-2 backdrop-blur-lg">
      {d && (
        <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl border border-line bg-card leading-none">
          <span className="font-display text-xl font-extrabold">{d.getDate()}</span>
          <span className="text-[9px] font-bold text-muted uppercase">{d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</span>
        </span>
      )}
      <div>
        <p className="font-display text-lg leading-tight font-bold uppercase">{label}</p>
        <p className="text-xs text-muted">{count} match(s)</p>
      </div>
    </div>
  );
}

export default function Calendar() {
  const q = useQuery({ queryKey: ['my-matches'], queryFn: Api.myMatches });
  const [tab, setTab] = useState<'upcoming' | 'played'>('upcoming');
  const [comp, setComp] = useState('');

  const comps = useMemo(() => {
    const m = new Map<string, string>();
    q.data?.forEach((x) => m.set(x.competitionId, x.competitionName ?? ''));
    return Array.from(m.entries());
  }, [q.data]);

  const list = useMemo(() => {
    let l = (q.data ?? []).filter((m) => (tab === 'played' ? isDone(m) : !isDone(m)));
    if (comp) l = l.filter((m) => m.competitionId === comp);
    if (tab === 'played') l = l.slice().reverse();
    return l;
  }, [q.data, tab, comp]);

  if (q.isPending) return <PageSkeleton />;
  if (q.error && !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;

  return (
    <div>
      <PageHeader title="Mon calendrier" subtitle="Tous tes matchs, toutes compétitions confondues" />
      <div className="mb-5 space-y-2">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upcoming', label: 'À venir', icon: Hourglass },
            { value: 'played', label: 'Joués', icon: CircleCheck },
          ]}
        />
        {comps.length > 1 && (
          <Select value={comp} onChange={(e) => setComp(e.target.value)} aria-label="Filtrer par compétition">
            <option value="">Toutes les compétitions</option>
            {comps.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {list.length === 0 ? (
        <Empty icon={CalendarClock} title={tab === 'upcoming' ? 'Aucun match à venir' : 'Aucun match joué'} />
      ) : (
        groupByDay(list).map(([k, ms]) => (
          <section key={k} className="mb-6">
            <DayHeader iso={k === 'zz' ? null : ms[0].scheduledAt} count={ms.length} />
            <div className="space-y-2.5">
              {ms.map((m) => (
                <MatchCard key={m.id} m={m} showCompetition showDate={false} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
