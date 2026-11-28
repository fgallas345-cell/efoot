import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  computeBracket,
  normalizePhone,
  parseParticipantList,
  type CompetitionDetailDTO,
  type MatchDTO,
  type Plan,
} from '@efoot/engine';
import { CalendarDays, Check, ClipboardPaste, Contact, Dices, FileText, ListChecks, Network, Plus, Send, Settings2, Sparkles, Trash2, Users, X } from 'lucide-react';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dayKey, fmtDateTime, relativeDay } from '../lib/format';
import { InfoForm } from '../components/InfoForm';
import { RulesForm } from '../components/RulesForm';
import { Bracket } from '../components/Bracket';
import { MatchCard } from '../components/MatchCard';
import { getDefaultCountry, CountrySelect } from '../components/PhoneInput';
import { useToast } from '../components/toast';
import { Badge, Button, Card, Crest, ErrorBox, Input, Modal, PageHeader, PageSkeleton, SectionTitle, StatTile, Toggle, cx } from '../components/ui';
import { DayHeader } from './Calendar';

const STEPS = [
  { label: 'Infos', icon: FileText },
  { label: 'Joueurs', icon: Users },
  { label: 'Règles', icon: Settings2 },
  { label: 'Tirage', icon: Dices },
];

export function WizardSteps({ step, onStep }: { step: number; onStep?: (s: number) => void }) {
  return (
    <ol className="relative mb-7 grid grid-cols-4" aria-label="Étapes">
      <span className="absolute top-5 right-[12.5%] left-[12.5%] h-0.5 bg-line" aria-hidden />
      <span className="absolute top-5 left-[12.5%] h-0.5 bg-accent transition-all" style={{ width: `${((step - 1) / 3) * 75}%` }} aria-hidden />
      {STEPS.map(({ label, icon: Icon }, i) => {
        const n = i + 1;
        const active = n === step;
        const done = n < step;
        return (
          <li key={label} className="relative flex justify-center">
            <button type="button" disabled={!onStep} onClick={() => onStep?.(n)} aria-current={active ? 'step' : undefined} className="flex flex-col items-center gap-1.5">
              <span
                className={cx(
                  'flex h-10 w-10 items-center justify-center rounded-2xl border-2 transition',
                  active && 'border-accent bg-accent text-accent-fg shadow-[0_6px_18px_-6px_rgba(163,230,53,0.9)]',
                  done && 'border-accent bg-card text-accent-ink',
                  !active && !done && 'border-line bg-card text-muted',
                )}
              >
                {done ? <Check size={18} strokeWidth={3} /> : <Icon size={18} />}
              </span>
              <span className={cx('text-[11px] font-bold tracking-wide uppercase', active ? 'text-fg' : 'text-muted')}>{label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export default function Wizard() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const step = Math.min(4, Math.max(1, Number(params.get('step') ?? 1)));
  const setStep = (s: number) => setParams({ step: String(s) }, { replace: false });
  const q = useQuery({ queryKey: ['competition', id], queryFn: () => Api.competition(id) });
  const qc = useQueryClient();
  const { run } = useAuth();

  if (q.isPending) return <PageSkeleton />;
  if (q.error && !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data!;
  if (!c.isOrganizer || c.status !== 'draft') return <Navigate to={`/c/${c.slug}`} replace />;

  const refresh = () => qc.invalidateQueries({ queryKey: ['competition', id] });

  return (
    <div>
      <PageHeader title={c.name} subtitle="Brouillon enregistré automatiquement à chaque étape" />
      <WizardSteps step={step} onStep={setStep} />

      {step === 1 && (
        <InfoForm
          initial={{ name: c.name, season: c.season ?? '', visibility: c.visibility, format: c.format, logoUrl: c.logoUrl }}
          submitLabel="Enregistrer et continuer"
          onSubmit={async (v) => {
            const r = await run(() => Api.updateCompetition(c.id, { ...v, season: v.season || null }));
            if (r) {
              await refresh();
              setStep(2);
            }
          }}
        />
      )}
      {step === 2 && <ParticipantsStep c={c} onDone={async () => { await refresh(); setStep(3); }} />}
      {step === 3 && (
        <RulesForm
          initial={c.settings}
          format={c.format}
          submitLabel="Enregistrer et passer au tirage"
          onSubmit={async (settings) => {
            const r = await run(() => Api.updateCompetition(c.id, { settings }));
            if (r) {
              await refresh();
              setStep(4);
            }
          }}
        />
      )}
      {step === 4 && <DrawStep c={c} onChanged={refresh} />}

      <DeleteDraft c={c} />
    </div>
  );
}

// ------------------------------------------------------------------ Étape 2 : participants

interface Row {
  key: string;
  id?: string;
  displayName: string;
  phone: string;
  seed: string;
}

let rowKey = 0;
const newRow = (p?: Partial<Row>): Row => ({ key: `r${++rowKey}`, displayName: '', phone: '', seed: '', ...p });

function ParticipantsStep({ c, onDone }: { c: CompetitionDetailDTO; onDone: () => Promise<void> }) {
  const { run } = useAuth();
  const toast = useToast();
  const [country, setCountry] = useState(getDefaultCountry);
  const [rows, setRows] = useState<Row[]>(() =>
    c.participants.length
      ? c.participants.map((p) => newRow({ id: p.id, displayName: p.displayName, phone: p.phone ?? '', seed: p.seed ? String(p.seed) : '' }))
      : [newRow(), newRow()],
  );
  const [seeds, setSeeds] = useState(c.participants.some((p) => p.seed));
  const [consent, setConsent] = useState(c.consent);
  const [paste, setPaste] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filled = rows.filter((r) => r.displayName.trim());
  const issues = useMemo(() => {
    const out = new Map<string, string>();
    const phones = new Map<string, string>();
    const names = new Map<string, string>();
    for (const r of filled) {
      const n = r.displayName.trim().toLowerCase();
      if (names.has(n)) out.set(r.key, 'Nom en double');
      names.set(n, r.key);
      if (r.phone.trim()) {
        const p = normalizePhone(r.phone, country as any);
        if (!p) out.set(r.key, 'Numéro invalide');
        else if (phones.has(p)) out.set(r.key, 'Numéro en double');
        else phones.set(p, r.key);
      }
    }
    return out;
  }, [filled, country]);
  const hasPhones = filled.some((r) => r.phone.trim());

  const update = (key: string, patch: Partial<Row>) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const pickContacts = async () => {
    const nav = navigator as any;
    if (!nav.contacts?.select) {
      toast.info('Le choix dans les contacts n’est disponible que sur Android (Chrome). Utilisez le collage de liste.');
      return;
    }
    try {
      const picked: { name?: string[]; tel?: string[] }[] = await nav.contacts.select(['name', 'tel'], { multiple: true });
      const add = picked.filter((p) => p.name?.[0]).map((p) => newRow({ displayName: p.name![0], phone: p.tel?.[0] ?? '' }));
      setRows((l) => [...l.filter((r) => r.displayName.trim()), ...add]);
    } catch {
      /* annulé */
    }
  };

  const applyPaste = () => {
    const parsed = parseParticipantList(paste ?? '', country as any);
    const add = parsed.filter((p) => p.name).map((p) => newRow({ displayName: p.name, phone: p.phone ?? (p.error ? p.raw.split(/[;,\t]/)[1]?.trim() ?? '' : '') }));
    setRows((l) => [...l.filter((r) => r.displayName.trim()), ...add]);
    setPaste(null);
    const bad = parsed.filter((p) => p.error).length;
    toast.ok(`${add.length} joueur(s) ajouté(s)${bad ? ` · ${bad} ligne(s) à vérifier` : ''}`);
  };

  const save = async () => {
    setBusy(true);
    const list = filled.map((r) => ({
      id: r.id,
      displayName: r.displayName.trim(),
      phone: r.phone.trim() || null,
      seed: seeds && r.seed ? Number(r.seed) : null,
    }));
    const ok = await run(async () => {
      await Api.setParticipants(c.id, list, country);
      if (hasPhones) await Api.updateCompetition(c.id, { consent });
      return true;
    });
    setBusy(false);
    if (ok) await onDone();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" icon={ClipboardPaste} onClick={() => setPaste('')}>
          Coller une liste
        </Button>
        <Button variant="secondary" size="sm" icon={Contact} onClick={pickContacts}>
          Mes contacts
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-muted">Pays par défaut</span>
          <CountrySelect value={country} onChange={setCountry} />
        </div>
      </div>

      <Card className="space-y-2 p-3">
        <div className="flex items-center justify-between px-1 text-xs text-muted">
          <span className="flex items-center gap-1.5 font-bold text-fg">
            <Users size={14} /> {filled.length} joueur(s)
          </span>
          <span>Numéro facultatif : sans numéro, le joueur ne peut pas se connecter</span>
        </div>
        {rows.map((r, i) => (
          <div key={r.key}>
            <div className="flex items-center gap-2">
              {r.displayName.trim() ? <Crest name={r.displayName} size={28} /> : <span className="font-display w-7 shrink-0 text-center text-lg font-bold text-muted">{i + 1}</span>}
              <Input aria-label={`Nom du joueur ${i + 1}`} placeholder="Nom ou pseudo" value={r.displayName} onChange={(e) => update(r.key, { displayName: e.target.value })} maxLength={40} />
              <Input aria-label={`Numéro du joueur ${i + 1}`} placeholder="Numéro" type="tel" inputMode="tel" value={r.phone} onChange={(e) => update(r.key, { phone: e.target.value })} />
              {seeds && (
                <Input aria-label={`Tête de série du joueur ${i + 1}`} placeholder="TS" type="number" min={1} className="w-16 shrink-0" value={r.seed} onChange={(e) => update(r.key, { seed: e.target.value })} />
              )}
              <button type="button" aria-label={`Retirer le joueur ${i + 1}`} className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-card-2 hover:text-danger" onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))}>
                <X size={18} />
              </button>
            </div>
            {issues.get(r.key) && <p className="mt-1 pl-8 text-xs text-danger">{issues.get(r.key)}</p>}
          </div>
        ))}
        <Button variant="ghost" size="sm" icon={Plus} onClick={() => setRows((l) => [...l, newRow()])}>
          Ajouter un joueur
        </Button>
      </Card>

      <Toggle label="Têtes de série" description="1 = meilleur joueur. Les têtes de série sont séparées au tirage." checked={seeds} onChange={setSeeds} />

      {hasPhones && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-card p-3 text-sm">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-[var(--accent)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>J'ai l'accord des joueurs pour enregistrer leur numéro. Les numéros ne sont jamais montrés aux autres participants.</span>
        </label>
      )}

      <Button size="lg" className="w-full" loading={busy} disabled={filled.length < 2 || issues.size > 0 || (hasPhones && !consent)} onClick={save}>
        Enregistrer et continuer
      </Button>

      <Modal open={paste !== null} onClose={() => setPaste(null)} title="Coller une liste" icon={ClipboardPaste}>
        <p className="mb-2 text-sm text-muted">Une ligne par joueur : « nom ; numéro ». Le numéro est facultatif.</p>
        <textarea
          className="min-h-48 w-full rounded-xl border border-line bg-card-2 p-3 font-mono text-sm"
          placeholder={'Ali ; 07 01 02 03 04\nBakary ; +225 05 06 07 08 09\nCheick'}
          value={paste ?? ''}
          onChange={(e) => setPaste(e.target.value)}
          autoFocus
        />
        <Button className="mt-3 w-full" onClick={applyPaste} disabled={!paste?.trim()}>
          Ajouter
        </Button>
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ Étape 4 : tirage et calendrier

function planMatchesAsDTO(plan: Plan, names: Record<string, string>): MatchDTO[] {
  return plan.matches.map((m) => ({
    id: m.key,
    competitionId: '',
    phaseId: '',
    phaseIdx: m.phaseIdx,
    phaseType: plan.phases[m.phaseIdx].type,
    groupLabel: m.groupLabel,
    round: m.round,
    roundName: m.roundName,
    tie: m.tie,
    leg: m.leg,
    homeId: m.homeId,
    awayId: m.awayId,
    homeName: names[m.homeId],
    awayName: names[m.awayId],
    scheduledAt: m.scheduledAt,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    homeEt: null,
    awayEt: null,
    homePens: null,
    awayPens: null,
    forfeitType: null,
    screenshotUrl: null,
    conflict: false,
    conflictNotes: [],
    enteredAt: null,
  }));
}

function DrawStep({ c, onChanged }: { c: CompetitionDetailDTO; onChanged: () => Promise<void> }) {
  const { run } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [plan, setPlan] = useState<Plan | null>(c.preview);
  const [busy, setBusy] = useState<'draw' | 'publish' | null>(null);
  const [seedInput, setSeedInput] = useState('');
  const [showAll, setShowAll] = useState(false);
  const names = useMemo(() => Object.fromEntries(c.participants.map((p) => [p.id, p.displayName])), [c.participants]);
  useEffect(() => {
    setPlan(c.preview);
  }, [c.preview]);

  const draw = async (seed?: string) => {
    setBusy('draw');
    const p = await run(() => Api.generateDraw(c.id, seed));
    setBusy(null);
    if (p) {
      setPlan(p);
      await onChanged();
    }
  };

  const publish = async () => {
    if (!window.confirm('Publier ? Le tirage et le calendrier seront verrouillés et les joueurs notifiés.')) return;
    setBusy('publish');
    const ok = await run(() => Api.publishDraw(c.id));
    setBusy(null);
    if (ok) {
      qc.invalidateQueries();
      nav(`/c/${c.slug}`, { replace: true });
    }
  };

  if (!plan) {
    return (
      <Card className="hero space-y-4 rounded-[2rem] p-6 text-center">
        <div className="pitch-lines" />
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-accent text-accent-fg shadow-[0_10px_30px_-8px_rgba(163,230,53,0.9)]">
          <Dices size={32} />
        </span>
        <p className="font-display text-3xl font-extrabold uppercase">{c.participants.length} joueurs prêts</p>
        <p className="hero-muted text-sm">L'app tire au sort les affiches puis place chaque match sur un créneau qui respecte vos jours, heures, intervalle et maximum par jour.</p>
        <Button size="lg" className="w-full" icon={Sparkles} loading={busy === 'draw'} onClick={() => draw()}>
          Générer le tirage et le calendrier
        </Button>
      </Card>
    );
  }

  const dto = planMatchesAsDTO(plan, names);
  const byDay = new Map<string, MatchDTO[]>();
  for (const m of dto) {
    const k = m.scheduledAt ? dayKey(m.scheduledAt) : 'zz';
    byDay.set(k, [...(byDay.get(k) ?? []), m]);
  }
  const days = Array.from(byDay.entries());
  const ko = plan.phases.find((p) => p.type === 'knockout' && p.settings.slots);
  const groups = plan.phases.find((p) => p.type === 'groups')?.settings.groups;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5">
        <StatTile icon={ListChecks} label="matchs programmés" value={plan.matches.length} />
        <StatTile icon={CalendarDays} label="jours de jeu" value={days.filter(([k]) => k !== 'zz').length} tone="cyan" />
        <StatTile icon={Check} label="fin estimée" value={<span className="text-lg">{plan.endDate ? fmtDateTime(plan.endDate) : '—'}</span>} tone="gold" />
      </div>

      {plan.warnings.map((w) => (
        <div key={w} className={cx('rounded-xl border p-3 text-sm', plan.unscheduledCount || plan.deadlineExceeded ? 'border-warn/40 bg-warn-soft text-warn' : 'border-line bg-card text-muted')}>
          {w}
        </div>
      ))}

      {groups && (
        <>
          <SectionTitle icon={Users}>Groupes</SectionTitle>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {groups.map((g) => (
              <Card key={g.label} className="p-3">
                <p className="font-display mb-2 flex items-center gap-2 text-lg font-bold uppercase">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-fg text-bg">{g.label}</span> Groupe
                </p>
                <ul className="space-y-1.5 text-sm">
                  {g.members.map((m) => (
                    <li key={m} className="flex items-center gap-2 font-medium">
                      <Crest name={names[m]} size={20} /> <span className="truncate">{names[m]}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </>
      )}

      {ko && (
        <>
          <SectionTitle icon={Network}>Tableau</SectionTitle>
          <Bracket state={computeBracket(ko.settings.slots!, [], { legs: c.settings.knockoutLegs, finalLegs: c.settings.finalLegs, thirdPlace: c.settings.thirdPlace })} names={names} />
        </>
      )}

      <SectionTitle icon={CalendarDays}>Calendrier</SectionTitle>
      <div className="space-y-4">
        {(showAll ? days : days.slice(0, 4)).map(([k, ms]) => (
          <section key={k}>
            <DayHeader iso={k === 'zz' ? null : ms[0].scheduledAt} count={ms.length} />
            <div className="space-y-2">
              {ms.map((m) => (
                <div key={m.id} className="pointer-events-none">
                  <MatchCard m={m} showDate={false} compact />
                </div>
              ))}
            </div>
          </section>
        ))}
        {days.length > 4 && !showAll && (
          <Button variant="secondary" className="w-full" onClick={() => setShowAll(true)}>
            Voir les {days.length - 4} autres jours
          </Button>
        )}
      </div>

      <Card className="space-y-3">
        <p className="text-xs text-muted">
          Graine du tirage : <code className="font-mono text-fg">{plan.seed}</code> — elle permet de rejouer ce tirage à l'identique en cas de doute.
        </p>
        <div className="flex gap-2">
          <Input placeholder="Rejouer une graine (facultatif)" value={seedInput} onChange={(e) => setSeedInput(e.target.value)} />
          <Button variant="secondary" icon={Dices} loading={busy === 'draw'} onClick={() => draw(seedInput || undefined)}>
            Refaire
          </Button>
        </div>
      </Card>

      <Button size="lg" className="w-full" icon={Send} loading={busy === 'publish'} disabled={plan.unscheduledCount > 0} onClick={publish}>
        Publier et notifier les joueurs
      </Button>
    </div>
  );
}

function DeleteDraft({ c }: { c: CompetitionDetailDTO }) {
  const { run } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  return (
    <div className="mt-10 text-center">
      <button
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-danger"
        onClick={async () => {
          if (!window.confirm('Supprimer définitivement ce brouillon ?')) return;
          if (await run(() => Api.deleteCompetition(c.id))) {
            qc.invalidateQueries({ queryKey: ['my-competitions'] });
            nav('/organize', { replace: true });
          }
        }}
      >
        <Trash2 size={15} /> Supprimer le brouillon
      </button>
    </div>
  );
}
