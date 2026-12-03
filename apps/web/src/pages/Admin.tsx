import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CalendarClock,
  ChartColumn,
  CircleCheck,
  ExternalLink,
  History,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  ShieldOff,
  Swords,
  Trash2,
  Trophy,
  UserRound,
  Users,
  UserPlus,
} from 'lucide-react';
import { FORMAT_LABELS, type AdminAuditDTO, type AdminCompetitionDTO, type AdminUserDTO } from '@efoot/engine';
import { AdminApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime } from '../lib/format';
import { MatchCard } from '../components/MatchCard';
import { useToast } from '../components/toast';
import { Badge, Button, Card, Crest, Empty, ErrorBox, Field, Input, Modal, PageHeader, PageSkeleton, SectionTitle, Segmented, StatTile, Tabs, cx } from '../components/ui';
import { STATUS } from './Competitions';

/**
 * Back-office : réservé aux administrateurs, déverrouillé par leur code.
 * Vue d'ensemble, utilisateurs, compétitions, résultats, journal ; blocage et suspension.
 */

type Tab = 'overview' | 'users' | 'competitions' | 'results' | 'journal';
const PAGE = 50;

export default function Admin() {
  const { user, askPin } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'overview';
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });

  if (!user) return <PageSkeleton />;
  if (!user.isAdmin) return <Navigate to="/" replace />;

  return (
    <div className="animate-rise">
      <PageHeader title="Back-office" subtitle="Administration de l’application" back={{ to: '/profile', label: 'Profil' }} />
      {!user.pinOk ? (
        <Card className="flex flex-col items-center gap-4 py-10 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
            <Lock size={30} />
          </span>
          <div>
            <p className="font-display text-xl font-bold uppercase">Accès protégé</p>
            <p className="mt-1 text-sm text-muted">Saisis ton code pour ouvrir le back-office.</p>
          </div>
          <Button icon={KeyRound} onClick={() => askPin()}>
            Déverrouiller
          </Button>
        </Card>
      ) : (
        <>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'overview', label: 'Vue d’ensemble', icon: ChartColumn },
              { value: 'users', label: 'Utilisateurs', icon: Users },
              { value: 'competitions', label: 'Compétitions', icon: Trophy },
              { value: 'results', label: 'Résultats', icon: Swords },
              { value: 'journal', label: 'Journal', icon: History },
            ]}
          />
          <div className="mt-4">
            {tab === 'overview' && <Overview onTab={setTab} />}
            {tab === 'users' && <UsersTab />}
            {tab === 'competitions' && <CompetitionsTab />}
            {tab === 'results' && <ResultsTab />}
            {tab === 'journal' && <JournalTab />}
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Outils

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function usePaged<T>(key: unknown[], fetchPage: (offset: number) => Promise<T[]>) {
  return useInfiniteQuery({
    queryKey: ['admin', ...key],
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
  });
}

function PagedList<T>({ q, empty, render }: { q: ReturnType<typeof usePaged<T>>; empty: ReactNode; render: (item: T) => ReactNode }) {
  if (q.isPending) return <PageSkeleton />;
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const items = q.data.pages.flat();
  if (!items.length) return <>{empty}</>;
  return (
    <div className="space-y-2.5">
      {items.map(render)}
      {q.hasNextPage && (
        <Button variant="secondary" className="w-full" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
          Charger plus
        </Button>
      )}
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-10" aria-label={placeholder} />
    </div>
  );
}

/** Action d'administration : code, confirmation, message et rafraîchissement. */
function useAdminAction() {
  const { run } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  return async (fn: () => Promise<unknown>, success: string) => {
    const r = await run(() => fn().then(() => true));
    if (r) {
      toast.ok(success);
      await qc.invalidateQueries({ queryKey: ['admin'] });
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'admin' && q.queryKey[0] !== 'me' });
    }
    return !!r;
  };
}

// ------------------------------------------------------------------ Vue d'ensemble

