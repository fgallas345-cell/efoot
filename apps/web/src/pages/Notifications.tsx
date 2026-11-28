import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarClock, CircleCheck, ClipboardList, Crown, Dices, Flag, Megaphone, TriangleAlert, Trophy, type LucideIcon } from 'lucide-react';
import { Api } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import { Card, Empty, IconBox, PageHeader, PageSkeleton, cx } from '../components/ui';

const TYPE_ICON: Record<string, [LucideIcon, 'accent' | 'warn' | 'info' | 'gold' | 'cyan' | 'danger' | 'neutral']> = {
  draw_published: [Dices, 'accent'],
  reminder_day: [CalendarClock, 'cyan'],
  reminder_hour: [CalendarClock, 'cyan'],
  result: [CircleCheck, 'accent'],
  qualified: [Trophy, 'gold'],
  eliminated: [Flag, 'neutral'],
  next_round: [Megaphone, 'cyan'],
  reschedule: [CalendarClock, 'info'],
  awaiting_result: [ClipboardList, 'warn'],
  timeout: [TriangleAlert, 'warn'],
  auto_forfeit: [Flag, 'danger'],
  closed: [Crown, 'gold'],
};

export default function Notifications() {
  const q = useQuery({ queryKey: ['notifications'], queryFn: Api.notifications });
  const qc = useQueryClient();
  const hasUnread = q.data?.some((n) => !n.readAt);
  useEffect(() => {
    if (!hasUnread) return;
    const t = setTimeout(() => Api.readNotifications().then(() => qc.invalidateQueries({ queryKey: ['notifications'] })), 1500);
    return () => clearTimeout(t);
  }, [hasUnread, qc]);

  if (q.isPending) return <PageSkeleton />;
  return (
    <div>
      <PageHeader title="Notifications" subtitle="Tirages, rappels, résultats" />
      {!q.data?.length ? (
        <Empty icon={Bell} title="Rien de neuf">
          Tu seras prévenu ici du tirage, de tes matchs et des résultats.
        </Empty>
      ) : (
        <div className="space-y-2.5">
          {q.data.map((n) => {
            const [Icon, tone] = TYPE_ICON[n.type] ?? [Bell, 'neutral'];
            const body = (
              <Card interactive={!!n.url} className={cx('flex gap-3 p-3.5', !n.readAt && 'border-accent/40')}>
                <IconBox icon={Icon} tone={tone} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{n.title}</p>
                    {!n.readAt && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-accent" aria-label="Non lue" />}
                  </div>
                  {n.body && <p className="text-sm text-muted">{n.body}</p>}
                  <p className="mt-1 text-[11px] text-muted">{fmtDateTime(n.createdAt)}</p>
                </div>
              </Card>
            );
            return n.url ? (
              <Link key={n.id} to={n.url} className="block">
                {body}
              </Link>
            ) : (
              <div key={n.id}>{body}</div>
            );
          })}
        </div>
      )}
    </div>
  );
}
