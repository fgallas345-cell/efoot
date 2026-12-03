import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Crown, FileEdit, Plus, Radio, Trophy, Users } from 'lucide-react';
import type { CompetitionDTO } from '@efoot/engine';
import { Api } from '../lib/api';
import { fmtDate, formatLabel } from '../lib/format';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, PageSkeleton, SectionTitle, TrophyCup } from '../components/ui';

export const STATUS: Record<CompetitionDTO['status'], { label: string; tone: 'neutral' | 'accent' | 'info' | 'gold' }> = {
  draft: { label: 'Brouillon', tone: 'neutral' },
  published: { label: 'En cours', tone: 'accent' },
  finished: { label: 'Terminée', tone: 'gold' },
  archived: { label: 'Archivée', tone: 'neutral' },
};

export function CompLogo({ c, size = 48 }: { c: Pick<CompetitionDTO, 'logoUrl' | 'name' | 'format'>; size?: number }) {
  if (c.logoUrl) return <img src={c.logoUrl} alt="" className="shrink-0 rounded-2xl object-cover" style={{ width: size, height: size }} />;
  return (
    <span className="hero flex shrink-0 items-center justify-center rounded-2xl" style={{ width: size, height: size }} aria-hidden>
      <TrophyCup size={size * 0.62} />
    </span>
  );
}

export function CompetitionRow({ c }: { c: CompetitionDTO }) {
  const to = c.status === 'draft' && c.isOrganizer ? `/c/${c.slug}/edit` : `/c/${c.slug}`;
  return (
    <Link to={to} className="block">
      <Card interactive className="flex items-center gap-3 p-3">
        <CompLogo c={c} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-bold">{c.name}</p>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted">
            {formatLabel(c.format)}
            {c.participantsCount !== undefined && (
              <>
                <span aria-hidden>·</span>
                <Users size={12} /> {c.participantsCount}
              </>
            )}
            {c.season ? <> · {c.season}</> : null}
          </p>
          <div className="mt-1.5 flex gap-1.5">
            <Badge tone={STATUS[c.status].tone} dot={c.status === 'published'} icon={c.status === 'draft' ? FileEdit : undefined}>
              {STATUS[c.status].label}
            </Badge>
            {c.isOrganizer && <Badge tone="cyan">Organisateur</Badge>}
            {c.blockedAt && <Badge tone="danger">Suspendue</Badge>}
          </div>
        </div>
        <ChevronRight size={18} className="shrink-0 text-muted" />
      </Card>
    </Link>
  );
}

export default function Competitions() {
  const mine = useQuery({ queryKey: ['my-competitions'], queryFn: Api.myCompetitions });
  const archives = useQuery({ queryKey: ['archives'], queryFn: Api.archives });

  if (mine.isPending) return <PageSkeleton />;
  if (mine.error && !mine.data) return <ErrorBox error={mine.error} onRetry={() => mine.refetch()} />;
  const active = (mine.data ?? []).filter((c) => c.status === 'published' || c.status === 'draft');

  return (
    <div>
      <PageHeader
        title="Compétitions"
        subtitle="Tes championnats et coupes en cours"
        action={
          <Link to="/organize/new">
            <Button size="sm" icon={Plus}>
              Créer
            </Button>
          </Link>
        }
      />
      {active.length === 0 ? (
        <Empty
          icon={Trophy}
          title="Aucune compétition en cours"
          action={
            <Link to="/organize/new">
              <Button icon={Plus}>Créer une compétition</Button>
            </Link>
          }
        >
          Crée la tienne en quelques minutes, ou demande à un organisateur de t'inscrire avec ton numéro.
        </Empty>
      ) : (
        <div className="space-y-2.5">
          {active.map((c) => (
            <CompetitionRow key={c.id} c={c} />
          ))}
        </div>
      )}

      <SectionTitle icon={Crown}>Palmarès</SectionTitle>
      {archives.data?.length ? (
        <div className="space-y-2.5">
          {archives.data.map((c) => {
            const champ = c.awards.find((a) => a.type === 'champion');
            return (
              <Link key={c.id} to={`/c/${c.slug}`} className="block">
                <Card interactive className="flex items-center gap-3 p-3">
                  <CompLogo c={c} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{c.name}</p>
                    <p className="text-xs text-muted">
                      {c.season ?? ''} {c.finishedAt ? `· ${fmtDate(c.finishedAt)}` : ''}
                    </p>
                  </div>
                  {champ && (
                    <span className="flex items-center gap-1.5 rounded-2xl bg-gold-soft px-3 py-1.5 text-sm font-bold text-gold">
                      <Crown size={15} /> {champ.displayName}
                    </span>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Radio size={15} /> Les saisons terminées apparaîtront ici avec leurs champions.
        </p>
      )}
    </div>
  );
}