function Overview({ onTab }: { onTab: (t: Tab) => void }) {
  const q = useQuery({ queryKey: ['admin', 'stats'], queryFn: AdminApi.stats });
  if (q.isPending) return <PageSkeleton />;
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile icon={Users} label="Utilisateurs" value={s.users.total} sub={`+${s.users.last7d} en 7 jours`} />
        <StatTile icon={Ban} label="Comptes bloqués" value={s.users.blocked} tone={s.users.blocked ? 'danger' : 'neutral'} />
        <StatTile icon={Trophy} label="Compétitions" value={s.competitions.total} sub={`${s.competitions.published} en cours · ${s.competitions.draft} brouillons`} tone="gold" />
        <StatTile icon={ShieldOff} label="Suspendues" value={s.competitions.blocked} tone={s.competitions.blocked ? 'warn' : 'neutral'} />
        <StatTile icon={Swords} label="Matchs joués" value={s.matches.played} tone="cyan" />
        <StatTile icon={CalendarClock} label="Matchs à venir" value={s.matches.upcoming} tone="info" />
        <StatTile icon={History} label="Résultats en attente" value={s.matches.awaiting} tone={s.matches.awaiting ? 'warn' : 'neutral'} />
        <StatTile icon={ShieldCheck} label="Administrateurs" value={s.users.admins} tone="accent" />
      </div>

      <SectionTitle action={<button className="text-sm font-semibold text-fg/85" onClick={() => onTab('users')}>Voir tout</button>}>Nouveaux utilisateurs</SectionTitle>
      <div className="space-y-2.5">
        {s.recentUsers.map((u) => (
          <UserRow key={u.id} u={u} />
        ))}
      </div>

      <SectionTitle action={<button className="text-sm font-semibold text-fg/85" onClick={() => onTab('competitions')}>Voir tout</button>}>Dernières compétitions</SectionTitle>
      <div className="space-y-2.5">
        {s.recentCompetitions.map((c) => (
          <CompetitionRow key={c.id} c={c} />
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Utilisateurs

function UsersTab() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const q = useDebounced(search.trim());
  const list = usePaged(['users', q, filter], (offset) => AdminApi.users(q, filter === 'all' ? undefined : filter, offset));
  return (
    <div className="space-y-3">
      <SearchBox value={search} onChange={setSearch} placeholder="Pseudo ou numéro" />
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Tous' },
          { value: 'organizers', label: 'Organisateurs' },
          { value: 'blocked', label: 'Bloqués' },
          { value: 'admins', label: 'Admins' },
        ]}
      />
      <PagedList q={list} empty={<Empty icon={UserRound} title="Aucun utilisateur" />} render={(u) => <UserRow key={u.id} u={u} />} />
    </div>
  );
}

function UserRow({ u }: { u: AdminUserDTO }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="tile flex w-full items-center gap-3 rounded-3xl p-3.5 text-left transition hover:border-accent/50">
        <Crest name={u.pseudo} size={34} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 font-semibold">
            <span className="truncate">{u.pseudo}</span>
            {u.isAdmin && <Badge tone="accent">Admin</Badge>}
            {u.blockedAt && <Badge tone="danger">Bloqué</Badge>}
          </p>
          <p className="truncate text-xs text-muted">
            {u.phone ?? 'sans numéro'} · inscrit le {fmtDate(u.createdAt)}
          </p>
          <p className="text-xs text-muted">
            {u.organized} organisée(s) · {u.playing} jouée(s)
          </p>
        </div>
      </button>
      <UserSheet u={u} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function UserSheet({ u, open, onClose }: { u: AdminUserDTO; open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const act = useAdminAction();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const self = user?.id === u.id;
  const go = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    const ok = await act(fn, msg);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={u.pseudo} icon={UserRound}>
      <div className="space-y-4">
        <Card className="space-y-1.5 bg-card-2 p-3.5 text-sm">
          <p>
            <span className="text-muted">Numéro :</span> <b>{u.phone ?? '—'}</b>
          </p>
          <p>
            <span className="text-muted">Inscrit le :</span> {fmtDateTime(u.createdAt)}
          </p>
          <p>
            <span className="text-muted">Compétitions :</span> {u.organized} organisée(s), {u.playing} jouée(s)
          </p>
          <p>
            <span className="text-muted">Code organisateur :</span> {u.hasPin ? 'créé' : 'aucun'}
          </p>
          {u.blockedAt && (
            <p className="text-danger">
              Bloqué le {fmtDateTime(u.blockedAt)}
              {u.blockedReason ? ` · ${u.blockedReason}` : ''}
            </p>
          )}
        </Card>

        {self ? (
          <p className="text-sm text-muted">C’est ton compte : tu ne peux pas le bloquer ni retirer tes droits.</p>
        ) : u.blockedAt ? (
          <Button className="w-full" icon={CircleCheck} loading={busy} onClick={() => go(() => AdminApi.unblockUser(u.id), `${u.pseudo} est débloqué`)}>
            Débloquer le compte
          </Button>
        ) : (
          <div className="space-y-2.5 rounded-3xl border border-danger/30 p-3.5">
            <Field label="Motif du blocage (facultatif)" htmlFor={`r-${u.id}`}>
              <Input id={`r-${u.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Ex. : triche, comportement" />
            </Field>
            <Button
              variant="danger"
              className="w-full"
              icon={Ban}
              loading={busy}
              onClick={() => {
                if (window.confirm(`Bloquer ${u.pseudo} ? Il sera déconnecté et ne pourra plus se connecter.`)) go(() => AdminApi.blockUser(u.id, reason), `${u.pseudo} est bloqué`);
              }}
            >
              Bloquer le compte
            </Button>
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          {u.hasPin && (
            <Button
              variant="secondary"
              icon={KeyRound}
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Effacer le code organisateur de ${u.pseudo} ? Il en créera un nouveau à sa prochaine action.`))
                  go(() => AdminApi.resetPin(u.id), 'Code effacé');
              }}
            >
              Réinitialiser le code
            </Button>
          )}
          {!self && (
            <Button
              variant="secondary"
              icon={u.isAdmin ? ShieldOff : UserPlus}
              disabled={busy}
              onClick={() => {
                const msg = u.isAdmin ? `Retirer les droits d’administrateur de ${u.pseudo} ?` : `Donner les droits d’administrateur à ${u.pseudo} ? Il aura accès à tout le back-office.`;
                if (window.confirm(msg)) go(() => AdminApi.setRole(u.id, !u.isAdmin), u.isAdmin ? 'Droits retirés' : 'Droits accordés');
              }}
            >
              {u.isAdmin ? 'Retirer admin' : 'Nommer admin'}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ Compétitions

function CompetitionsTab() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const q = useDebounced(search.trim());
  const list = usePaged(['competitions', q, filter], (offset) => AdminApi.competitions(q, filter === 'all' ? undefined : filter, offset));
  return (
    <div className="space-y-3">
      <SearchBox value={search} onChange={setSearch} placeholder="Nom, organisateur ou numéro" />
      <div className="no-scrollbar -mx-4 overflow-x-auto px-4">
        <div className="min-w-[30rem]">
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'Toutes' },
              { value: 'published', label: 'En cours' },
              { value: 'draft', label: 'Brouillons' },
              { value: 'finished', label: 'Terminées' },
              { value: 'blocked', label: 'Suspendues' },
            ]}
          />
        </div>
      </div>
      <PagedList q={list} empty={<Empty icon={Trophy} title="Aucune compétition" />} render={(c) => <CompetitionRow key={c.id} c={c} />} />
    </div>
  );
}

