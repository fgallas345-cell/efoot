import { Link } from 'react-router-dom';
import { Clock, TriangleAlert } from 'lucide-react';
import type { MatchDTO } from '@efoot/engine';
import { fmtDateTime, fmtTime, isDone, scoreExtra } from '../lib/format';
import { Badge, Crest, cx } from './ui';

function StatusBadge({ m }: { m: MatchDTO }) {
  if (m.status === 'awaiting_result') return <Badge tone="warn" dot>À saisir</Badge>;
  if (m.status === 'postponed') return <Badge tone="info">Reporté</Badge>;
  if (m.status === 'cancelled') return <Badge>Annulé</Badge>;
  if (m.status === 'forfeit') return <Badge tone="danger">{m.forfeitType === 'double' ? 'Double forfait' : 'Forfait'}</Badge>;
  if (m.conflict && !isDone(m)) return <Badge tone="warn" icon={TriangleAlert}>Conflit</Badge>;
  return null;
}

export function winnerSide(m: MatchDTO): 'home' | 'away' | null {
  if (!isDone(m)) return null;
  if (m.forfeitType === 'away') return 'home';
  if (m.forfeitType === 'home') return 'away';
  if (m.forfeitType === 'double') return null;
  const hs = (m.homeScore ?? 0) + (m.homeEt ?? 0);
  const as = (m.awayScore ?? 0) + (m.awayEt ?? 0);
  if (hs !== as) return hs > as ? 'home' : 'away';
  if (m.homePens !== null && m.awayPens !== null && m.homePens !== m.awayPens) return m.homePens > m.awayPens ? 'home' : 'away';
  return null;
}

export function MatchCard({
  m,
  highlight,
  showCompetition,
  showDate = true,
  compact,
}: {
  m: MatchDTO;
  highlight?: string | null;
  showCompetition?: boolean;
  showDate?: boolean;
  compact?: boolean;
}) {
  const done = isDone(m);
  const w = winnerSide(m);
  const hs = (m.homeScore ?? 0) + (m.homeEt ?? 0);
  const as = (m.awayScore ?? 0) + (m.awayEt ?? 0);
  const extra = scoreExtra(m);
  const mine = highlight && (m.homeId === highlight || m.awayId === highlight);
  const homeName = m.homeName ?? 'À déterminer';
  const awayName = m.awayName ?? 'À déterminer';

  return (
    <Link
      to={`/m/${m.id}`}
      className={cx(
        'group block rounded-3xl border bg-card shadow-card transition duration-150 hover:-translate-y-0.5 hover:border-accent/50',
        m.conflict && !done ? 'border-warn/50' : mine ? 'border-accent/40' : 'border-line',
        compact ? 'px-3 py-2.5' : 'p-3.5',
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wide text-muted uppercase">
        <span className="truncate">
          {showCompetition && m.competitionName ? <span className="text-fg/80">{m.competitionName} · </span> : null}
          {m.groupLabel ? `Gr. ${m.groupLabel} · ` : ''}
          {m.roundName}
        </span>
        <StatusBadge m={m} />
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className={cx('flex min-w-0 items-center gap-2', w === 'away' && 'opacity-55')}>
          <Crest name={homeName} size={compact ? 26 : 30} />
          <span className={cx('truncate text-[15px]', w === 'home' ? 'font-bold' : 'font-medium', highlight && m.homeId === highlight && 'text-accent-ink')}>{homeName}</span>
        </div>
        {done ? (
          <span className="font-display tabular flex items-center gap-1 rounded-xl bg-card-3 px-2.5 py-1 text-xl leading-none font-extrabold">
            {m.forfeitType === 'double' ? (
              <span className="text-sm">DF</span>
            ) : (
              <>
                <span className={cx(w === 'home' && 'text-accent-ink')}>{hs}</span>
                <span className="text-muted">-</span>
                <span className={cx(w === 'away' && 'text-accent-ink')}>{as}</span>
              </>
            )}
          </span>
        ) : (
          <span className="flex flex-col items-center rounded-xl border border-line px-2 py-1 text-center">
            <span className="font-display tabular text-base leading-none font-bold">{fmtTime(m.scheduledAt)}</span>
          </span>
        )}
        <div className={cx('flex min-w-0 flex-row-reverse items-center gap-2', w === 'home' && 'opacity-55')}>
          <Crest name={awayName} size={compact ? 26 : 30} />
          <span className={cx('truncate text-right text-[15px]', w === 'away' ? 'font-bold' : 'font-medium', highlight && m.awayId === highlight && 'text-accent-ink')}>{awayName}</span>
        </div>
      </div>
      {(extra || (showDate && m.scheduledAt)) && (
        <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-muted">
          {showDate && (
            <span className="flex items-center gap-1">
              <Clock size={11} /> {fmtDateTime(m.scheduledAt)}
            </span>
          )}
          {extra && <span className="font-semibold">{extra}</span>}
        </div>
      )}
    </Link>
  );
}
