import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, ChevronRight, Crown, Flame, KeyRound, LogOut, Medal, Moon, Pencil, Shield, ShieldCheck, Swords, Target, Trash2, Trophy } from 'lucide-react';
import { formatPhone } from '@efoot/engine';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { currentSubscription, disablePush, enablePush, isIos, isStandalone, pushSupported } from '../lib/push';
import { FormDots } from '../components/StandingsTable';
import { useToast } from '../components/toast';
import { Badge, Button, Card, Crest, Field, Input, Modal, PageSkeleton, SectionTitle, StatTile, Toggle } from '../components/ui';

function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#060a13' : '#eef2f8');
    try {
      localStorage.setItem('efoot.theme', dark ? 'dark' : 'light');
    } catch {
      /* ignore */
    }
  }, [dark]);
  return [dark, setDark] as const;
}

export default function Profile() {
  const { user, logout, setSession, run, askPin } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const stats = useQuery({ queryKey: ['user-stats', 'me'], queryFn: () => Api.userStats('me') });
  const [dark, setDark] = useTheme();
  const [push, setPush] = useState(false);
  const [editName, setEditName] = useState<string | null>(null);
  const [changePin, setChangePin] = useState(false);

  useEffect(() => {
    currentSubscription().then((s) => setPush(!!s));
  }, []);

  if (!user) return <PageSkeleton />;
  const s = stats.data?.stats;
  const titles = stats.data?.awards.filter((a) => a.type === 'champion').length ?? 0;

  const togglePush = async (on: boolean) => {
    if (!on) {
      await disablePush();
      setPush(false);
      return;
    }
    const r = await enablePush().catch(() => 'unsupported' as const);
    if (r === 'enabled') {
      setPush(true);
      toast.ok('Notifications activées');
    } else if (r === 'install_first') toast.info('Sur iPhone, installe d’abord l’app (Partager → Sur l’écran d’accueil).');
    else if (r === 'denied') toast.error('Notifications refusées dans les réglages du navigateur.');
    else toast.error('Notifications non disponibles sur cet appareil.');
  };

  return (
    <div className="animate-rise">
      <section className="hero rounded-[2rem] p-5">
        <div className="pitch-lines" />
        <div className="flex items-center gap-4">
          <Crest name={user.pseudo} size={74} />
          <div className="min-w-0 flex-1">
            <p className="hero-muted text-[11px] font-bold tracking-[0.15em] uppercase">Carte joueur</p>
            <h1 className="font-display truncate text-[2.2rem] leading-none font-extrabold uppercase">{user.pseudo}</h1>
            <p className="hero-muted mt-1 text-sm">{user.phone ? formatPhone(user.phone) : ''}</p>
          </div>
          <Button size="sm" variant="glass" icon={Pencil} onClick={() => setEditName(user.pseudo)} aria-label="Modifier le pseudo" />
        </div>
        {s && (
          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center">
            <div>
              <p className="font-display text-3xl font-extrabold">{s.played}</p>
              <p className="hero-muted text-[11px] font-semibold uppercase">Matchs</p>
            </div>
            <div>
              <p className="font-display text-3xl font-extrabold text-accent">{s.winRate}%</p>
              <p className="hero-muted text-[11px] font-semibold uppercase">Victoires</p>
            </div>
            <div>
              <p className="font-display text-3xl font-extrabold text-gold">{titles}</p>
              <p className="hero-muted text-[11px] font-semibold uppercase">Titres</p>
            </div>
          </div>
        )}
      </section>

      {s && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <StatTile icon={Swords} label="Bilan V · N · D" value={`${s.won}·${s.drawn}·${s.lost}`} tone="cyan" />
            <StatTile icon={Target} label="Buts marqués / encaissés" value={`${s.gf}/${s.ga}`} />
            <StatTile icon={Shield} label="Clean sheets" value={s.cleanSheets} tone="info" />
            <StatTile
              icon={Flame}
              label="Série en cours"
              value={s.streak ? `${s.streak.count} ${s.streak.type === 'W' ? 'V' : s.streak.type === 'L' ? 'D' : 'N'}` : '—'}
              tone={s.streak?.type === 'W' ? 'gold' : s.streak?.type === 'L' ? 'danger' : 'neutral'}
            />
          </div>
          {s.form.length > 0 && (
            <Card className="mt-2.5 flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">Forme récente</span>
              <FormDots form={s.form} size="md" />
            </Card>
          )}
        </>
      )}

      <SectionTitle icon={Trophy}>Palmarès</SectionTitle>
      {stats.data?.awards.length ? (
        <div className="space-y-2.5">
          {stats.data.awards.map((a, i) => (
            <Link key={i} to={`/c/${a.competitionId}`} className="block">
              <Card interactive className="flex items-center gap-3 p-3">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${a.type === 'champion' ? 'bg-gold-soft text-gold' : a.type === 'runner_up' ? 'bg-card-3 text-fg' : 'bg-warn-soft text-warn'}`}
                >
                  {a.type === 'champion' ? <Crown size={22} /> : <Medal size={22} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{a.label}</p>
                  <p className="truncate text-xs text-muted">
                    {a.competitionName} {a.season ? `· ${a.season}` : ''}
                  </p>
                </div>
                <ChevronRight size={18} className="text-muted" />
              </Card>
            </Link>
          ))}
        </div>
      ) : (
        <Card className="flex items-center gap-3 p-3 text-sm text-muted">
          <Medal size={20} /> Pas encore de trophée… ça va venir !
        </Card>
      )}

      {user?.isAdmin && (
        <Link to="/admin" className="tile mt-7 flex items-center gap-3 rounded-3xl p-4 transition hover:border-accent/50">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
            <ShieldCheck size={22} />
          </span>
          <span className="flex-1">
            <span className="block font-semibold">Back-office</span>
            <span className="block text-xs text-muted">Utilisateurs, compétitions, résultats, blocages</span>
          </span>
          <ChevronRight size={20} className="text-muted" />
        </Link>
      )}

      <SectionTitle icon={Bell}>Réglages</SectionTitle>
      <Card className="divide-y divide-line/70 py-1">
        <Toggle
          icon={Bell}
          label="Notifications push"
          description={
            pushSupported() || isIos()
              ? isIos() && !isStandalone()
                ? 'Sur iPhone : installe d’abord l’app'
                : 'Tirage, rappels de match, résultats'
              : 'Non disponible sur ce navigateur'
          }
          checked={push}
          onChange={togglePush}
        />
        <Toggle icon={Moon} label="Thème sombre" description="Ambiance stade de nuit" checked={dark} onChange={setDark} />
      </Card>

      <SectionTitle icon={KeyRound}>Code organisateur</SectionTitle>
      <Card className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
          <ShieldCheck size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{user.hasPin ? 'Code actif' : 'Aucun code'}</p>
          <p className="text-xs text-muted">{user.hasPin ? 'Il protège les compétitions que tu organises.' : 'Nécessaire pour organiser une compétition.'}</p>
        </div>
        {user.hasPin && <Badge tone="accent">Protégé</Badge>}
        <Button size="sm" variant="secondary" onClick={() => (user.hasPin ? setChangePin(true) : askPin())}>
          {user.hasPin ? 'Changer' : 'Créer'}
        </Button>
      </Card>

      <div className="mt-8 space-y-2">
        <Button
          variant="secondary"
          className="w-full"
          icon={LogOut}
          onClick={() => {
            logout();
            nav('/login');
          }}
        >
          Se déconnecter
        </Button>
        <Link to="/privacy" className="block py-3 text-center text-sm text-muted underline">
          Confidentialité et conditions d'utilisation
        </Link>
        <button
          className="flex min-h-11 w-full items-center justify-center gap-1.5 text-sm text-danger"
          onClick={async () => {
            if (!window.confirm('Supprimer ton compte ? Tes résultats resteront affichés sous « Joueur supprimé ». Cette action est définitive.')) return;
            await Api.deleteMe();
            logout();
            nav('/login');
          }}
        >
          <Trash2 size={15} /> Supprimer mon compte
        </button>
      </div>

      <Modal open={editName !== null} onClose={() => setEditName(null)} title="Ton pseudo" icon={Pencil}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const u = await run(() => Api.updateMe(editName!.trim()));
            if (u) {
              qc.invalidateQueries({ queryKey: ['me'] });
              setEditName(null);
            }
          }}
        >
          <Input value={editName ?? ''} onChange={(e) => setEditName(e.target.value)} maxLength={30} autoFocus aria-label="Pseudo" />
          <Button type="submit" className="w-full" disabled={(editName ?? '').trim().length < 2}>
            Enregistrer
          </Button>
        </form>
      </Modal>
      <ChangePinModal open={changePin} onClose={() => setChangePin(false)} onSession={setSession} />
    </div>
  );
}

function ChangePinModal({ open, onClose, onSession }: { open: boolean; onClose: () => void; onSession: (t: string, u: any) => void }) {
  const [cur, setCur] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  return (
    <Modal open={open} onClose={onClose} title="Changer le code" icon={KeyRound}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            const r = await Api.setPin(pin, cur);
            onSession(r.token, r.user);
            toast.ok('Code modifié');
            onClose();
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <Field label="Code actuel" htmlFor="cur">
          <Input id="cur" inputMode="numeric" maxLength={6} value={cur} onChange={(e) => setCur(e.target.value.replace(/\D/g, ''))} className="text-center text-2xl tracking-[0.5em]" />
        </Field>
        <Field label="Nouveau code (4 à 6 chiffres)" htmlFor="np" error={error}>
          <Input id="np" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="text-center text-2xl tracking-[0.5em]" />
        </Field>
        <Button type="submit" className="w-full" disabled={pin.length < 4}>
          Enregistrer
        </Button>
      </form>
    </Modal>
  );
}