function CompetitionRow({ c }: { c: AdminCompetitionDTO }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="tile flex w-full items-center gap-3 rounded-3xl p-3.5 text-left transition hover:border-accent/50">
        <Crest name={c.name} size={34} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 font-semibold">
            <span className="truncate">{c.name}</span>
            <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
            {c.blockedAt && <Badge tone="danger">Suspendue</Badge>}
          </p>
          <p className="truncate text-xs text-muted">
            {FORMAT_LABELS[c.format]} · par {c.organizerPseudo} · {c.visibility === 'public' ? 'publique' : 'privée'}
          </p>
          <p className="text-xs text-muted">
            {c.participantsCount} joueurs · {c.matchesPlayed}/{c.matchesTotal} matchs joués · créée le {fmtDate(c.createdAt)}
          </p>
        </div>
      </button>
      <CompetitionSheet c={c} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function CompetitionSheet({ c, open, onClose }: { c: AdminCompetitionDTO; open: boolean; onClose: () => void }) {
  const act = useAdminAction();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    const ok = await act(fn, msg);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={c.name} icon={Trophy}>
      <div className="space-y-4">
        <Card className="space-y-1.5 bg-card-2 p-3.5 text-sm">
          <p>
            <span className="text-muted">Organisateur :</span> <b>{c.organizerPseudo}</b> {c.organizerPhone ? `(${c.organizerPhone})` : ''}
          </p>
          <p>
            <span className="text-muted">Format :</span> {FORMAT_LABELS[c.format]} {c.season ? `· saison ${c.season}` : ''}
          </p>
          <p>
            <span className="text-muted">Joueurs :</span> {c.participantsCount} · <span className="text-muted">matchs joués :</span> {c.matchesPlayed}/{c.matchesTotal}
          </p>
          <p>
            <span className="text-muted">Créée le :</span> {fmtDateTime(c.createdAt)}
          </p>
          {c.blockedAt && (
            <p className="text-danger">
              Suspendue le {fmtDateTime(c.blockedAt)}
              {c.blockedReason ? ` · ${c.blockedReason}` : ''}
            </p>
          )}
        </Card>

        <Link to={`/c/${c.slug}`} onClick={onClose} className="block">
          <Button variant="secondary" className="w-full" icon={ExternalLink}>
            Ouvrir la compétition
          </Button>
        </Link>

        {c.blockedAt ? (
          <Button className="w-full" icon={CircleCheck} loading={busy} onClick={() => go(() => AdminApi.unblockCompetition(c.id), 'Compétition réactivée')}>
            Réactiver la compétition
          </Button>
        ) : (
          <div className="space-y-2.5 rounded-3xl border border-warn/30 p-3.5">
            <Field label="Motif de la suspension (facultatif)" htmlFor={`cr-${c.id}`}>
              <Input id={`cr-${c.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Ex. : contenu inapproprié" />
            </Field>
            <Button
              variant="warn"
              className="w-full"
              icon={ShieldOff}
              loading={busy}
              onClick={() => {
                if (window.confirm(`Suspendre « ${c.name} » ? Elle disparaît pour les joueurs et l’organisateur ne peut plus la modifier.`))
                  go(() => AdminApi.blockCompetition(c.id, reason), 'Compétition suspendue');
              }}
            >
              Suspendre
            </Button>
          </div>
        )}

        <Button
          variant="danger"
          className="w-full"
          icon={Trash2}
          disabled={busy}
          onClick={() => {
            const typed = window.prompt(`Suppression DÉFINITIVE de « ${c.name} » (joueurs, matchs, résultats).\nTape SUPPRIMER pour confirmer.`);
            if (typed?.trim().toUpperCase() === 'SUPPRIMER') go(() => AdminApi.deleteCompetition(c.id), 'Compétition supprimée');
          }}
        >
          Supprimer définitivement
        </Button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ Résultats

function ResultsTab() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('recent');
  const q = useDebounced(search.trim());
  const list = usePaged(['matches', q, filter], (offset) => AdminApi.matches(filter === 'recent' ? undefined : filter, q, offset));
  return (
    <div className="space-y-3">
      <SearchBox value={search} onChange={setSearch} placeholder="Compétition ou joueur" />
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'recent', label: 'Résultats' },
          { value: 'awaiting', label: 'En attente' },
          { value: 'upcoming', label: 'À venir' },
        ]}
      />
      <PagedList q={list} empty={<Empty icon={Swords} title="Aucun match" />} render={(m) => <MatchCard key={m.id} m={m} showCompetition />} />
    </div>
  );
}

// ------------------------------------------------------------------ Journal

const ACTION_LABELS: Record<string, string> = {
  admin_block_user: 'Compte bloqué',
  admin_unblock_user: 'Compte débloqué',
  admin_reset_pin: 'Code réinitialisé',
  admin_grant: 'Droits admin accordés',
  admin_revoke: 'Droits admin retirés',
  admin_block_competition: 'Compétition suspendue',
  admin_unblock_competition: 'Compétition réactivée',
  admin_delete_competition: 'Compétition supprimée',
  create: 'Compétition créée',
  update: 'Paramètres modifiés',
  delete: 'Brouillon supprimé',
  set_participants: 'Liste des joueurs',
  auto_forfeit: 'Forfait automatique',
  publish: 'Tirage publié',
  result: 'Résultat saisi',
  correct_result: 'Résultat corrigé',
  forfeit: 'Forfait',
  reschedule: 'Match déplacé',
  withdraw: 'Joueur retiré',
  replace: 'Joueur remplacé',
  close: 'Clôture',
  undo: 'Annulation',
};

function JournalTab() {
  const [filter, setFilter] = useState('all');
  const list = usePaged(['audit', filter], (offset) => AdminApi.audit(filter === 'all' ? undefined : filter, offset));
  return (
    <div className="space-y-3">
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Toutes les actions' },
          { value: 'admin', label: 'Actions admin' },
        ]}
      />
      <PagedList q={list} empty={<Empty icon={History} title="Journal vide" />} render={(a) => <AuditRow key={a.id} a={a} />} />
    </div>
  );
}

function AuditRow({ a }: { a: AdminAuditDTO }) {
  const label = ACTION_LABELS[a.action.replace(':undone', '')] ?? a.action;
  const isAdmin = a.action.startsWith('admin_');
  const body = (
    <div className={cx('tile flex items-start gap-3 rounded-2xl p-3', a.competitionSlug && 'transition hover:border-accent/50')}>
      <span className={cx('mt-1 h-2.5 w-2.5 shrink-0 rounded-full', isAdmin ? 'bg-warn' : 'bg-accent')} aria-hidden />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">
          {label}
          {a.action.endsWith(':undone') ? ' (annulé)' : ''}
        </p>
        <p className="truncate text-xs text-muted">
          {a.target ? `${a.target} · ` : ''}par {a.actorPseudo ?? 'système'}
        </p>
      </div>
      <span className="shrink-0 text-[11px] text-muted">{fmtDateTime(a.createdAt)}</span>
    </div>
  );
  return a.competitionSlug ? <Link to={`/c/${a.competitionSlug}`}>{body}</Link> : body;
}
