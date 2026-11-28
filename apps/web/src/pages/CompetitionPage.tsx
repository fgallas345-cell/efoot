import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CalendarDays,
  Camera,
  ChartColumn,
  ClipboardList,
  Copy,
  Crown,
  Flag,
  Globe,
  History,
  ListOrdered,
  Lock,
  Network,
  Pencil,
  Plus,
  Settings2,
  Shield,
  Swords,
  Target,
  Trash2,
  Trophy,
  Undo2,
  UserMinus,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { FORMAT_LABELS, TIEBREAKER_LABELS, WEEKDAY_LABELS, type CompetitionDetailDTO } from '@efoot/engine';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, isDone, relativeDay } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import { inviteText, shareElementAsImage, shareLinkWhatsApp } from '../lib/share';
import { Bracket } from '../components/Bracket';
import { MatchCard } from '../components/MatchCard';
import { StandingsTable } from '../components/StandingsTable';
import { RulesForm } from '../components/RulesForm';
import { STATUS } from './Competitions';
import { DayHeader, groupByDay } from './Calendar';
import { useToast } from '../components/toast';
import { Badge, Button, Card, Crest, Empty, ErrorBox, Field, IconBox, Input, Modal, PageSkeleton, Podium, SectionTitle, Segmented, StatTile, Tabs, cx, type PodiumEntry } from '../components/ui';
import { CompLogo } from './Competitions';
import { CountrySelect, getDefaultCountry } from '../components/PhoneInput';

type Tab = 'table' | 'bracket' | 'calendar' | 'results' | 'stats' | 'rules' | 'manage';

export default function CompetitionPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const q = useQuery({ queryKey: ['competition', id], queryFn: () => Api.competition(id) });
  const c = q.data;
  useRealtime(c ? [c.id] : []);

  if (q.isPending) return <PageSkeleton />;
  if (q.error && !c) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  if (!c) return null;
  if (c.status === 'draft' && c.isOrganizer) return <Navigate to={`/c/${c.slug}/edit`} replace />;

  const hasTable = c.format !== 'knockout';
  const hasBracket = c.format !== 'league';
  const tabs: { value: Tab; label: string; icon: typeof Trophy }[] = [
    ...(hasTable ? [{ value: 'table' as Tab, label: c.format === 'groups_knockout' ? 'Groupes' : 'Classement', icon: ListOrdered }] : []),
    ...(hasBracket ? [{ value: 'bracket' as Tab, label: 'Tableau', icon: Network }] : []),
    { value: 'calendar', label: 'Calendrier', icon: CalendarDays },
    { value: 'results', label: 'Résultats', icon: Flag },
    { value: 'stats', label: 'Stats', icon: ChartColumn },
    { value: 'rules', label: 'Règlement', icon: BookOpen },
    ...(c.isOrganizer ? [{ value: 'manage' as Tab, label: 'Gérer', icon: Settings2 }] : []),
  ];
  const requested = params.get('tab') as Tab | null;
  const tab = requested && tabs.some((t) => t.value === requested) ? requested : tabs[0].value;
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });

  return (
    <div>
      <Header c={c} />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      <div className="mt-4">
        {tab === 'table' && <TableTab c={c} />}
        {tab === 'bracket' && <BracketTab c={c} />}
        {tab === 'calendar' && <MatchesTab c={c} mode="upcoming" />}
        {tab === 'results' && <MatchesTab c={c} mode="played" />}
        {tab === 'stats' && <StatsTab c={c} />}
        {tab === 'rules' && <RulesTab c={c} />}
        {tab === 'manage' && c.isOrganizer && <ManageTab c={c} />}
      </div>
    </div>
  );
}

