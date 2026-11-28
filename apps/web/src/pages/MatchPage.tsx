import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CalendarClock,
  Camera,
  ChevronLeft,
  ChevronRight,
  Forward,
  CircleCheck,
  Clock,
  Flag,
  History,
  LayoutDashboard,
  Pencil,
  Save,
  Swords,
  Target,
  TriangleAlert,
  Undo2,
  Image as ImageIcon,
} from 'lucide-react';
import type { MatchDetailDTO } from '@efoot/engine';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime, isDone, scoreExtra, STATUS_LABELS, toLocalInput } from '../lib/format';
import { imageToDataUrl } from '../lib/image';
import { submitResult } from '../lib/queue';
import { shareLinkWhatsApp } from '../lib/share';
import { useRealtime } from '../lib/realtime';
import { MatchCard, winnerSide } from '../components/MatchCard';
import { useToast } from '../components/toast';
import { Badge, Button, Card, Crest, ErrorBox, Field, IconBox, Input, Modal, PageSkeleton, SectionTitle, Stepper, Toggle, cx } from '../components/ui';

export default function MatchPage() {
  const { id = '' } = useParams();
  const [showHistory, setShowHistory] = useState(false);
  const q = useQuery({ queryKey: ['match', id], queryFn: () => Api.match(id) });
  useRealtime(q.data ? [q.data.competition.id] : []);
  if (q.isPending) return <PageSkeleton />;
  if (q.error && !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const m = d.match;
  const done = isDone(m);
  const h2h = d.headToHead;
  const w = winnerSide(m);
  const hs = (m.homeScore ?? 0) + (m.homeEt ?? 0);
  const as = (m.awayScore ?? 0) + (m.awayEt ?? 0);
  const homeName = d.home?.displayName ?? 'À déterminer';
  const awayName = d.away?.displayName ?? 'À déterminer';
  const statusTone = done ? 'accent' : m.status === 'awaiting_result' ? 'warn' : m.status === 'postponed' ? 'info' : 'neutral';
  const roundLabel = `${m.groupLabel ? `Groupe ${m.groupLabel} · ` : ''}${m.roundName ?? `Journée ${m.round}`}`;
  const share = () =>
    shareLinkWhatsApp(
      done ? `${homeName} ${hs}-${as} ${awayName} · ${d.competition.name}` : `${homeName} vs ${awayName} · ${d.competition.name}`,
      location.href,
    );

  return (
    <div className="animate-rise">
      <div className="mb-4 grid grid-cols-[auto_1fr_auto] items-center gap-3">
        <Link
          to={`/c/${d.competition.slug}`}
          aria-label={`Retour à ${d.competition.name}`}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card text-fg shadow-card transition hover:border-accent/60"
        >
          <ChevronLeft size={22} />
        </Link>
        <h1 className="font-display truncate text-center text-2xl font-bold">{d.competition.name}</h1>
        <button
          onClick={share}
          aria-label="Partager le match"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card text-fg shadow-card transition hover:border-accent/60"
        >
          <Forward size={20} />
        </button>
      </div>

      <section className="stadium rounded-[2rem] px-4 pt-5 pb-6 text-center">
        <div className="flex flex-col items-center gap-2">
          <span className="font-display rounded-full border border-accent/50 bg-accent/20 px-5 py-1 text-lg font-bold tracking-wider text-accent uppercase shadow-[0_0_18px_-4px_rgba(142,229,63,0.7)]">
            {roundLabel}
          </span>
          {!done && (
            <Badge tone={statusTone} dot={m.status === 'awaiting_result'}>
              {STATUS_LABELS[m.status]}
            </Badge>
          )}
        </div>
        <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-1">
          <div className={cx('flex min-w-0 flex-col items-center gap-2.5 transition', w === 'away' && 'opacity-60')}>
            <Crest name={homeName} size={80} className="drop-shadow-[0_10px_20px_rgba(0,0,0,0.55)]" />
            <span className="font-display w-full truncate text-2xl font-bold uppercase">{homeName}</span>
          </div>
          <div className="px-1 pb-8">
            {done ? (
              m.forfeitType === 'double' ? (
                <p className="font-display text-4xl font-extrabold">DF</p>
              ) : (
                <p className="font-display tabular flex items-center gap-2 text-[4.2rem] leading-none font-extrabold drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)]">
                  <span className={w === 'home' ? 'text-accent' : 'text-white'}>{hs}</span>
                  <span className="text-white/90">-</span>
                  <span className={w === 'away' ? 'text-accent' : 'text-white'}>{as}</span>
                </p>
              )
            ) : (
              <p className="font-display text-5xl font-extrabold text-accent italic">VS</p>
            )}
            {scoreExtra(m) && <p className="hero-muted mt-2 text-xs font-semibold">{scoreExtra(m)}</p>}
          </div>
          <div className={cx('flex min-w-0 flex-col items-center gap-2.5 transition', w === 'home' && 'opacity-60')}>
            <Crest name={awayName} size={80} className="drop-shadow-[0_10px_20px_rgba(0,0,0,0.55)]" />
            <span className="font-display w-full truncate text-2xl font-bold uppercase">{awayName}</span>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[15px]">
          <span className="flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-4 py-2 font-semibold backdrop-blur">
            <Clock size={18} /> {fmtDateTime(m.scheduledAt)}
          </span>
          {d.aggregateBefore && (
            <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/30 px-4 py-2 font-semibold backdrop-blur">
              Aller : {d.aggregateBefore.away}-{d.aggregateBefore.home}
            </span>
          )}
        </div>
        {m.conflict && m.conflictNotes.length > 0 && !done && (
          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-warn/40 bg-warn/15 p-3 text-left text-xs font-medium text-warn">
            <TriangleAlert size={16} className="shrink-0" /> {m.conflictNotes.join(' · ')}
          </div>
        )}
        {m.screenshotUrl && (
          <a href={m.screenshotUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent underline">
            <ImageIcon size={15} /> Voir la capture justificative
          </a>
        )}
      </section>

      {d.isOrganizer && d.competition.status === 'published' && m.homeId && m.awayId && m.status !== 'cancelled' && <OrganizerPanel d={d} />}

      {h2h && h2h.played > 0 && (
        <>
          <SectionTitle>FACE-À-FACE</SectionTitle>
          <Card className="tile p-5">
            <div className="grid grid-cols-3 items-end text-center">
              <div className="min-w-0">
                <p className="font-display tabular text-4xl font-extrabold text-accent-ink dark:text-accent">{h2h.winsA}</p>
                <p className="truncate text-sm font-medium">{homeName}</p>
              </div>
              <div className="border-x border-line">
                <p className="font-display tabular text-4xl font-extrabold">{h2h.draws}</p>
                <p className="text-sm font-medium">Nuls</p>
              </div>
              <div className="min-w-0">
                <p className="font-display tabular text-4xl font-extrabold text-cyan">{h2h.winsB}</p>
                <p className="truncate text-sm font-medium text-cyan">{awayName}</p>
              </div>
            </div>
            <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-card-3" aria-hidden>
              <div className="bg-accent" style={{ width: `${(h2h.winsA / h2h.played) * 100}%` }} />
              <div className="bg-muted/50" style={{ width: `${(h2h.draws / h2h.played) * 100}%` }} />
              <div className="bg-cyan" style={{ width: `${(h2h.winsB / h2h.played) * 100}%` }} />
            </div>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-sm text-fg/85">
              <Target size={15} /> {h2h.played} match(s) · buts {h2h.goalsA} – {h2h.goalsB}
            </p>
          </Card>
          {d.history.length > 0 && (
            <>
              <button
                onClick={() => setShowHistory((v) => !v)}
                aria-expanded={showHistory}
                className="btn-outline-neon mx-auto mt-5 flex min-h-13 w-full max-w-sm items-center justify-center gap-2 rounded-full px-6 text-[16px] font-semibold transition"
              >
                <span className="flex-1 text-center">{showHistory ? 'Masquer le détail' : 'Voir le détail'}</span>
                <ChevronRight size={20} className={cx('transition-transform', showHistory && 'rotate-90')} />
              </button>
              {showHistory && (
                <div className="mt-4 space-y-2.5 animate-rise">
                  {d.history.map((x) => (
                    <MatchCard key={x.id} m={x} showCompetition />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function OrganizerPanel({ d }: { d: MatchDetailDTO }) {
  const m = d.match;
  const { run } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const nav = useNavigate();
  const ko = m.phaseType === 'knockout';
  const s = d.competition.settings;
  const [hs, setHs] = useState(m.homeScore ?? 0);
  const [as, setAs] = useState(m.awayScore ?? 0);
  const [et, setEt] = useState(m.homeEt !== null);
  const [hEt, setHEt] = useState(m.homeEt ?? 0);
  const [aEt, setAEt] = useState(m.awayEt ?? 0);
  const [hp, setHp] = useState(m.homePens ?? 0);
  const [ap, setAp] = useState(m.awayPens ?? 0);
  const [shot, setShot] = useState<string | null>(m.screenshotUrl);
  const [busy, setBusy] = useState(false);
  const [move, setMove] = useState(false);
  const done = isDone(m);
  const [editing, setEditing] = useState(!done);
  useEffect(() => {
    setEditing(!isDone(d.match));
  }, [d.match]);

  const aggHome = hs + (et ? hEt : 0) + (d.aggregateBefore?.home ?? 0);
  const aggAway = as + (et ? aEt : 0) + (d.aggregateBefore?.away ?? 0);
  const showEt = ko && d.isDecidingKoLeg && s.extraTime && hs + (d.aggregateBefore?.home ?? 0) === as + (d.aggregateBefore?.away ?? 0);
  const needPens = ko && d.isDecidingKoLeg && aggHome === aggAway;
  const homeName = d.home?.displayName ?? '?';
  const awayName = d.away?.displayName ?? '?';

  const refresh = () => qc.invalidateQueries();

  const undo = async () => {
    if (await run((force) => Api.undoMatch(m.id, force))) {
      toast.ok('Saisie annulée');
      refresh();
    }
  };

  const save = async () => {
    setBusy(true);
    const input = {
      homeScore: hs,
      awayScore: as,
      homeEt: showEt && et ? hEt : null,
      awayEt: showEt && et ? aEt : null,
      homePens: needPens ? hp : null,
      awayPens: needPens ? ap : null,
      screenshotUrl: shot,
    };
    const r = await run(async (force) => submitResult(m.id, `${homeName} ${hs}–${as} ${awayName}`, { ...input, force }));
    setBusy(false);
    if (r === 'queued') {
      toast.info('Hors connexion : résultat en attente d’envoi');
    } else if (r === 'sent') {
      toast.ok('Résultat enregistré', { label: 'Annuler', onClick: undo }, 5000);
      refresh();
      setEditing(false);
    }
  };

  const forfeit = async (type: 'home' | 'away' | 'double') => {
    const label = type === 'double' ? 'Double forfait' : `Forfait de ${type === 'home' ? homeName : awayName}`;
    if (!window.confirm(`${label} ? Score ${type === 'double' ? '0–0, défaite pour les deux' : `${s.forfeitScore.winner}–${s.forfeitScore.loser}`}.`)) return;
    if (await run((force) => Api.applyForfeit(m.id, type, force))) {
      toast.ok(`${label} enregistré`, { label: 'Annuler', onClick: undo }, 5000);
      refresh();
    }
  };

  const uploadShot = async (file: File) => {
    try {
      const dataUrl = await imageToDataUrl(file);
      const r = await run(() => Api.upload(dataUrl));
      if (r) setShot(r.url);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <SectionTitle icon={Pencil}>{done ? 'Résultat' : 'Saisir le résultat'}</SectionTitle>
      {!editing ? (
        <Card className="flex flex-wrap items-center gap-2">
          <IconBox icon={CircleCheck} />
          <p className="flex-1 text-sm font-semibold">Résultat enregistré</p>
          <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
            Corriger
          </Button>
          <Button size="sm" variant="warn" icon={Undo2} onClick={undo}>
            Annuler
          </Button>
        </Card>
      ) : (
        <Card className="space-y-5 p-5">
          <div className="grid grid-cols-2 gap-3">
            {[
              [homeName, hs, setHs],
              [awayName, as, setAs],
            ].map(([name, v, set], i) => (
              <div key={i} className="flex flex-col items-center gap-3 rounded-3xl bg-card-2 py-4">
                <span className="flex max-w-full items-center gap-2 px-2">
                  <Crest name={name as string} size={26} />
                  <span className="truncate text-sm font-bold">{name as string}</span>
                </span>
                <Stepper value={v as number} onChange={set as (n: number) => void} label={`Buts ${name}`} size="sm" />
              </div>
            ))}
          </div>
          {d.aggregateBefore && (
            <p className="text-center text-sm font-semibold text-muted">
              Score cumulé : <span className="font-display text-lg text-fg">{aggHome} - {aggAway}</span>
            </p>
          )}
          {showEt && (
            <div className="space-y-3 rounded-3xl border border-line p-4">
              <Toggle label="Prolongations jouées" icon={Clock} checked={et} onChange={setEt} />
              {et && (
                <div className="grid grid-cols-2 justify-items-center gap-3">
                  <Stepper value={hEt} onChange={setHEt} label="Buts en prolongation domicile" size="sm" />
                  <Stepper value={aEt} onChange={setAEt} label="Buts en prolongation extérieur" size="sm" />
                </div>
              )}
            </div>
          )}
          {needPens && (
            <div className="space-y-3 rounded-3xl border border-cyan/40 bg-cyan-soft p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-cyan">
                <Target size={17} /> Égalité : tirs au but
              </p>
              <div className="grid grid-cols-2 justify-items-center gap-3">
                <Stepper value={hp} onChange={setHp} label="Tirs au but domicile" size="sm" />
                <Stepper value={ap} onChange={setAp} label="Tirs au but extérieur" size="sm" />
              </div>
            </div>
          )}
          <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-line px-3 text-sm transition hover:border-accent/60">
            <Camera size={19} className={shot ? 'text-accent-ink' : 'text-muted'} />
            <span className="flex-1 font-medium">{shot ? 'Capture ajoutée' : 'Ajouter une capture (facultatif)'}</span>
            {shot && <CircleCheck size={18} className="text-accent-ink" />}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && uploadShot(e.target.files[0])} />
          </label>
          <Button size="lg" className="w-full" icon={Save} loading={busy} disabled={needPens && hp === ap} onClick={save}>
            {done ? 'Enregistrer la correction' : 'Enregistrer le résultat'}
          </Button>
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider text-muted uppercase">
              <Flag size={13} /> Forfait
            </p>
            <div className="grid grid-cols-3 gap-2">
              <Button size="sm" variant="danger" onClick={() => forfeit('home')} className="truncate">
                {homeName}
              </Button>
              <Button size="sm" variant="danger" icon={Ban} onClick={() => forfeit('double')}>
                Double
              </Button>
              <Button size="sm" variant="danger" onClick={() => forfeit('away')} className="truncate">
                {awayName}
              </Button>
            </div>
          </div>
        </Card>
      )}
      {!done && (
        <div className="mt-3 flex gap-2">
          <Button variant="secondary" className="flex-1" icon={CalendarClock} onClick={() => setMove(true)}>
            Reprogrammer
          </Button>
          <Button variant="ghost" icon={LayoutDashboard} onClick={() => nav('/organize')}>
            Tableau de bord
          </Button>
        </div>
      )}
      <RescheduleModal open={move} onClose={() => setMove(false)} d={d} onDone={refresh} />
    </>
  );
}

function RescheduleModal({ open, onClose, d, onDone }: { open: boolean; onClose: () => void; d: MatchDetailDTO; onDone: () => void }) {
  const { run } = useAuth();
  const toast = useToast();
  const [value, setValue] = useState(toLocalInput(d.match.scheduledAt));
  const sugg = useQuery({ queryKey: ['suggest', d.match.id], queryFn: () => Api.suggestSlots(d.match.id), enabled: open, retry: false });

  const apply = async (iso: string) => {
    const r = await run(() => Api.rescheduleMatch(d.match.id, iso));
    if (r) {
      if (r.conflicts.length) toast.info(`Match déplacé, mais attention : ${r.conflicts.join(' · ')}`);
      else toast.ok('Match reprogrammé, joueurs notifiés');
      onClose();
      onDone();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Reprogrammer" icon={CalendarClock}>
      <div className="space-y-4">
        <p className="text-sm text-muted">Un report doit être joué sous {d.competition.settings.postponeHours} h. Créneaux libres proposés :</p>
        {sugg.data?.slots.length ? (
          <div className="grid grid-cols-2 gap-2">
            {sugg.data.slots.map((s) => (
              <button key={s} onClick={() => apply(s)} className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-line bg-card-2 text-sm font-semibold transition hover:border-accent">
                <Clock size={14} className="text-accent-ink" /> {fmtDateTime(s)}
              </button>
            ))}
          </div>
        ) : sugg.isLoading ? (
          <p className="text-sm text-muted">Recherche de créneaux…</p>
        ) : null}
        <Field label="Ou choisir une date" htmlFor="when" hint="Un horaire en conflit est accepté mais signalé en orange.">
          <Input id="when" type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Button className="w-full" icon={CalendarClock} onClick={() => apply(new Date(value).toISOString())} disabled={!value}>
          Déplacer à cette date
        </Button>
      </div>
    </Modal>
  );
}
