import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Bell, CalendarDays, CloudUpload, House, LogIn, Megaphone, RefreshCw, Share, Smartphone, SquarePlus, Trophy, UserRound, WifiOff, X, type LucideIcon } from 'lucide-react';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { isIos, isStandalone } from '../lib/push';
import { flushPending, getPending, onPendingChange, type PendingResult } from '../lib/queue';
import { useRealtime } from '../lib/realtime';
import { useToast } from './toast';
import { Button, Modal, cx } from './ui';

export function Brand({ size = 30 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <img src="/icons/logo-mark.svg" alt="" width={size} height={size} />
      <span className="font-display text-[1.35rem] leading-none font-extrabold tracking-wide uppercase italic">
        eFoot <span className="text-accent-ink">Cup</span>
      </span>
    </span>
  );
}

function TabLink({ to, label, icon: Icon, end }: { to: string; label: string; icon: LucideIcon; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className="group flex min-h-16 min-w-0 flex-1 items-center justify-center">
      {({ isActive }) => (
        <span
          className={cx(
            'flex w-full max-w-[5.75rem] flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-2 transition-all duration-200',
            isActive ? 'tab-active' : 'text-muted group-hover:text-fg',
          )}
        >
          <Icon size={22} strokeWidth={isActive ? 2.5 : 1.9} aria-hidden />
          <span className="max-w-full truncate text-[10px] font-semibold tracking-tight">{label}</span>
        </span>
      )}
    </NavLink>
  );
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function usePending() {
  const [list, setList] = useState<PendingResult[]>([]);
  useEffect(() => {
    getPending().then(setList);
    return onPendingChange(setList);
  }, []);
  return list;
}

function Banner({ icon: Icon, tone, children, action }: { icon: LucideIcon; tone: 'warn' | 'info' | 'accent'; children: React.ReactNode; action?: React.ReactNode }) {
  const cls = { warn: 'bg-warn-soft text-warn border-warn/30', info: 'bg-info-soft text-info border-info/30', accent: 'bg-accent-soft text-accent-ink border-accent/30' }[tone];
  return (
    <div className={cx('mx-4 mt-3 flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-[13px] font-semibold', cls)}>
      <Icon size={17} className="shrink-0" aria-hidden />
      <span className="flex-1">{children}</span>
      {action}
    </div>
  );
}

function InstallPrompt() {
  const [deferred, setDeferred] = useState<any>(null);
  const [iosHelp, setIosHelp] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem('efoot.install.dismissed') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const h = (e: Event) => {
      e.preventDefault();
      setDeferred(e);
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem('efoot.install.dismissed', '1');
    } catch {
      /* ignore */
    }
  };
  if (dismissed || isStandalone()) return null;
  if (!deferred && !isIos()) return null;
  return (
    <>
      <div className="hero mb-5 flex items-center gap-3 rounded-3xl p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-fg">
          <Smartphone size={22} />
        </span>
        <p className="flex-1 text-sm font-medium">
          Installe l'app : rappels de match et consultation <b>hors connexion</b>.
        </p>
        <Button
          size="sm"
          onClick={async () => {
            if (deferred) {
              deferred.prompt();
              await deferred.userChoice;
              setDeferred(null);
            } else setIosHelp(true);
          }}
        >
          Installer
        </Button>
        <button onClick={dismiss} aria-label="Ne plus proposer" className="flex h-9 w-9 items-center justify-center rounded-xl text-white/60 hover:bg-white/10">
          <X size={18} />
        </button>
      </div>
      <Modal open={iosHelp} onClose={() => setIosHelp(false)} title="Sur l'iPhone" icon={Smartphone}>
        <ol className="space-y-3 text-sm">
          {[
            [Share, <>Touche le bouton <b>Partager</b> : en bas dans <b>Safari</b>, en haut à droite dans <b>Chrome</b>.</>],
            [SquarePlus, <>Choisis <b>« Sur l'écran d'accueil »</b> puis <b>Ajouter</b>.</>],
            [Bell, <>Ouvre eFoot Cup depuis l'écran d'accueil et active les notifications dans ton profil (iOS 16.4+).</>],
          ].map(([Icon, text], i) => {
            const I = Icon as LucideIcon;
            return (
              <li key={i} className="flex items-center gap-3 rounded-2xl bg-card-2 p-3">
                <span className="font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-lg font-extrabold text-accent-fg">{i + 1}</span>
                <I size={20} className="shrink-0 text-muted" />
                <span>{text as React.ReactNode}</span>
              </li>
            );
          })}
        </ol>
      </Modal>
    </>
  );
}