function Header({ c }: { c: CompetitionDetailDTO }) {
  const champion = c.awards.find((a) => a.type === 'champion');
  const url = `${location.origin}/c/${c.slug}`;
  const played = c.phases.length;
  return (
    <section className="stadium animate-rise mb-5 rounded-[2rem] p-5">
      <div className="pitch-lines" />
      <div className="flex items-start gap-3.5">
        <CompLogo c={c} size={60} />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap gap-1.5">
            <Badge tone={STATUS[c.status].tone} dot={c.status === 'published'}>
              {STATUS[c.status].label}
            </Badge>
            <Badge tone="neutral" icon={c.visibility === 'public' ? Globe : Lock} className="border-white/15 bg-white/10 text-white/80">
              {c.visibility === 'public' ? 'Public' : 'Privé'}
            </Badge>
          </div>
          <h1 className="font-display text-[1.9rem] leading-[0.95] font-extrabold uppercase">{c.name}</h1>
          <p className="hero-muted mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
            <span className="flex items-center gap-1">
              <Trophy size={13} /> {FORMAT_LABELS[c.format]}
            </span>
            <span className="flex items-center gap-1">
              <Users size={13} /> {c.participants.length} joueurs
            </span>
            {c.season && <span>· {c.season}</span>}
          </p>
        </div>
      </div>
      {champion && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-gold/40 bg-gold/15 p-3">
          <Crown size={22} className="text-gold" />
          <div className="flex-1">
            <p className="text-[10px] font-bold tracking-widest text-gold uppercase">Champion</p>
            <p className="font-display text-xl font-extrabold uppercase">{champion.displayName}</p>
          </div>
          <Crest name={champion.displayName ?? '?'} size={36} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="hero-muted text-xs">
          Organisé par <b className="text-white">{c.organizerPseudo}</b>
          {played > 0 ? '' : ''}
        </span>
        {(c.visibility === 'public' || (c.isOrganizer && c.status === 'published')) && (
          <Button
            size="sm"
            variant="glass"
            icon={c.isOrganizer && c.status === 'published' ? UserPlus : Copy}
            onClick={() =>
              shareLinkWhatsApp(
                c.isOrganizer && c.status === 'published' ? inviteText(c.name) : c.name,
                c.isOrganizer && c.visibility === 'private' ? `${location.origin}/login` : url,
              )
            }
          >
            {c.isOrganizer && c.status === 'published' ? 'Inviter (WhatsApp)' : 'Partager'}
          </Button>
        )}
      </div>
    </section>
  );
}

function useNames(c: CompetitionDetailDTO) {
  return useMemo(() => Object.fromEntries(c.participants.map((p) => [p.id, p.displayName])), [c.participants]);
}

function ShareButton({ target, filename, text }: { target: React.RefObject<HTMLDivElement | null>; filename: string; text: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={Camera}
      loading={busy}
      onClick={async () => {
        if (!target.current) return;
        setBusy(true);
        try {
          const r = await shareElementAsImage(target.current, filename, text);
          if (r === 'downloaded') toast.ok('Image téléchargée : partagez-la dans votre groupe WhatsApp.');
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      Partager l'image
    </Button>
  );
}

function TableTab({ c }: { c: CompetitionDetailDTO }) {
  const q = useQuery({ queryKey: ['standings', c.id], queryFn: () => Api.standings(c.id) });
  const names = useNames(c);
  const ref = useRef<HTMLDivElement>(null);
  const withdrawn = useMemo(() => new Set(c.participants.filter((p) => p.status === 'withdrawn').map((p) => p.id)), [c.participants]);
  if (q.isPending) return <PageSkeleton />;
  if (q.error && !q.data) return <ErrorBox error={q.error} />;
  const tables = q.data!.tables;
  if (!tables.length) return <Empty icon={ListOrdered} title="Classement disponible après le tirage" />;
  const top = tables.length === 1 ? tables[0].rows.filter((r) => r.rank <= 3) : [];
  const podium: PodiumEntry[] | null =
    top.length === 3 && top.some((r) => r.played > 0) && new Set(top.map((r) => r.rank)).size === 3
      ? top.map((r) => ({ name: names[r.participantId] ?? '?', points: r.points, rank: r.rank as 1 | 2 | 3 }))
      : null;
  const zoneLabel = c.format === 'league' ? 'Champion' : c.format === 'league_playoff' ? 'Qualifiés pour les play-offs' : 'Qualifiés pour la phase finale';
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <ShareButton target={ref} filename={`classement-${c.slug}`} text={`Classement · ${c.name}`} />
      </div>
      <div ref={ref} className="space-y-3 bg-bg">
        {podium && (
          <div className="stadium rounded-[2rem] px-2 pt-5">
            <Podium entries={podium} />
          </div>
        )}
        {tables.map((t) => (
          <StandingsTable key={t.phaseId + (t.groupLabel ?? '')} table={t} names={names} me={c.myParticipantId} withdrawn={withdrawn} zoneLabel={zoneLabel} eliminatedLabel={c.format === 'league' ? undefined : 'Éliminés'} />
        ))}
      </div>
    </div>
  );
}

function BracketTab({ c }: { c: CompetitionDetailDTO }) {
  const q = useQuery({ queryKey: ['standings', c.id], queryFn: () => Api.standings(c.id) });
  const names = useNames(c);
  const ref = useRef<HTMLDivElement>(null);
  if (q.isPending) return <PageSkeleton />;
  const b = q.data?.brackets[0];
  if (!b?.state)
    return (
      <Empty icon={Network} title="Tableau final à venir">
        Il sera tiré automatiquement dès que les qualifiés seront connus.
      </Empty>
    );
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <ShareButton target={ref} filename={`tableau-${c.slug}`} text={`Tableau · ${c.name}`} />
      </div>
      <div ref={ref} className="bg-bg">
        <Bracket state={b.state} names={names} me={c.myParticipantId} />
      </div>
    </div>
  );
}

function MatchesTab({ c, mode }: { c: CompetitionDetailDTO; mode: 'upcoming' | 'played' }) {
  const q = useQuery({ queryKey: ['matches', c.id], queryFn: () => Api.matches(c.id) });
  const [mine, setMine] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  if (q.isPending) return <PageSkeleton />;
  if (q.error && !q.data) return <ErrorBox error={q.error} />;
  let list = (q.data ?? []).filter((m) => m.status !== 'cancelled' && (mode === 'played' ? isDone(m) : !isDone(m)) && m.homeId && m.awayId);
  if (mine && c.myParticipantId) list = list.filter((m) => m.homeId === c.myParticipantId || m.awayId === c.myParticipantId);
  if (mode === 'played') list = list.slice().reverse();
  const days = groupByDay(list);
  const todayKey = days.find(([, ms]) => ms[0].scheduledAt && relativeDay(ms[0].scheduledAt) === 'Aujourd’hui')?.[0];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {c.myParticipantId ? (
          <Segmented
            value={mine ? 'mine' : 'all'}
            onChange={(v) => setMine(v === 'mine')}
            options={[
              { value: 'all', label: 'Tous' },
              { value: 'mine', label: 'Mes matchs' },
            ]}
          />
        ) : (
          <span />
        )}
        {mode === 'upcoming' && todayKey && <ShareButton target={ref} filename={`programme-${c.slug}`} text={`Programme du jour · ${c.name}`} />}
      </div>
      {!list.length ? (
        <Empty icon={mode === 'played' ? Flag : CalendarDays} title={mode === 'played' ? 'Aucun résultat pour l’instant' : 'Aucun match à venir'} />
      ) : (
        days.map(([k, ms]) => (
          <section key={k} className="mb-6 bg-bg" ref={k === todayKey ? ref : undefined}>
            <DayHeader iso={k === 'zz' ? null : ms[0].scheduledAt} count={ms.length} />
            <div className="space-y-2.5">
              {ms.map((m) => (
                <MatchCard key={m.id} m={m} highlight={c.myParticipantId} showDate={false} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function StatsTab({ c }: { c: CompetitionDetailDTO }) {
  const q = useQuery({ queryKey: ['comp-stats', c.id], queryFn: () => Api.competitionStats(c.id) });
  const names = useNames(c);
  if (q.isPending) return <PageSkeleton />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const { stats, players } = q.data;
  const tiles = [
    { label: 'Matchs joués', value: stats.matchesPlayed },
    { label: 'Buts', value: stats.goals },
    { label: 'Buts / match', value: stats.avgGoals.toLocaleString('fr-FR') },
  ];
  const sorted = players.filter((p) => p.played).sort((a, b) => b.gf - a.gf || b.winRate - a.winRate);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5">
        <StatTile icon={Swords} label={tiles[0].label} value={tiles[0].value} tone="cyan" />
        <StatTile icon={Target} label={tiles[1].label} value={tiles[1].value} />
        <StatTile icon={Zap} label={tiles[2].label} value={tiles[2].value} tone="gold" />
      </div>
      <div className="grid gap-2.5 sm:grid-cols-3">
        {[
          { icon: Target, tone: 'accent' as const, label: 'Meilleure attaque', id: stats.bestAttack?.participantId, detail: stats.bestAttack ? `${stats.bestAttack.gf} buts` : '' },
          { icon: Shield, tone: 'cyan' as const, label: 'Meilleure défense', id: stats.bestDefense?.participantId, detail: stats.bestDefense ? `${stats.bestDefense.ga} encaissés` : '' },
        ].map((x) => (
          <Card key={x.label} className="flex items-center gap-3 p-3">
            <IconBox icon={x.icon} tone={x.tone} />
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-muted uppercase">{x.label}</p>
              <p className="truncate font-bold">{x.id ? names[x.id] : '—'}</p>
              <p className="text-xs text-muted">{x.detail}</p>
            </div>
          </Card>
        ))}
        <Card className="flex items-center gap-3 p-3">
          <IconBox icon={Zap} tone="gold" />
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-muted uppercase">Plus gros score</p>
            {stats.biggestWin ? (
              <p className="truncate text-sm font-bold">
                {names[stats.biggestWin.homeId]} <span className="font-display text-lg">{stats.biggestWin.homeScore}-{stats.biggestWin.awayScore}</span> {names[stats.biggestWin.awayId]}
              </p>
            ) : (
              <p className="font-bold">—</p>
            )}
          </div>
        </Card>
      </div>
      <SectionTitle icon={Users}>Joueurs</SectionTitle>
      <div className="overflow-x-auto rounded-3xl border border-line bg-card shadow-card">
        <table className="tabular w-full text-sm">
          <thead>
            <tr className="text-xs text-muted">
              <th className="py-2 pl-3 text-left">Joueur</th>
              <th className="px-2">MJ</th>
              <th className="px-2">V</th>
              <th className="px-2">% V</th>
              <th className="px-2">BP</th>
              <th className="px-2">BC</th>
              <th className="px-2 pr-3" title="Matchs sans encaisser de but">
                CS
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.participantId} className={cx('border-t border-line', p.participantId === c.myParticipantId && 'bg-accent-soft/60')}>
                <td className="py-2.5 pl-3">
                  <span className="flex items-center gap-2">
                    <Crest name={names[p.participantId] ?? '?'} size={22} />
                    <span className="max-w-[8rem] truncate font-semibold">{names[p.participantId]}</span>
                  </span>
                </td>
                <td className="px-2 text-center">{p.played}</td>
                <td className="px-2 text-center">{p.won}</td>
                <td className="px-2 text-center">{p.winRate}%</td>
                <td className="px-2 text-center">{p.gf}</td>
                <td className="px-2 text-center">{p.ga}</td>
                <td className="px-2 pr-3 text-center">{p.cleanSheets}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">Les buts des matchs gagnés ou perdus par forfait ne comptent pas dans les statistiques individuelles.</p>
    </div>
  );
}

function RulesTab({ c }: { c: CompetitionDetailDTO }) {
  const s = c.settings;
  const rows: [string, string][] = [['Format', FORMAT_LABELS[c.format]]];
  if (c.format !== 'knockout') {
    rows.push(['Points', `Victoire ${s.points.win} · Nul ${s.points.draw} · Défaite ${s.points.loss}`]);
    rows.push(['Matchs', s.leagueLegs === 2 ? 'Aller-retour' : 'Aller simple']);
    rows.push(['Départages', s.tiebreakers.map((t, i) => `${i + 1}. ${TIEBREAKER_LABELS[t]}`).join(' · ')]);
  }
  if (c.format === 'groups_knockout') rows.push(['Groupes', `${s.groupSize} joueurs, ${s.qualifiersPerGroup} qualifié(s) par groupe`]);
  if (c.format === 'league_playoff') rows.push(['Play-offs', `${s.playoffQualifiers} premiers qualifiés`]);
  if (c.format !== 'league') {
    rows.push(['Élimination', `${s.knockoutLegs === 2 ? 'Aller-retour' : 'Match unique'} · finale ${s.finalLegs === 2 ? 'aller-retour' : 'sur un match'}`]);
    rows.push(['En cas d’égalité', `${s.extraTime ? 'Prolongations puis tirs au but' : 'Tirs au but'} · pas de règle des buts à l'extérieur`]);
    rows.push(['Petite finale', s.thirdPlace ? 'Oui' : 'Non']);
  }
  rows.push(
    ['Durée', `${s.matchMinutes} min de jeu, créneau de ${s.slotMinutes} min`],
    ['Début', fmtDate(`${s.startDate}T12:00:00`)],
    ['Horaires', `${s.availability.map((a) => `${a.days.map((d) => WEEKDAY_LABELS[d]).join(' ')} ${a.start}–${a.end}`).join(' · ')} (${s.timezone})`],
    ['Intervalle entre deux matchs', s.minGapMinutes >= 1440 && s.minGapMinutes % 1440 === 0 ? `${s.minGapMinutes / 1440} jour(s)` : `${s.minGapMinutes} min`],
    ['Maximum par jour', `${s.maxPerDay} match(s) par joueur`],
    ['Retard toléré', `${s.forfeitDelayMinutes} min, au-delà forfait`],
    ['Score d’un forfait', `${s.forfeitScore.winner} – ${s.forfeitScore.loser}`],
    ['Résultat non saisi', `alerte après ${s.resultTimeoutHours} h${s.autoForfeit ? `, puis ${s.autoForfeitType === 'double' ? 'double forfait' : 'forfait'} automatique` : ''}`],
    ['Abandon', s.withdrawalPolicy === 'forfeit_remaining' ? 'Matchs restants perdus par forfait' : 'Matchs annulés si moins de la moitié jouée'],
  );
  return (
    <Card className="divide-y divide-line/70 p-0">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-3 px-4 py-3.5 text-sm">
          <span className="text-[12px] font-bold tracking-wide text-muted uppercase">{k}</span>
          <span className="font-medium">{v}</span>
        </div>
      ))}
    </Card>
  );
}

// ------------------------------------------------------------------ Gestion (organisateur)

const AUDIT_LABELS: Record<string, string> = {
  create: 'Création de la compétition',
  update: 'Modification des paramètres',
  set_participants: 'Liste des participants',
  publish: 'Publication du tirage',
  result: 'Résultat saisi',
  correct_result: 'Résultat corrigé',
  forfeit: 'Forfait',
  auto_forfeit: 'Forfait automatique',
  reschedule: 'Match déplacé',
  undo: 'Annulation',
  withdraw: 'Joueur retiré',
  replace: 'Joueur remplacé',
  close: 'Clôture',
};

function snapshotText(after: unknown): string {
  const a = after as { status?: string; home_score?: number; away_score?: number; scheduled_at?: string; forfeit_type?: string };
  if (a.status === 'played') return `${a.home_score}–${a.away_score}`;
  if (a.status === 'forfeit') return a.forfeit_type === 'double' ? 'double forfait' : `forfait (${a.forfeit_type === 'home' ? 'domicile' : 'extérieur'})`;
  if (a.scheduled_at) return fmtDateTime(a.scheduled_at);
  return '';
}

function ManageTab({ c }: { c: CompetitionDetailDTO }) {
  const { run } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const names = useNames(c);
  const [replace, setReplace] = useState<{ id: string; name: string; phone: string } | null>(null);
  const [adj, setAdj] = useState<{ pid: string; points: string; reason: string } | null>(null);
  const [rules, setRules] = useState(false);
  const [country, setCountry] = useState(getDefaultCountry);
  const audit = useQuery({ queryKey: ['audit', c.id], queryFn: () => Api.audit(c.id) });
  const refresh = () => qc.invalidateQueries();
  const published = c.status === 'published';

  return (
    <div className="space-y-4">
      {published && (
        <div className="grid grid-cols-2 gap-2">
          <Link to="/organize">
            <Button variant="secondary" className="w-full" icon={ClipboardList}>
              Résultats à saisir
            </Button>
          </Link>
          <Button
            variant="warn"
            icon={Undo2}
            onClick={async () => {
              if (!window.confirm('Annuler la dernière modification de résultat ?')) return;
              if (await run((force) => Api.undoLast(c.id, force))) {
                toast.ok('Dernière modification annulée');
                refresh();
              }
            }}
          >
            Annuler la dernière
          </Button>
        </div>
      )}

      {published && (
        <Card className="space-y-3">
          <div className="flex items-center gap-3">
            <IconBox icon={Crown} tone="gold" />
            <p className="font-display text-xl font-bold uppercase">Clôture de la saison</p>
          </div>
          <p className="text-sm text-muted">{c.canClose ? 'Tous les matchs sont joués : clôturez pour établir le palmarès.' : 'Des matchs restent à jouer.'}</p>
          <Button
            variant={c.canClose ? 'primary' : 'secondary'}
            icon={Flag}
            onClick={async () => {
              if (c.canClose && !window.confirm('Clôturer la compétition et établir le palmarès ?')) return;
              if (await run((force) => Api.closeCompetition(c.id, force))) {
                toast.ok('Compétition clôturée 🏆');
                refresh();
              }
            }}
          >
            Clôturer et établir le palmarès
          </Button>
        </Card>
      )}

      <SectionTitle icon={Users}>Participants</SectionTitle>
      <Card className="divide-y divide-line p-0">
        {c.participants.map((p) => (
          <div key={p.id} className="flex items-center gap-2.5 px-3 py-2.5">
            <Crest name={p.displayName} size={30} />
            <div className="min-w-0 flex-1">
              <p className={cx('truncate font-medium', p.status === 'withdrawn' && 'text-muted line-through')}>{p.displayName}</p>
              <p className="text-xs text-muted">
                {p.phone ?? 'sans numéro'} · {p.userId ? 'connecté' : 'pas encore connecté'}
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setReplace({ id: p.id, name: p.displayName, phone: p.phone ?? '' })}>
              Remplacer
            </Button>
            {published && p.status !== 'withdrawn' && (
              <Button
                size="sm"
                variant="ghost"
                className="text-danger"
                icon={UserMinus}
                onClick={async () => {
                  const policy =
                    c.settings.withdrawalPolicy === 'forfeit_remaining'
                      ? 'Ses matchs restants seront perdus par forfait'
                      : 'S’il a joué moins de la moitié de ses matchs, ils seront annulés';
                  if (!window.confirm(`Retirer ${p.displayName} ? ${policy}.`)) return;
                  if (await run((force) => Api.withdrawParticipant(c.id, p.id, force))) {
                    toast.ok(`${p.displayName} retiré`);
                    refresh();
                  }
                }}
              >
                Retirer
              </Button>
            )}
          </div>
        ))}
      </Card>

      {c.format !== 'knockout' && published && (
        <>
          <SectionTitle
            action={
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setAdj({ pid: c.participants[0]?.id ?? '', points: '-3', reason: '' })}>
                + Ajouter
              </Button>
            }
          >
            Retraits de points
          </SectionTitle>
          {c.adjustments.length ? (
            <Card className="divide-y divide-line p-0">
              {c.adjustments.map((a) => (
                <div key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="flex-1">
                    <b>{names[a.participantId]}</b> : {a.points > 0 ? '+' : ''}
                    {a.points} pt(s) {a.reason && <span className="text-muted">· {a.reason}</span>}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    onClick={async () => {
                      if (await run(() => Api.removeAdjustment(c.id, a.id))) refresh();
                    }}
                  >
                    Supprimer
                  </Button>
                </div>
              ))}
            </Card>
          ) : (
            <p className="text-sm text-muted">Aucun.</p>
          )}
        </>
      )}

      <SectionTitle icon={Settings2}>Règles et horaires</SectionTitle>
      {rules ? (
        <RulesForm
          initial={c.settings}
          format={c.format}
          locked
          submitLabel="Enregistrer"
          onSubmit={async (settings) => {
            if (await run(() => Api.updateCompetition(c.id, { settings }))) {
              toast.ok('Règles enregistrées. Les matchs déjà programmés ne bougent pas.');
              setRules(false);
              refresh();
            }
          }}
        />
      ) : (
        <Button variant="secondary" icon={Pencil} onClick={() => setRules(true)}>
          Modifier les règles et horaires
        </Button>
      )}

      <SectionTitle icon={Zap}>Autres actions</SectionTitle>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          icon={c.visibility === 'public' ? Lock : Globe}
          onClick={async () => {
            const visibility = c.visibility === 'public' ? 'private' : 'public';
            if (await run(() => Api.updateCompetition(c.id, { visibility }))) refresh();
          }}
        >
          {c.visibility === 'public' ? 'Rendre privée' : 'Rendre publique par lien'}
        </Button>
        <Button
          variant="secondary"
          icon={Copy}
          onClick={async () => {
            const season = window.prompt('Saison de la nouvelle compétition ?', c.season ?? '');
            if (season === null) return;
            const n = await run(() => Api.duplicateCompetition(c.id, season || null));
            if (n) location.assign(`/c/${n.slug}/edit?step=2`);
          }}
        >
          Dupliquer pour la saison suivante
        </Button>
      </div>

      <SectionTitle icon={History}>Journal des modifications</SectionTitle>
      <Card className="max-h-96 divide-y divide-line overflow-y-auto p-0 text-sm">
        {(audit.data ?? []).map((a) => (
          <div key={a.id} className="px-3 py-2">
            <div className="flex justify-between gap-2 text-xs text-muted">
              <span>{a.actorPseudo ?? '—'}</span>
              <span>{fmtDateTime(a.createdAt)}</span>
            </div>
            <p>
              {AUDIT_LABELS[a.action.replace(':undone', '')] ?? a.action}
              {a.action.endsWith(':undone') && <span className="ml-1 text-xs text-warn">(annulé)</span>}
              {a.entity === 'match' && a.after ? <span className="text-muted"> · {snapshotText(a.after)}</span> : null}
            </p>
          </div>
        ))}
        {!audit.data?.length && <p className="p-3 text-muted">Rien pour l'instant.</p>}
      </Card>

      <Modal open={!!replace} onClose={() => setReplace(null)} title="Remplacer un joueur" icon={UserPlus}>
        {replace && (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => Api.replaceParticipant(c.id, replace.id, replace.name, replace.phone || null, country))) {
                toast.ok('Joueur mis à jour : le remplaçant reprend ses résultats.');
                setReplace(null);
                refresh();
              }
            }}
          >
            <p className="text-sm text-muted">Le remplaçant reprend les résultats et le calendrier du joueur.</p>
            <Field label="Nom" htmlFor="rn">
              <Input id="rn" value={replace.name} onChange={(e) => setReplace({ ...replace, name: e.target.value })} required />
            </Field>
            <Field label="Numéro (facultatif)" htmlFor="rp">
              <div className="flex gap-2">
                <CountrySelect value={country} onChange={setCountry} />
                <Input id="rp" type="tel" value={replace.phone} onChange={(e) => setReplace({ ...replace, phone: e.target.value })} />
              </div>
            </Field>
            <Button type="submit" className="w-full">
              Enregistrer
            </Button>
          </form>
        )}
      </Modal>

      <Modal open={!!adj} onClose={() => setAdj(null)} title="Retrait de points" icon={Shield}>
        {adj && (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => Api.addAdjustment(c.id, adj.pid, Number(adj.points), adj.reason))) {
                setAdj(null);
                refresh();
              }
            }}
          >
            <Field label="Joueur" htmlFor="ap">
              <select id="ap" className="min-h-11 w-full rounded-xl border border-line bg-card-2 px-3" value={adj.pid} onChange={(e) => setAdj({ ...adj, pid: e.target.value })}>
                {c.participants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Points (négatif = retrait)" htmlFor="apts">
              <Input id="apts" type="number" value={adj.points} onChange={(e) => setAdj({ ...adj, points: e.target.value })} />
            </Field>
            <Field label="Motif" htmlFor="ar">
              <Input id="ar" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} maxLength={120} placeholder="Ex. comportement antisportif" />
            </Field>
            <Button type="submit" className="w-full" disabled={!Number(adj.points)}>
              Appliquer
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