export function Layout() {
  const { user, token } = useAuth();
  const online = useOnline();
  const pending = usePending();
  const toast = useToast();
  const loc = useLocation();
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const notifications = useQuery({ queryKey: ['notifications'], queryFn: Api.notifications, enabled: !!token, staleTime: 30_000 });
  const unread = notifications.data?.filter((n) => !n.readAt).length ?? 0;
  useRealtime([]);

  useEffect(() => {
    const flush = () =>
      flushPending().then((n) => {
        if (n) toast.ok(`${n} résultat(s) envoyé(s)`);
      });
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [toast]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  return (
    <div className="mx-auto min-h-dvh max-w-2xl">
      <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/75 backdrop-blur-xl transition-all duration-200">
        <div className="flex items-center justify-between px-4 py-2.5 gap-3">
          <Link to="/" className="flex min-h-11 items-center gap-2" aria-label="eFoot Cup, accueil">
            <Brand />
          </Link>
          {user ? (
            <Link
              to="/notifications"
              className="relative flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card text-fg shadow-card transition-all duration-200 hover:border-accent/60 hover:scale-105"
              aria-label={`Notifications${unread ? ` (${unread} non lues)` : ''}`}
            >
              <Bell size={20} />
              {unread > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-card shadow-[0_0_8px_rgba(248,113,113,0.9)] animate-bounce-in" aria-hidden />
              )}
            </Link>
          ) : (
            <Link to="/login" className="flex min-h-10 items-center gap-1.5 rounded-2xl bg-gradient-to-b from-accent-strong to-accent px-3.5 text-sm font-bold text-accent-fg shadow-[0_8px_24px_-10px_rgba(163,230,53,0.7)] hover:brightness-105 active:scale-[0.98] transition-all duration-200">
              <LogIn size={16} /> Se connecter
            </Link>
          )}
        </div>
      </header>

      {!online && <Banner icon={WifiOff} tone="warn">Hors connexion · données du dernier chargement</Banner>}
      {pending.length > 0 && (
        <Banner icon={CloudUpload} tone="info">
          {pending.length} résultat(s) en attente d'envoi{pending.some((p) => p.error) ? ' · un envoi a échoué' : ''}
        </Banner>
      )}
      {needRefresh && (
        <Banner
          icon={RefreshCw}
          tone="accent"
          action={
            <Button size="sm" onClick={() => updateServiceWorker(true)}>
              Mettre à jour
            </Button>
          }
        >
          Nouvelle version disponible
        </Banner>
      )}

      <main className="px-4 pt-6 pb-32">
        {user && <InstallPrompt />}
        <Outlet />
      </main>

      {/* Rendue dans <body> : aucun parent animé/transformé ne peut la décrocher du bas de l'écran */}
      {user &&
        createPortal(
        <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]" aria-label="Navigation principale">
          <div className="mx-auto flex max-w-lg gap-0.5 rounded-[1.75rem] border border-line bg-card/90 p-1.5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.8)] backdrop-blur-xl">
            <TabLink to="/" end label="Accueil" icon={House} />
            <TabLink to="/calendar" label="Calendrier" icon={CalendarDays} />
            <TabLink to="/competitions" label="Compétitions" icon={Trophy} />
            {user.isOrganizer && <TabLink to="/organize" label="Organiser" icon={Megaphone} />}
            <TabLink to="/profile" label="Profil" icon={UserRound} />
          </div>
        </nav>,
          document.body,
        )}
    </div>
  );
}
